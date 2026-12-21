// Yedekleme: tüm veriyi JSON olarak dışa aktarma, JSON'dan geri yükleme ve kalemleri CSV olarak verme.
// Burada dosya veya paylaşım kodu yok (bilgisayarda test edilebilsin diye); dosya işleri src/lib/backup-io.ts içinde.

import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION } from './schema';

export const BACKUP_FORMAT = 'gelir-gider-yedek';
export const BACKUP_VERSION = 1;

type Cell = string | number | null;
type Row = Record<string, Cell>;

/** Yedeğe giren tablolar. Sıra, geri yüklerken bağımlılık sırasıdır (önce bağımlı olunanlar). */
const TABLES = ['source', 'category', 'statement', 'recurring_rule', 'entry', 'recurring_skip', 'budget', 'alert_state'] as const;
/** Kimliği (id) olmayan tablolar; sıralama rowid ile yapılır. */
const NO_ID = new Set<string>(['recurring_skip', 'budget', 'alert_state']);
type TableName = (typeof TABLES)[number];

export type Backup = {
  format: typeof BACKUP_FORMAT;
  yedekSurumu: number;
  semaSurumu: number;
  olusturma: string;
  tablolar: Record<TableName, Row[]>;
  ayarlar: Row;
};

export type BackupSummary = {
  olusturma: string;
  kalem: number;
  kaynak: number;
  kategori: number;
};

export async function exportBackup(db: SQLiteDatabase, now: Date = new Date()): Promise<Backup> {
  const tablolar = {} as Record<TableName, Row[]>;
  for (const t of TABLES) {
    tablolar[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t} ORDER BY ${NO_ID.has(t) ? 'rowid' : 'id'}`);
  }
  const ayarlar = (await db.getFirstAsync<Row>('SELECT * FROM settings WHERE id = 1')) ?? {};
  return {
    format: BACKUP_FORMAT,
    yedekSurumu: BACKUP_VERSION,
    semaSurumu: DATABASE_VERSION,
    olusturma: now.toISOString(),
    tablolar,
    ayarlar,
  };
}

export function backupToJson(backup: Backup): string {
  return JSON.stringify(backup, null, 2);
}

function isCell(v: unknown): v is Cell {
  return v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
}

function isRow(v: unknown): v is Row {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(isCell);
}

/** Dosya içeriğini çözer ve biçimini denetler. Veritabanına dokunmaz. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Dosya okunamadı: geçerli bir JSON değil.');
  }
  const o = data as Partial<Backup> | null;
  if (!o || typeof o !== 'object' || o.format !== BACKUP_FORMAT) {
    throw new Error('Bu dosya bu uygulamanın yedeği değil.');
  }
  if (o.yedekSurumu !== BACKUP_VERSION) {
    throw new Error('Yedek dosyasının sürümü bu uygulamayla uyumlu değil.');
  }
  if (typeof o.semaSurumu !== 'number' || o.semaSurumu > DATABASE_VERSION) {
    throw new Error('Yedek, uygulamanın daha yeni bir sürümünden alınmış. Önce uygulamayı güncelle.');
  }
  if (typeof o.olusturma !== 'string' || !o.tablolar || typeof o.tablolar !== 'object') {
    throw new Error('Yedek dosyası eksik veya bozuk.');
  }
  const tablolar = o.tablolar as Record<string, unknown>;
  // Şema 1'deki yedeklerde tekrarlayan kalem tabloları yoktur; boş kabul edilir.
  if (o.semaSurumu < 2 && tablolar.recurring_skip === undefined) tablolar.recurring_skip = [];
  for (const t of TABLES) {
    const rows = tablolar[t];
    if (!Array.isArray(rows) || !rows.every(isRow)) {
      throw new Error(`Yedek dosyası bozuk: "${t}" tablosu okunamadı.`);
    }
  }
  if (!isRow(o.ayarlar)) throw new Error('Yedek dosyası bozuk: ayarlar okunamadı.');
  return o as Backup;
}

export function summarizeBackup(b: Backup): BackupSummary {
  return {
    olusturma: b.olusturma,
    kalem: b.tablolar.entry.length,
    kaynak: b.tablolar.source.length,
    kategori: b.tablolar.category.length,
  };
}

async function columnsOf(db: SQLiteDatabase, table: string): Promise<Set<string>> {
  const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(info.map((c) => c.name));
}

/**
 * Mevcut tüm veriyi siler ve yedekteki veriyle değiştirir. Tek işlemdir: herhangi bir satır
 * geçersizse hiçbir şey değişmez. Sütun adları gerçek tablodan doğrulanır (dosyadan gelen metin
 * SQL'e doğrudan girmez).
 */
export async function restoreBackup(db: SQLiteDatabase, backup: Backup): Promise<void> {
  const cols = {} as Record<TableName | 'settings', Set<string>>;
  for (const t of [...TABLES, 'settings'] as const) cols[t] = await columnsOf(db, t);

  const check = (table: TableName | 'settings', row: Row) => {
    for (const k of Object.keys(row)) {
      if (!cols[table].has(k)) throw new Error(`Yedek dosyası bozuk: "${table}" tablosunda bilinmeyen alan "${k}".`);
    }
  };
  for (const t of TABLES) backup.tablolar[t].forEach((r) => check(t, r));
  check('settings', backup.ayarlar);

  await db.withTransactionAsync(async () => {
    // Silme sırası, ekleme sırasının tersi.
    for (const t of [...TABLES].reverse()) await db.runAsync(`DELETE FROM ${t}`);

    for (const t of TABLES) {
      for (const row of backup.tablolar[t]) {
        const keys = Object.keys(row);
        if (keys.length === 0) continue;
        await db.runAsync(
          `INSERT INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          keys.map((k) => row[k]),
        );
      }
    }

    const ayarKeys = Object.keys(backup.ayarlar).filter((k) => k !== 'id');
    if (ayarKeys.length > 0) {
      await db.runAsync(
        `UPDATE settings SET ${ayarKeys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`,
        ayarKeys.map((k) => backup.ayarlar[k]),
      );
    }

    // Dışarıdan gelen veride yabancı anahtar ihlali varsa işlemi geri al.
    const bozuk = await db.getAllAsync('PRAGMA foreign_key_check');
    if (bozuk.length > 0) throw new Error('Yedek dosyası tutarsız: bazı kalemler olmayan bir kaynağa veya kategoriye bağlı.');
  });
}

