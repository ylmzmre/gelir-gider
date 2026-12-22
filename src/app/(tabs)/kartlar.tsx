import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { LayoutAnimation, Pressable, View } from 'react-native';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, Field, NUMERIC, ProgressBar } from '@/components/ui';
import { evaluateAlerts } from '@/db/alerts';
import { useTheme } from '@/hooks/use-theme';
import { showNewAlerts } from '@/lib/alert-ui';
import { syncNotifications } from '@/lib/notifications';
import { sourceColor, sourceIcon } from '@/lib/palette';
import type { SourceRow } from '@/db/queries';
import {
  deleteStatement,
  loadLedger,
  updateCardLimits,
  upsertStatement,
  type Ledger,
} from '@/db/repo';
import { addMonths, daysBetween, todayISO, ymOf } from '@/domain/dates';
import { makeStatementResolver, statementsFrom } from '@/domain/statements';
import { formatDate, monthLabel } from '@/lib/format';
import { formatTL, kurusToInput, parseTL } from '@/lib/money';

const STALE_DAYS = 7;

/** Boş metin -> null (limit yok). Geçersiz metin -> undefined. */
function parseOptionalTL(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const v = parseTL(text);
  return v === null ? undefined : v;
}

function kesimKurali(s: SourceRow): string {
  const gecikme = `kesimden ${s.odeme_gecikme_gun ?? 10} gün sonra son ödeme`;
  return s.kesim_ayin_son_gunu
    ? `Varsayılan kural: ayın son günü kesim, ${gecikme}`
    : `Varsayılan kural: ayın ${s.varsayilan_kesim}'i kesim, ${gecikme}`;
}

function toggleAnimated(set: (fn: (v: boolean) => boolean) => void) {
  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  set((v) => !v);
}

/** Başlığa dokununca açılıp kapanan bölüm. */
function Disclosure({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
        <SymbolView name={open ? 'chevron.down' : 'chevron.right'} size={14} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold">{title}</ThemedText>
        {!open && summary ? (
          <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
            {summary}
          </ThemedText>
        ) : null}
      </Pressable>
      {open && children}
    </View>
  );
}

