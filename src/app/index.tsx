import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { DANGER, MonthPicker, Segmented } from '@/components/ui';
import { loadLedger, type Ledger } from '@/db/repo';
import { todayISO, ymOf } from '@/domain/dates';
import {
  cashFlowItems,
  spendingItems,
  summarizeCashFlow,
  summarizeSpending,
} from '@/domain/views';
import { formatDate, monthLabel } from '@/lib/format';
import { formatTL } from '@/lib/money';

type Gorunum = 'nakit_akisi' | 'harcama';

type Row = {
  key: string;
  tarih: string;
  title: string;
  sub: string;
  tutar: number;
  gelir: boolean;
};

const GREEN = '#2e9d5b';

export default function HomeScreen() {
  const db = useSQLiteContext();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const [gorunum, setGorunum] = useState<Gorunum | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadLedger(db).then(setLedger);
      // Varsayılan görünüm ayarlardan bir kez okunur.
      db.getFirstAsync<{ varsayilan_gorunum: Gorunum }>(
        'SELECT varsayilan_gorunum FROM settings WHERE id = 1',
      ).then((s) => setGorunum((cur) => cur ?? s?.varsayilan_gorunum ?? 'nakit_akisi'));
    }, [db]),
  );

  const view = gorunum ?? 'nakit_akisi';

  const { summary, rows } = useMemo(() => {
    if (!ledger) return { summary: null, rows: [] as Row[] };

    const srcName = new Map(ledger.sourceRows.map((s) => [s.id, s.ad]));
    const catName = new Map(ledger.categories.map((c) => [c.id, c.ad]));
    const entryById = new Map(ledger.entries.map((e) => [e.id, e]));
    const titleOf = (entryId: number | undefined, fallback: string) => {
      const e = entryId === undefined ? undefined : entryById.get(entryId);
      return e?.aciklama ?? (e ? catName.get(e.category_id) : undefined) ?? fallback;
    };

    if (view === 'harcama') {
      const items = spendingItems(ledger.entries, ledger.sources);
      const rows: Row[] = items
        .filter((i) => i.ay === ay)
        .map((i) => {
          const e = entryById.get(i.entryId);
          const taksit = e && e.taksit_sayisi > 1 && i.tarih === e.tarih ? ` · ${e.taksit_sayisi} taksit` : '';
          return {
            key: `h${i.entryId}-${i.tarih}`,
            tarih: i.tarih,
            title: titleOf(i.entryId, 'Kalem'),
            sub: `${srcName.get(i.source_id)}${taksit}`,
            tutar: i.tutar,
            gelir: i.yon === 'gelir',
          };
        });
      return { summary: summarizeSpending(items, ay), rows };
    }

    const items = cashFlowItems(ledger.entries, ledger.sources, ledger.statementRows);
    const rows: Row[] = items
      .filter((i) => i.ay === ay)
      .map((i, n) => {
        const kaynak = srcName.get(i.source_id) ?? '';
        if (i.kind === 'kart_odemesi') {
          return {
            key: `k${n}`,
            tarih: i.tarih,
            title: `${kaynak} ekstre ödemesi`,
            sub: `${monthLabel(i.ekstreAy ?? i.ay)} ekstresi${i.tahmini ? ' · tahmini tarih' : ''}`,
            tutar: i.tutar,
            gelir: false,
          };
        }
        return {
          key: `n${n}`,
          tarih: i.tarih,
          title: titleOf(i.entryId, kaynak),
          sub: i.kind === 'taksit_odemesi' ? `${kaynak} · taksit` : kaynak,
          tutar: i.tutar,
          gelir: i.kind === 'gelir',
        };
      });
    return { summary: summarizeCashFlow(items, ay), rows };
  }, [ledger, view, ay]);

  return (
    <Screen title="Ana">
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
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText type="small">Gelir</ThemedText>
              <ThemedText type="smallBold" style={{ color: GREEN }}>
                {formatTL(summary.gelir)}
              </ThemedText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText type="small">Gider</ThemedText>
              <ThemedText type="smallBold">{formatTL(summary.gider)}</ThemedText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText type="smallBold">Net</ThemedText>
              <ThemedText type="smallBold" style={{ color: summary.net < 0 ? DANGER : GREEN }}>
                {formatTL(summary.net)}
              </ThemedText>
            </View>
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Yükleniyor...
          </ThemedText>
        )}
        <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 8 }}>
          {view === 'nakit_akisi'
            ? 'Paranın çıktığı ay. Kart harcamaları ekstrenin son ödeme tarihinde görünür.'
            : 'Harcamayı yaptığın ay. Kart ekstre ödemeleri sayılmaz.'}
        </ThemedText>
      </Card>

      {rows.length === 0 && ledger ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bu ay için kayıt yok.
        </ThemedText>
      ) : (
        rows.map((r) => (
          <Card key={r.key}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <ThemedText type="smallBold" style={{ flexShrink: 1 }}>
                {r.title}
              </ThemedText>
              <ThemedText type="smallBold" style={r.gelir ? { color: GREEN } : undefined}>
                {r.gelir ? '+' : ''}
                {formatTL(r.tutar)}
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {formatDate(r.tarih)} · {r.sub}
            </ThemedText>
          </Card>
        ))
      )}
    </Screen>
  );
}
