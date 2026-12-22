/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { planReminders } from '../domain/reminders';
import { migrateDb } from './migrate';
import { collectDues, getReminderSettings, setReminderSettings } from './reminders';

async function freshDb() {
  const { db, raw } = openTestDb();
  await migrateDb(db);
  raw.exec('PRAGMA foreign_keys = ON');
  return db;
}

describe('bildirim ayarları', () => {
  it('varsayılanlar: K6 ve K7 açık, 3 gün önce, 10:00; güncellenir ve doğrulanır', async () => {
    const db = await freshDb();
    assert.deepEqual(await getReminderSettings(db), { k6: true, k7: true, gunOnce: 3, saat: 10 });
    await setReminderSettings(db, { k6: false, k7: true, gunOnce: 1, saat: 18 });
    assert.deepEqual(await getReminderSettings(db), { k6: false, k7: true, gunOnce: 1, saat: 18 });
    await assert.rejects(() => setReminderSettings(db, { k6: true, k7: true, gunOnce: 99, saat: 10 }), /Gün/);
    await assert.rejects(() => setReminderSettings(db, { k6: true, k7: true, gunOnce: 1, saat: 24 }), /Saat/);
  });
});

describe('hatırlatılacak son ödemeler', () => {
  it('gerçek tarihler, tahminler ve okul taksidi vadeleri toplanır', async () => {
    const db = await freshDb();
    const dues = await collectDues(db, '2026-12-22');
    // Vakıfbank Aralık ekstresi: kesim 25 Aralık, son ödeme 5 Ocak (kullanıcının girdiği gerçek tarih).
    const vak = dues.filter((d) => d.ad === 'Vakıfbank');
    assert.equal(vak.length, 5);
    const aralik = vak.find((d) => d.tarih === '2027-01-05');
    assert.equal(aralik?.tahmini, false);
    assert.ok(vak.some((d) => d.tahmini === true));
    // Okul taksidi: 5 Ocak'tan Haziran'a 6 vade, her biri 22.000 TL.
    const okul = dues.filter((d) => d.ad === 'Okul taksidi');
    assert.deepEqual(okul.map((d) => d.tarih), ['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05', '2027-05-05', '2027-06-05']);
    assert.ok(okul.every((d) => d.tutar === 2200000 && d.tur === 'taksit'));
  });

  it('plana çevrilince 22 Aralık için ilk bildirimler doğru günlerde', async () => {
    const db = await freshDb();
    const plan = planReminders(await collectDues(db, '2026-12-22'), await getReminderSettings(db), '2026-12-22', 9);
    const ilk = plan.filter((p) => p.kind === 'K6').slice(0, 3);
    // 5 Ocak son ödemeler (Vakıfbank, Bonus, Axess ve okul taksidi) için tetik 2 Ocak.
    assert.ok(ilk.every((p) => p.tarih! >= '2026-12-26' || p.tarih === '2027-01-02'));
    assert.ok(plan.some((p) => p.id === 'k6-taksit-' + plan.find((x) => x.govde.startsWith('Okul'))!.id.split('-')[2] + '-2027-01-05'));
    assert.equal(plan.filter((p) => p.kind === 'K7').length, 1);
    assert.ok(plan.length <= 60);
  });
});
