import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { MonthPicker, NUMERIC, ProgressBar, SectionHeader, Segmented } from '@/components/ui';
import { loadLedger, type Ledger } from '@/db/repo';
import {
  averages,
  categoryBreakdown,
  monthlyTrend,
  percentChange,
  savingsRate,
  yearComparison,
} from '@/domain/analysis';
import { todayISO, ymOf } from '@/domain/dates';
import { spendingItems } from '@/domain/views';
import { useTheme } from '@/hooks/use-theme';
import { monthLabel } from '@/lib/format';
import { formatTL } from '@/lib/money';
import { colorById } from '@/lib/palette';

type Aralik = '6' | '12';
type Ort = '3' | '6' | '12';

const KISA_AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const kisa = (ay: string) => KISA_AY[Number(ay.slice(5, 7)) - 1];
const yuzde = (v: number | null) => (v === null ? '—' : `%${Math.round(v * 100)}`);

function degisim(simdi: number, onceki: number): string | null {
  const p = percentChange(simdi, onceki);
  if (p === null) return onceki === 0 && simdi > 0 ? 'yeni' : null;
  const r = Math.round(p * 100);
  return r === 0 ? '≈ aynı' : `${r > 0 ? '+' : ''}${r}%`;
}

export default function AnalizScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const [aralik, setAralik] = useState<Aralik>('6');
  const [ort, setOrt] = useState<Ort>('3');
  const [ledger, setLedger] = useState<Ledger | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadLedger(db).then(setLedger);
    }, [db]),
  );

  const data = useMemo(() => {
    if (!ledger) return null;
    const items = spendingItems(ledger.entries, ledger.sources);
    const bugunAy = ymOf(todayISO());
    const trend = monthlyTrend(items, ay, Number(aralik));
    const buAy = trend[trend.length - 1];
    const onceki = monthlyTrend(items, ay, 2)[0];
    const catName = new Map(ledger.categories.map((c) => [c.id, c.ad]));
    return {
      trend,
      buAy,
      onceki,
      kategoriler: categoryBreakdown(items, ay).map((c) => ({ ...c, ad: catName.get(c.category_id) ?? 'Kategori' })),
      ortalama: averages(items, bugunAy, Number(ort)),
      yil: yearComparison(items, ay),
      bos: items.length === 0,
    };
  }, [ledger, ay, aralik, ort]);

  const maxTrend = data ? Math.max(1, ...data.trend.flatMap((p) => [p.gelir, p.gider])) : 1;
  const BAR_H = 120;

  return (
    <Screen title="Analiz" tabBar={false}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <SymbolView name="chevron.left" size={16} tintColor={theme.accent} />
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          Ana
        </ThemedText>
      </Pressable>

      <MonthPicker ay={ay} onChange={setAy} />

      {!data ? (
        <ThemedText type="small" themeColor="textSecondary">
          Yükleniyor...
        </ThemedText>
      ) : data.bos ? (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Analiz için henüz kalem yok. Birkaç kalem girince burada görünür.
          </ThemedText>
        </Card>
      ) : (
        <>
          <Card>
            <ThemedText type="small" themeColor="textSecondary">
              {monthLabel(ay)} · harcama görünümü
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="small" themeColor="textSecondary">Gelir</ThemedText>
                <ThemedText type="smallBold" style={[NUMERIC, { color: theme.positive }]}>{formatTL(data.buAy.gelir)}</ThemedText>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="small" themeColor="textSecondary">Harcama</ThemedText>
                <ThemedText type="smallBold" style={[NUMERIC, { color: theme.negative }]}>{formatTL(data.buAy.gider)}</ThemedText>
                {degisim(data.buAy.gider, data.onceki.gider) && (
                  <ThemedText type="small" themeColor="textSecondary">
                    geçen aya göre {degisim(data.buAy.gider, data.onceki.gider)}
                  </ThemedText>
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="small" themeColor="textSecondary">Tasarruf</ThemedText>
                <ThemedText
                  type="smallBold"
                  style={[NUMERIC, { color: data.buAy.tasarruf === null ? theme.textSecondary : data.buAy.tasarruf < 0 ? theme.negative : theme.positive }]}>
                  {yuzde(data.buAy.tasarruf)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={NUMERIC}>
                  {formatTL(data.buAy.net)}
                </ThemedText>
              </View>
            </View>
          </Card>

          <SectionHeader title="Aylık trend" />
          <Segmented<Aralik>
            options={[
              { value: '6', label: 'Son 6 ay' },
              { value: '12', label: 'Son 12 ay' },
            ]}
            value={aralik}
            onChange={setAralik}
          />
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: BAR_H + 4, gap: aralik === '12' ? 4 : 10 }}>
              {data.trend.map((p) => (
                <View key={p.ay} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: BAR_H }}>
                  <View style={{ flex: 1, height: Math.max(2, (p.gelir / maxTrend) * BAR_H), backgroundColor: theme.positive, borderRadius: 3 }} />
                  <View style={{ flex: 1, height: Math.max(2, (p.gider / maxTrend) * BAR_H), backgroundColor: theme.negative, borderRadius: 3 }} />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: aralik === '12' ? 4 : 10, marginTop: 6 }}>
              {data.trend.map((p) => (
                <ThemedText
                  key={p.ay}
                  type="small"
                  themeColor={p.ay === ay ? 'text' : 'textSecondary'}
                  style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: p.ay === ay ? '700' : '400' }}>
                  {kisa(p.ay)}
                </ThemedText>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 16, marginTop: 10 }}>
              <Legend color={theme.positive} label="Gelir" />
              <Legend color={theme.negative} label="Harcama" />
            </View>
          </Card>

          <SectionHeader title="Kategori dağılımı" right={monthLabel(ay)} />
          <Card>
            {data.kategoriler.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">Bu ay harcama yok.</ThemedText>
            ) : (
              data.kategoriler.map((c, i) => {
                const d = degisim(c.tutar, c.onceki);
                return (
                  <View key={c.category_id}>
                    {i > 0 && <Divider />}
                    <View style={{ paddingVertical: 8, gap: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colorById(c.category_id) }} />
                        <ThemedText type="small" style={{ flex: 1 }} numberOfLines={1}>{c.ad}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary" style={NUMERIC}>{yuzde(c.pay)}</ThemedText>
                        <ThemedText type="smallBold" style={[NUMERIC, { minWidth: 96, textAlign: 'right' }]}>{formatTL(c.tutar)}</ThemedText>
                      </View>
                      <ProgressBar value={c.pay} color={colorById(c.category_id)} height={6} />
                      {d && (
                        <ThemedText type="small" themeColor="textSecondary">
                          Geçen ay {formatTL(c.onceki)} · {d}
                        </ThemedText>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </Card>

          <SectionHeader title="Aylık ortalama" />
          <Segmented<Ort>
            options={[
              { value: '3', label: '3 ay' },
              { value: '6', label: '6 ay' },
              { value: '12', label: '12 ay' },
            ]}
            value={ort}
            onChange={setOrt}
          />
          <Card>
            {data.ortalama.ayAdedi === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                Tamamlanmış bir ay olmadığı için ortalama yok. İçinde bulunulan ay ortalamaya girmez.
              </ThemedText>
            ) : (
              <>
                <Row label="Gelir" value={formatTL(data.ortalama.gelir)} color={theme.positive} />
                <Row label="Harcama" value={formatTL(data.ortalama.gider)} color={theme.negative} />
                <Row label="Tasarruf oranı" value={yuzde(data.ortalama.tasarruf)} />
                <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 6 }}>
                  {data.ortalama.ayAdedi < Number(ort)
                    ? `Bugünden önceki ${data.ortalama.ayAdedi} ay üzerinden (veri bu kadar geriye gidiyor).`
                    : `Bugünden önceki ${ort} ay üzerinden; bu ay dahil değil.`}
                </ThemedText>
              </>
            )}
          </Card>

          <SectionHeader title="Yıllık karşılaştırma" right={`Ocak–${monthLabel(ay).split(' ')[0]}`} />
          <Card>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }} />
              <ThemedText type="smallBold" themeColor="textSecondary" style={{ width: 100, textAlign: 'right' }}>{data.yil.yil - 1}</ThemedText>
              <ThemedText type="smallBold" themeColor="textSecondary" style={{ width: 100, textAlign: 'right' }}>{data.yil.yil}</ThemedText>
            </View>
            <YilSatiri label="Gelir" a={data.yil.gecenYil.gelir} b={data.yil.buYil.gelir} />
            <YilSatiri label="Harcama" a={data.yil.gecenYil.gider} b={data.yil.buYil.gider} />
            <YilSatiri
              label="Net"
              a={data.yil.gecenYil.gelir - data.yil.gecenYil.gider}
              b={data.yil.buYil.gelir - data.yil.buYil.gider}
            />
            <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 6 }}>
              Tasarruf oranı: {yuzde(savingsRate(data.yil.gecenYil.gelir, data.yil.gecenYil.gider))} →{' '}
              {yuzde(savingsRate(data.yil.buYil.gelir, data.yil.buYil.gider))}
            </ThemedText>
          </Card>
        </>
      )}
    </Screen>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
    </View>
  );
}

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <ThemedText type="small">{label}</ThemedText>
      <ThemedText type="smallBold" style={[NUMERIC, color ? { color } : null]}>{value}</ThemedText>
    </View>
  );
}

function YilSatiri({ label, a, b }: { label: string; a: number; b: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 4 }}>
      <ThemedText type="small" style={{ flex: 1 }}>{label}</ThemedText>
      <ThemedText type="small" style={[NUMERIC, { width: 100, textAlign: 'right' }]}>{formatTL(a)}</ThemedText>
      <ThemedText type="smallBold" style={[NUMERIC, { width: 100, textAlign: 'right' }]}>{formatTL(b)}</ThemedText>
    </View>
  );
}
