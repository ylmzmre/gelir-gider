import { addDays, addMonths, lastDayOfMonth, makeDate, ymOf, type ISODate, type YearMonth } from './dates';

/** Kartın varsayılan ekstre kuralı (source tablosundan). */
export interface CardRule {
  varsayilan_kesim: number | null;
  kesim_ayin_son_gunu: number | boolean;
  odeme_gecikme_gun: number | null;
}

/** statement tablosundaki gerçek (girilmiş) ekstre tarihleri. */
export interface StatementOverride {
  ay: YearMonth; // kesim tarihinin ayı
  kesim_tarihi: ISODate;
  son_odeme_tarihi: ISODate;
}

export interface StatementDates {
  ay: YearMonth;
  kesim: ISODate;
  sonOdeme: ISODate;
  /** true: tarihler kartın varsayılan kuralından tahmin edildi, gerçek tarih girilmedi. */
  tahmini: boolean;
}

export const VARSAYILAN_ODEME_GECIKMESI = 10;

export interface StatementResolver {
  /** Verilen ayın ekstresi (ay = kesim tarihinin ayı). */
  forMonth(ay: YearMonth): StatementDates;
  /** Bu tarihteki harcamanın düştüğü ekstre: kesim tarihi harcama tarihine eşit veya sonra olan ilk ekstre. */
  forDate(tarih: ISODate): StatementDates;
}

export function makeStatementResolver(
  rule: CardRule,
  overrides: readonly StatementOverride[] = [],
): StatementResolver {
  const byMonth = new Map(overrides.map((o) => [o.ay, o]));
  const gecikme = rule.odeme_gecikme_gun ?? VARSAYILAN_ODEME_GECIKMESI;

  function forMonth(ay: YearMonth): StatementDates {
    const real = byMonth.get(ay);
    if (real) {
      return { ay, kesim: real.kesim_tarihi, sonOdeme: real.son_odeme_tarihi, tahmini: false };
    }
    let kesim: ISODate;
    if (rule.kesim_ayin_son_gunu) {
      kesim = lastDayOfMonth(ay);
    } else if (rule.varsayilan_kesim) {
      kesim = makeDate(ay, rule.varsayilan_kesim);
    } else {
      throw new Error('Kartın ne varsayılan kesim günü ne de "ayın son günü" kuralı tanımlı.');
    }
    return { ay, kesim, sonOdeme: addDays(kesim, gecikme), tahmini: true };
  }

  function forDate(tarih: ISODate): StatementDates {
    const ay = ymOf(tarih);
    const buAy = forMonth(ay);
    return tarih <= buAy.kesim ? buAy : forMonth(addMonths(ay, 1));
  }

  return { forMonth, forDate };
}

/** Verilen aydan başlayarak ardışık `count` ayın ekstresi (örneğin bir önceki ay + bu ay + sonraki iki ay). */
export function statementsFrom(
  resolver: StatementResolver,
  firstAy: YearMonth,
  count: number,
): StatementDates[] {
  return Array.from({ length: count }, (_, i) => resolver.forMonth(addMonths(firstAy, i)));
}
