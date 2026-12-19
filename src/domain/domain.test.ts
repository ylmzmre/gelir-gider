/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { tl } from '../lib/money';
import { addDays, addMonths, daysBetween, isValidISODate, lastDayOfMonth, makeDate, todayISO } from './dates';
import { makeStatementResolver, statementsFrom, type CardRule, type StatementOverride } from './statements';
import {
  cashFlowItems,
  planDueDates,
  spendingItems,
  splitInstallments,
  summarizeCashFlow,
  summarizeSpending,
  type EntryInfo,
  type SourceInfo,
  type StatementRowInfo,
} from './views';

// Senin gerçek kart kuralların
const vakifRule: CardRule = { varsayilan_kesim: 24, kesim_ayin_son_gunu: 0, odeme_gecikme_gun: 10 };
const enparaRule: CardRule = { varsayilan_kesim: null, kesim_ayin_son_gunu: 1, odeme_gecikme_gun: 10 };
const bilinen: StatementOverride[] = [
  { ay: '2026-11', kesim_tarihi: '2026-11-23', son_odeme_tarihi: '2026-12-03' },
  { ay: '2026-12', kesim_tarihi: '2026-12-25', son_odeme_tarihi: '2027-01-05' },
];

const VAKIF = 1;
const ENPARA = 2;
const OKUL = 3;
const NAKIT = 4;
const sources: SourceInfo[] = [
  { id: VAKIF, tur: 'kart', rule: vakifRule },
  { id: ENPARA, tur: 'kart', rule: enparaRule },
  { id: OKUL, tur: 'taksit', vade_gunu: 5 },
  { id: NAKIT, tur: 'nakit' },
];
const statementRows: StatementRowInfo[] = bilinen.map((b) => ({ ...b, source_id: VAKIF }));

let nextId = 1;
function entry(p: Partial<EntryInfo> & Pick<EntryInfo, 'tarih' | 'tutar' | 'source_id'>): EntryInfo {
  return {
    id: nextId++,
    yon: 'gider',
    category_id: 1,
    taksit_sayisi: 1,
    ilk_vade_tarihi: null,
    ...p,
  };
}

describe('tarih yardımcıları', () => {
  it('ay ve gün aritmetiği', () => {
    assert.equal(addMonths('2026-12', 1), '2027-01');
    assert.equal(addMonths('2027-01', -1), '2026-12');
    assert.equal(addMonths('2026-11', 14), '2028-01');
    assert.equal(makeDate('2027-02', 31), '2027-02-28');
    assert.equal(makeDate('2028-02', 31), '2028-02-29');
    assert.equal(lastDayOfMonth('2026-11'), '2026-11-30');
    assert.equal(addDays('2026-12-31', 10), '2027-01-10');
  });
});

describe('ekstre çözümleyici: Vakıfbank / Bonus / Axess', () => {
  const r = makeStatementResolver(vakifRule, bilinen);

  it('Kasım ekstresi: 23 Kasım kesim, 3 Aralık ödeme (gerçek tarih)', () => {
    const s = r.forDate('2026-11-20');
    assert.deepEqual(s, { ay: '2026-11', kesim: '2026-11-23', sonOdeme: '2026-12-03', tahmini: false });
  });

  it('kesimden sonraki harcama bir sonraki ekstreye düşer', () => {
    const s = r.forDate('2026-11-24');
    assert.deepEqual(s, { ay: '2026-12', kesim: '2026-12-25', sonOdeme: '2027-01-05', tahmini: false });
  });

  it('kesim günündeki harcama o ekstreye girer', () => {
    assert.equal(r.forDate('2026-12-25').ay, '2026-12');
    assert.equal(r.forDate('2026-12-26').ay, '2027-01');
  });

  it('girilmemiş ay varsayılan kuraldan tahmin edilir', () => {
    const s = r.forDate('2026-12-26');
    assert.deepEqual(s, { ay: '2027-01', kesim: '2027-01-24', sonOdeme: '2027-02-03', tahmini: true });
  });

  it('kuralı olmayan kart hata verir', () => {
    const bos = makeStatementResolver({ varsayilan_kesim: null, kesim_ayin_son_gunu: 0, odeme_gecikme_gun: 10 });
    assert.throws(() => bos.forMonth('2026-12'));
  });
});

