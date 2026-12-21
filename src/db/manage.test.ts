/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { tl } from '../lib/money';
import {
  addCategory,
  addSource,
  categoryUsage,
  deleteCategory,
  deleteSource,
  renameCategory,
  renameSource,
  setSourceActive,
  updateSourceRules,
} from './manage';
import { migrateDb } from './migrate';
import { insertEntry, listFormOptions, loadLedger } from './repo';
import { toSourceInfo } from './repo';
import { makeStatementResolver } from '../domain/statements';

async function freshDb() {
  const { db, raw } = openTestDb();
  await migrateDb(db);
  raw.exec('PRAGMA foreign_keys = ON');
  return db;
}
const one = async (db: Awaited<ReturnType<typeof freshDb>>, sql: string, p: (string | number)[] = []) => {
  const r = await db.getFirstAsync<{ id: number }>(sql, p);
  assert.ok(r);
  return r.id;
};

describe('kategori yönetimi', () => {
  it('ekler, adı temizler, aynı adı (Türkçe harf duyarsız) reddeder', async () => {
    const db = await freshDb();
    const id = await addCategory(db, '  Evcil   hayvan ', 'gider');
    const c = (await loadLedger(db)).categories.find((x) => x.id === id);
    assert.equal(c?.ad, 'Evcil hayvan');
    await assert.rejects(() => addCategory(db, 'EVCİL HAYVAN', 'gider'), /zaten var/);
    await addCategory(db, 'Evcil hayvan', 'gelir'); // başka yönde aynı ad serbest
    await assert.rejects(() => addCategory(db, '   ', 'gider'), /boş/);
    await assert.rejects(() => addCategory(db, 'x'.repeat(31), 'gider'), /en fazla/);
  });

  it('yeniden adlandırır; çakışmayı reddeder, kendi adını kabul eder', async () => {
    const db = await freshDb();
    const market = await one(db, "SELECT id FROM category WHERE ad = 'Market'");
    await renameCategory(db, market, 'Market');
    await renameCategory(db, market, 'Bakkal');
    await assert.rejects(() => renameCategory(db, market, 'Kira'), /zaten var/);
  });

  it('kullanılan kategori taşınmadan silinmez; taşıyarak siler', async () => {
    const db = await freshDb();
    const nakit = await one(db, "SELECT id FROM source WHERE ad = 'Nakit'");
    const market = await one(db, "SELECT id FROM category WHERE ad = 'Market'");
    const diger = await one(db, "SELECT id FROM category WHERE ad = 'Diğer' AND yon = 'gider'");
    const maas = await one(db, "SELECT id FROM category WHERE ad = 'Maaş'");
    await insertEntry(db, { tarih: '2026-12-01', tutar: tl(10), yon: 'gider', category_id: market, source_id: nakit, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    assert.deepEqual(await categoryUsage(db, market), { kalem: 1, tekrarlayan: 0 });
    await assert.rejects(() => deleteCategory(db, market), /taşı/);
    await assert.rejects(() => deleteCategory(db, market, market), /aynı kategoriye/);
    await assert.rejects(() => deleteCategory(db, market, maas), /aynı yönde/);
    await deleteCategory(db, market, diger);
    const l = await loadLedger(db);
    assert.ok(!l.categories.some((c) => c.id === market));
    assert.ok(l.entries.some((e) => e.category_id === diger && e.tutar === tl(10)));
  });

  it('kullanılmayan kategori doğrudan silinir; yöndeki son kategori silinmez', async () => {
    const db = await freshDb();
    const id = await addCategory(db, 'Geçici', 'gider');
    await deleteCategory(db, id);
    const gelirler = (await loadLedger(db)).categories.filter((c) => c.yon === 'gelir');
    for (const c of gelirler.slice(1)) await deleteCategory(db, c.id);
    await assert.rejects(() => deleteCategory(db, gelirler[0].id), /Son gelir/);
  });
});

describe('kaynak yönetimi', () => {
  it('kart ekler: kesim kuralı çözümleyiciyle uyumlu çalışır', async () => {
    const db = await freshDb();
    const id = await addSource(db, 'Garanti', { tur: 'kart', kesim: { gun: 15 }, odemeGecikmeGun: 12 });
    const row = (await loadLedger(db)).sourceRows.find((s) => s.id === id)!;
    assert.equal(row.tur, 'kart');
    const r = makeStatementResolver(toSourceInfo(row).rule!, []).forMonth('2027-01');
    assert.equal(r.kesim, '2027-01-15');
    assert.equal(r.sonOdeme, '2027-01-27');

    const son = await addSource(db, 'Ziraat', { tur: 'kart', kesim: { ayinSonGunu: true }, odemeGecikmeGun: 10 });
    const row2 = (await loadLedger(db)).sourceRows.find((s) => s.id === son)!;
    assert.equal(makeStatementResolver(toSourceInfo(row2).rule!, []).forMonth('2027-02').kesim, '2027-02-28');
  });

  it('geçersiz kuralları ve yinelenen adı reddeder', async () => {
    const db = await freshDb();
    await assert.rejects(() => addSource(db, 'X', { tur: 'kart', kesim: { gun: 32 }, odemeGecikmeGun: 10 }), /1 ile 31/);
    await assert.rejects(() => addSource(db, 'X', { tur: 'kart', kesim: { gun: 5 }, odemeGecikmeGun: -1 }), /0 ile 60/);
    await assert.rejects(() => addSource(db, 'X', { tur: 'taksit', vadeGunu: 0 }), /Vade günü/);
    await assert.rejects(() => addSource(db, 'bonus', { tur: 'nakit' }), /zaten var/);
  });

  it('adı ve kuralları günceller; türü değiştirmez', async () => {
    const db = await freshDb();
    const bonus = await one(db, "SELECT id FROM source WHERE ad = 'Bonus'");
    await renameSource(db, bonus, 'Garanti Bonus');
    await updateSourceRules(db, bonus, { tur: 'kart', kesim: { gun: 20 }, odemeGecikmeGun: 8 });
    const row = (await loadLedger(db)).sourceRows.find((s) => s.id === bonus)!;
    assert.equal(row.ad, 'Garanti Bonus');
    assert.equal(row.varsayilan_kesim, 20);
    assert.equal(row.kesim_ayin_son_gunu, 0);
    assert.equal(row.odeme_gecikme_gun, 8);
    await assert.rejects(() => updateSourceRules(db, bonus, { tur: 'nakit' }), /türü/);
  });

  it('pasif kaynak formlarda görünmez ama geçmiş kalemleri durur; son nakit korunur', async () => {
    const db = await freshDb();
    const nakit = await one(db, "SELECT id FROM source WHERE ad = 'Nakit'");
    const axess = await one(db, "SELECT id FROM source WHERE ad = 'Axess'");
    const diger = await one(db, "SELECT id FROM category WHERE ad = 'Diğer' AND yon = 'gider'");
    await insertEntry(db, { tarih: '2026-12-01', tutar: tl(10), yon: 'gider', category_id: diger, source_id: axess, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    await setSourceActive(db, axess, false);
    assert.ok(!(await listFormOptions(db)).sources.some((s) => s.id === axess));
    assert.equal((await loadLedger(db)).entries.filter((e) => e.source_id === axess).length, 1);
    await setSourceActive(db, axess, true);
    assert.ok((await listFormOptions(db)).sources.some((s) => s.id === axess));
    await assert.rejects(() => setSourceActive(db, nakit, false), /nakit/);
    const yeniNakit = await addSource(db, 'Cüzdan', { tur: 'nakit' });
    await setSourceActive(db, nakit, false); // artık başka nakit var
    await assert.rejects(() => setSourceActive(db, yeniNakit, false), /nakit/);
  });

  it('kalemi olan kaynak silinmez, boş olan silinir (ekstre satırlarıyla)', async () => {
    const db = await freshDb();
    const axess = await one(db, "SELECT id FROM source WHERE ad = 'Axess'");
    const diger = await one(db, "SELECT id FROM category WHERE ad = 'Diğer' AND yon = 'gider'");
    const yeni = await addSource(db, 'Yeni kart', { tur: 'kart', kesim: { gun: 3 }, odemeGecikmeGun: 10 });
    await db.runAsync("INSERT INTO statement (source_id, ay, kesim_tarihi, son_odeme_tarihi) VALUES (?, '2026-12', '2026-12-03', '2026-12-13')", [yeni]);
    await deleteSource(db, yeni);
    assert.equal((await db.getAllAsync('SELECT * FROM statement WHERE source_id = ?', [yeni])).length, 0);
    await insertEntry(db, { tarih: '2026-12-01', tutar: tl(10), yon: 'gider', category_id: diger, source_id: axess, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    await assert.rejects(() => deleteSource(db, axess), /pasif/);
  });
});
