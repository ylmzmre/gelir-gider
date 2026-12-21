import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useCallback, useMemo, useState } from 'react';

import { EntryRow } from '@/components/rows';
import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { MonthPicker, SectionHeader } from '@/components/ui';
import { syncRecurring } from '@/db/recurring';
import { loadLedger, type Ledger } from '@/db/repo';
import { todayISO, ymOf } from '@/domain/dates';
import { dayLabel, formatDate } from '@/lib/format';
import { formatTL } from '@/lib/money';
import { categoryIcon, colorById } from '@/lib/palette';

export default function EntriesScreen() {
  const db = useSQLiteContext();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const [ledger, setLedger] = useState<Ledger | null>(null);

  useFocusEffect(
    useCallback(() => {
      syncRecurring(db, todayISO())
        .then(() => loadLedger(db))
        .then(setLedger);
    }, [db]),
  );

  const names = useMemo(() => {
    const sources = new Map(ledger?.sourceRows.map((s) => [s.id, s.ad]));
    const categories = new Map(ledger?.categories.map((c) => [c.id, c.ad]));
    return { sources, categories };
  }, [ledger]);

  // Günlere göre grupla (yeniden eskiye). Ledger zaten tarihe göre azalan sıralı gelir.
  const days = useMemo(() => {
    const byDay = new Map<string, NonNullable<typeof ledger>['entries']>();
    for (const e of ledger?.entries ?? []) {
      if (ymOf(e.tarih) !== ay) continue;
      byDay.set(e.tarih, [...(byDay.get(e.tarih) ?? []), e]);
    }
    return [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [ledger, ay]);

  return (
    <Screen title="Kalemler">
      <MonthPicker ay={ay} onChange={setAy} />

      {days.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bu ay için kalem yok.
        </ThemedText>
      ) : (
        days.map(([tarih, list]) => (
          <Fragment key={tarih}>
            <SectionHeader title={dayLabel(tarih)} right={formatDate(tarih)} />
            <Card flush>
              {list.map((e, i) => {
                const kategori = names.categories.get(e.category_id) ?? '';
                return (
                  <Fragment key={e.id}>
                    {i > 0 && <Divider />}
                    <EntryRow
                      symbol={categoryIcon(kategori)}
                      color={colorById(e.category_id)}
                      title={e.aciklama ?? kategori}
                      sub={`${names.sources.get(e.source_id) ?? ''} · ${kategori}`}
                      badge={e.taksit_sayisi > 1 ? `${e.taksit_sayisi} taksit` : undefined}
                      amount={formatTL(e.tutar)}
                      income={e.yon === 'gelir'}
                      onPress={() => router.navigate({ pathname: '/ekle', params: { id: String(e.id) } })}
                    />
                  </Fragment>
                );
              })}
            </Card>
          </Fragment>
        ))
      )}
      {days.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Düzenlemek ya da silmek için kaleme dokun.
        </ThemedText>
      )}
    </Screen>
  );
}
