import type { SFSymbol } from 'sf-symbols-typescript';

// Canlı, ayırt edilebilir renkler. Kategori ve kaynaklar bu paletten renk alır.
export const PALETTE = [
  '#5B5BF0',
  '#10B981',
  '#F59E0B',
  '#EF4465',
  '#06B6D4',
  '#8B5CF6',
  '#F97316',
  '#14B8A6',
  '#EC4899',
  '#84CC16',
  '#3B82F6',
  '#A855F7',
];

export function colorById(id: number): string {
  return PALETTE[Math.abs(id) % PALETTE.length];
}

const SOURCE_COLORS: Record<string, string> = {
  Vakıfbank: '#F59E0B',
  Bonus: '#10B981',
  Axess: '#F97316',
  Enpara: '#8B5CF6',
  'Okul taksidi': '#3B82F6',
  Nakit: '#64748B',
};

export function sourceColor(ad: string, id: number): string {
  return SOURCE_COLORS[ad] ?? colorById(id);
}

const CATEGORY_ICONS: Record<string, SFSymbol> = {
  Market: 'cart.fill',
  'Yeme-içme': 'fork.knife',
  Kira: 'house.fill',
  Faturalar: 'bolt.fill',
  'İnternet ve telefon': 'wifi',
  Ulaşım: 'bus.fill',
  Akaryakıt: 'fuelpump.fill',
  Sağlık: 'cross.case.fill',
  Eğitim: 'graduationcap.fill',
  Giyim: 'tshirt.fill',
  'Ev ve yaşam': 'sofa.fill',
  Abonelikler: 'repeat',
  Eğlence: 'gamecontroller.fill',
  Seyahat: 'airplane',
  'Kişisel bakım': 'scissors',
  'Hediye ve bağış': 'gift.fill',
  'Vergi ve harçlar': 'building.columns.fill',
  Diğer: 'ellipsis',
  Maaş: 'banknote.fill',
  'Ek gelir': 'plus.circle.fill',
  'Kira geliri': 'key.fill',
  'Yatırım getirisi': 'chart.line.uptrend.xyaxis',
  'Diğer gelir': 'ellipsis',
};

export function categoryIcon(ad: string): SFSymbol {
  return CATEGORY_ICONS[ad] ?? 'tag.fill';
}

export function sourceIcon(tur: 'kart' | 'taksit' | 'nakit'): SFSymbol {
  return tur === 'kart' ? 'creditcard.fill' : tur === 'taksit' ? 'calendar' : 'banknote.fill';
}
