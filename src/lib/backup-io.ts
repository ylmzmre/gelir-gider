// Dosya yazma, paylaşma ve dosya seçme işleri (cihazda çalışır; bilgisayarda test edilmez).
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

async function shareText(name: string, content: string, mimeType: string, UTI: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Bu cihazda paylaşma kullanılamıyor.');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, UTI });
}

/** Paylaşım ekranını açar: "Dosyalara Kaydet", iCloud Drive, AirDrop, e-posta vb. */
export function shareJsonBackup(date: string, json: string) {
  return shareText(`gelir-gider-yedek-${date}.json`, json, 'application/json', 'public.json');
}

export function shareCsv(date: string, csv: string) {
  return shareText(`gelir-gider-kalemler-${date}.csv`, csv, 'text/csv', 'public.comma-separated-values-text');
}

/** Kullanıcıya dosya seçtirir ve metnini döndürür. Vazgeçilirse null. */
export async function pickBackupText(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  return await new File(result.assets[0].uri).text();
}
