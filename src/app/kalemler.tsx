import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { listEntries, type EntryRow } from '@/db/queries';
import { formatTL } from '@/lib/money';

export default function EntriesScreen() {
  const db = useSQLiteContext();
  const [entries, setEntries] = useState<EntryRow[]>([]);

  useFocusEffect(
    useCallback(() => {
      listEntries(db).then(setEntries);
    }, [db]),
  );

  return (
    <Screen title="Kalemler">
      {entries.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Henüz kalem yok.
        </ThemedText>
      ) : (
        entries.map((e) => (
          <Card key={e.id}>
            <ThemedText type="smallBold">{e.aciklama ?? e.kategori}</ThemedText>
            <ThemedText type="small">
              {formatTL(e.tutar)}
              {e.taksit_sayisi > 1 ? ` · ${e.taksit_sayisi} taksit` : ''}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {e.tarih} · {e.kaynak} · {e.kategori}
            </ThemedText>
          </Card>
        ))
      )}
    </Screen>
  );
}