describe('ekstre çözümleyici: Enpara (ayın son günü, +10 gün)', () => {
  const r = makeStatementResolver(enparaRule);

  it('Aralık: 31 Aralık kesim, 10 Ocak ödeme', () => {
    const s = r.forDate('2026-12-20');
    assert.equal(s.kesim, '2026-12-31');
    assert.equal(s.sonOdeme, '2027-01-10');
  });

  it('ayın son günü harcaması o ekstreye, ertesi gün bir sonrakine girer', () => {
    assert.equal(r.forDate('2026-12-31').ay, '2026-12');
    const s = r.forDate('2027-01-01');
    assert.equal(s.kesim, '2027-01-31');
    assert.equal(s.sonOdeme, '2027-02-10');
  });

  it('şubat kısa ay: 28 Şubat kesim, 10 Mart ödeme', () => {
    const s = r.forMonth('2027-02');
    assert.equal(s.kesim, '2027-02-28');
    assert.equal(s.sonOdeme, '2027-03-10');
  });
});

describe('taksit bölme', () => {
  it('kuruş farkı ilk taksite eklenir ve toplam tutar korunur', () => {
    assert.deepEqual(splitInstallments(100000, 3), [33334, 33333, 33333]);
    assert.equal(splitInstallments(100000, 3).reduce((a, b) => a + b, 0), 100000);
    assert.deepEqual(splitInstallments(500, 1), [500]);
  });

  it('okul taksidi: 220.000 TL / 10 = 22.000 TL', () => {
    const parts = splitInstallments(tl(220000), 10);
    assert.equal(parts.length, 10);
    assert.ok(parts.every((p) => p === tl(22000)));
  });
});

describe('okul taksidi (Eylül 2026 başlangıç, ayın 5\'i)', () => {
  const okul = entry({
    tarih: '2026-09-05',
    tutar: tl(220000),
    source_id: OKUL,
    taksit_sayisi: 10,
    ilk_vade_tarihi: '2026-09-05',
  });

  it('vade tarihleri Eylül 2026 - Haziran 2027, her ayın 5\'i', () => {
    const dates = planDueDates(okul, 5);
    assert.equal(dates[0], '2026-09-05');
    assert.equal(dates[3], '2026-12-05');
    assert.equal(dates[4], '2027-01-05');
    assert.equal(dates[9], '2027-06-05');
  });

  it('harcama görünümünde her taksit kendi vade ayında sayılır', () => {
    const items = spendingItems([okul], sources);
    assert.equal(items.length, 10);
    assert.equal(summarizeSpending(items, '2026-12').gider, tl(22000));
    assert.equal(summarizeSpending(items, '2026-08').gider, 0);
    assert.equal(summarizeSpending(items, '2027-07').gider, 0);
    assert.equal(items.reduce((a, i) => a + i.tutar, 0), tl(220000));
  });

  it('nakit akışında her ay 22.000 TL taksit ödemesi çıkar', () => {
    const items = cashFlowItems([okul], sources, statementRows);
    assert.equal(items.length, 10);
    assert.ok(items.every((i) => i.kind === 'taksit_odemesi'));
    assert.equal(summarizeCashFlow(items, '2027-03').gider, tl(22000));
  });
});

describe('taksitli kart alımı: Vakıfbank, 20 Kasım, 30.000 TL, 3 taksit', () => {
  const alim = entry({ tarih: '2026-11-20', tutar: tl(30000), source_id: VAKIF, taksit_sayisi: 3 });

  it('harcama görünümünde alım ayında tutarın tamamı sayılır', () => {
    const items = spendingItems([alim], sources);
    assert.equal(items.length, 1);
    assert.equal(summarizeSpending(items, '2026-11').gider, tl(30000));
    assert.equal(summarizeSpending(items, '2026-12').gider, 0);
  });

  it('nakit akışında üç ardışık ekstreye bölünür', () => {
    const items = cashFlowItems([alim], sources, statementRows);
    assert.equal(items.length, 3);
    assert.deepEqual(
      items.map((i) => [i.tarih, i.tutar, i.ekstreAy, i.tahmini]),
      [
        ['2026-12-03', tl(10000), '2026-11', false],
        ['2027-01-05', tl(10000), '2026-12', false],
        ['2027-02-03', tl(10000), '2027-01', true],
      ],
    );
    // Alım ayında (Kasım) nakit çıkmaz
    assert.equal(summarizeCashFlow(items, '2026-11').gider, 0);
  });
});

