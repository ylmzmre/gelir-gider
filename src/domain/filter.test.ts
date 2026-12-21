/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { activeFilterCount, EMPTY_FILTER, filterEntries, isFilterActive, toggleId, totals, type FilterableEntry } from './filter';

const names = {
  source: new Map([[1, 'Bonus'], [2, 'Nakit']]),
  category: new Map([[10, 'Market'], [11, 'Yeme-içme'], [20, 'Maaş']]),
};
const E = (p: Partial<FilterableEntry>): FilterableEntry => ({
  tarih: '2026-12-01', tutar: 100, yon: 'gider', category_id: 10, source_id: 1, aciklama: null, ...p,
});
const list = [
  E({ tutar: 1000, aciklama: 'Şok alışveriş' }),
  E({ tutar: 2000, category_id: 11, source_id: 2, aciklama: 'İŞ yemeği' }),
  E({ tutar: 50000, yon: 'gelir', category_id: 20, source_id: 2, aciklama: null }),
];

describe('kalem süzgeci', () => {
  it('boş süzgeç hepsini verir ve etkin sayılmaz', () => {
    assert.equal(filterEntries(list, EMPTY_FILTER, names).length, 3);
    assert.equal(isFilterActive(EMPTY_FILTER), false);
    assert.equal(activeFilterCount(EMPTY_FILTER), 0);
  });

  it('yön, kaynak ve kategoriye göre süzer; birden çok seçim VEYA, farklı alanlar VE', () => {
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, yon: 'gelir' }, names).length, 1);
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, sourceIds: [2] }, names).length, 2);
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, categoryIds: [10, 11] }, names).length, 2);
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, sourceIds: [2], categoryIds: [10, 11] }, names).length, 1);
    assert.equal(activeFilterCount({ ...EMPTY_FILTER, yon: 'gider', sourceIds: [1], metin: 'a' }), 3);
  });

  it('metin aramasında Türkçe büyük/küçük harf ve kategori/kaynak adı da aranır', () => {
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, metin: 'iş y' }, names).length, 1); // "İŞ yemeği"
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, metin: 'ŞOK' }, names).length, 1);
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, metin: 'maaş' }, names).length, 1); // kategori adı
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, metin: 'bonus' }, names).length, 1); // kaynak adı
    assert.equal(filterEntries(list, { ...EMPTY_FILTER, metin: 'yok böyle' }, names).length, 0);
  });

  it('toplamlar ve seçim aç/kapa', () => {
    assert.deepEqual(totals(list), { gelir: 50000, gider: 3000 });
    assert.deepEqual(toggleId([1, 2], 2), [1]);
    assert.deepEqual(toggleId([1], 3), [1, 3]);
  });
});
