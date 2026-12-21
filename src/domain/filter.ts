// Kalem listesi süzgeci. Saf fonksiyonlar; ekran yalnızca bunları çağırır.

export interface FilterableEntry {
  tarih: string;
  tutar: number;
  yon: 'gelir' | 'gider';
  category_id: number;
  source_id: number;
  aciklama: string | null;
}

export interface EntryFilter {
  yon: 'hepsi' | 'gider' | 'gelir';
  sourceIds: number[]; // boş = hepsi
  categoryIds: number[]; // boş = hepsi
  metin: string; // açıklama, kategori ve kaynak adında aranır; boş = hepsi
}

export const EMPTY_FILTER: EntryFilter = { yon: 'hepsi', sourceIds: [], categoryIds: [], metin: '' };

export function isFilterActive(f: EntryFilter): boolean {
  return f.yon !== 'hepsi' || f.sourceIds.length > 0 || f.categoryIds.length > 0 || f.metin.trim() !== '';
}

/** Etkin süzgeç sayısı (düğme üstündeki rozet için). */
export function activeFilterCount(f: EntryFilter): number {
  return (f.yon !== 'hepsi' ? 1 : 0) + (f.sourceIds.length > 0 ? 1 : 0) + (f.categoryIds.length > 0 ? 1 : 0) + (f.metin.trim() !== '' ? 1 : 0);
}

const tr = (s: string) => s.toLocaleLowerCase('tr-TR');

export function filterEntries<T extends FilterableEntry>(
  entries: T[],
  f: EntryFilter,
  names: { source: Map<number, string>; category: Map<number, string> },
): T[] {
  const q = tr(f.metin.trim());
  return entries.filter((e) => {
    if (f.yon !== 'hepsi' && e.yon !== f.yon) return false;
    if (f.sourceIds.length > 0 && !f.sourceIds.includes(e.source_id)) return false;
    if (f.categoryIds.length > 0 && !f.categoryIds.includes(e.category_id)) return false;
    if (q !== '') {
      const hay = tr(`${e.aciklama ?? ''} ${names.category.get(e.category_id) ?? ''} ${names.source.get(e.source_id) ?? ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function totals(entries: FilterableEntry[]): { gelir: number; gider: number } {
  let gelir = 0;
  let gider = 0;
  for (const e of entries) {
    if (e.yon === 'gelir') gelir += e.tutar;
    else gider += e.tutar;
  }
  return { gelir, gider };
}

export function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
