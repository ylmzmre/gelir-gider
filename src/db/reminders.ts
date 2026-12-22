// Bildirim ayarları ve hatırlatılacak son ödemelerin toplanması.

import type { SQLiteDatabase } from 'expo-sqlite';

import { addMonths, ymOf } from '@/domain/dates';
import type { Due, ReminderSettings } from '@/domain/reminders';
import { makeStatementResolver, statementsFrom } from '@/domain/statements';
import { spendingItems } from '@/domain/views';

import { loadLedger } from './repo';

export async function getReminderSettings(db: SQLiteDatabase): Promise<ReminderSettings> {
  const r = await db.getFirstAsync<{ bildirim_k6: number; bildirim_k7: number; odeme_hatirlatma_gun: number; bildirim_saati: string }>(
    'SELECT bildirim_k6, bildirim_k7, odeme_hatirlatma_gun, bildirim_saati FROM settings WHERE id = 1',
  );
  const saat = Number((r?.bildirim_saati ?? '10:00').slice(0, 2));
  return {
    k6: (r?.bildirim_k6 ?? 1) === 1,
    k7: (r?.bildirim_k7 ?? 1) === 1,
    gunOnce: r?.odeme_hatirlatma_gun ?? 3,
    saat: Number.isInteger(saat) && saat >= 0 && saat <= 23 ? saat : 10,
  };
}

export async function setReminderSettings(db: SQLiteDatabase, s: ReminderSettings): Promise<void> {
  if (!Number.isInteger(s.gunOnce) || s.gunOnce < 0 || s.gunOnce > 14) throw new Error('Gün sayısı 0 ile 14 arasında olmalı.');
  if (!Number.isInteger(s.saat) || s.saat < 0 || s.saat > 23) throw new Error('Saat 0 ile 23 arasında olmalı.');
  await db.runAsync(
    'UPDATE settings SET bildirim_k6 = ?, bildirim_k7 = ?, odeme_hatirlatma_gun = ?, bildirim_saati = ? WHERE id = 1',
    [s.k6 ? 1 : 0, s.k7 ? 1 : 0, s.gunOnce, `${String(s.saat).padStart(2, '0')}:00`],
  );
}

/**
 * Hatırlatılabilecek son ödemeler: aktif kartların geçen aydan başlayan 5 ekstresi (kesin ya da tahmini)
 * ve taksit planlarının bugünden sonraki vadeleri. Hangilerinin gelecekte kaldığını planlayıcı eler.
 */
export async function collectDues(db: SQLiteDatabase, bugun: string): Promise<Due[]> {
  const ledger = await loadLedger(db);
  const dues: Due[] = [];

  for (const src of ledger.sourceRows) {
    if (src.aktif !== 1 || src.tur !== 'kart') continue;
    const info = ledger.sources.find((s) => s.id === src.id);
    if (!info?.rule) continue;
    const resolver = makeStatementResolver(
      info.rule,
      ledger.statementRows.filter((r) => r.source_id === src.id),
    );
    for (const st of statementsFrom(resolver, addMonths(ymOf(bugun), -1), 5)) {
      dues.push({ sourceId: src.id, ad: src.ad, tur: 'kart', tarih: st.sonOdeme, tahmini: st.tahmini });
    }
  }

  const aktifTaksit = new Map(ledger.sourceRows.filter((s) => s.tur === 'taksit' && s.aktif === 1).map((s) => [s.id, s.ad]));
  for (const it of spendingItems(ledger.entries, ledger.sources)) {
    const ad = aktifTaksit.get(it.source_id);
    if (ad === undefined || it.yon !== 'gider' || it.tarih < bugun) continue;
    dues.push({ sourceId: it.source_id, ad, tur: 'taksit', tarih: it.tarih, tutar: it.tutar });
  }
  return dues;
}
