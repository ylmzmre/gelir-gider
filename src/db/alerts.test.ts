/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { tl } from '../lib/money';
import { evaluateAlerts } from './alerts';
import { migrateDb } from './migrate';
import { insertEntry, updateCardLimits } from './repo';

async function setup() {
  const { db, raw } = openTestDb();
  await migrateDb(db);
  raw.exec('PRAGMA foreign_keys = ON');
  const axess = (await db.getFirstAsync<{ id: number }>("SELECT id FROM source WHERE ad = 'Axess'"))!.id;
  const diger = (await db.getFirstAsync<{ id: number }>("SELECT id FROM category WHERE ad = 'Diğer' AND yon = 'gider'"))!.id;
  const used = (kullanilan: number | null, bugun = '2026-12-20') =>
    updateCardLimits(db, axess, { gercek_limit: tl(2000), guncel_kullanilan_limit: kullanilan === null ? null : tl(kullanilan), kisisel_aylik_limit: null, kisisel_borc_limit: null }, bugun);
  return { db, axess, diger, used };
}
const kodlar = (a: { kod: string }[]) => a.map((x) => x.kod);

describe('uyarı yaşam döngüsü (alert_state)', () => {
  it('eşik bir kez gösterilir; altına inip yeniden çıkınca tekrar gösterilir', async () => {
    const { db, used } = await setup();
    await used(1700); // %85
    let r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.yeni), ['K1']);
    assert.deepEqual(kodlar(r.aktif), ['K1']);

    r = await evaluateAlerts(db, '2026-12-20'); // ikinci çağrı: yeni yok, aktif hâlâ var
    assert.deepEqual(kodlar(r.yeni), []);
    assert.deepEqual(kodlar(r.aktif), ['K1']);

    await used(1900); // %95: yalnızca K2 yeni
    r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.yeni), ['K2']);
    assert.deepEqual(kodlar(r.aktif), ['K2']);

    await used(1700); // %85'e iniş: K2 temizlenir, K1 hâlâ geçerli ve tekrar "yeni" olmaz
    r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.yeni), []);
    assert.deepEqual(kodlar(r.aktif), ['K1']);

    await used(1900); // yeniden %90 üstü: K2 tekrar yeni
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-20')).yeni), ['K2']);

    await used(500); // %25: hepsi temizlenir
    r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.aktif), []);
    await used(1700);
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-20')).yeni), ['K1']);
  });

  it('K4: bu ayki harcama kişisel aylık limiti aşınca; ay değişince temizlenir', async () => {
    const { db, axess, diger } = await setup();
    await db.runAsync('UPDATE source SET kisisel_aylik_limit = ? WHERE id = ?', [tl(1000), axess]);
    await insertEntry(db, { tarih: '2026-11-20', tutar: tl(5000), yon: 'gider', category_id: diger, source_id: axess, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-05')).aktif), []); // kasımdaki harcama aralığı etkilemez
    await insertEntry(db, { tarih: '2026-12-02', tutar: tl(600), yon: 'gider', category_id: diger, source_id: axess, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-05')).yeni), []);
    await insertEntry(db, { tarih: '2026-12-04', tutar: tl(600), yon: 'gider', category_id: diger, source_id: axess, aciklama: null, taksit_sayisi: 1, ilk_vade_tarihi: null });
    const r = await evaluateAlerts(db, '2026-12-05');
    assert.deepEqual(kodlar(r.yeni), ['K4']);
    assert.match(r.yeni[0].mesaj, /^Axess bu ay/);
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-06')).yeni), []);
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2027-01-02')).aktif), []); // yeni ay, harcama yok
  });

  it('K5 ve bayat limit; limiti girilmemiş kartta uyarı olmaz; pasif kart değerlendirilmez', async () => {
    const { db, axess, used } = await setup();
    await used(null);
    let r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.aktif), []);
    await used(1100, '2026-12-01');
    await db.runAsync('UPDATE source SET kisisel_borc_limit = ? WHERE id = ?', [tl(1000), axess]);
    r = await evaluateAlerts(db, '2026-12-20');
    assert.deepEqual(kodlar(r.aktif), ['K5']);
    assert.equal(r.bayat.length, 1); // 19 gün önce güncellendi
    await db.runAsync('UPDATE source SET aktif = 0 WHERE id = ?', [axess]);
    assert.deepEqual(kodlar((await evaluateAlerts(db, '2026-12-20')).aktif), []);
  });
});
