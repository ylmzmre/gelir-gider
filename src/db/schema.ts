// Veritabanı şeması. Her sürüm bir migration'dır ve yalnızca bir kez çalışır.
// Mevcut bir migration'ı değiştirme; değişiklik için yeni sürüm ekle.
//
// Kurallar:
// - Tutarlar kuruş cinsinden tam sayı (INTEGER).
// - Tarihler 'YYYY-MM-DD', aylar 'YYYY-MM' metni.

export const DATABASE_VERSION = 4;

export const SCHEMA_V1: string[] = [
  `CREATE TABLE source (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ad TEXT NOT NULL UNIQUE,
    tur TEXT NOT NULL CHECK (tur IN ('kart', 'taksit', 'nakit')),
    -- Kart alanları (kart olmayanlarda boş)
    varsayilan_kesim INTEGER CHECK (varsayilan_kesim BETWEEN 1 AND 31),
    kesim_ayin_son_gunu INTEGER NOT NULL DEFAULT 0 CHECK (kesim_ayin_son_gunu IN (0, 1)),
    odeme_gecikme_gun INTEGER CHECK (odeme_gecikme_gun >= 0),
    gercek_limit INTEGER CHECK (gercek_limit >= 0),
    guncel_kullanilan_limit INTEGER CHECK (guncel_kullanilan_limit >= 0),
    limit_guncelleme_tarihi TEXT,
    kisisel_aylik_limit INTEGER CHECK (kisisel_aylik_limit >= 0),
    kisisel_borc_limit INTEGER CHECK (kisisel_borc_limit >= 0),
    -- Taksit planı alanı
    vade_gunu INTEGER CHECK (vade_gunu BETWEEN 1 AND 31),
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
    sira INTEGER NOT NULL DEFAULT 0
  )`,

  // Bir kartın bir aya ait gerçek ekstre tarihleri. 'ay' kesim tarihinin ayıdır.
  // Satırı olmayan ay için kartın varsayılan kuralı kullanılır (tahmini tarih).
  `CREATE TABLE statement (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
    ay TEXT NOT NULL CHECK (ay GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
    kesim_tarihi TEXT NOT NULL,
    son_odeme_tarihi TEXT NOT NULL,
    UNIQUE (source_id, ay)
  )`,

  `CREATE TABLE category (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ad TEXT NOT NULL,
    yon TEXT NOT NULL CHECK (yon IN ('gelir', 'gider')),
    renk TEXT,
    sira INTEGER NOT NULL DEFAULT 0,
    UNIQUE (ad, yon)
  )`,

  `CREATE TABLE recurring_rule (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ad TEXT NOT NULL,
    tutar INTEGER NOT NULL CHECK (tutar > 0),
    yon TEXT NOT NULL CHECK (yon IN ('gelir', 'gider')),
    category_id INTEGER NOT NULL REFERENCES category(id),
    source_id INTEGER NOT NULL REFERENCES source(id),
    ayin_gunu INTEGER NOT NULL CHECK (ayin_gunu BETWEEN 1 AND 31),
    baslangic TEXT NOT NULL,
    bitis TEXT
  )`,

  // Tek giriş noktası. Tüm görünümler bu tablodan türetilir.
  `CREATE TABLE entry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tarih TEXT NOT NULL,
    tutar INTEGER NOT NULL CHECK (tutar > 0),
    yon TEXT NOT NULL CHECK (yon IN ('gelir', 'gider')),
    category_id INTEGER NOT NULL REFERENCES category(id),
    source_id INTEGER NOT NULL REFERENCES source(id),
    aciklama TEXT,
    taksit_sayisi INTEGER NOT NULL DEFAULT 1 CHECK (taksit_sayisi >= 1),
    ilk_vade_tarihi TEXT,
    recurring_rule_id INTEGER REFERENCES recurring_rule(id) ON DELETE SET NULL,
    olusturma TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX idx_entry_tarih ON entry (tarih)`,
  `CREATE INDEX idx_entry_source_tarih ON entry (source_id, tarih)`,

  `CREATE TABLE budget (
    category_id INTEGER NOT NULL REFERENCES category(id) ON DELETE CASCADE,
    ay TEXT NOT NULL,
    tutar INTEGER NOT NULL CHECK (tutar >= 0),
    PRIMARY KEY (category_id, ay)
  )`,

  `CREATE TABLE alert_state (
    kural_kodu TEXT NOT NULL,
    ilgili_id INTEGER NOT NULL,
    ay TEXT NOT NULL,
    son_gosterim TEXT NOT NULL,
    PRIMARY KEY (kural_kodu, ilgili_id, ay)
  )`,

  // Tek satırlık ayar tablosu.
  `CREATE TABLE settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    bildirim_saati TEXT NOT NULL DEFAULT '10:00',
    varsayilan_gorunum TEXT NOT NULL DEFAULT 'nakit_akisi' CHECK (varsayilan_gorunum IN ('nakit_akisi', 'harcama')),
    odeme_hatirlatma_gun INTEGER NOT NULL DEFAULT 3,
    limit_esik_1 INTEGER NOT NULL DEFAULT 80,
    limit_esik_2 INTEGER NOT NULL DEFAULT 90,
    limit_esik_3 INTEGER NOT NULL DEFAULT 100
  )`,
  `INSERT INTO settings (id) VALUES (1)`,
];

// Sürüm 2: tekrarlayan kalemler. Her tekrarlayan kural ay başına en fazla bir kalem üretir.
// Kullanıcı üretilen kalemi silerse o ay 'recurring_skip' ile işaretlenir, yeniden üretilmez.
export const SCHEMA_V2: string[] = [
  `ALTER TABLE entry ADD COLUMN recurring_ay TEXT`,
  `CREATE UNIQUE INDEX idx_entry_recurring ON entry (recurring_rule_id, recurring_ay)
     WHERE recurring_rule_id IS NOT NULL AND recurring_ay IS NOT NULL`,
  `CREATE TABLE recurring_skip (
    recurring_rule_id INTEGER NOT NULL REFERENCES recurring_rule(id) ON DELETE CASCADE,
    ay TEXT NOT NULL,
    PRIMARY KEY (recurring_rule_id, ay)
  )`,
];

// Sürüm 3: görünüm tercihi (sistem / açık / koyu).
export const SCHEMA_V3: string[] = [
  `ALTER TABLE settings ADD COLUMN tema TEXT NOT NULL DEFAULT 'sistem' CHECK (tema IN ('sistem', 'acik', 'koyu'))`,
];

// Sürüm 4: bildirim anahtarları (K6 son ödeme/taksit hatırlatması, K7 aylık yedek hatırlatması).
// Saat ve gün sayısı için settings.bildirim_saati ve settings.odeme_hatirlatma_gun zaten vardı.
export const SCHEMA_V4: string[] = [
  `ALTER TABLE settings ADD COLUMN bildirim_k6 INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE settings ADD COLUMN bildirim_k7 INTEGER NOT NULL DEFAULT 1`,
];
