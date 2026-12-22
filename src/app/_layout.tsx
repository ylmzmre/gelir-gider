import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { Suspense } from 'react';
import { ActivityIndicator, useColorScheme, View } from 'react-native';

import { migrateDb } from '@/db/migrate';
import { syncRecurring } from '@/db/recurring';
import { applyTema, getTema } from '@/db/theme';
import { setupNotificationHandler } from '@/lib/notifications';

setupNotificationHandler();
import { todayISO } from '@/domain/dates';

// Açılışta: şemayı güncelle, sonra tekrarlayan kalemlerin eksik aylarını üret.
async function initDb(db: SQLiteDatabase) {
  await migrateDb(db);
  await syncRecurring(db, todayISO());
  applyTema(await getTema(db));
}

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator />
    </View>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Suspense fallback={<Loading />}>
        <SQLiteProvider databaseName="gelir-gider.db" onInit={initDb} useSuspense>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="analiz" />
          </Stack>
        </SQLiteProvider>
      </Suspense>
    </ThemeProvider>
  );
}
