// Tekrarlayan kalemler (kira, fatura, abonelik). Kural ayda bir kalem üretir; üretilen kalem
// sıradan bir kalemdir (düzenlenir, silinir). Üretim idempotenttir: aynı ay iki kez üretilmez.

import type { SQLiteDatabase } from 'expo-sqlite';

import { addMonths, isValidISODate, lastDayOfMonth, makeDate, ymOf } from '@/domain/dates';

import { MAX_AD } from './manage';
import { validateEntry } from './repo';

export interface RuleInput {
  ad: string;
  tutar: number; // kuruş
  yon: 'gelir' | 'gider';
  category_id: number;
  source_id: number;
  ayin_gunu: number;
  baslangic: string; // YYYY-AA-GG
  bitis: string | null;
}

export interface RuleRow extends RuleInput {
  id: number;
  kategori: string;
  kaynak: string;
}

const MAX_AY = 240; // bir kuralın geriye dönük üretebileceği en fazla ay sayısı

async function validateRule(db: SQLiteDatabase, r: RuleInput): Promise<RuleInput> {
  const ad = r.ad.trim().replace(/\s+/g, ' ');
  if (ad === '') throw new Error('Ad boş olamaz.');
  if (ad.length > MAX_AD) throw new Error(`Ad en fazla ${MAX_AD} karakter olabilir.`);
  if (!Number.isInteger(r.ayin_gunu) || r.ayin_gunu < 1 || r.ayin_gunu > 31) {
    throw new Error('Ayın günü 1 ile 31 arasında olmalı.');
  }
  if (!isValidISODate(r.baslangic)) throw new Error('Başlangıç tarihi geçersiz. YYYY-AA-GG biçiminde yaz.');
  if (r.bitis !== null) {
    if (!isValidISODate(r.bitis)) throw new Error('Bitiş tarihi geçersiz. YYYY-AA-GG biçiminde yaz.');
    if (r.bitis < r.baslangic) throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');
  }
  // Tutar, yön, kaynak ve kategori uyumunu kalemle aynı kurallarla denetle.
  await validateEntry(db, {
    tarih: r.baslangic,
    tutar: r.tutar,
    yon: r.yon,
    category_id: r.category_id,
    source_id: r.source_id,
    aciklama: ad,
    taksit_sayisi: 1,
    ilk_vade_tarihi: null,
  });
  return { ...r, ad };
}

export function listRules(db: SQLiteDatabase): Promise<RuleRow[]> {
  return db.getAllAsync<RuleRow>(
    `SELECT r.id, r.ad, r.tutar, r.yon, r.category_id, r.source_id, r.ayin_gunu, r.baslangic, r.bitis,
            c.ad AS kategori, s.ad AS kaynak
     FROM recurring_rule r
     JOIN category c ON c.id = r.category_id
     JOIN source s ON s.id = r.source_id
     ORDER BY r.ayin_gunu, r.id`,
  );
}

export async function addRule(db: SQLiteDatabase, input: RuleInput): Promise<number> {
  const r = await validateRule(db, input);
  const res = await db.runAsync(
    `INSERT INTO recurring_rule (ad, tutar, yon, category_id, source_id, ayin_gunu, baslangic, bitis)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [r.ad, r.tutar, r.yon, r.category_id, r.source_id, r.ayin_gunu, r.baslangic, r.bitis],
  );
  return res.lastInsertRowId;
}

/**
 * Kuralı günceller. Henüz tarihi gelmemiş (bugünden sonraki) üretilmiş kalemler de yeni değerleri
 * alır; geçmiş kalemlere dokunulmaz.
 */
export async function updateRule(db: SQLiteDatabase, id: number, input: RuleInput, bugun: string): Promise<void> {
  const exists = await db.getFirstAsync<{ id: number }>('SELECT id FROM recurring_rule WHERE id = ?', [id]);
  if (!exists) throw new Error('Kural bulunamadı.');
  const r = await validateRule(db, input);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE recurring_rule SET ad = ?, tutar = ?, yon = ?, category_id = ?, source_id = ?,
         ayin_gunu = ?, baslangic = ?, bitis = ? WHERE id = ?`,
      [r.ad, r.tutar, r.yon, r.category_id, r.source_id, r.ayin_gunu, r.baslangic, r.bitis, id],
    );
    const upcoming = await db.getAllAsync<{ id: number; recurring_ay: string }>(
      `SELECT id, recurring_ay FROM entry WHERE recurring_rule_id = ? AND tarih > ? AND recurring_ay IS NOT NULL`,
      [id, bugun],
    );
    for (const e of upcoming) {
      await db.runAsync(
        `UPDATE entry SET tarih = ?, tutar = ?, yon = ?, category_id = ?, source_id = ?, aciklama = ? WHERE id = ?`,
        [makeDate(e.recurring_ay, r.ayin_gunu), r.tutar, r.yon, r.category_id, r.source_id, r.ad, e.id],
      );
    }
  });
}

/** Kuralı siler. Üretilmiş kalemler kalır (kurala bağlılıkları kopar). */
export async function deleteRule(db: SQLiteDatabase, id: number): Promise<void> {
  const r = await db.runAsync('DELETE FROM recurring_rule WHERE id = ?', [id]);
  if (r.changes === 0) throw new Error('Kural bulunamadı.');
}

/**
 * Her kural için, başlangıçtan içinde bulunulan ayın sonuna kadar eksik ayların kalemlerini üretir.
 * Zaten üretilmiş, kullanıcı tarafından silinmiş (skip) ya da başlangıç/bitiş dışında kalan aylar atlanır.
 * Üretilen kalem sayısını döndürür.
 */
export async function syncRecurring(db: SQLiteDatabase, bugun: string): Promise<number> {
  const rules = await db.getAllAsync<RuleInput & { id: number }>('SELECT * FROM recurring_rule');
  if (rules.length === 0) return 0;
  const sonAy = ymOf(bugun);
  const limit = lastDayOfMonth(sonAy);
  let created = 0;

  await db.withTransactionAsync(async () => {
    for (const rule of rules) {
      const done = new Set(
        (
          await db.getAllAsync<{ ay: string }>(
            `SELECT recurring_ay AS ay FROM entry WHERE recurring_rule_id = ? AND recurring_ay IS NOT NULL
             UNION SELECT ay FROM recurring_skip WHERE recurring_rule_id = ?`,
            [rule.id, rule.id],
          )
        ).map((x) => x.ay),
      );
      let ay = ymOf(rule.baslangic);
      for (let n = 0; ay <= sonAy && n < MAX_AY; n++, ay = addMonths(ay, 1)) {
        if (done.has(ay)) continue;
        const tarih = makeDate(ay, rule.ayin_gunu);
        if (tarih < rule.baslangic || tarih > limit) continue;
        if (rule.bitis !== null && tarih > rule.bitis) continue;
        await db.runAsync(
          `INSERT INTO entry (tarih, tutar, yon, category_id, source_id, aciklama, taksit_sayisi, ilk_vade_tarihi, recurring_rule_id, recurring_ay)
           VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
          [tarih, rule.tutar, rule.yon, rule.category_id, rule.source_id, rule.ad, rule.id, ay],
        );
        created++;
      }
    }
  });
  return created;
}
