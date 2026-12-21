// Kaynak ve kategori yönetimi: ekleme, yeniden adlandırma, pasifleştirme, silme.
// Doğrulamalar burada; ekranlar yalnızca bu fonksiyonları çağırır.

import type { SQLiteDatabase } from 'expo-sqlite';

import type { SourceRow } from './queries';

export const MAX_AD = 30;

type Yon = 'gelir' | 'gider';
type Tur = 'kart' | 'taksit' | 'nakit';

function cleanName(ad: string): string {
  const t = ad.trim().replace(/\s+/g, ' ');
  if (t === '') throw new Error('Ad boş olamaz.');
  if (t.length > MAX_AD) throw new Error(`Ad en fazla ${MAX_AD} karakter olabilir.`);
  return t;
}

/** Büyük/küçük harf ve Türkçe İ/ı farkını yok sayarak karşılaştırmak için. */
function key(s: string): string {
  return s.toLocaleLowerCase('tr-TR');
}

// ---------------------------------------------------------------- Kategoriler

export interface CategoryUsage {
  kalem: number;
  tekrarlayan: number;
}

export async function categoryUsage(db: SQLiteDatabase, id: number): Promise<CategoryUsage> {
  const e = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM entry WHERE category_id = ?', [id]);
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM recurring_rule WHERE category_id = ?', [id]);
  return { kalem: e?.n ?? 0, tekrarlayan: r?.n ?? 0 };
}

async function assertCategoryNameFree(db: SQLiteDatabase, ad: string, yon: Yon, exceptId: number | null) {
  const rows = await db.getAllAsync<{ id: number; ad: string }>('SELECT id, ad FROM category WHERE yon = ?', [yon]);
  if (rows.some((r) => r.id !== exceptId && key(r.ad) === key(ad))) {
    throw new Error(`"${ad}" adlı bir ${yon} kategorisi zaten var.`);
  }
}

export async function addCategory(db: SQLiteDatabase, adInput: string, yon: Yon): Promise<number> {
  const ad = cleanName(adInput);
  await assertCategoryNameFree(db, ad, yon, null);
  const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sira) AS m FROM category');
  const r = await db.runAsync('INSERT INTO category (ad, yon, sira) VALUES (?, ?, ?)', [ad, yon, (max?.m ?? 0) + 1]);
  return r.lastInsertRowId;
}

export async function renameCategory(db: SQLiteDatabase, id: number, adInput: string): Promise<void> {
  const ad = cleanName(adInput);
  const row = await db.getFirstAsync<{ yon: Yon }>('SELECT yon FROM category WHERE id = ?', [id]);
  if (!row) throw new Error('Kategori bulunamadı.');
  await assertCategoryNameFree(db, ad, row.yon, id);
  await db.runAsync('UPDATE category SET ad = ? WHERE id = ?', [ad, id]);
}

/**
 * Kategoriyi siler. Kalem ya da tekrarlayan kural kullanıyorsa moveToId verilmelidir:
 * kayıtlar o kategoriye taşınır. Aynı yönde son kategori silinemez.
 */
export async function deleteCategory(db: SQLiteDatabase, id: number, moveToId?: number): Promise<void> {
  const row = await db.getFirstAsync<{ yon: Yon; ad: string }>('SELECT yon, ad FROM category WHERE id = ?', [id]);
  if (!row) throw new Error('Kategori bulunamadı.');
  const same = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM category WHERE yon = ?', [row.yon]);
  if ((same?.n ?? 0) <= 1) throw new Error(`Son ${row.yon} kategorisi silinemez.`);

  const usage = await categoryUsage(db, id);
  const used = usage.kalem + usage.tekrarlayan > 0;
  if (used && moveToId === undefined) {
    throw new Error(`${usage.kalem} kalem bu kategoriyi kullanıyor. Önce başka bir kategoriye taşı.`);
  }
  if (moveToId !== undefined) {
    if (moveToId === id) throw new Error('Kayıtlar aynı kategoriye taşınamaz.');
    const target = await db.getFirstAsync<{ yon: Yon }>('SELECT yon FROM category WHERE id = ?', [moveToId]);
    if (!target) throw new Error('Taşınacak kategori bulunamadı.');
    if (target.yon !== row.yon) throw new Error('Taşınacak kategori aynı yönde (gelir/gider) olmalı.');
  }
  await db.withTransactionAsync(async () => {
    if (moveToId !== undefined) {
      await db.runAsync('UPDATE entry SET category_id = ? WHERE category_id = ?', [moveToId, id]);
      await db.runAsync('UPDATE recurring_rule SET category_id = ? WHERE category_id = ?', [moveToId, id]);
    }
    await db.runAsync('DELETE FROM category WHERE id = ?', [id]); // bütçe satırları zincirleme silinir
  });
}

// ---------------------------------------------------------------- Kaynaklar

export interface SourceUsage {
  kalem: number;
  tekrarlayan: number;
}

export async function sourceUsage(db: SQLiteDatabase, id: number): Promise<SourceUsage> {
  const e = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM entry WHERE source_id = ?', [id]);
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM recurring_rule WHERE source_id = ?', [id]);
  return { kalem: e?.n ?? 0, tekrarlayan: r?.n ?? 0 };
}

export type SourceRules =
  | { tur: 'kart'; kesim: { gun: number } | { ayinSonGunu: true }; odemeGecikmeGun: number }
  | { tur: 'taksit'; vadeGunu: number }
  | { tur: 'nakit' };

function intIn(v: number, min: number, max: number, mesaj: string): number {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(mesaj);
  return v;
}

