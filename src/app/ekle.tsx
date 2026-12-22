import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, NUMERIC, Segmented } from '@/components/ui';
import type { SourceRow } from '@/db/queries';
import {
  MAX_TAKSIT,
  deleteEntry,
  getEntry,
  insertEntry,
  listFormOptions,
  loadLedger,
  updateEntry,
  type CategoryRow,
  type EntryInput,
  type Ledger,
} from '@/db/repo';
import { addDays, isValidISODate, todayISO } from '@/domain/dates';
import { makeStatementResolver } from '@/domain/statements';
import { formatDate, monthLabel } from '@/lib/format';
import { evaluateAlerts } from '@/db/alerts';
import { useTheme } from '@/hooks/use-theme';
import { showNewAlerts } from '@/lib/alert-ui';
import { syncNotifications } from '@/lib/notifications';
import { formatTL, kurusToInput, parseTL } from '@/lib/money';
import { categoryIcon, colorById, sourceColor, sourceIcon } from '@/lib/palette';

type Yon = 'gider' | 'gelir';

export default function AddEntryScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [sources, setSources] = useState<SourceRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [ledger, setLedger] = useState<Ledger | null>(null);

  const [yon, setYon] = useState<Yon>('gider');
  const [tutarText, setTutarText] = useState('');
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [tarih, setTarih] = useState(todayISO());
  const [taksit, setTaksit] = useState(1);
  const [aciklama, setAciklama] = useState('');
  const [ilkVade, setIlkVade] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const refresh = useCallback(async () => {
    const [o, l] = await Promise.all([listFormOptions(db), loadLedger(db)]);
    setSources(o.sources);
    setCategories(o.categories);
    setLedger(l);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  function resetForm() {
    setTutarText('');
    setAciklama('');
    setTaksit(1);
    setIlkVade(null);
    setTarih(todayISO());
    setMessage(null);
  }

  // Düzenleme modu: Kalemler ekranından id parametresiyle gelinir.
  useEffect(() => {
    if (!id) {
      if (editingId !== null) {
        resetForm();
        setEditingId(null);
      }
      return;
    }
    const entryId = Number(id);
    if (categories.length === 0 || editingId === entryId) return;
    let active = true;
    getEntry(db, entryId).then((e) => {
      if (!active || !e) return;
      setEditingId(e.id);
      setYon(e.yon);
      setTutarText(kurusToInput(e.tutar));
      setSourceId(e.source_id);
      setCategoryId(e.category_id);
      setTarih(e.tarih);
      setTaksit(e.taksit_sayisi);
      setAciklama(e.aciklama ?? '');
      setIlkVade(e.ilk_vade_tarihi);
      setMessage(null);
    });
    return () => {
      active = false;
    };
  }, [id, db, categories.length, editingId]);

  // Gelir yalnızca nakit/hesap kaynağına yazılır. Gider her kaynağa yazılabilir.
  const visibleSources = useMemo(
    () => (yon === 'gelir' ? sources.filter((s) => s.tur === 'nakit') : sources),
    [sources, yon],
  );
  const visibleCategories = useMemo(() => categories.filter((c) => c.yon === yon), [categories, yon]);

  useEffect(() => {
    if (!visibleSources.some((s) => s.id === sourceId)) setSourceId(visibleSources[0]?.id ?? null);
  }, [visibleSources, sourceId]);

  useEffect(() => {
    if (!visibleCategories.some((c) => c.id === categoryId)) {
      setCategoryId(visibleCategories[0]?.id ?? null);
    }
  }, [visibleCategories, categoryId]);

  const source = sources.find((s) => s.id === sourceId);
  const showTaksit = yon === 'gider' && !!source && source.tur !== 'nakit';

  // Kart seçiliyken harcamanın hangi ekstreye düştüğünü göster.
  const statementHint = useMemo(() => {
    if (!ledger || !source || source.tur !== 'kart' || yon !== 'gider' || !isValidISODate(tarih)) {
      return null;
    }
    const info = ledger.sources.find((s) => s.id === source.id);
    if (!info?.rule) return null;
    const resolver = makeStatementResolver(
      info.rule,
      ledger.statementRows.filter((r) => r.source_id === source.id),
    );
    const st = resolver.forDate(tarih);
    const bolunme = taksit > 1 ? ` ${taksit} ekstreye bölünür.` : '';
    return `${monthLabel(st.ay)} ekstresine düşer (kesim ${formatDate(st.kesim)}), son ödeme ${formatDate(st.sonOdeme)}${st.tahmini ? ' (tahmini)' : ''}.${bolunme}`;
  }, [ledger, source, yon, tarih, taksit]);

  async function onSave() {
    setMessage(null);
    const tutar = parseTL(tutarText);
    if (tutar === null || tutar <= 0) {
      setMessage({ text: 'Tutarı sayı olarak yaz (örneğin 1.250,50).', error: true });
      return;
    }
    if (sourceId === null || categoryId === null) {
      setMessage({ text: 'Kaynak ve kategori seç.', error: true });
      return;
    }
    const input: EntryInput = {
      tarih: tarih.trim(),
      tutar,
      yon,
      category_id: categoryId,
      source_id: sourceId,
      aciklama: aciklama.trim() || null,
      taksit_sayisi: showTaksit ? taksit : 1,
      ilk_vade_tarihi: ilkVade,
    };
    try {
      if (editingId !== null) {
        await updateEntry(db, editingId, input);
        router.setParams({ id: undefined });
        resetForm();
        setEditingId(null);
        router.navigate('/kalemler');
      } else {
        await insertEntry(db, input);
        setMessage({ text: `Kaydedildi: ${formatTL(tutar)}`, error: false });
        setTutarText('');
        setAciklama('');
        setTaksit(1);
        await refresh();
      }
      // Kayıt başarılı; yeni bir limit/harcama uyarısı varsa hemen göster.
      evaluateAlerts(db, todayISO())
        .then((r) => showNewAlerts(r.yeni))
        .catch(() => {});
      syncNotifications(db).catch(() => {});
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'Kaydedilemedi.', error: true });
    }
  }

  function leaveEdit() {
    router.setParams({ id: undefined });
    resetForm();
    setEditingId(null);
    router.navigate('/kalemler');
  }

  function onDelete() {
    if (editingId === null) return;
    Alert.alert('Kalemi sil', 'Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteEntry(db, editingId);
          leaveEdit();
        },
      },
    ]);
  }

  const yonColor = yon === 'gider' ? theme.negative : theme.positive;

  return (
    <Screen title={editingId !== null ? 'Kalemi düzenle' : 'Ekle'}>
      <Segmented<Yon>
        options={[
          { value: 'gider', label: 'Gider', color: theme.negative },
          { value: 'gelir', label: 'Gelir', color: theme.positive },
        ]}
        value={yon}
        onChange={setYon}
      />

      <Card>
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
          Tutar
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
          <TextInput
            value={tutarText}
            onChangeText={setTutarText}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={theme.textSecondary}
            style={[NUMERIC, { fontSize: 44, fontWeight: '800', color: yonColor, minWidth: 80, textAlign: 'center', padding: 4 }]}
          />
          <ThemedText style={{ fontSize: 22, fontWeight: '700', color: yonColor }}>TL</ThemedText>
        </View>
      </Card>

      <View style={{ gap: 8 }}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          Kaynak
        </ThemedText>
        <ChipRow>
          {visibleSources.map((s) => (
            <Chip
              key={s.id}
              label={s.ad}
              symbol={sourceIcon(s.tur)}
              color={sourceColor(s.ad, s.id)}
              selected={s.id === sourceId}
              onPress={() => setSourceId(s.id)}
            />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: 8 }}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          Kategori
        </ThemedText>
        <ChipRow>
          {visibleCategories.map((c) => (
            <Chip
              key={c.id}
              label={c.ad}
              symbol={categoryIcon(c.ad)}
              color={colorById(c.id)}
              selected={c.id === categoryId}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </ChipRow>
      </View>

      <Field
        label="Tarih (YYYY-AA-GG)"
        value={tarih}
        onChangeText={setTarih}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="2026-12-18"
      />
      <ChipRow>
        <Chip label="Bugün" symbol="calendar" onPress={() => setTarih(todayISO())} />
        <Chip label="Dün" symbol="clock.arrow.circlepath" onPress={() => setTarih(addDays(todayISO(), -1))} />
      </ChipRow>

      {showTaksit && (
        <View style={{ gap: 8 }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Taksit sayısı
          </ThemedText>
          <ChipRow>
            <Chip label="−" onPress={() => setTaksit((t) => Math.max(1, t - 1))} />
            <Chip label={taksit === 1 ? 'Peşin' : `${taksit} taksit`} selected onPress={() => {}} />
            <Chip label="+" onPress={() => setTaksit((t) => Math.min(MAX_TAKSIT, t + 1))} />
          </ChipRow>
        </View>
      )}

      {statementHint && (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            {statementHint}
          </ThemedText>
        </Card>
      )}

      <Field
        label="Açıklama (isteğe bağlı)"
        value={aciklama}
        onChangeText={setAciklama}
        placeholder="Ne için?"
      />

      {message && (
        <ThemedText
          type="smallBold"
          style={{ color: message.error ? theme.negative : theme.positive }}>
          {message.text}
        </ThemedText>
      )}

      <Button
        title={editingId !== null ? 'Güncelle' : 'Kaydet'}
        color={yonColor}
        onPress={onSave}
      />
      {editingId !== null && (
        <>
          <Button title="Vazgeç" variant="secondary" onPress={leaveEdit} />
          <Button title="Sil" variant="danger" onPress={onDelete} />
        </>
      )}
    </Screen>
  );
}
