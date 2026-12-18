import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { MonthPicker } from '@/components/ui';
import { loadLedger, type Ledger } from '@/db/repo';
import { todayISO, ymOf } from '@/domain/dates';
import { formatDate } from '@/lib/format';
import { formatTL } from '@/lib/money';

export default function EntriesScreen() {
  const db = useSQLiteContext();
  const [ay, setAy] = useState(ymOf(todayISO()));
  const [ledger, setLedger] = useState<Ledger | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadLedger(db).then(setLedger);
    }, [db]),
  );

  const names = useMemo(() => {
    const sources = new Map(ledger?.sourceRows.map((s) => [s.id, s.ad]));
    const categories = new Map(ledger?.categories.map((c) => [c.id, c.ad]));
    return { sources, categories };
  }, [ledger]);

  const entries = useMemo(
    () => (ledger?.entries ?? []).filter((e) => ymOf(e.tarih) === ay),
    [ledger, ay],
  );

  return (
    <Screen title="Kalemler">
      <MonthPicker ay={ay} onChange={setAy} />

      {entries.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bu ay için kalem yok.
        </ThemedText>
      ) : (
        entries.map((e) => (
          <Pressable
            key={e.id}
            onPress={() => router.navigate({ pathname: '/ekle', params: { id: String(e.id) } })}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <ThemedText type="smallBold" style={{ flexShrink: 1 }}>
                  {e.aciklama ?? names.categories.get(e.category_id)}
                </ThemedText>
                <ThemedText type="smallBold">
                  {e.yon === 'gelir' ? '+' : ''}
                  {formatTL(e.tutar)}
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDate(e.tarih)} · {names.sources.get(e.source_id)} ·{' '}
                {names.categories.get(e.category_id)}
                {e.taksit_sayisi > 1 ? ` · ${e.taksit_sayisi} taksit` : ''}
              </ThemedText>
            </Card>
          </Pressable>
        ))
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Düzenlemek ya da silmek için kaleme dokun.
      </ThemedText>
    </Screen>
  );
}
