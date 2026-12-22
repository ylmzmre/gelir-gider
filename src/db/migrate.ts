import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION, SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4 } from './schema';
import { seedInitialData } from './seed';

type Migration = {
  version: number;
  up: (db: SQLiteDatabase) => Promise<void>;
};

// Yeni bir şema değişikliği için buraya yeni bir sürüm ekle (mevcutları değiştirme).
const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: async (db) => {
      for (const statement of SCHEMA_V1) {
        await db.execAsync(statement);
      }
      await seedInitialData(db);
    },
  },
  {
    version: 2,
    up: async (db) => {
      for (const statement of SCHEMA_V2) {
        await db.execAsync(statement);
      }
    },
  },
  {
    version: 3,
    up: async (db) => {
      for (const statement of SCHEMA_V3) {
        await db.execAsync(statement);
      }
    },
  },
  {
    version: 4,
    up: async (db) => {
      for (const statement of SCHEMA_V4) {
        await db.execAsync(statement);
      }
    },
  },
];

/** SQLiteProvider'ın onInit'ine verilir. PRAGMA user_version ile sürümü takip eder. */
export async function migrateDb(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.execAsync('PRAGMA foreign_keys = ON');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= DATABASE_VERSION) return;

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    // Her migration tek bir işlemde çalışır: yarıda kalırsa hiçbiri uygulanmaz.
    await db.withTransactionAsync(async () => {
      await migration.up(db);
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
