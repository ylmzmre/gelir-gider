import type { SQLiteDatabase } from 'expo-sqlite';

import { isValidISODate } from '@/domain/dates';
import type { EntryInfo, SourceInfo, StatementRowInfo } from '@/domain/views';

import type { SourceRow } from './queries';

export interface CategoryRow {
  id: number;
  ad: string;
  yon: 'gelir' | 'gider';
  sira: number;
}

export interface EntryInput {
  tarih: string;
  tutar: number; // kuruş
  yon: 'gelir' | 'gider';
  category_id: number;
  source_id: number;
  aciklama: string | null;
  taksit_sayisi: number;
  ilk_vade_tarihi: string | null;
}

export type EntryDetail = EntryInfo & { aciklama: string | null };

export const MAX_TAKSIT = 36;

export function toSourceInfo(row: SourceRow): SourceInfo {
  return {
    id: row.id,
    tur: row.tur,
    rule:
      row.tur === 'kart'
        ? {
            varsayilan_kesim: row.varsayilan_kesim,
            kesim_ayin_son_gunu: row.kesim_ayin_son_gunu,
            odeme_gecikme_gun: row.odeme_gecikme_gun,
          }
        : undefined,
    vade_gunu: row.vade_gunu,
  };
}

/** Veritabanına yazmadan önce kalemi doğrular. Hata varsa Türkçe mesajla Error fırlatır. */
export async function validateEntry(db: SQLiteDatabase, e: EntryInput): Promise<void> {
  if (!isValidISODate(e.tarih)) throw new Error('Tarih geçersiz. YYYY-AA-GG biçiminde yaz.');
  if (!Number.isInteger(e.tutar) || e.tutar <= 0) throw new Error('Tutar sıfırdan büyük olmalı.');
  if (!Number.isInteger(e.taksit_sayisi) || e.taksit_sayisi < 1 || e.taksit_sayisi > MAX_TAKSIT) {
    throw new Error(`Taksit sayısı 1 ile ${MAX_TAKSIT} arasında olmalı.`);
  }
  if (e.ilk_vade_tarihi !== null && !isValidISODate(e.ilk_vade_tarihi)) {
    throw new Error('İlk vade tarihi geçersiz.');
  }
  const source = await db.getFirstAsync<{ tur: string }>('SELECT tur FROM source WHERE id = ?', [
    e.source_id,
  ]);
  if (!source) throw new Error('Kaynak bulunamadı.');
  const category = await db.getFirstAsync<{ yon: string }>('SELECT yon FROM category WHERE id = ?', [
    e.category_id,
  ]);
  if (!category) throw new Error('Kategori bulunamadı.');
  if (category.yon !== e.yon) throw new Error('Kategori, gelir/gider yönüyle uyuşmuyor.');
  if (e.taksit_sayisi > 1 && (source.tur === 'nakit' || e.yon === 'gelir')) {
    throw new Error('Taksit yalnızca kart ve taksit planı giderlerinde olabilir.');
  }
}

