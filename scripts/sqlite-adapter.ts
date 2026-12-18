/// <reference types="node" />
// expo-sqlite'ın kullandığımız küçük alt kümesinin node:sqlite karşılığı.
// Yalnızca bilgisayarda test için kullanılır, uygulamaya girmez.
import { DatabaseSync } from 'node:sqlite';

import type { SQLiteDatabase } from 'expo-sqlite';

type Params = (string | number | null)[];

export function openTestDb(): { db: SQLiteDatabase; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  const db = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: Params = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getFirstAsync(sql: string, params: Params = []) {
      return raw.prepare(sql).get(...params) ?? null;
    },
    async getAllAsync(sql: string, params: Params = []) {
      return raw.prepare(sql).all(...params);
    },
    async withTransactionAsync(task: () => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as SQLiteDatabase;
  return { db, raw };
}
