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

const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** '2026-12-19' -> '19 Aralık, Cumartesi' */
export function dayLabel(iso: string): string {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
  return `${Number(iso.slice(8, 10))} ${AYLAR[Number(iso.slice(5, 7)) - 1]}, ${GUNLER[d.getUTCDay()]}`;
}
