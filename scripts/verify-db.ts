/// <reference types="node" />
// Şemayı ve başlangıç verisini bilgisayarda gerçek bir SQLite'ta çalıştırıp doğrular.
// Telefon gerekmez. Çalıştırma: npm run verify-db
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDb } from '../src/db/migrate';
import { formatTL, tl } from '../src/lib/money';

type Params = (string | number | null)[];

const raw = new DatabaseSync(':memory:');

// expo-sqlite'ın kullandığımız küçük alt kümesinin node:sqlite karşılığı.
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

function one<T>(sql: string, params: Params = []): T {
  return raw.prepare(sql).get(...params) as T;
}

async function main() {
  // 1) Para yardımcıları
  assert.equal(tl(53000), 5300000);
  assert.equal(tl(0.1 + 0.2), 30);
  assert.equal(formatTL(5300000), '53.000 TL');
  assert.equal(formatTL(123450), '1.234,50 TL');
  assert.equal(formatTL(-500), '-5 TL');
  assert.equal(formatTL(null), '-');

  // 2) Migration
  await migrateDb(db);
  assert.equal(one<{ user_version: number }>('PRAGMA user_version').user_version, 1);

  const count = (t: string) => one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).n;
  assert.equal(count('source'), 6);
  assert.equal(count('category'), 23); // 18 gider + 5 gelir
  assert.equal(count('statement'), 6); // 3 kart x 2 ay
  assert.equal(count('entry'), 1);
  assert.equal(count('settings'), 1);

  // 3) Tekrar çalıştırmak hiçbir şeyi değiştirmemeli
  await migrateDb(db);
  assert.equal(count('source'), 6);
  assert.equal(count('entry'), 1);

  // 4) Başlangıç değerleri
  const vakif = one<Record<string, number | string | null>>(`SELECT * FROM source WHERE ad = 'Vakıfbank'`);
  assert.equal(vakif.gercek_limit, 5300000);
  assert.equal(vakif.kisisel_aylik_limit, 5300000);
  assert.equal(vakif.varsayilan_kesim, 24);
  assert.equal(vakif.odeme_gecikme_gun, 10);

  const enpara = one<Record<string, number | string | null>>(`SELECT * FROM source WHERE ad = 'Enpara'`);
  assert.equal(enpara.kesim_ayin_son_gunu, 1);
  assert.equal(enpara.gercek_limit, 500000);
  assert.equal(count('statement WHERE source_id = ' + enpara.id), 0);

  const axess = one<Record<string, number | string | null>>(`SELECT * FROM source WHERE ad = 'Axess'`);
  assert.equal(axess.gercek_limit, 200000);

  const dec = one<{ kesim_tarihi: string; son_odeme_tarihi: string }>(
    `SELECT kesim_tarihi, son_odeme_tarihi FROM statement WHERE source_id = ? AND ay = '2026-12'`,
    [Number(vakif.id)],
  );
  assert.deepEqual({ ...dec }, { kesim_tarihi: '2026-12-25', son_odeme_tarihi: '2027-01-05' });

  const okul = one<Record<string, number | string | null>>(
    `SELECT e.*, s.ad AS kaynak, c.ad AS kategori FROM entry e
     JOIN source s ON s.id = e.source_id JOIN category c ON c.id = e.category_id`,
  );
  assert.equal(okul.tutar, 22000000);
  assert.equal(okul.taksit_sayisi, 10);
  assert.equal(okul.ilk_vade_tarihi, '2026-09-05');
  assert.equal(okul.kaynak, 'Okul taksidi');
  assert.equal(okul.kategori, 'Eğitim');

  // 5) Kısıtlar: yanlış veri veritabanına girememeli
  raw.exec('PRAGMA foreign_keys = ON');
  assert.throws(() =>
    raw.exec(`INSERT INTO entry (tarih, tutar, yon, category_id, source_id) VALUES ('2026-12-18', 1000, 'gider', 9999, 1)`),
  );
  assert.throws(() =>
    raw.exec(`INSERT INTO entry (tarih, tutar, yon, category_id, source_id) VALUES ('2026-12-18', 0, 'gider', 1, 1)`),
  );
  assert.throws(() =>
    raw.exec(`INSERT INTO statement (source_id, ay, kesim_tarihi, son_odeme_tarihi) VALUES (${Number(vakif.id)}, '2026-12', 'x', 'y')`),
  ); // aynı kart ve ay ikinci kez girilemez

  console.log('Tüm kontroller geçti: şema, başlangıç verisi, migration ve kısıtlar.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
