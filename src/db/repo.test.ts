/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

import type { SQLiteDatabase } from 'expo-sqlite';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { cashFlowItems, spendingItems, summarizeCashFlow, summarizeSpending } from '../domain/views';
import { tl } from '../lib/money';
import { migrateDb } from './migrate';
import {
  deleteEntry,
  getEntry,
  insertEntry,
  listFormOptions,
  loadLedger,
  updateEntry,
  type EntryInput,
} from './repo';

let db: SQLiteDatabase;
const ids: Record<string, number> = {};

async function idOf(table: 'source' | 'category', ad: string, yon?: string): Promise<number> {
  const row = await db.getFirstAsync<{ id: number }>(
    yon ? `SELECT id FROM ${table} WHERE ad = ? AND yon = ?` : `SELECT id FROM ${table} WHERE ad = ?`,
    yon ? [ad, yon] : [ad],
  );
  assert.ok(row, `${ad} bulunamadı`);
  return row.id;
}

function input(p: Partial<EntryInput>): EntryInput {
  return {
    tarih: '2026-12-10',
    tutar: tl(1000),
    yon: 'gider',
    category_id: ids.market,
    source_id: ids.vakif,
    aciklama: null,
    taksit_sayisi: 1,
    ilk_vade_tarihi: null,
    ...p,
  };
}

describe('kalem ekleme, güncelleme, silme', () => {
  before(async () => {
    const t = openTestDb();
    db = t.db;
    await migrateDb(db);
    ids.vakif = await idOf('source', 'Vakıfbank');
    ids.enpara = await idOf('source', 'Enpara');
    ids.nakit = await idOf('source', 'Nakit');
    ids.okul = await idOf('source', 'Okul taksidi');
    ids.market = await idOf('category', 'Market', 'gider');
    ids.maas = await idOf('category', 'Maaş', 'gelir');
  });

  it('kalem eklenir ve okunur', async () => {
    const id = await insertEntry(db, input({ aciklama: 'Haftalık market' }));
    const e = await getEntry(db, id);
    assert.equal(e?.tutar, tl(1000));
    assert.equal(e?.aciklama, 'Haftalık market');
    assert.equal(e?.source_id, ids.vakif);
  });

  it('güncellenir ve silinir', async () => {
    const id = await insertEntry(db, input({ tutar: tl(50) }));
    await updateEntry(db, id, input({ tutar: tl(75), aciklama: 'düzeltildi' }));
    assert.equal((await getEntry(db, id))?.tutar, tl(75));
    await deleteEntry(db, id);
    assert.equal(await getEntry(db, id), null);
    await assert.rejects(() => updateEntry(db, id, input({})), /bulunamadı/);
  });

  it('geçersiz kalemler Türkçe hatayla reddedilir', async () => {
    await assert.rejects(() => insertEntry(db, input({ tarih: '2026-02-30' })), /Tarih/);
    await assert.rejects(() => insertEntry(db, input({ tutar: 0 })), /Tutar/);
    await assert.rejects(() => insertEntry(db, input({ taksit_sayisi: 0 })), /Taksit/);
    await assert.rejects(() => insertEntry(db, input({ source_id: 999 })), /Kaynak/);
    await assert.rejects(() => insertEntry(db, input({ category_id: 999 })), /Kategori/);
    await assert.rejects(() => insertEntry(db, input({ category_id: ids.maas })), /yönüyle/);
    await assert.rejects(
      () => insertEntry(db, input({ source_id: ids.nakit, taksit_sayisi: 3 })),
      /Taksit yalnızca/,
    );
  });

  it('form seçenekleri: son kullanılan kaynak başta', async () => {
    await insertEntry(db, input({ source_id: ids.enpara, tutar: tl(10) }));
    const opts = await listFormOptions(db);
    assert.equal(opts.sources[0].id, ids.enpara);
    assert.equal(opts.categories.length, 23);
  });
});

describe('defter → hesaplar (uçtan uca)', () => {
  it('gerçek kalemlerden iki görünüm üretilir', async () => {
    const t = openTestDb();
    db = t.db;
    await migrateDb(db);
    const vakif = await idOf('source', 'Vakıfbank');
    const market = await idOf('category', 'Market', 'gider');
    const maas = await idOf('category', 'Maaş', 'gelir');
    const nakit = await idOf('source', 'Nakit');

    await insertEntry(db, { tarih: '2026-12-01', tutar: tl(50000), yon: 'gelir', category_id: maas, source_id: nakit, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    await insertEntry(db, { tarih: '2026-11-20', tutar: tl(3000), yon: 'gider', category_id: market, source_id: vakif, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    await insertEntry(db, { tarih: '2026-12-02', tutar: tl(400), yon: 'gider', category_id: market, source_id: nakit, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });

    const ledger = await loadLedger(db);
    assert.equal(ledger.entries.length, 4); // 3 yeni + tohum okul taksidi

    const harcama = summarizeSpending(spendingItems(ledger.entries, ledger.sources), '2026-12');
    // Aralık: gelir 50.000; gider = nakit 400 + okul taksidi 22.000
    assert.deepEqual(harcama, { gelir: tl(50000), gider: tl(22400), net: tl(27600) });

    const nakitAkisi = summarizeCashFlow(
      cashFlowItems(ledger.entries, ledger.sources, ledger.statementRows),
      '2026-12',
    );
    // Aralık: gelir 50.000; çıkan = nakit 400 + okul 22.000 + Vakıfbank Kasım ekstresi 3.000 (3 Aralık)
    assert.deepEqual(nakitAkisi, { gelir: tl(50000), gider: tl(25400), net: tl(24600) });
  });
});
