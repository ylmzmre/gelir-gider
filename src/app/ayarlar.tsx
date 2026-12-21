import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';

import { CategoryManager } from '@/components/manage-categories';
import { RecurringManager } from '@/components/manage-recurring';
import { SourceManager } from '@/components/manage-sources';
import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Segmented } from '@/components/ui';
import {
  backupToJson,
  entriesCsv,
  exportBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
} from '@/db/backup';
import { todayISO } from '@/domain/dates';
import { getTema, setTema, type Tema } from '@/db/theme';
import { pickBackupText, shareCsv, shareJsonBackup } from '@/lib/backup-io';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [kalemSayisi, setKalemSayisi] = useState<number | null>(null);
  const [tema, setTemaState] = useState<Tema>('sistem');
  const [view, setView] = useState<'ana' | 'kategoriler' | 'kaynaklar' | 'tekrarlayan'>('ana');

  const refreshCount = useCallback(async () => {
    const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM entry');
    setKalemSayisi(row?.n ?? 0);
  }, [db]);
  useFocusEffect(
    useCallback(() => {
      refreshCount();
      getTema(db).then(setTemaState);
    }, [refreshCount, db]),
  );

  async function run(task: () => Promise<string | null>) {
    setBusy(true);
    setMessage(null);
    try {
      const ok = await task();
      if (ok) setMessage({ text: ok, error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'İşlem başarısız oldu.', error: true });
    } finally {
      setBusy(false);
    }
  }

  const exportJson = () =>
    run(async () => {
      const json = backupToJson(await exportBackup(db));
      await shareJsonBackup(todayISO(), json);
      return null; // paylaşım ekranı kapanınca ek mesaj gerekmez
    });

  const exportCsv = () =>
    run(async () => {
      await shareCsv(todayISO(), await entriesCsv(db));
      return null;
    });

  const restore = () =>
    run(async () => {
      const text = await pickBackupText();
      if (text === null) return null;
      const backup = parseBackup(text);
      const s = summarizeBackup(backup);
      const onay = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Yedekten geri yüklensin mi?',
          `Yedek tarihi: ${formatDate(s.olusturma.slice(0, 10))}\n${s.kalem} kalem, ${s.kaynak} kaynak, ${s.kategori} kategori.\n\nŞu an telefondaki tüm veri silinip bu yedekle değiştirilecek.`,
          [
            { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Geri yükle', style: 'destructive', onPress: () => resolve(true) },
          ],
          { cancelable: true, onDismiss: () => resolve(false) },
        );
      });
      if (!onay) return null;
      await restoreBackup(db, backup);
      await refreshCount();
      return `Geri yüklendi: ${s.kalem} kalem.`;
    });

  if (view === 'kategoriler') return <CategoryManager onBack={() => setView('ana')} />;
  if (view === 'tekrarlayan') return <RecurringManager onBack={() => setView('ana')} />;
  if (view === 'kaynaklar') return <SourceManager onBack={() => setView('ana')} />;

  return (
    <Screen title="Ayarlar">
      <Card>
        <ThemedText type="smallBold">Görünüm</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Sistem, telefonun açık/koyu ayarını izler.
        </ThemedText>
        <View style={{ marginTop: 8 }}>
          <Segmented<Tema>
            options={[
              { value: 'sistem', label: 'Sistem' },
              { value: 'acik', label: 'Açık' },
              { value: 'koyu', label: 'Koyu' },
            ]}
            value={tema}
            onChange={(t) => {
              setTemaState(t);
              setTema(db, t).catch(() => {});
            }}
          />
        </View>
      </Card>

      <Card>
        <ThemedText type="smallBold">Düzenle</ThemedText>
        <View style={{ gap: 10, marginTop: 8 }}>
          <Button title="Tekrarlayan kalemler (kira, fatura, abonelik)" variant="secondary" onPress={() => setView('tekrarlayan')} />
          <Button title="Kategoriler" variant="secondary" onPress={() => setView('kategoriler')} />
          <Button title="Kaynaklar (kartlar, taksit planları, nakit)" variant="secondary" onPress={() => setView('kaynaklar')} />
        </View>
      </Card>

      <Card>
        <ThemedText type="smallBold">Yedek</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Verilerin yalnızca bu telefonda duruyor. Düzenli yedek al: açılan ekranda "Dosyalara Kaydet" ile
          iCloud Drive'a ya da bilgisayarına gönderebilirsin.
          {kalemSayisi !== null ? ` Şu an ${kalemSayisi} kalem kayıtlı.` : ''}
        </ThemedText>
        <View style={{ gap: 10, marginTop: 8 }}>
          <Button title="Yedek al (JSON)" onPress={exportJson} disabled={busy} />
          <Button title="Kalemleri CSV olarak ver (Excel)" variant="secondary" onPress={exportCsv} disabled={busy} />
          <Button title="Yedekten geri yükle" variant="danger" onPress={restore} disabled={busy} />
        </View>
        {message && (
          <ThemedText
            type="smallBold"
            style={{ color: message.error ? theme.negative : theme.positive, marginTop: 8 }}>
            {message.text}
          </ThemedText>
        )}
      </Card>

      <Card>
        <ThemedText type="smallBold">Yakında</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Bildirim saati ve hatırlatmalar.
        </ThemedText>
      </Card>
    </Screen>
  );
}
