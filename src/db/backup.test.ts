/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { tl } from '../lib/money';
import { backupToJson, entriesCsv, exportBackup, parseBackup, restoreBackup, summarizeBackup } from './backup';
import { migrateDb } from './migrate';
import { insertEntry, loadLedger } from './repo';

async function freshDb() {
  const { db, raw } = openTestDb();
  await migrateDb(db);
  raw.exec('PRAGMA foreign_keys = ON');
  return db;
}

async function ids(db: Awaited<ReturnType<typeof freshDb>>) {
  const s = await db.getFirstAsync<{ id: number }>("SELECT id FROM source WHERE ad = 'Nakit'");
  const k = await db.getFirstAsync<{ id: number }>("SELECT id FROM category WHERE yon = 'gider' ORDER BY id LIMIT 1");
  const g = await db.getFirstAsync<{ id: number }>("SELECT id FROM category WHERE yon = 'gelir' ORDER BY id LIMIT 1");
  assert.ok(s && k && g);
  return { source: s.id, gider: k.id, gelir: g.id };
}

describe('yedek: dışa aktarma ve geri yükleme', () => {
  it('yedek alıp boş bir veritabanına geri yükleyince aynı defter çıkar', async () => {
    const a = await freshDb();
    const x = await ids(a);
    await insertEntry(a, { tarih: '2026-12-10', tutar: tl(1234.5), yon: 'gider', category_id: x.gider, source_id: x.source, aciklama: 'Market; "özel"', taksit_sayisi: 1, ilk_vade_tarihi: null });
    await insertEntry(a, { tarih: '2026-12-11', tutar: tl(50000), yon: 'gelir', category_id: x.gelir, source_id: x.source, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    await a.runAsync('UPDATE source SET guncel_kullanilan_limit = ? WHERE ad = ?', [tl(10000), 'Bonus']);
    await a.runAsync("UPDATE settings SET varsayilan_gorunum = 'harcama' WHERE id = 1");

    const json = backupToJson(await exportBackup(a));
    const b = await freshDb();
    // Hedefte farklı bir kalem olsun; geri yükleme onu silmeli.
    const y = await ids(b);
    await insertEntry(b, { tarih: '2026-01-01', tutar: tl(1), yon: 'gider', category_id: y.gider, source_id: y.source, aciklama: 'silinecek', taksit_sayisi: 1, ilk_vade_tarihi: null });

    await restoreBackup(b, parseBackup(json));

    const la = await loadLedger(a);
    const lb = await loadLedger(b);
    assert.deepEqual(lb.entries, la.entries);
    assert.deepEqual(lb.sourceRows, la.sourceRows);
    assert.deepEqual(lb.categories, la.categories);
    assert.deepEqual(lb.statementRows, la.statementRows);
    const set = await b.getFirstAsync<{ varsayilan_gorunum: string }>('SELECT varsayilan_gorunum FROM settings WHERE id = 1');
    assert.equal(set?.varsayilan_gorunum, 'harcama');
    // Geri yüklemeden sonra yeni kalem eklenebilmeli (kimlik sayacı bozulmamalı).
    await insertEntry(b, { tarih: '2026-12-12', tutar: tl(5), yon: 'gider', category_id: y.gider, source_id: y.source, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    assert.equal((await loadLedger(b)).entries.length, la.entries.length + 1);
  });

  it('özet kalem, kaynak ve kategori sayısını verir', async () => {
    const a = await freshDb();
    const s = summarizeBackup(await exportBackup(a));
    assert.equal(s.kalem, 1); // tohum okul taksidi
    assert.equal(s.kaynak, 6);
    assert.equal(s.kategori, 23);
  });

  it('geçersiz dosyaları reddeder', () => {
    assert.throws(() => parseBackup('bu json değil'), /JSON/);
    assert.throws(() => parseBackup('{"a":1}'), /yedeği değil/);
    assert.throws(() => parseBackup(JSON.stringify({ format: 'gelir-gider-yedek', yedekSurumu: 99 })), /sürümü/);
    assert.throws(() => parseBackup(JSON.stringify({ format: 'gelir-gider-yedek', yedekSurumu: 1, semaSurumu: 99 })), /güncelle/);
    assert.throws(() => parseBackup(JSON.stringify({ format: 'gelir-gider-yedek', yedekSurumu: 1, semaSurumu: 1, olusturma: 'x', tablolar: {}, ayarlar: {} })), /bozuk/);
  });

  it('bozuk yedekte hiçbir şey değişmez (tek işlem)', async () => {
    const a = await freshDb();
    const backup = await exportBackup(a);
    // Olmayan kaynağa bağlı kalem ekle.
    backup.tablolar.entry.push({ id: 999, tarih: '2026-12-01', tutar: 100, yon: 'gider', category_id: 1, source_id: 12345, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null, recurring_rule_id: null, olusturma: '2026-12-01 00:00:00' });
    const before = await loadLedger(a);
    await assert.rejects(() => restoreBackup(a, parseBackup(backupToJson(backup))));
    assert.deepEqual((await loadLedger(a)).entries, before.entries);
    assert.equal((await loadLedger(a)).sourceRows.length, 6);
  });

  it('bilinmeyen sütun adını SQL’e sokmaz', async () => {
    const a = await freshDb();
    const backup = await exportBackup(a);
    backup.tablolar.source[0] = { ...backup.tablolar.source[0], 'ad) VALUES (1); DROP TABLE entry; --': 'x' };
    await assert.rejects(() => restoreBackup(a, parseBackup(backupToJson(backup))), /bilinmeyen alan/);
    assert.equal((await a.getAllAsync("SELECT name FROM sqlite_master WHERE name = 'entry'")).length, 1);
  });
});

describe('CSV', () => {
  it('Türkçe Excel biçiminde yazar, formül ve ayraçları kaçırır', async () => {
    const a = await freshDb();
    const x = await ids(a);
    await a.runAsync('DELETE FROM entry');
    await insertEntry(a, { tarih: '2026-12-10', tutar: tl(1234.5), yon: 'gider', category_id: x.gider, source_id: x.source, aciklama: 'a;b "c"', taksit_sayisi: 1, ilk_vade_tarihi: null });
    await insertEntry(a, { tarih: '2026-12-09', tutar: tl(100), yon: 'gelir', category_id: x.gelir, source_id: x.source, aciklama: '=1+1', taksit_sayisi: 1, ilk_vade_tarihi: null });
    const csv = await entriesCsv(a);
    assert.ok(csv.startsWith('\uFEFFTarih;Yön;Tutar (TL);'));
    const lines = csv.trim().split('\r\n');
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^2026-12-09;Gelir;100;Nakit;.*;'=1\+1;1;$/); // tarihe göre sıralı, formül etkisiz
    assert.match(lines[2], /^2026-12-10;Gider;1234,50;Nakit;.*;"a;b ""c""";1;$/);
  });
});

describe('görünüm tercihi yedeği', () => {
  it('tema yedeğe girer ve geri yüklenir; temasız eski yedek de açılır', async () => {
    const a = await freshDb();
    await a.runAsync("UPDATE settings SET tema = 'koyu' WHERE id = 1");
    const json = backupToJson(await exportBackup(a));
    const b = await freshDb();
    await restoreBackup(b, parseBackup(json));
    assert.equal((await b.getFirstAsync<{ tema: string }>('SELECT tema FROM settings WHERE id = 1'))?.tema, 'koyu');
    const eski = JSON.parse(json);
    delete eski.ayarlar.tema;
    await restoreBackup(b, parseBackup(JSON.stringify(eski)));
    assert.equal((await b.getFirstAsync<{ tema: string }>('SELECT tema FROM settings WHERE id = 1'))?.tema, 'koyu');
  });
});