export async function insertEntry(db: SQLiteDatabase, e: EntryInput): Promise<number> {
  await validateEntry(db, e);
  const r = await db.runAsync(
    `INSERT INTO entry (tarih, tutar, yon, category_id, source_id, aciklama, taksit_sayisi, ilk_vade_tarihi)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [e.tarih, e.tutar, e.yon, e.category_id, e.source_id, e.aciklama, e.taksit_sayisi, e.ilk_vade_tarihi],
  );
  return r.lastInsertRowId;
}

export async function updateEntry(db: SQLiteDatabase, id: number, e: EntryInput): Promise<void> {
  await validateEntry(db, e);
  const r = await db.runAsync(
    `UPDATE entry SET tarih = ?, tutar = ?, yon = ?, category_id = ?, source_id = ?,
       aciklama = ?, taksit_sayisi = ?, ilk_vade_tarihi = ? WHERE id = ?`,
    [e.tarih, e.tutar, e.yon, e.category_id, e.source_id, e.aciklama, e.taksit_sayisi, e.ilk_vade_tarihi, id],
  );
  if (r.changes === 0) throw new Error('Kalem bulunamadı.');
}

export async function deleteEntry(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    // Tekrarlayan kuralın ürettiği kalem silinirse o ay yeniden üretilmesin.
    const row = await db.getFirstAsync<{ recurring_rule_id: number | null; recurring_ay: string | null }>(
      'SELECT recurring_rule_id, recurring_ay FROM entry WHERE id = ?',
      [id],
    );
    if (row?.recurring_rule_id != null && row.recurring_ay != null) {
      await db.runAsync('INSERT OR IGNORE INTO recurring_skip (recurring_rule_id, ay) VALUES (?, ?)', [
        row.recurring_rule_id,
        row.recurring_ay,
      ]);
    }
    await db.runAsync('DELETE FROM entry WHERE id = ?', [id]);
  });
}

export function getEntry(db: SQLiteDatabase, id: number): Promise<EntryDetail | null> {
  return db.getFirstAsync<EntryDetail>(
    `SELECT id, tarih, tutar, yon, category_id, source_id, taksit_sayisi, ilk_vade_tarihi, aciklama
     FROM entry WHERE id = ?`,
    [id],
  );
}

/** Form seçenekleri: kaynaklar en son kullanılandan başlayarak, kategoriler en sık kullanılandan başlayarak. */
export async function listFormOptions(
  db: SQLiteDatabase,
): Promise<{ sources: SourceRow[]; categories: CategoryRow[] }> {
  const sources = await db.getAllAsync<SourceRow>(
    `SELECT s.*, COALESCE(MAX(e.id), 0) AS son_kullanim
     FROM source s LEFT JOIN entry e ON e.source_id = s.id
     WHERE s.aktif = 1 GROUP BY s.id ORDER BY son_kullanim DESC, s.sira`,
  );
  const categories = await db.getAllAsync<CategoryRow>(
    `SELECT c.id, c.ad, c.yon, c.sira, COUNT(e.id) AS kullanim
     FROM category c LEFT JOIN entry e ON e.category_id = c.id
     GROUP BY c.id ORDER BY kullanim DESC, c.sira`,
  );
  return { sources, categories };
}

export interface Ledger {
  entries: EntryDetail[];
  sourceRows: SourceRow[];
  sources: SourceInfo[];
  statementRows: StatementRowInfo[];
  categories: CategoryRow[];
}

/** Tüm defteri belleğe yükler. Kişisel kullanımda veri küçük olduğu için hesaplar bellekte yapılır. */
export async function loadLedger(db: SQLiteDatabase): Promise<Ledger> {
  const [entries, sourceRows, statementRows, categories] = await Promise.all([
    db.getAllAsync<EntryDetail>(
      `SELECT id, tarih, tutar, yon, category_id, source_id, taksit_sayisi, ilk_vade_tarihi, aciklama
       FROM entry ORDER BY tarih DESC, id DESC`,
    ),
    db.getAllAsync<SourceRow>('SELECT * FROM source ORDER BY sira'),
    db.getAllAsync<StatementRowInfo>(
      `SELECT source_id, ay, kesim_tarihi, son_odeme_tarihi FROM statement`,
    ),
    db.getAllAsync<CategoryRow>('SELECT id, ad, yon, sira FROM category ORDER BY sira'),
  ]);
  return { entries, sourceRows, sources: sourceRows.map(toSourceInfo), statementRows, categories };
}

// ---------------------------------------------------------------- Ekstre takvimi

async function mustBeCard(db: SQLiteDatabase, sourceId: number): Promise<void> {
  const s = await db.getFirstAsync<{ tur: string }>('SELECT tur FROM source WHERE id = ?', [sourceId]);
  if (!s) throw new Error('Kaynak bulunamadı.');
  if (s.tur !== 'kart') throw new Error('Bu işlem yalnızca kredi kartları için.');
}

/** Kartın bir aya ait gerçek ekstre tarihlerini kaydeder (varsa günceller). ay = kesim tarihinin ayı. */
export async function upsertStatement(
  db: SQLiteDatabase,
  sourceId: number,
  ay: string,
  kesim: string,
  sonOdeme: string,
): Promise<void> {
  if (!isValidISODate(kesim)) throw new Error('Kesim tarihi geçersiz. YYYY-AA-GG biçiminde yaz.');
  if (!isValidISODate(sonOdeme)) throw new Error('Son ödeme tarihi geçersiz. YYYY-AA-GG biçiminde yaz.');
  if (kesim.slice(0, 7) !== ay) throw new Error(`Kesim tarihi ${ay} ayında olmalı.`);
  if (sonOdeme < kesim) throw new Error('Son ödeme tarihi kesim tarihinden önce olamaz.');
  await mustBeCard(db, sourceId);
  await db.runAsync(
    `INSERT INTO statement (source_id, ay, kesim_tarihi, son_odeme_tarihi) VALUES (?, ?, ?, ?)
     ON CONFLICT (source_id, ay) DO UPDATE SET
       kesim_tarihi = excluded.kesim_tarihi, son_odeme_tarihi = excluded.son_odeme_tarihi`,
    [sourceId, ay, kesim, sonOdeme],
  );
}

/** Girilmiş gerçek tarihi siler. O ay yeniden kartın varsayılan kuralından (tahmini) hesaplanır. */
export async function deleteStatement(db: SQLiteDatabase, sourceId: number, ay: string): Promise<void> {
  await db.runAsync('DELETE FROM statement WHERE source_id = ? AND ay = ?', [sourceId, ay]);
}

// ---------------------------------------------------------------- Kart limitleri

export interface CardLimitsInput {
  gercek_limit: number | null;
  guncel_kullanilan_limit: number | null;
  kisisel_aylik_limit: number | null;
  kisisel_borc_limit: number | null;
}

/**
 * Kartın limitlerini kaydeder. Boş (null) limit için uyarı üretilmez.
 * Güncel kullanılan limit değiştiyse "son güncelleme" tarihi bugüne çekilir.
 */
export async function updateCardLimits(
  db: SQLiteDatabase,
  sourceId: number,
  v: CardLimitsInput,
  bugun: string,
): Promise<void> {
  await mustBeCard(db, sourceId);
  for (const [ad, deger] of Object.entries(v)) {
    if (deger !== null && (!Number.isInteger(deger) || deger < 0)) {
      throw new Error(`Limit değeri geçersiz (${ad}).`);
    }
  }
  const cur = await db.getFirstAsync<{ guncel_kullanilan_limit: number | null; limit_guncelleme_tarihi: string | null }>(
    'SELECT guncel_kullanilan_limit, limit_guncelleme_tarihi FROM source WHERE id = ?',
    [sourceId],
  );
  const changed = cur?.guncel_kullanilan_limit !== v.guncel_kullanilan_limit;
  const tarih = v.guncel_kullanilan_limit === null ? null : changed ? bugun : (cur?.limit_guncelleme_tarihi ?? bugun);
  await db.runAsync(
    `UPDATE source SET gercek_limit = ?, guncel_kullanilan_limit = ?, kisisel_aylik_limit = ?,
       kisisel_borc_limit = ?, limit_guncelleme_tarihi = ? WHERE id = ?`,
    [v.gercek_limit, v.guncel_kullanilan_limit, v.kisisel_aylik_limit, v.kisisel_borc_limit, tarih, sourceId],
  );
}
