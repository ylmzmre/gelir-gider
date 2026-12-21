// Uyarıların hesaplanması ve alert_state ile "bir kez göster" mantığı.

import type { SQLiteDatabase } from 'expo-sqlite';

import { diffAlerts, highestPerCard, alertKey, reachedAlerts, staleHints, type Alert, type StaleHint } from '@/domain/alerts';
import { ymOf } from '@/domain/dates';
import { spendingItems } from '@/domain/views';

import { loadLedger } from './repo';

export interface AlertResult {
  /** Şu an geçerli uyarılar (Ana ekrandaki kart). Kartta K1-K3'ten yalnızca en yüksek eşik. */
  aktif: Alert[];
  /** Bu çağrıda ilk kez ulaşılanlar (anında gösterilecek). Kartta K1-K3'ten yalnızca en yüksek yeni eşik. */
  yeni: Alert[];
  bayat: StaleHint[];
}

/**
 * Kart uyarılarını hesaplar ve kaydeder. Uygulama açılırken, kalem kaydedilince ve limit güncellenince çağrılır.
 * Bir eşik, oran altına inip yeniden çıkmadıkça ikinci kez "yeni" sayılmaz.
 */
export async function evaluateAlerts(db: SQLiteDatabase, bugun: string): Promise<AlertResult> {
  const ledger = await loadLedger(db);
  const cards = ledger.sourceRows.filter((s) => s.tur === 'kart' && s.aktif === 1);
  const ay = ymOf(bugun);

  const aySpend = new Map<number, number>();
  for (const it of spendingItems(ledger.entries, ledger.sources)) {
    if (it.yon !== 'gider' || it.ay !== ay) continue;
    aySpend.set(it.source_id, (aySpend.get(it.source_id) ?? 0) + it.tutar);
  }

  const s = await db.getFirstAsync<{ limit_esik_1: number; limit_esik_2: number; limit_esik_3: number }>(
    'SELECT limit_esik_1, limit_esik_2, limit_esik_3 FROM settings WHERE id = 1',
  );
  const esikler = [s?.limit_esik_1 ?? 80, s?.limit_esik_2 ?? 90, s?.limit_esik_3 ?? 100] as const;

  const reached = reachedAlerts(cards, aySpend, esikler, ay);

  const stateRows = await db.getAllAsync<{ kural_kodu: string; ilgili_id: number; ay: string }>(
    'SELECT kural_kodu, ilgili_id, ay FROM alert_state',
  );
  const keyOf = (r: { kural_kodu: string; ilgili_id: number; ay: string }) => `${r.kural_kodu}|${r.ilgili_id}|${r.ay}`;
  const { yeni, temizlenen } = diffAlerts(reached, new Set(stateRows.map(keyOf)));

  if (yeni.length > 0 || temizlenen.length > 0) {
    await db.withTransactionAsync(async () => {
      for (const r of stateRows) {
        if (temizlenen.includes(keyOf(r))) {
          await db.runAsync('DELETE FROM alert_state WHERE kural_kodu = ? AND ilgili_id = ? AND ay = ?', [r.kural_kodu, r.ilgili_id, r.ay]);
        }
      }
      for (const a of yeni) {
        await db.runAsync('INSERT INTO alert_state (kural_kodu, ilgili_id, ay, son_gosterim) VALUES (?, ?, ?, ?)', [a.kod, a.sourceId, a.ay, bugun]);
      }
    });
  }

  return {
    aktif: highestPerCard(reached),
    yeni: highestPerCard(yeni),
    bayat: staleHints(cards, bugun),
  };
}

export { alertKey };
