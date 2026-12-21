/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { diffAlerts, alertKey, highestPerCard, reachedAlerts, staleHints, type CardLimits } from './alerts';
import { tl } from '../lib/money';

const card = (p: Partial<CardLimits> = {}): CardLimits => ({
  id: 1, ad: 'Axess', gercek_limit: tl(2000), guncel_kullanilan_limit: null,
  limit_guncelleme_tarihi: null, kisisel_aylik_limit: null, kisisel_borc_limit: null, ...p,
});
const E = [80, 90, 100] as const;
const kodlar = (c: CardLimits[], spend = new Map<number, number>()) => reachedAlerts(c, spend, E, '2026-12').map((a) => a.kod);

describe('kart uyarıları', () => {
  it('limit girilmemişse K1-K3 ve K5 çalışmaz', () => {
    assert.deepEqual(kodlar([card()]), []);
  });

  it('eşikler: %79 yok, %80 K1, %90 K1+K2, %100 üçü de', () => {
    assert.deepEqual(kodlar([card({ guncel_kullanilan_limit: tl(1580) })]), []);
    assert.deepEqual(kodlar([card({ guncel_kullanilan_limit: tl(1600) })]), ['K1']);
    assert.deepEqual(kodlar([card({ guncel_kullanilan_limit: tl(1800) })]), ['K1', 'K2']);
    assert.deepEqual(kodlar([card({ guncel_kullanilan_limit: tl(2000) })]), ['K1', 'K2', 'K3']);
  });

  it('mesajlar kartın adını ve doğru Türkçe eki içerir', () => {
    const m = (kullanilan: number) => highestPerCard(reachedAlerts([card({ guncel_kullanilan_limit: tl(kullanilan) })], new Map(), E, '2026-12'))[0].mesaj;
    assert.equal(m(1600), "Axess gerçek limitinin %80'ine ulaştı");
    assert.equal(m(1800), "Axess gerçek limitinin %90'ına ulaştı");
    assert.equal(m(2000), "Axess gerçek limitinin %100'üne ulaştı");
  });

  it('K4: aylık harcama kişisel limiti aşınca (eşit değil), K5: kullanılan borç limitini aşınca', () => {
    const c = card({ kisisel_aylik_limit: tl(1000), kisisel_borc_limit: tl(1500), guncel_kullanilan_limit: tl(1500) });
    assert.deepEqual(kodlar([c], new Map([[1, tl(1000)]])), []);
    assert.deepEqual(kodlar([c], new Map([[1, tl(1000.01)]])), ['K4']);
    assert.deepEqual(kodlar([{ ...c, guncel_kullanilan_limit: tl(1500.01) }]), ['K5']);
  });

  it('her kartta K1-K3 için yalnızca en yüksek gösterilir', () => {
    const r = reachedAlerts([card({ guncel_kullanilan_limit: tl(1900) }), card({ id: 2, ad: 'Bonus', gercek_limit: tl(1000), guncel_kullanilan_limit: tl(850) })], new Map(), E, '2026-12');
    assert.deepEqual(highestPerCard(r).map((a) => [a.sourceId, a.kod]), [[1, 'K2'], [2, 'K1']]);
  });

  it('durum farkı: yeni ulaşılanlar ve temizlenecekler', () => {
    const r = reachedAlerts([card({ guncel_kullanilan_limit: tl(1800) })], new Map(), E, '2026-12');
    const k1 = alertKey(r[0]);
    const d = diffAlerts(r, new Set([k1, 'K3|1|-']));
    assert.deepEqual(d.yeni.map((a) => a.kod), ['K2']);
    assert.deepEqual(d.temizlenen, ['K3|1|-']);
  });

  it('bayat limit hatırlatması 7 günden eskiyse çıkar', () => {
    const c = card({ guncel_kullanilan_limit: tl(100), limit_guncelleme_tarihi: '2026-12-10' });
    assert.equal(staleHints([c], '2026-12-17').length, 0);
    assert.equal(staleHints([c], '2026-12-18').length, 1);
    assert.equal(staleHints([card()], '2026-12-18').length, 0);
  });
});
