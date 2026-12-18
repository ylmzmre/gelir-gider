import { addMonths, makeDate, ymOf, type ISODate, type YearMonth } from './dates';
import {
  makeStatementResolver,
  type CardRule,
  type StatementOverride,
  type StatementResolver,
} from './statements';

// Aynı kalem kayıtlarından iki görünüm üretilir:
// - Harcama görünümü: davranışını analiz eder (ne zaman harcadın).
// - Nakit akışı görünümü: ay sonu cebinde ne kalır (para ne zaman çıktı).
// Tutarlar kuruş cinsinden tam sayıdır.

export interface SourceInfo {
  id: number;
  tur: 'kart' | 'taksit' | 'nakit';
  /** tur = 'kart' ise zorunlu */
  rule?: CardRule;
  /** tur = 'taksit' ise: her taksidin vade günü */
  vade_gunu?: number | null;
}

export interface EntryInfo {
  id: number;
  tarih: ISODate;
  tutar: number;
  yon: 'gelir' | 'gider';
  category_id: number;
  source_id: number;
  taksit_sayisi: number;
  ilk_vade_tarihi: ISODate | null;
}

export interface StatementRowInfo extends StatementOverride {
  source_id: number;
}

/** Tutarı n eşit parçaya böler. Kuruş farkı ilk taksite eklenir. */
export function splitInstallments(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + remainder : base));
}

/** Taksit planı kaynağında (okul taksidi gibi) her taksidin vade tarihi. */
export function planDueDates(entry: EntryInfo, vadeGunu: number): ISODate[] {
  const first = entry.ilk_vade_tarihi ?? entry.tarih;
  return Array.from({ length: entry.taksit_sayisi }, (_, i) =>
    i === 0 ? first : makeDate(addMonths(ymOf(first), i), vadeGunu),
  );
}

function sourceMap(sources: readonly SourceInfo[]): Map<number, SourceInfo> {
  return new Map(sources.map((s) => [s.id, s]));
}

function mustGet(map: Map<number, SourceInfo>, id: number): SourceInfo {
  const s = map.get(id);
  if (!s) throw new Error(`Bilinmeyen kaynak: ${id}`);
  return s;
}

// ---------------------------------------------------------------- Harcama görünümü

export interface SpendItem {
  entryId: number;
  ay: YearMonth;
  tarih: ISODate;
  yon: 'gelir' | 'gider';
  tutar: number;
  category_id: number;
  source_id: number;
}

/**
 * Harcama görünümü:
 * - Gider, kalem tarihinin ayında ve tutarın tamamıyla sayılır (kartla ve taksitli alım dahil).
 * - Taksit planı kaynağında (alım tarihi yok) her taksit kendi vade ayında sayılır.
 * - Kart ekstre ödemesi harcama değildir, bu yüzden hiç üretilmez.
 */
export function spendingItems(
  entries: readonly EntryInfo[],
  sources: readonly SourceInfo[],
): SpendItem[] {
  const map = sourceMap(sources);
  const items: SpendItem[] = [];
  for (const e of entries) {
    const src = mustGet(map, e.source_id);
    const base = {
      entryId: e.id,
      yon: e.yon,
      category_id: e.category_id,
      source_id: e.source_id,
    };
    if (e.yon === 'gider' && src.tur === 'taksit') {
      const dates = planDueDates(e, src.vade_gunu ?? Number(e.tarih.slice(8, 10)));
      const parts = splitInstallments(e.tutar, e.taksit_sayisi);
      dates.forEach((tarih, i) => items.push({ ...base, ay: ymOf(tarih), tarih, tutar: parts[i] }));
    } else {
      items.push({ ...base, ay: ymOf(e.tarih), tarih: e.tarih, tutar: e.tutar });
    }
  }
  return items;
}

// ---------------------------------------------------------------- Nakit akışı görünümü

export type CashKind = 'gelir' | 'nakit_gider' | 'kart_odemesi' | 'taksit_odemesi';

export interface CashItem {
  kind: CashKind;
  /** Paranın çıktığı (ya da girdiği) ay */
  ay: YearMonth;
  tarih: ISODate;
  tutar: number;
  source_id: number;
  /** gelir, nakit_gider ve taksit_odemesi için: hangi kalemden geldiği */
  entryId?: number;
  /** kart_odemesi için: hangi ayın ekstresi */
  ekstreAy?: YearMonth;
  /** kart_odemesi için: tarih varsayılan kuraldan tahmin edildi mi */
  tahmini?: boolean;
}