function CardPanel({
  source,
  ledger,
  onChanged,
}: {
  source: SourceRow;
  ledger: Ledger;
  onChanged: () => void;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(true);
  const [statementsOpen, setStatementsOpen] = useState(false);
  const [editLimits, setEditLimits] = useState(false);
  const [texts, setTexts] = useState({ gercek: '', guncel: '', aylik: '', borc: '' });
  const [editAy, setEditAy] = useState<string | null>(null);
  const [kesimText, setKesimText] = useState('');
  const [odemeText, setOdemeText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const bugun = todayISO();
  const info = ledger.sources.find((s) => s.id === source.id);
  const resolver = info?.rule
    ? makeStatementResolver(
        info.rule,
        ledger.statementRows.filter((r) => r.source_id === source.id),
      )
    : null;
  const statements = resolver ? statementsFrom(resolver, addMonths(ymOf(bugun), -1), 4) : [];

  // Son ödeme tarihi bugünden önce olmayan ilk ekstre.
  const siradaki = statements.find((st) => st.sonOdeme >= bugun) ?? null;

  const used = source.guncel_kullanilan_limit;
  const real = source.gercek_limit;
  const doluluk = used !== null && real ? Math.round((used * 100) / real) : null;
  const dolulukRenk = doluluk === null ? undefined : doluluk >= 90 ? theme.negative : doluluk >= 80 ? theme.warning : theme.positive;
  const renk = sourceColor(source.ad, source.id);
  const yas = source.limit_guncelleme_tarihi ? daysBetween(source.limit_guncelleme_tarihi, bugun) : null;

  function startEditLimits() {
    setTexts({
      gercek: real === null ? '' : kurusToInput(real),
      guncel: used === null ? '' : kurusToInput(used),
      aylik: source.kisisel_aylik_limit === null ? '' : kurusToInput(source.kisisel_aylik_limit),
      borc: source.kisisel_borc_limit === null ? '' : kurusToInput(source.kisisel_borc_limit),
    });
    setError(null);
    setEditLimits(true);
  }

  async function saveLimits() {
    const gercek = parseOptionalTL(texts.gercek);
    const guncel = parseOptionalTL(texts.guncel);
    const aylik = parseOptionalTL(texts.aylik);
    const borc = parseOptionalTL(texts.borc);
    if ([gercek, guncel, aylik, borc].includes(undefined)) {
      setError('Tutarları sayı olarak yaz (örneğin 53.000). Boş bırakırsan o limit için uyarı olmaz.');
      return;
    }
    try {
      await updateCardLimits(
        db,
        source.id,
        {
          gercek_limit: gercek ?? null,
          guncel_kullanilan_limit: guncel ?? null,
          kisisel_aylik_limit: aylik ?? null,
          kisisel_borc_limit: borc ?? null,
        },
        bugun,
      );
      setEditLimits(false);
      setError(null);
      onChanged();
      evaluateAlerts(db, bugun)
        .then((r) => showNewAlerts(r.yeni))
        .catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    }
  }

  function startEditStatement(ay: string, kesim: string, sonOdeme: string) {
    setEditAy(ay);
    setKesimText(kesim);
    setOdemeText(sonOdeme);
    setError(null);
  }

  async function saveStatement() {
    if (editAy === null) return;
    try {
      await upsertStatement(db, source.id, editAy, kesimText.trim(), odemeText.trim());
      setEditAy(null);
      setError(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kaydedilemedi.');
    }
  }

  async function revertStatement() {
    if (editAy === null) return;
    await deleteStatement(db, source.id, editAy);
    setEditAy(null);
    setError(null);
    onChanged();
  }

  return (
    <Card>
      <Pressable onPress={() => toggleAnimated(setOpen)} style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar symbol={sourceIcon(source.tur)} color={renk} />
          <View style={{ flex: 1 }}>
            <ThemedText type="smallBold">{source.ad}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {doluluk === null ? 'Kullanım bilinmiyor' : `%${doluluk} dolu`}
              {siradaki ? ` · Son ödeme ${formatDate(siradaki.sonOdeme)}` : ''}
            </ThemedText>
          </View>
          {doluluk !== null && (
            <ThemedText type="smallBold" style={[NUMERIC, { color: dolulukRenk }]}>
              {formatTL(used)}
            </ThemedText>
          )}
          <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={16} tintColor={theme.textSecondary} />
        </View>
        {doluluk !== null && <ProgressBar value={Math.min(1, doluluk / 100)} color={dolulukRenk ?? renk} />}
      </Pressable>

      {open && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Disclosure
            title="Limitler"
            summary={`Gerçek ${formatTL(real)}`}
            open={limitsOpen}
            onToggle={() => toggleAnimated(setLimitsOpen)}>
      {editLimits ? (
        <View style={{ gap: 12, marginTop: 8 }}>
          <Field
            label="Güncel kullanılan limit (bankadaki değer, TL)"
            value={texts.guncel}
            onChangeText={(t) => setTexts((x) => ({ ...x, guncel: t }))}
            keyboardType="decimal-pad"
            placeholder="boş = bilinmiyor"
          />
          <Field
            label="Gerçek limit (TL)"
            value={texts.gercek}
            onChangeText={(t) => setTexts((x) => ({ ...x, gercek: t }))}
            keyboardType="decimal-pad"
          />
          <Field
            label="Kişisel aylık harcama limiti (TL)"
            value={texts.aylik}
            onChangeText={(t) => setTexts((x) => ({ ...x, aylik: t }))}
            keyboardType="decimal-pad"
            placeholder="boş = limit yok"
          />
          <Field
            label="Kişisel toplam borç limiti (TL)"
            value={texts.borc}
            onChangeText={(t) => setTexts((x) => ({ ...x, borc: t }))}
            keyboardType="decimal-pad"
            placeholder="boş = limit yok"
          />
          <Button title="Limitleri kaydet" onPress={saveLimits} />
          <Button title="Vazgeç" variant="secondary" onPress={() => setEditLimits(false)} />
        </View>
      ) : (
        <>
          <ThemedText type="small">Gerçek limit: {formatTL(real)}</ThemedText>
          <ThemedText type="small" style={{ color: dolulukRenk }}>
            Güncel kullanılan: {formatTL(used)}
            {doluluk !== null ? ` (%${doluluk} dolu)` : ''}
          </ThemedText>
          {yas !== null && (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={yas > STALE_DAYS ? { color: theme.warning } : undefined}>
              {yas === 0 ? 'Bugün güncellendi' : `${yas} gün önce güncellendi`}
              {yas > STALE_DAYS ? ': bankadaki değere göre güncelle' : ''}
            </ThemedText>
          )}
          {used === null && (
            <ThemedText type="small" themeColor="textSecondary" style={{ color: theme.warning }}>
              Güncel kullanılan limit girilmedi, limit uyarıları çalışmaz.
            </ThemedText>
          )}
          <ThemedText type="small">Kişisel aylık limit: {formatTL(source.kisisel_aylik_limit)}</ThemedText>
          <ThemedText type="small">Kişisel borç limiti: {formatTL(source.kisisel_borc_limit)}</ThemedText>
          <View style={{ marginTop: 8 }}>
            <Button title="Limitleri düzenle" variant="secondary" onPress={startEditLimits} />
          </View>
        </>
      )}
          </Disclosure>

          <Disclosure
            title="Ekstre takvimi"
            summary={siradaki ? `Sıradaki: ${monthLabel(siradaki.ay)}` : undefined}
            open={statementsOpen}
            onToggle={() => toggleAnimated(setStatementsOpen)}>
      <ThemedText type="small" themeColor="textSecondary">
        {kesimKurali(source)}. Ekstren kesilince gerçek tarihleri gir, tahminler düzelir.
      </ThemedText>

      {statements.map((st) => (
        <View key={st.ay} style={{ gap: 8, marginTop: 8 }}>
          <ThemedText type="small">
            {monthLabel(st.ay)} ekstresi · kesim {formatDate(st.kesim)} · son ödeme {formatDate(st.sonOdeme)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {st.tahmini ? 'Tahmini tarih' : 'Gerçek tarih'}
          </ThemedText>

          {editAy === st.ay ? (
            <View style={{ gap: 12 }}>
              <Field
                label="Kesim tarihi (YYYY-AA-GG)"
                value={kesimText}
                onChangeText={setKesimText}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Field
                label="Son ödeme tarihi (YYYY-AA-GG)"
                value={odemeText}
                onChangeText={setOdemeText}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button title="Kaydet" onPress={saveStatement} />
              {!st.tahmini && <Button title="Tahmine dön" variant="secondary" onPress={revertStatement} />}
              <Button title="Vazgeç" variant="secondary" onPress={() => setEditAy(null)} />
            </View>
          ) : (
            <Button
              title="Tarihleri düzenle"
              variant="secondary"
              onPress={() => startEditStatement(st.ay, st.kesim, st.sonOdeme)}
            />
          )}
        </View>
      ))}
          </Disclosure>

          {error && (
            <ThemedText type="small" style={{ color: theme.negative, marginTop: 8 }}>
              {error}
            </ThemedText>
          )}
        </View>
      )}
    </Card>
  );
}

export default function CardsScreen() {
  const db = useSQLiteContext();
  const [ledger, setLedger] = useState<Ledger | null>(null);

  const reload = useCallback(() => {
    loadLedger(db).then(setLedger);
    // Ekstre tarihleri değişmiş olabilir: bildirimleri yeniden kur.
    syncNotifications(db).catch(() => {});
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return (
    <Screen title="Kartlar">
      {ledger?.sourceRows
        .filter((s) => s.tur === 'kart' && s.aktif === 1)
        .map((s) => <CardPanel key={s.id} source={s} ledger={ledger} onChanged={reload} />)}

      {ledger?.sourceRows
        .filter((s) => s.tur === 'taksit' && s.aktif === 1)
        .map((s) => (
          <Card key={s.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar symbol={sourceIcon(s.tur)} color={sourceColor(s.ad, s.id)} />
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{s.ad}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Taksit planı, vade günü ayın {s.vade_gunu}'i
                </ThemedText>
              </View>
            </View>
          </Card>
        ))}
    </Screen>
  );
}
