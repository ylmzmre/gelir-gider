/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { averages, categoryBreakdown, monthlyTrend, percentChange, savingsRate, yearComparison } from './analysis';
import type { SpendItem } from './views';

let n = 0;
const S = (ay: string, yon: 'gelir' | 'gider', tutar: number, category_id = 1): SpendItem => ({
  entryId: ++n, ay, tarih: `${ay}-10`, yon, tutar, category_id, source_id: 1,
});

const items = [
  S('2026-09', 'gelir', 100000), S('2026-09', 'gider', 40000, 1),
  S('2026-10', 'gelir', 100000), S('2026-10', 'gider', 60000, 1), S('2026-10', 'gider', 20000, 2),
  S('2026-11', 'gelir', 100000), S('2026-11', 'gider', 50000, 1), S('2026-11', 'gider', 30000, 2),
  S('2026-12', 'gelir', 120000), S('2026-12', 'gider', 90000, 2), S('2026-12', 'gider', 10000, 1),
  S('2025-12', 'gelir', 50000), S('2025-12', 'gider', 30000, 1),
  S('2025-06', 'gider', 5000, 1),
];

describe('analiz', () => {
  it('tasarruf oranı', () => {
    assert.equal(savingsRate(100, 80), 0.2);
    assert.equal(savingsRate(0, 80), null);
    assert.equal(savingsRate(100, 120), -0.2);
  });

  it('aylık trend eskiden yeniye, boş aylar sıfır', () => {
    const t = monthlyTrend(items, '2026-12', 4);
    assert.deepEqual(t.map((p) => p.ay), ['2026-09', '2026-10', '2026-11', '2026-12']);
    assert.deepEqual(t.map((p) => p.gider), [40000, 80000, 80000, 100000]);
    assert.equal(t[3].net, 20000);
    assert.equal(t[3].tasarruf, 20000 / 120000);
    const bos = monthlyTrend([], '2026-12', 2);
    assert.deepEqual(bos.map((p) => [p.gider, p.tasarruf]), [[0, null], [0, null]]);
  });

  it('yıl sınırını geçen trend (ocak → önceki aralık)', () => {
    assert.deepEqual(monthlyTrend([], '2027-01', 3).map((p) => p.ay), ['2026-11', '2026-12', '2027-01']);
  });

  it('kategori dağılımı pay ve önceki ayla birlikte, büyükten küçüğe', () => {
    const c = categoryBreakdown(items, '2026-12');
    assert.deepEqual(c.map((x) => x.category_id), [2, 1]);
    assert.equal(c[0].tutar, 90000);
    assert.equal(c[0].pay, 0.9);
    assert.equal(c[0].onceki, 30000);
    assert.equal(c[1].onceki, 50000);
    assert.equal(percentChange(c[0].tutar, c[0].onceki), 2);
    assert.equal(percentChange(5, 0), null);
    assert.deepEqual(categoryBreakdown(items, '2026-12', 'gelir').map((x) => x.tutar), [120000]);
  });

  it('ortalama: içinde bulunulan ay dahil değil, verinin başlamasından önceki aylar sayılmaz', () => {
    const a = averages(items.filter((i) => i.ay >= '2026-09'), '2026-12', 6);
    assert.equal(a.ayAdedi, 3); // eylül, ekim, kasım
    assert.equal(a.gider, Math.round((40000 + 80000 + 80000) / 3));
    assert.equal(a.gelir, 100000);
    assert.equal(a.tasarruf, (100000 - a.gider) / 100000);
    assert.equal(averages([], '2026-12', 3).ayAdedi, 0);
    assert.equal(averages(items, '2026-12', 1).ayAdedi, 1);
  });

  it('yıllık karşılaştırma yılbaşından seçili ayın sonuna kadar', () => {
    const y = yearComparison(items, '2026-12');
    assert.equal(y.yil, 2026);
    assert.equal(y.ayAdedi, 12);
    assert.deepEqual(y.buYil, { gelir: 420000, gider: 300000 });
    assert.deepEqual(y.gecenYil, { gelir: 50000, gider: 35000 });
    const k = yearComparison(items, '2026-09');
    assert.deepEqual(k.gecenYil, { gelir: 0, gider: 5000 }); // 2025-12 kapsam dışı
  });
});