/**
 * Nakit akışı görünümü:
 * - Gelir ve nakit gider kalem tarihinde sayılır.
 * - Kart harcaması ekstreye düşer ve ekstrenin son ödeme tarihinde çıkar. Aynı kartın aynı
 *   ekstresindeki tüm harcamalar tek bir "kart_odemesi" satırında toplanır.
 * - Taksitli kart alımı taksit sayısı kadar ardışık ekstreye bölünür.
 * - Taksit planı kaynağı (okul taksidi) her ay kendi vade gününde çıkar.
 */
export function cashFlowItems(
  entries: readonly EntryInfo[],
  sources: readonly SourceInfo[],
  statementRows: readonly StatementRowInfo[] = [],
): CashItem[] {
  const map = sourceMap(sources);
  const resolvers = new Map<number, StatementResolver>();
  const resolverFor = (src: SourceInfo): StatementResolver => {
    let r = resolvers.get(src.id);
    if (!r) {
      if (!src.rule) throw new Error(`Kart kuralı eksik: kaynak ${src.id}`);
      r = makeStatementResolver(
        src.rule,
        statementRows.filter((s) => s.source_id === src.id),
      );
      resolvers.set(src.id, r);
    }
    return r;
  };

  const items: CashItem[] = [];
  const cardPayments = new Map<string, CashItem>();

  for (const e of entries) {
    const src = mustGet(map, e.source_id);

    if (e.yon === 'gelir') {
      items.push({ kind: 'gelir', ay: ymOf(e.tarih), tarih: e.tarih, tutar: e.tutar, source_id: src.id, entryId: e.id });
      continue;
    }

    if (src.tur === 'nakit') {
      items.push({ kind: 'nakit_gider', ay: ymOf(e.tarih), tarih: e.tarih, tutar: e.tutar, source_id: src.id, entryId: e.id });
    } else if (src.tur === 'taksit') {
      const dates = planDueDates(e, src.vade_gunu ?? Number(e.tarih.slice(8, 10)));
      const parts = splitInstallments(e.tutar, e.taksit_sayisi);
      dates.forEach((tarih, i) =>
        items.push({ kind: 'taksit_odemesi', ay: ymOf(tarih), tarih, tutar: parts[i], source_id: src.id, entryId: e.id }),
      );
    } else {
      const resolver = resolverFor(src);
      const first = resolver.forDate(e.tarih);
      const parts = splitInstallments(e.tutar, e.taksit_sayisi);
      parts.forEach((part, i) => {
        const st = i === 0 ? first : resolver.forMonth(addMonths(first.ay, i));
        const key = `${src.id}|${st.ay}`;
        const existing = cardPayments.get(key);
        if (existing) {
          existing.tutar += part;
        } else {
          cardPayments.set(key, {
            kind: 'kart_odemesi',
            ay: ymOf(st.sonOdeme),
            tarih: st.sonOdeme,
            tutar: part,
            source_id: src.id,
            ekstreAy: st.ay,
            tahmini: st.tahmini,
          });
        }
      });
    }
  }

  return [...items, ...cardPayments.values()].sort(
    (a, b) => a.tarih.localeCompare(b.tarih) || a.source_id - b.source_id,
  );
}

// ---------------------------------------------------------------- Ay özeti

export interface MonthSummary {
  gelir: number;
  gider: number;
  net: number;
}

export function summarizeSpending(items: readonly SpendItem[], ay: YearMonth): MonthSummary {
  let gelir = 0;
  let gider = 0;
  for (const it of items) {
    if (it.ay !== ay) continue;
    if (it.yon === 'gelir') gelir += it.tutar;
    else gider += it.tutar;
  }
  return { gelir, gider, net: gelir - gider };
}

export function summarizeCashFlow(items: readonly CashItem[], ay: YearMonth): MonthSummary {
  let gelir = 0;
  let gider = 0;
  for (const it of items) {
    if (it.ay !== ay) continue;
    if (it.kind === 'gelir') gelir += it.tutar;
    else gider += it.tutar;
  }
  return { gelir, gider, net: gelir - gider };
}
