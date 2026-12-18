const AYLAR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

/** '2026-12' -> 'Aralık 2026' */
export function monthLabel(ym: string): string {
  return `${AYLAR[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
}

/** '2027-01-05' -> '05.01.2027' */
export function formatDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}
