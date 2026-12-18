// Tutarlar veritabanında kuruş cinsinden tam sayı olarak saklanır.
// Böylece TL hesaplarında ondalık yuvarlama hatası olmaz.

/** Lira cinsinden tutarı kuruşa çevirir: tl(53000) -> 5300000 */
export function tl(lira: number): number {
  return Math.round(lira * 100);
}

/** Kuruşu "53.000 TL" ya da "1.234,50 TL" biçiminde gösterir. */
export function formatTL(kurus: number | null | undefined): string {
  if (kurus === null || kurus === undefined) return '-';
  const negative = kurus < 0;
  const abs = Math.abs(kurus);
  const lira = Math.floor(abs / 100);
  const kr = abs % 100;
  const liraText = String(lira).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const text = kr === 0 ? liraText : `${liraText},${String(kr).padStart(2, '0')}`;
  return `${negative ? '-' : ''}${text} TL`;
}