describe('aynı ekstredeki harcamalar tek ödemede birleşir', () => {
  const list = [
    entry({ tarih: '2026-11-20', tutar: tl(1000), source_id: VAKIF }),
    entry({ tarih: '2026-11-22', tutar: tl(500), source_id: VAKIF }),
    entry({ tarih: '2026-11-24', tutar: tl(200), source_id: VAKIF }), // Aralık ekstresi
    entry({ tarih: '2026-11-21', tutar: tl(300), source_id: ENPARA }), // ayrı kart
  ];

  it('Vakıfbank Kasım ekstresi 3 Aralık\'ta 1.500 TL, Aralık ekstresi 5 Ocak\'ta 200 TL', () => {
    const items = cashFlowItems(list, sources, statementRows).filter((i) => i.source_id === VAKIF);
    assert.equal(items.length, 2);
    assert.deepEqual(
      items.map((i) => [i.tarih, i.tutar]),
      [
        ['2026-12-03', tl(1500)],
        ['2027-01-05', tl(200)],
      ],
    );
  });

  it('Enpara ayrı kart olarak 10 Aralık\'ta ödenir', () => {
    const items = cashFlowItems(list, sources, statementRows).filter((i) => i.source_id === ENPARA);
    assert.deepEqual(items.map((i) => [i.tarih, i.tutar]), [['2026-12-10', tl(300)]]);
  });

  it('kart harcaması harcama görünümünde kendi ayında, nakit akışında ödeme ayında görünür', () => {
    assert.equal(summarizeSpending(spendingItems(list, sources), '2026-11').gider, tl(2000));
    const cash = cashFlowItems(list, sources, statementRows);
    assert.equal(summarizeCashFlow(cash, '2026-11').gider, 0);
    assert.equal(summarizeCashFlow(cash, '2026-12').gider, tl(1800)); // 1.500 Vakıf + 300 Enpara
    assert.equal(summarizeCashFlow(cash, '2027-01').gider, tl(200));
  });
});

describe('ay özeti: gelir, nakit gider ve kart bir arada', () => {
  const list = [
    entry({ tarih: '2026-12-01', tutar: tl(50000), source_id: NAKIT, yon: 'gelir' }),
    entry({ tarih: '2026-12-02', tutar: tl(1000), source_id: NAKIT }),
    entry({ tarih: '2026-11-10', tutar: tl(4000), source_id: VAKIF }), // Kasım ekstresi, 3 Aralık'ta çıkar
    entry({ tarih: '2026-12-05', tutar: tl(2000), source_id: VAKIF }), // Aralık ekstresi, 5 Ocak'ta çıkar
    entry({ tarih: '2026-09-05', tutar: tl(220000), source_id: OKUL, taksit_sayisi: 10, ilk_vade_tarihi: '2026-09-05' }),
  ];

  it('Aralık harcama görünümü', () => {
    const s = summarizeSpending(spendingItems(list, sources), '2026-12');
    assert.deepEqual(s, {
      gelir: tl(50000),
      gider: tl(1000) + tl(2000) + tl(22000),
      net: tl(50000) - tl(25000),
    });
  });

  it('Aralık nakit akışı görünümü', () => {
    const s = summarizeCashFlow(cashFlowItems(list, sources, statementRows), '2026-12');
    // gelir 50.000; çıkan: nakit 1.000 + Kasım ekstresi 4.000 + okul taksidi 22.000
    assert.deepEqual(s, {
      gelir: tl(50000),
      gider: tl(1000) + tl(4000) + tl(22000),
      net: tl(50000) - tl(27000),
    });
  });

  it('bilinmeyen kaynak açık bir hata verir', () => {
    assert.throws(() => spendingItems([entry({ tarih: '2026-12-01', tutar: 100, source_id: 99 })], sources));
  });
});

describe('yakın ekstreler ve tarih yardımcıları', () => {
  it('statementsFrom: gerçek ve tahmini aylar karışık gelir', () => {
    const r = makeStatementResolver(vakifRule, bilinen);
    const list = statementsFrom(r, '2026-11', 4);
    assert.deepEqual(
      list.map((s) => [s.ay, s.kesim, s.sonOdeme, s.tahmini]),
      [
        ['2026-11', '2026-11-23', '2026-12-03', false],
        ['2026-12', '2026-12-25', '2027-01-05', false],
        ['2027-01', '2027-01-24', '2027-02-03', true],
        ['2027-02', '2027-02-24', '2027-03-06', true],
      ],
    );
  });

  it('daysBetween, isValidISODate, todayISO', () => {
    assert.equal(daysBetween('2026-12-19', '2026-12-26'), 7);
    assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
    assert.equal(daysBetween('2026-12-26', '2026-12-19'), -7);
    assert.ok(isValidISODate('2028-02-29'));
    assert.ok(!isValidISODate('2027-02-29'));
    assert.ok(!isValidISODate('2026-13-01'));
    assert.ok(!isValidISODate('26-12-01'));
    assert.equal(todayISO(new Date(2026, 11, 19)), '2026-12-19');
  });
});
