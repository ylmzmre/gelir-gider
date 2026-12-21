import type { SQLiteDatabase } from 'expo-sqlite';

export type SourceRow = {
  id: number;
  ad: string;
  tur: 'kart' | 'taksit' | 'nakit';
  varsayilan_kesim: number | null;
  kesim_ayin_son_gunu: number;
  odeme_gecikme_gun: number | null;
  gercek_limit: number | null;
  guncel_kullanilan_limit: number | null;
  limit_guncelleme_tarihi: string | null;
  kisisel_aylik_limit: number | null;
  kisisel_borc_limit: number | null;
  vade_gunu: number | null;
  aktif: number; // 1 = aktif, 0 = pasif
};

export type StatementRow = {
  id: number;
  source_id: number;
  ay: string;
  kesim_tarihi: string;
  son_odeme_tarihi: string;
};

export type EntryRow = {
  id: number;
  tarih: string;
  tutar: number;
  yon: 'gelir' | 'gider';
  aciklama: string | null;
  taksit_sayisi: number;
  kategori: string;
  kaynak: string;
};

export type Counts = {
  version: number;
  sources: number;
  categories: number;
  entries: number;
  statements: number;
};

export async function getCounts(db: SQLiteDatabase): Promise<Counts> {
  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const c = await db.getFirstAsync<Omit<Counts, 'version'>>(
    `SELECT
       (SELECT COUNT(*) FROM source) AS sources,
       (SELECT COUNT(*) FROM category) AS categories,
       (SELECT COUNT(*) FROM entry) AS entries,
       (SELECT COUNT(*) FROM statement) AS statements`,
  );
  return {
    version: v?.user_version ?? 0,
    sources: c?.sources ?? 0,
    categories: c?.categories ?? 0,
    entries: c?.entries ?? 0,
    statements: c?.statements ?? 0,
  };
}

export function listSources(db: SQLiteDatabase): Promise<SourceRow[]> {
  return db.getAllAsync<SourceRow>('SELECT * FROM source WHERE aktif = 1 ORDER BY sira');
}

export function listStatements(db: SQLiteDatabase): Promise<StatementRow[]> {
  return db.getAllAsync<StatementRow>('SELECT * FROM statement ORDER BY ay DESC, source_id');
}

export function listEntries(db: SQLiteDatabase): Promise<EntryRow[]> {
  return db.getAllAsync<EntryRow>(
    `SELECT e.id, e.tarih, e.tutar, e.yon, e.aciklama, e.taksit_sayisi,
            c.ad AS kategori, s.ad AS kaynak
     FROM entry e
     JOIN category c ON c.id = e.category_id
     JOIN source s ON s.id = e.source_id
     ORDER BY e.tarih DESC, e.id DESC`,
  );
}
