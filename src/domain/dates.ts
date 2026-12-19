// Tarih aritmetiği. Saat dilimi karışmasın diye her şey UTC üzerinden yapılır
// ve tarihler 'YYYY-MM-DD', aylar 'YYYY-MM' metni olarak taşınır.

export type ISODate = string; // 'YYYY-MM-DD'
export type YearMonth = string; // 'YYYY-MM'

/** month: 1-12 */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function ymOf(date: ISODate): YearMonth {
  return date.slice(0, 7);
}

function parseYM(ym: YearMonth): { year: number; month: number } {
  return { year: Number(ym.slice(0, 4)), month: Number(ym.slice(5, 7)) };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const { year, month } = parseYM(ym);
  const index = year * 12 + (month - 1) + n;
  return `${Math.floor(index / 12)}-${pad((((index % 12) + 12) % 12) + 1)}`;
}

/** Ayın verilen gününü döndürür. Gün o ayda yoksa (31, 30 vb.) ayın son günüdür. */
export function makeDate(ym: YearMonth, day: number): ISODate {
  const { year, month } = parseYM(ym);
  return `${ym}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

export function lastDayOfMonth(ym: YearMonth): ISODate {
  const { year, month } = parseYM(ym);
  return makeDate(ym, daysInMonth(year, month));
}

export function addDays(date: ISODate, n: number): ISODate {
  const d = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))),
  );
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Telefonun yerel saatine göre bugünün tarihi. */
export function todayISO(now: Date = new Date()): ISODate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Geçerli bir 'YYYY-MM-DD' tarihi mi? (takvimde var mı: 2026-02-30 geçersizdir) */
export function isValidISODate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** b - a, gün olarak (b, a'dan sonraysa pozitif). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const t = (d: ISODate) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86400000);
}
