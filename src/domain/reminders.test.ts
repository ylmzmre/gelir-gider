/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { tl } from '../lib/money';
import { MAX_PLANNED, planReminders, type Due, type ReminderSettings } from './reminders';

const S: ReminderSettings = { k6: true, k7: true, gunOnce: 3, saat: 10 };
const kart = (p: Partial<Due> = {}): Due => ({ sourceId: 1, ad: 'Vakıfbank', tur: 'kart', tarih: '2027-01-05', ...p });

describe('bildirim planı', () => {
  it('K6: son ödemeden 3 gün önce, 10:00; gövde kartın adını ve tarihi içerir', () => {
    const r = planReminders([kart()], S, '2026-12-22', 9).filter((x) => x.kind === 'K6');
    assert.equal(r.length, 1);
    assert.equal(r[0].tarih, '2027-01-02');
    assert.equal(r[0].saat, 10);
    assert.equal(r[0].govde, 'Vakıfbank ekstresi için son ödeme 3 gün sonra (05.01.2027).');
  });

  it('tahmini tarih ve taksit tutarı gövdede belirtilir', () => {
    const r = planReminders(
      [kart({ tahmini: true }), { sourceId: 9, ad: 'Okul taksidi', tur: 'taksit', tarih: '2027-02-05', tutar: tl(22000) }],
      S, '2026-12-22', 9,
    ).filter((x) => x.kind === 'K6');
    assert.match(r[0].govde, /\(05\.01\.2027, tahmini tarih\)/);
    assert.equal(r[1].govde, 'Okul taksidi: 22.000 TL taksit 3 gün sonra (05.02.2027).');
  });

  it('geçmiş anlar atlanır; aynı gün saat henüz gelmediyse kurulur, geçtiyse kurulmaz', () => {
    const d = [kart({ tarih: '2026-12-25' })]; // tetik 22 Aralık 10:00
    assert.equal(planReminders(d, S, '2026-12-22', 9).filter((x) => x.kind === 'K6').length, 1);
    assert.equal(planReminders(d, S, '2026-12-22', 10).filter((x) => x.kind === 'K6').length, 0);
    assert.equal(planReminders(d, S, '2026-12-23', 8).filter((x) => x.kind === 'K6').length, 0);
  });

  it('gün sayısı gövdeyi değiştirir: 0 bugün, 1 yarın', () => {
    const g = (gunOnce: number) => planReminders([kart()], { ...S, gunOnce }, '2026-12-22', 9)[0].govde;
    assert.match(g(0), /son ödeme bugün \(/);
    assert.match(g(1), /son ödeme yarın \(/);
    assert.equal(planReminders([kart()], { ...S, gunOnce: 0 }, '2026-12-22', 9)[0].tarih, '2027-01-05');
  });

  it('K7 her zaman tek ve tekrarlayan; anahtarlar kapatılabilir', () => {
    const r = planReminders([kart()], S, '2026-12-22', 9);
    const k7 = r.filter((x) => x.kind === 'K7');
    assert.equal(k7.length, 1);
    assert.equal(k7[0].tarih, undefined);
    assert.equal(planReminders([kart()], { ...S, k7: false }, '2026-12-22', 9).filter((x) => x.kind === 'K7').length, 0);
    assert.deepEqual(planReminders([kart()], { ...S, k6: false }, '2026-12-22', 9).map((x) => x.kind), ['K7']);
    assert.deepEqual(planReminders([kart()], { ...S, k6: false, k7: false }, '2026-12-22', 9), []);
  });

  it('en fazla 60 bildirim; en yakın tarihliler seçilir ve kimlikler benzersizdir', () => {
    const dues: Due[] = Array.from({ length: 100 }, (_, i) => kart({ sourceId: i, tarih: `2027-${String(1 + (i % 12)).padStart(2, '0')}-20` }));
    const r = planReminders(dues, S, '2026-12-22', 9);
    assert.equal(r.length, MAX_PLANNED);
    assert.equal(new Set(r.map((x) => x.id)).size, r.length);
    const k6 = r.filter((x) => x.kind === 'K6');
    assert.ok(k6.every((x, i) => i === 0 || k6[i - 1].tarih! <= x.tarih!));
    assert.equal(r.filter((x) => x.kind === 'K7').length, 1);
  });
});
