import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { getCounts, type Counts } from '@/db/queries';

export default function HomeScreen() {
  const db = useSQLiteContext();
  const [counts, setCounts] = useState<Counts | null>(null);

  useFocusEffect(
    useCallback(() => {
      getCounts(db).then(setCounts);
    }, [db]),
  );

  return (
    <Screen title="Ana">
      <Card>
        <ThemedText type="smallBold">Faz 0: iskelet hazır</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Veritabanı açıldı ve başlangıç verisi yüklendi. Ay özeti, Nakit akışı / Harcama anahtarı
          ve uyarılar Faz 1 ve Faz 2'de gelecek.
        </ThemedText>
      </Card>

      <Card>
        <ThemedText type="smallBold">Veritabanı durumu</ThemedText>
        {counts ? (
          <>
            <ThemedText type="small">Şema sürümü: {counts.version}</ThemedText>
            <ThemedText type="small">Kaynak: {counts.sources}</ThemedText>
            <ThemedText type="small">Kategori: {counts.categories}</ThemedText>
            <ThemedText type="small">Kalem: {counts.entries}</ThemedText>
            <ThemedText type="small">Ekstre kaydı: {counts.statements}</ThemedText>
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Yükleniyor...
          </ThemedText>
        )}
      </Card>
    </Screen>
  );
}
