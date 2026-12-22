import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { Fragment, useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { EntryRow } from '@/components/rows';
import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { MonthPicker, NUMERIC, ProgressBar, SectionHeader, Segmented, StackedBar } from '@/components/ui';
import { evaluateAlerts, type AlertResult } from '@/db/alerts';
import { syncRecurring } from '@/db/recurring';
import { loadLedger, type Ledger } from '@/db/repo';
import { todayISO, ymOf } from '@/domain/dates';
import {
  cashFlowItems,
  spendingItems,
  summarizeCashFlow,
  summarizeSpending,
} from '@/domain/views';
import { useTheme } from '@/hooks/use-theme';
import { showNewAlerts } from '@/lib/alert-ui';
import { syncNotifications } from '@/lib/notifications';
import { dayLabel, formatDate, monthLabel } from '@/lib/format';
import { formatTL } from '@/lib/money';
import { categoryIcon, colorById, sourceColor, sourceIcon } from '@/lib/palette';
import type { SFSymbol } from 'sf-symbols-typescript';

type Gorunum = 'nakit_akisi' | 'harcama';

type Row = {
  key: string;
  tarih: string;
  title: string;
  sub: string;
  badge?: string;
  tutar: number;
  gelir: boolean;
  symbol: SFSymbol;
  color: string;
};

type Part = { label: string; value: number; color: string };

const OTHER_COLOR = '#94A3B8';

export default function HomeScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const [gorunum, setGorunum] = useState<Gorunum | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [alerts, setAlerts] = useState<AlertResult | null>(null);

  useFocusEffect(
    useCallback(() => {
      syncRecurring(db, todayISO())
        .then(() => loadLedger(db))
        .then(setLedger);
      // Bildirimleri güncel plana göre yeniden kur (izin yoksa bir şey yapmaz).
      syncNotifications(db).catch(() => {});
      // Kart uyarıları: geçerli olanlar kartta, ilk kez ulaşılanlar ayrıca pencerede gösterilir.
      evaluateAlerts(db, todayISO())
        .then((r) => {
          setAlerts(r);
          showNewAlerts(r.yeni);
        })
        .catch(() => {});
      // Varsayılan görünüm ayarlardan bir kez okunur.
      db.getFirstAsync<{ varsayilan_gorunum: Gorunum }>(
        'SELECT varsayilan_gorunum FROM settings WHERE id = 1',
      ).then((s) => setGorunum((cur) => cur ?? s?.varsayilan_gorunum ?? 'nakit_akisi'));
    }, [db]),
  );

  const view = gorunum ?? 'nakit_akisi';

  const { summary, rows, parts } = useMemo(() => {
    if (!ledger) return { summary: null, rows: [] as Row[], parts: [] as Part[] };

    const srcRow = new Map(ledger.sourceRows.map((s) => [s.id, s]));
    const catRow = new Map(ledger.categories.map((c) => [c.id, c]));
    const entryById = new Map(ledger.entries.map((e) => [e.id, e]));

    const catVisual = (categoryId: number | undefined) => {
      const c = categoryId === undefined ? undefined : catRow.get(categoryId);
      return {
        name: c?.ad ?? 'Kalem',
        symbol: categoryIcon(c?.ad ?? ''),
        color: colorById(categoryId ?? 0),
      };
    };

    const group = (totals: Map<number, number>, label: (id: number) => string, color: (id: number) => string): Part[] => {
      const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
      const top = sorted.slice(0, 5).map(([id, value]) => ({ label: label(id), value, color: color(id) }));
      const rest = sorted.slice(5).reduce((sum, [, v]) => sum + v, 0);
      return rest > 0 ? [...top, { label: 'Diğerleri', value: rest, color: OTHER_COLOR }] : top;
    };

    if (view === 'harcama') {
      const items = spendingItems(ledger.entries, ledger.sources);
      const monthItems = items.filter((i) => i.ay === ay);

      const totals = new Map<number, number>();
      for (const i of monthItems) {
        if (i.yon === 'gider') totals.set(i.category_id, (totals.get(i.category_id) ?? 0) + i.tutar);
      }

      const rows: Row[] = monthItems.map((i) => {
        const e = entryById.get(i.entryId);
        const cv = catVisual(i.category_id);
        const taksit = e && e.taksit_sayisi > 1 && i.tarih === e.tarih ? ` · ${e.taksit_sayisi} taksit` : '';
        return {
          key: `h${i.entryId}-${i.tarih}`,
          tarih: i.tarih,
          title: e?.aciklama ?? cv.name,
          sub: `${srcRow.get(i.source_id)?.ad ?? ''}${taksit}`,
          tutar: i.tutar,
          gelir: i.yon === 'gelir',
          symbol: cv.symbol,
          color: cv.color,
        };
      });
      return {
        summary: summarizeSpending(items, ay),
        rows,
        parts: group(totals, (id) => catRow.get(id)?.ad ?? 'Kalem', (id) => colorById(id)),
      };
    }

    const items = cashFlowItems(ledger.entries, ledger.sources, ledger.statementRows);
    const monthItems = items.filter((i) => i.ay === ay);

    const totals = new Map<number, number>();
    for (const i of monthItems) {
      if (i.kind !== 'gelir') totals.set(i.source_id, (totals.get(i.source_id) ?? 0) + i.tutar);
    }

    const rows: Row[] = monthItems.map((i, n) => {
      const src = srcRow.get(i.source_id);
      const kaynak = src?.ad ?? '';
      const kColor = sourceColor(kaynak, i.source_id);
      if (i.kind === 'kart_odemesi') {
        return {
          key: `k${n}`,
          tarih: i.tarih,
          title: `${kaynak} ekstre ödemesi`,
          sub: `${monthLabel(i.ekstreAy ?? i.ay)} ekstresi`,
          badge: i.tahmini ? 'tahmini' : undefined,
          tutar: i.tutar,
          gelir: false,
          symbol: 'creditcard.fill',
          color: kColor,
        };
      }
      const e = i.entryId === undefined ? undefined : entryById.get(i.entryId);
      if (i.kind === 'taksit_odemesi') {
        return {
          key: `n${n}`,
          tarih: i.tarih,
          title: e?.aciklama ?? kaynak,
          sub: `${kaynak} · taksit`,
          tutar: i.tutar,
          gelir: false,
          symbol: 'calendar',
          color: kColor,
        };
      }
      const cv = catVisual(e?.category_id);
      return {
        key: `n${n}`,
        tarih: i.tarih,
        title: e?.aciklama ?? cv.name,
        sub: kaynak,
        tutar: i.tutar,
        gelir: i.kind === 'gelir',
        symbol: cv.symbol,
        color: cv.color,
      };
    });
    return {
      summary: summarizeCashFlow(items, ay),
      rows,
      parts: group(
        totals,
        (id) => srcRow.get(id)?.ad ?? '',
        (id) => sourceColor(srcRow.get(id)?.ad ?? '', id),
      ),
    };
  }, [ledger, view, ay]);

  // Günlere göre grupla (yeniden eskiye)
  const days = useMemo(() => {
    const byDay = new Map<string, Row[]>();
    for (const r of rows) byDay.set(r.tarih, [...(byDay.get(r.tarih) ?? []), r]);
    return [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);

  const gelir = summary?.gelir ?? 0;
  const gider = summary?.gider ?? 0;
  const net = summary?.net ?? 0;
  const ratio = gelir > 0 ? gider / gelir : gider > 0 ? 1 : 0;
  const ratioColor = ratio > 1 ? theme.negative : ratio > 0.8 ? theme.warning : theme.positive;
  const partsTotal = parts.reduce((s, p) => s + p.value, 0);

  return (
    <Screen title="Ana">
      {alerts && (alerts.aktif.length > 0 || alerts.bayat.length > 0) && (
        <Card flush>
          {alerts.aktif.map((a, i) => (
            <Fragment key={`${a.kod}-${a.sourceId}`}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => router.navigate('/kartlar')} style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' }}>
                <SymbolView
                  name="exclamationmark.triangle.fill"
                  size={22}
                  tintColor={a.seviye === 'kritik' ? theme.negative : theme.warning}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText type="smallBold">{a.mesaj}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {a.detay}
                  </ThemedText>
                </View>
              </Pressable>
            </Fragment>
          ))}
          {alerts.bayat.map((h, i) => (
            <Fragment key={`bayat-${h.sourceId}`}>
              {(i > 0 || alerts.aktif.length > 0) && <Divider />}
              <Pressable onPress={() => router.navigate('/kartlar')} style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' }}>
                <SymbolView name="clock.arrow.circlepath" size={22} tintColor={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
                  {h.mesaj}
                </ThemedText>
              </Pressable>
            </Fragment>
          ))}
        </Card>
      )}
      <Pressable
        onPress={() => router.navigate('/analiz')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: theme.backgroundElement }}>
        <SymbolView name="chart.bar.xaxis" size={22} tintColor={theme.accent} />
        <ThemedText type="smallBold" style={{ flex: 1 }}>
          Analiz: trend, kategoriler, ortalamalar
        </ThemedText>
        <SymbolView name="chevron.right" size={16} tintColor={theme.textSecondary} />
      </Pressable>
      <Segmented<Gorunum>
        options={[
          { value: 'nakit_akisi', label: 'Nakit akışı' },
          { value: 'harcama', label: 'Harcama' },
        ]}
        value={view}
        onChange={setGorunum}
      />
      <MonthPicker ay={ay} onChange={setAy} />

      <Card>
        {summary ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {view === 'nakit_akisi' ? 'Ay sonu net nakit' : 'Net (gelir − harcama)'}
            </ThemedText>
            <ThemedText
              style={[NUMERIC, { fontSize: 38, lineHeight: 46, fontWeight: '800', color: net < 0 ? theme.negative : theme.positive }]}>
              {formatTL(net)}
            </ThemedText>

            <View style={{ marginTop: 10, gap: 8 }}>
              <ProgressBar value={ratio} color={ratioColor} height={10} />
              <ThemedText type="small" themeColor="textSecondary">
                {gelir > 0
                  ? `Gelirin %${Math.round(ratio * 100)}'${view === 'nakit_akisi' ? 'i çıktı' : 'i harcandı'}`
                  : gider > 0
                    ? 'Bu ay gelir girilmedi'
                    : 'Bu ay kayıt yok'}
              </ThemedText>
            </View>

            <View style={{ flexDirection: 'row', marginTop: 14, gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <SymbolView name="arrow.down.circle.fill" size={16} tintColor={theme.positive} />
                  <ThemedText type="small" themeColor="textSecondary">
                    Gelir
                  </ThemedText>
                </View>
                <ThemedText type="smallBold" style={[NUMERIC, { color: theme.positive }]}>
                  {formatTL(gelir)}
                </ThemedText>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <SymbolView name="arrow.up.circle.fill" size={16} tintColor={theme.negative} />
                  <ThemedText type="small" themeColor="textSecondary">
                    Gider
                  </ThemedText>
                </View>
                <ThemedText type="smallBold" style={[NUMERIC, { color: theme.negative }]}>
                  {formatTL(gider)}
                </ThemedText>
              </View>
            </View>
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Yükleniyor...
          </ThemedText>
        )}
      </Card>

      {parts.length > 0 && (
        <Card>
          <ThemedText type="smallBold">
            {view === 'harcama' ? 'Kategori dağılımı' : 'Kimden çıkıyor'}
          </ThemedText>
          <View style={{ marginVertical: 8 }}>
            <StackedBar segments={parts.map((p) => ({ value: p.value, color: p.color }))} />
          </View>
          {parts.map((p) => (
            <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
              <ThemedText type="small" style={{ flex: 1 }} numberOfLines={1}>
                {p.label}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={NUMERIC}>
                %{Math.round((p.value * 100) / partsTotal)}
              </ThemedText>
              <ThemedText type="smallBold" style={[NUMERIC, { minWidth: 96, textAlign: 'right' }]}>
                {formatTL(p.value)}
              </ThemedText>
            </View>
          ))}
        </Card>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        {view === 'nakit_akisi'
          ? 'Nakit akışı: paranın çıktığı ay. Kart harcamaları ekstrenin son ödeme tarihinde görünür.'
          : 'Harcama: harcamayı yaptığın ay. Kart ekstre ödemeleri sayılmaz.'}
      </ThemedText>

      {days.length === 0 && ledger ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bu ay için kayıt yok.
        </ThemedText>
      ) : (
        days.map(([tarih, list]) => (
          <Fragment key={tarih}>
            <SectionHeader title={dayLabel(tarih)} right={formatDate(tarih)} />
            <Card flush>
              {list.map((r, i) => (
                <Fragment key={r.key}>
                  {i > 0 && <Divider />}
                  <EntryRow
                    symbol={r.symbol}
                    color={r.color}
                    title={r.title}
                    sub={r.sub}
                    badge={r.badge}
                    amount={formatTL(r.tutar)}
                    income={r.gelir}
                  />
                </Fragment>
              ))}
            </Card>
          </Fragment>
        ))
      )}
    </Screen>
  );
}
