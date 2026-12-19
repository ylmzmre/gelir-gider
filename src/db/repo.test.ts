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
  deleteStatement,
  getEntry,
  insertEntry,
  listFormOptions,
  loadLedger,
  updateCardLimits,
  updateEntry,
  upsertStatement,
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

describe('ekstre takvimi', () => {
  let vakif = 0;
  let okul = 0;
  before(async () => {
    const t = openTestDb();
    db = t.db;
    await migrateDb(db);
    vakif = await idOf('source', 'Vakıfbank');
    okul = await idOf('source', 'Okul taksidi');
  });

  const count = async () =>
    (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM statement WHERE source_id = ?', [vakif]))!.n;

  it('yeni ay eklenir, aynı ay tekrar girilince güncellenir', async () => {
    assert.equal(await count(), 2); // tohum: Kasım ve Aralık
    await upsertStatement(db, vakif, '2027-01', '2027-01-26', '2027-02-05');
    assert.equal(await count(), 3);
    await upsertStatement(db, vakif, '2027-01', '2027-01-27', '2027-02-06');
    assert.equal(await count(), 3);
    const row = await db.getFirstAsync<{ kesim_tarihi: string; son_odeme_tarihi: string }>(
      `SELECT kesim_tarihi, son_odeme_tarihi FROM statement WHERE source_id = ? AND ay = '2027-01'`,
      [vakif],
    );
    assert.deepEqual({ ...row }, { kesim_tarihi: '2027-01-27', son_odeme_tarihi: '2027-02-06' });
  });

  it('girilen gerçek tarih hesaplara yansır, silince tahmine döner', async () => {
    const hesap = async () => {
      const ledger = await loadLedger(db);
      const e: EntryInput = {
        tarih: '2027-01-20', tutar: tl(100), yon: 'gider', category_id: 1, source_id: vakif,
        aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null,
      };
      const items = cashFlowItems(
        [{ ...e, id: 1 }],
        ledger.sources,
        ledger.statementRows,
      );
      return items[0];
    };
    const gercek = await hesap();
    assert.equal(gercek.tarih, '2027-02-06');
    assert.equal(gercek.tahmini, false);

    await deleteStatement(db, vakif, '2027-01');
    const tahmin = await hesap();
    assert.equal(tahmin.tarih, '2027-02-03'); // varsayılan kural: 24 Ocak + 10 gün
    assert.equal(tahmin.tahmini, true);
  });

  it('geçersiz girişler reddedilir', async () => {
    await assert.rejects(() => upsertStatement(db, vakif, '2027-01', '2027-02-30', '2027-03-05'), /Kesim tarihi geçersiz/);
    await assert.rejects(() => upsertStatement(db, vakif, '2027-01', '2027-01-26', 'x'), /Son ödeme/);
    await assert.rejects(() => upsertStatement(db, vakif, '2027-01', '2027-02-01', '2027-02-11'), /ayında olmalı/);
    await assert.rejects(() => upsertStatement(db, vakif, '2027-01', '2027-01-26', '2027-01-20'), /önce olamaz/);
    await assert.rejects(() => upsertStatement(db, okul, '2027-01', '2027-01-26', '2027-02-05'), /yalnızca kredi kartları/);
  });
});

describe('kart limitleri', () => {
  it('güncel limit değişince son güncelleme tarihi yenilenir, diğer alanlarda değişmez', async () => {
    const t = openTestDb();
    db = t.db;
    await migrateDb(db);
    const axess = await idOf('source', 'Axess');
    const get = () =>
      db.getFirstAsync<{ guncel_kullanilan_limit: number | null; limit_guncelleme_tarihi: string | null; gercek_limit: number }>(
        'SELECT guncel_kullanilan_limit, limit_guncelleme_tarihi, gercek_limit FROM source WHERE id = ?',
        [axess],
      );
    assert.equal((await get())?.limit_guncelleme_tarihi, null);

    await updateCardLimits(db, axess, { gercek_limit: tl(2000), guncel_kullanilan_limit: tl(1500), kisisel_aylik_limit: tl(1000), kisisel_borc_limit: null }, '2026-12-19');
    assert.deepEqual({ ...(await get()) }, { guncel_kullanilan_limit: tl(1500), limit_guncelleme_tarihi: '2026-12-19', gercek_limit: tl(2000) });

    // Güncel limit aynı kaldı, başka alan değişti: tarih korunur
    await updateCardLimits(db, axess, { gercek_limit: tl(2500), guncel_kullanilan_limit: tl(1500), kisisel_aylik_limit: tl(1000), kisisel_borc_limit: null }, '2026-12-25');
    assert.equal((await get())?.limit_guncelleme_tarihi, '2026-12-19');
    assert.equal((await get())?.gercek_limit, tl(2500));

    // Güncel limit değişti: tarih yenilenir
    await updateCardLimits(db, axess, { gercek_limit: tl(2500), guncel_kullanilan_limit: tl(1800), kisisel_aylik_limit: null, kisisel_borc_limit: null }, '2026-12-25');
    assert.equal((await get())?.limit_guncelleme_tarihi, '2026-12-25');

    // Güncel limit temizlenince tarih de temizlenir
    await updateCardLimits(db, axess, { gercek_limit: tl(2500), guncel_kullanilan_limit: null, kisisel_aylik_limit: null, kisisel_borc_limit: null }, '2026-12-26');
    assert.equal((await get())?.limit_guncelleme_tarihi, null);
  });

  it('geçersiz limit ve kart olmayan kaynak reddedilir', async () => {
    const axess = await idOf('source', 'Axess');
    const nakit = await idOf('source', 'Nakit');
    const bos = { gercek_limit: null, guncel_kullanilan_limit: null, kisisel_aylik_limit: null, kisisel_borc_limit: null };
    await assert.rejects(() => updateCardLimits(db, axess, { ...bos, gercek_limit: -5 }, '2026-12-19'), /geçersiz/);
    await assert.rejects(() => updateCardLimits(db, nakit, bos, '2026-12-19'), /yalnızca kredi kartları/);
  });
});