/** Kurallardan kaynak tablosundaki sütun değerlerini üretir (ve doğrular). */
function ruleColumns(rules: SourceRules) {
  if (rules.tur === 'kart') {
    const son = 'ayinSonGunu' in rules.kesim;
    return {
      varsayilan_kesim: son ? null : intIn((rules.kesim as { gun: number }).gun, 1, 31, 'Kesim günü 1 ile 31 arasında olmalı.'),
      kesim_ayin_son_gunu: son ? 1 : 0,
      odeme_gecikme_gun: intIn(rules.odemeGecikmeGun, 0, 60, 'Son ödeme farkı 0 ile 60 gün arasında olmalı.'),
      vade_gunu: null,
    };
  }
  if (rules.tur === 'taksit') {
    return {
      varsayilan_kesim: null,
      kesim_ayin_son_gunu: 0,
      odeme_gecikme_gun: null,
      vade_gunu: intIn(rules.vadeGunu, 1, 31, 'Vade günü 1 ile 31 arasında olmalı.'),
    };
  }
  return { varsayilan_kesim: null, kesim_ayin_son_gunu: 0, odeme_gecikme_gun: null, vade_gunu: null };
}

async function assertSourceNameFree(db: SQLiteDatabase, ad: string, exceptId: number | null) {
  const rows = await db.getAllAsync<{ id: number; ad: string }>('SELECT id, ad FROM source');
  if (rows.some((r) => r.id !== exceptId && key(r.ad) === key(ad))) {
    throw new Error(`"${ad}" adlı bir kaynak zaten var.`);
  }
}

export async function addSource(db: SQLiteDatabase, adInput: string, rules: SourceRules): Promise<number> {
  const ad = cleanName(adInput);
  await assertSourceNameFree(db, ad, null);
  const c = ruleColumns(rules);
  const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sira) AS m FROM source');
  const r = await db.runAsync(
    `INSERT INTO source (ad, tur, varsayilan_kesim, kesim_ayin_son_gunu, odeme_gecikme_gun, vade_gunu, aktif, sira)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    [ad, rules.tur, c.varsayilan_kesim, c.kesim_ayin_son_gunu, c.odeme_gecikme_gun, c.vade_gunu, (max?.m ?? 0) + 1],
  );
  return r.lastInsertRowId;
}

export async function renameSource(db: SQLiteDatabase, id: number, adInput: string): Promise<void> {
  const ad = cleanName(adInput);
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM source WHERE id = ?', [id]);
  if (!row) throw new Error('Kaynak bulunamadı.');
  await assertSourceNameFree(db, ad, id);
  await db.runAsync('UPDATE source SET ad = ? WHERE id = ?', [ad, id]);
}

/** Türü değiştirmeden kesim/vade kurallarını günceller. */
export async function updateSourceRules(db: SQLiteDatabase, id: number, rules: SourceRules): Promise<void> {
  const row = await db.getFirstAsync<{ tur: Tur }>('SELECT tur FROM source WHERE id = ?', [id]);
  if (!row) throw new Error('Kaynak bulunamadı.');
  if (row.tur !== rules.tur) throw new Error('Kaynağın türü değiştirilemez.');
  const c = ruleColumns(rules);
  await db.runAsync(
    `UPDATE source SET varsayilan_kesim = ?, kesim_ayin_son_gunu = ?, odeme_gecikme_gun = ?, vade_gunu = ? WHERE id = ?`,
    [c.varsayilan_kesim, c.kesim_ayin_son_gunu, c.odeme_gecikme_gun, c.vade_gunu, id],
  );
}

async function assertNotLastActiveCash(db: SQLiteDatabase, id: number, tur: Tur) {
  if (tur !== 'nakit') return;
  const other = await db.getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM source WHERE tur = 'nakit' AND aktif = 1 AND id <> ?",
    [id],
  );
  if ((other?.n ?? 0) === 0) throw new Error('Son nakit kaynağı kaldırılamaz: gelirler nakit kaynağa girilir.');
}

/** Pasif kaynak, giriş formlarında ve kartlar ekranında görünmez; geçmiş kalemleri korunur. */
export async function setSourceActive(db: SQLiteDatabase, id: number, aktif: boolean): Promise<void> {
  const row = await db.getFirstAsync<{ tur: Tur }>('SELECT tur FROM source WHERE id = ?', [id]);
  if (!row) throw new Error('Kaynak bulunamadı.');
  if (!aktif) await assertNotLastActiveCash(db, id, row.tur);
  await db.runAsync('UPDATE source SET aktif = ? WHERE id = ?', [aktif ? 1 : 0, id]);
}

/** Yalnızca hiç kalemi olmayan kaynak silinir; diğerleri pasifleştirilir. */
export async function deleteSource(db: SQLiteDatabase, id: number): Promise<void> {
  const row = await db.getFirstAsync<{ tur: Tur }>('SELECT tur FROM source WHERE id = ?', [id]);
  if (!row) throw new Error('Kaynak bulunamadı.');
  const u = await sourceUsage(db, id);
  if (u.kalem + u.tekrarlayan > 0) {
    throw new Error(`Bu kaynağın ${u.kalem} kalemi var, silinemez. Bunun yerine pasif yapabilirsin.`);
  }
  await assertNotLastActiveCash(db, id, row.tur);
  await db.runAsync('DELETE FROM source WHERE id = ?', [id]); // ekstre satırları zincirleme silinir
}

export function sourceRulesOf(s: SourceRow): SourceRules {
  if (s.tur === 'kart') {
    return {
      tur: 'kart',
      kesim: s.kesim_ayin_son_gunu ? { ayinSonGunu: true } : { gun: s.varsayilan_kesim ?? 24 },
      odemeGecikmeGun: s.odeme_gecikme_gun ?? 10,
    };
  }
  if (s.tur === 'taksit') return { tur: 'taksit', vadeGunu: s.vade_gunu ?? 1 };
  return { tur: 'nakit' };
}