// ---- CSV ----

/** Excel'de formül olarak çalışmasın diye = + - @ ile başlayan metinlerin önüne ' koyar. */
function csvText(value: string | null): string {
  if (value === null) return '';
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Türkçe Excel ile açılır: ayraç ';', ondalık ',', başında UTF-8 işareti. */
export async function entriesCsv(db: SQLiteDatabase): Promise<string> {
  const rows = await db.getAllAsync<{
    tarih: string;
    yon: string;
    tutar: number;
    kaynak: string;
    kategori: string;
    aciklama: string | null;
    taksit_sayisi: number;
    ilk_vade_tarihi: string | null;
  }>(
    `SELECT e.tarih, e.yon, e.tutar, s.ad AS kaynak, c.ad AS kategori, e.aciklama, e.taksit_sayisi, e.ilk_vade_tarihi
     FROM entry e
     JOIN source s ON s.id = e.source_id
     JOIN category c ON c.id = e.category_id
     ORDER BY e.tarih, e.id`,
  );
  const header = ['Tarih', 'Yön', 'Tutar (TL)', 'Kaynak', 'Kategori', 'Açıklama', 'Taksit sayısı', 'İlk vade tarihi'];
  const lines = [header.join(';')];
  for (const r of rows) {
    lines.push(
      [
        r.tarih,
        r.yon === 'gelir' ? 'Gelir' : 'Gider',
        csvAmount(r.tutar),
        csvText(r.kaynak),
        csvText(r.kategori),
        csvText(r.aciklama),
        String(r.taksit_sayisi),
        r.ilk_vade_tarihi ?? '',
      ].join(';'),
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** 123456 kuruş -> "1234,56" (binlik ayraçsız, Excel sayı olarak okusun). */
function csvAmount(kurus: number): string {
  const tl = Math.trunc(kurus / 100);
  const k = kurus % 100;
  return k === 0 ? String(tl) : `${tl},${String(k).padStart(2, '0')}`;
}
