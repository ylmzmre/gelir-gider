import { addMonths, type YearMonth } from './dates';
import type { SpendItem } from './views';

// Analiz hesapları harcama görünümü üzerinden yapılır (davranışı ölçer: ne zaman ve neye harcadın).
// Tutarlar kuruş cinsinden tam sayıdır.

export interface MonthPoint {
  ay: YearMonth;
  gelir: number;
  gider: number;
  net: number;
  /** net / gelir; gelir yoksa null */
  tasarruf: number | null;
}

function monthTotals(items: readonly SpendItem[], ay: YearMonth): { gelir: number; gider: number } {
  let gelir = 0;
  let gider = 0;
  for (const it of items) {
    if (it.ay !== ay) continue;
    if (it.yon === 'gelir') gelir += it.tutar;
    else gider += it.tutar;
  }
  return { gelir, gider };
}

export function savingsRate(gelir: number, gider: number): number | null {
  return gelir > 0 ? (gelir - gider) / gelir : null;
}

/** sonAy dahil, geriye doğru `adet` ayın serisi (eskiden yeniye). */
export function monthlyTrend(items: readonly SpendItem[], sonAy: YearMonth, adet: number): MonthPoint[] {
  const out: MonthPoint[] = [];
  for (let i = adet - 1; i >= 0; i--) {
    const ay = addMonths(sonAy, -i);
    const { gelir, gider } = monthTotals(items, ay);
    out.push({ ay, gelir, gider, net: gelir - gider, tasarruf: savingsRate(gelir, gider) });
  }
  return out;
}

export interface CategoryShare {
  category_id: number;
  tutar: number;
  /** ay içindeki toplamdaki payı, 0..1 */
  pay: number;
  /** bir önceki ayın tutarı */
  onceki: number;
}

/** Bir ayın kategori dağılımı (büyükten küçüğe), bir önceki ayla birlikte. */
export function categoryBreakdown(items: readonly SpendItem[], ay: YearMonth, yon: 'gider' | 'gelir' = 'gider'): CategoryShare[] {
  const sum = (m: YearMonth): Map<number, number> => {
    const map = new Map<number, number>();
    for (const it of items) {
      if (it.ay === m && it.yon === yon) map.set(it.category_id, (map.get(it.category_id) ?? 0) + it.tutar);
    }
    return map;
  };
  const now = sum(ay);
  const prev = sum(addMonths(ay, -1));
  const total = [...now.values()].reduce((a, b) => a + b, 0);
  return [...now.entries()]
    .map(([category_id, tutar]) => ({ category_id, tutar, pay: total > 0 ? tutar / total : 0, onceki: prev.get(category_id) ?? 0 }))
    .sort((a, b) => b.tutar - a.tutar || a.category_id - b.category_id);
}

export interface Averages {
  /** ortalamaya giren ay sayısı (veri olan ilk aydan önceki aylar sayılmaz) */
  ayAdedi: number;
  gelir: number;
  gider: number;
  tasarruf: number | null;
}

/**
 * Bugünkü aydan önceki `adet` ayın aylık ortalaması. Henüz bitmediği için içinde bulunulan ay dahil değildir.
 * Veri olan ilk aydan önceki aylar ortalamayı düşürmesin diye sayılmaz. Hiç veri yoksa ayAdedi 0 olur.
 */
export function averages(items: readonly SpendItem[], bugunAy: YearMonth, adet: number): Averages {
  const first = items.reduce<YearMonth | null>((m, it) => (m === null || it.ay < m ? it.ay : m), null);
  let gelir = 0;
  let gider = 0;
  let n = 0;
  for (let i = 1; i <= adet; i++) {
    const ay = addMonths(bugunAy, -i);
    if (first === null || ay < first) break;
    const t = monthTotals(items, ay);
    gelir += t.gelir;
    gider += t.gider;
    n++;
  }
  if (n === 0) return { ayAdedi: 0, gelir: 0, gider: 0, tasarruf: null };
  const g = Math.round(gelir / n);
  const d = Math.round(gider / n);
  return { ayAdedi: n, gelir: g, gider: d, tasarruf: savingsRate(g, d) };
}

export interface YearComparison {
  yil: number;
  /** Ocak'tan bu aya kadar */
  ayAdedi: number;
  buYil: { gelir: number; gider: number };
  gecenYil: { gelir: number; gider: number };
}

/** Yılbaşından `ay` sonuna kadarki toplamları geçen yılın aynı dönemiyle karşılaştırır. */
export function yearComparison(items: readonly SpendItem[], ay: YearMonth): YearComparison {
  const yil = Number(ay.slice(0, 4));
  const m = Number(ay.slice(5, 7));
  const buYil = { gelir: 0, gider: 0 };
  const gecenYil = { gelir: 0, gider: 0 };
  for (const it of items) {
    const y = Number(it.ay.slice(0, 4));
    const mm = Number(it.ay.slice(5, 7));
    if (mm > m) continue;
    const hedef = y === yil ? buYil : y === yil - 1 ? gecenYil : null;
    if (!hedef) continue;
    if (it.yon === 'gelir') hedef.gelir += it.tutar;
    else hedef.gider += it.tutar;
  }
  return { yil, ayAdedi: m, buYil, gecenYil };
}

/** Yüzde değişim; önceki 0 ise null. */
export function percentChange(simdi: number, onceki: number): number | null {
  return onceki > 0 ? (simdi - onceki) / onceki : null;
}
