import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useCallback, useMemo, useState } from 'react';

import { EntryRow } from '@/components/rows';
import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, MonthPicker, SectionHeader, Segmented } from '@/components/ui';
import { syncRecurring } from '@/db/recurring';
import { loadLedger, type Ledger } from '@/db/repo';
import { todayISO, ymOf } from '@/domain/dates';
import {
  activeFilterCount,
  EMPTY_FILTER,
  filterEntries,
  toggleId,
  totals,
  type EntryFilter,
} from '@/domain/filter';
import { dayLabel, formatDate } from '@/lib/format';
import { formatTL } from '@/lib/money';
import { categoryIcon, colorById, sourceColor, sourceIcon } from '@/lib/palette';
import { useTheme } from '@/hooks/use-theme';

export default function EntriesScreen() {
  const db = useSQLiteContext();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const theme = useTheme();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [filter, setFilter] = useState<EntryFilter>(EMPTY_FILTER);
  const [showFilter, setShowFilter] = useState(false);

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

  // Ay ve süzgeç uygulanır; günlere göre gruplanır (yeniden eskiye).
  const monthEntries = useMemo(() => (ledger?.entries ?? []).filter((e) => ymOf(e.tarih) === ay), [ledger, ay]);
  const shown = useMemo(
    () => filterEntries(monthEntries, filter, { source: names.sources, category: names.categories }),
    [monthEntries, filter, names],
  );
  const sum = useMemo(() => totals(shown), [shown]);
  const days = useMemo(() => {
    const byDay = new Map<string, typeof shown>();
    for (const e of shown) byDay.set(e.tarih, [...(byDay.get(e.tarih) ?? []), e]);
    return [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [shown]);

  const nFilters = activeFilterCount(filter);
  const sourceChoices = (ledger?.sourceRows ?? []).filter((s) => s.aktif === 1 || monthEntries.some((e) => e.source_id === s.id));
  const categoryChoices = (ledger?.categories ?? []).filter((c) => filter.yon === 'hepsi' || c.yon === filter.yon);

  return (
    <Screen title="Kalemler">
      <MonthPicker ay={ay} onChange={setAy} />

      <Button
        title={showFilter ? 'Süzgeci gizle' : nFilters > 0 ? `Süzgeç (${nFilters} etkin)` : 'Süzgeç'}
        variant="secondary"
        onPress={() => setShowFilter((v) => !v)}
      />

      {showFilter && (
        <Card>
          <Segmented<EntryFilter['yon']>
            options={[
              { value: 'hepsi', label: 'Hepsi' },
              { value: 'gider', label: 'Gider', color: theme.negative },
              { value: 'gelir', label: 'Gelir', color: theme.positive },
            ]}
            value={filter.yon}
            onChange={(yon) => setFilter({ ...filter, yon, categoryIds: [] })}
          />
          <Field
            label="Ara (açıklama, kategori, kaynak)"
            value={filter.metin}
            onChangeText={(metin) => setFilter({ ...filter, metin })}
            autoCorrect={false}
            placeholder="Örneğin: market"
          />
          <ThemedText type="smallBold" themeColor="textSecondary">
            Kaynak
          </ThemedText>
          <ChipRow>
            {sourceChoices.map((s) => (
              <Chip
                key={s.id}
                label={s.ad}
                symbol={sourceIcon(s.tur)}
                color={sourceColor(s.ad, s.id)}
                selected={filter.sourceIds.includes(s.id)}
                onPress={() => setFilter({ ...filter, sourceIds: toggleId(filter.sourceIds, s.id) })}
              />
            ))}
          </ChipRow>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Kategori
          </ThemedText>
          <ChipRow>
            {categoryChoices.map((c) => (
              <Chip
                key={c.id}
                label={c.ad}
                symbol={categoryIcon(c.ad)}
                color={colorById(c.id)}
                selected={filter.categoryIds.includes(c.id)}
                onPress={() => setFilter({ ...filter, categoryIds: toggleId(filter.categoryIds, c.id) })}
              />
            ))}
          </ChipRow>
          {nFilters > 0 && <Button title="Süzgeci temizle" variant="secondary" onPress={() => setFilter(EMPTY_FILTER)} />}
        </Card>
      )}

      {nFilters > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          {shown.length} kalem
          {sum.gider > 0 ? ` · Gider ${formatTL(sum.gider)}` : ''}
          {sum.gelir > 0 ? ` · Gelir ${formatTL(sum.gelir)}` : ''}
        </ThemedText>
      )}

      {days.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {nFilters > 0 ? 'Süzgece uyan kalem yok.' : 'Bu ay için kalem yok.'}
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
