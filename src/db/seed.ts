import type { SQLiteDatabase } from 'expo-sqlite';

import { tl } from '@/lib/money';

// İlk kurulumda veritabanına konan başlangıç verisi.
// Hepsi uygulamada sonradan değiştirilebilir.

type SourceSeed = {
  ad: string;
  tur: 'kart' | 'taksit' | 'nakit';
  varsayilanKesim?: number;
  kesimAyinSonGunu?: boolean;
  odemeGecikmeGun?: number;
  limitTl?: number; // gerçek limit; kişisel limitler şimdilik aynı alınır
  vadeGunu?: number;
};

const SOURCES: SourceSeed[] = [
  { ad: 'Vakıfbank', tur: 'kart', varsayilanKesim: 24, odemeGecikmeGun: 10, limitTl: 53000 },
  { ad: 'Bonus', tur: 'kart', varsayilanKesim: 24, odemeGecikmeGun: 10, limitTl: 55000 },
  { ad: 'Axess', tur: 'kart', varsayilanKesim: 24, odemeGecikmeGun: 10, limitTl: 2000 },
  { ad: 'Enpara', tur: 'kart', kesimAyinSonGunu: true, odemeGecikmeGun: 10, limitTl: 5000 },
  { ad: 'Okul taksidi', tur: 'taksit', vadeGunu: 5 },
  { ad: 'Nakit', tur: 'nakit' },
];

const GIDER_KATEGORILERI = [
  'Market',
  'Yeme-içme',
  'Kira',
  'Faturalar',
  'İnternet ve telefon',
  'Ulaşım',
  'Akaryakıt',
  'Sağlık',
  'Eğitim',
  'Giyim',
  'Ev ve yaşam',
  'Abonelikler',
  'Eğlence',
  'Seyahat',
  'Kişisel bakım',
  'Hediye ve bağış',
  'Vergi ve harçlar',
  'Diğer',
];

const GELIR_KATEGORILERI = ['Maaş', 'Ek gelir', 'Kira geliri', 'Yatırım getirisi', 'Diğer gelir'];

// Bilinen gerçek ekstre tarihleri (Vakıfbank, Bonus, Axess).
// Diğer aylar için kartın varsayılan kuralı kullanılır ve tarih "tahmini" sayılır.
const BILINEN_EKSTRELER = [
  { ay: '2026-11', kesim: '2026-11-23', sonOdeme: '2026-12-03' },
  { ay: '2026-12', kesim: '2026-12-25', sonOdeme: '2027-01-05' },
];
const EKSTRESI_BILINEN_KARTLAR = ['Vakıfbank', 'Bonus', 'Axess'];

export async function seedInitialData(db: SQLiteDatabase): Promise<void> {
  for (const [i, s] of SOURCES.entries()) {
    const limit = s.limitTl === undefined ? null : tl(s.limitTl);
    await db.runAsync(
      `INSERT INTO source (ad, tur, varsayilan_kesim, kesim_ayin_son_gunu, odeme_gecikme_gun,
         gercek_limit, kisisel_aylik_limit, kisisel_borc_limit, vade_gunu, sira)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.ad,
        s.tur,
        s.varsayilanKesim ?? null,
        s.kesimAyinSonGunu ? 1 : 0,
        s.odemeGecikmeGun ?? null,
        limit,
        limit,
        limit,
        s.vadeGunu ?? null,
        i,
      ],
    );
  }

  for (const [i, ad] of GIDER_KATEGORILERI.entries()) {
    await db.runAsync(`INSERT INTO category (ad, yon, sira) VALUES (?, 'gider', ?)`, [ad, i]);
  }
  for (const [i, ad] of GELIR_KATEGORILERI.entries()) {
    await db.runAsync(`INSERT INTO category (ad, yon, sira) VALUES (?, 'gelir', ?)`, [ad, i]);
  }

  for (const kart of EKSTRESI_BILINEN_KARTLAR) {
    for (const e of BILINEN_EKSTRELER) {
      await db.runAsync(
        `INSERT INTO statement (source_id, ay, kesim_tarihi, son_odeme_tarihi)
         SELECT id, ?, ?, ? FROM source WHERE ad = ?`,
        [e.ay, e.kesim, e.sonOdeme, kart],
      );
    }
  }

  // Okul taksidi: toplam 220.000 TL, 10 taksit, ilk taksit Eylül 2026, vade günü ayın 5'i.
  await db.runAsync(
    `INSERT INTO entry (tarih, tutar, yon, category_id, source_id, aciklama, taksit_sayisi, ilk_vade_tarihi)
     SELECT '2026-09-05', ?, 'gider',
            (SELECT id FROM category WHERE ad = 'Eğitim' AND yon = 'gider'),
            (SELECT id FROM source WHERE ad = 'Okul taksidi'),
            'Okul taksidi (10 taksit)', 10, '2026-09-05'`,
    [tl(220000)],
  );
}
