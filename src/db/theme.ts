import type { SQLiteDatabase } from 'expo-sqlite';
import { Appearance } from 'react-native';

export type Tema = 'sistem' | 'acik' | 'koyu';

export async function getTema(db: SQLiteDatabase): Promise<Tema> {
  const row = await db.getFirstAsync<{ tema: Tema }>('SELECT tema FROM settings WHERE id = 1');
  return row?.tema ?? 'sistem';
}

/** Tercihi uygulamaya uygular: 'sistem' telefonun ayarını izler. */
export function applyTema(tema: Tema): void {
  Appearance.setColorScheme(tema === 'sistem' ? 'unspecified' : tema === 'koyu' ? 'dark' : 'light');
}

export async function setTema(db: SQLiteDatabase, tema: Tema): Promise<void> {
  if (tema !== 'sistem' && tema !== 'acik' && tema !== 'koyu') throw new Error('Geçersiz görünüm seçeneği.');
  await db.runAsync('UPDATE settings SET tema = ? WHERE id = 1', [tema]);
  applyTema(tema);
}
