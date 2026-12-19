// Tutarlar veritabanında kuruş cinsinden tam sayı olarak saklanır.
// Böylece TL hesaplarında ondalık yuvarlama hatası olmaz.

/** Lira cinsinden tutarı kuruşa çevirir: tl(53000) -> 5300000 */
export function tl(lira: number): number {
  return Math.round(lira * 100);
}

/**
 * Kullanıcının yazdığı tutarı kuruşa çevirir. Geçersizse null döner.
 * Kabul edilenler: "1500", "1.500", "1.234,50", "1234,5", "12.5", "1.500 TL".
 * Türkçe yazım esas alınır: nokta binlik, virgül ondalık ayracıdır.
 * Noktadan sonra tam üç hane varsa ve virgül yoksa nokta binlik ayracı sayılır.
 */
export function parseTL(input: string): number | null {
  const text = input.replace(/tl/gi, '').replace(/\s/g, '');
  if (!text) return null;

  let normalized: string;
  if (text.includes(',')) {
    if (text.split(',').length > 2) return null;
    normalized = text.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, '');
  } else {
    normalized = text;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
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

/** 123450 -> '1234,50' (binlik ayraçsız, parseTL ile tekrar okunabilir). Metin kutularını doldurmak için. */
export function kurusToInput(kurus: number): string {
  const lira = Math.floor(kurus / 100);
  const kr = kurus % 100;
  return kr === 0 ? String(lira) : `${lira},${String(kr).padStart(2, '0')}`;
}
