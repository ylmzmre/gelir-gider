// K6 (son ödeme / taksit hatırlatması) ve K7 (aylık yedek hatırlatması) için bildirim planı.
// Saf fonksiyon: ne zaman hangi bildirimin kurulacağını hesaplar. Kurma işi src/lib/notifications.ts'te.

import { formatTL } from '../lib/money';
import { addDays } from './dates';

export interface ReminderSettings {
  k6: boolean;
  k7: boolean;
  /** Son ödemeden kaç gün önce (0 = son ödeme günü). */
  gunOnce: number;
  /** Bildirim saati (0-23). */
  saat: number;
}

export interface Due {
  sourceId: number;
  ad: string;
  tur: 'kart' | 'taksit';
  /** Son ödeme (kart) ya da vade (taksit) tarihi, YYYY-AA-GG. */
  tarih: string;
  tahmini?: boolean;
  /** Yalnızca taksitte bilinir (kuruş). */
  tutar?: number;
}

export interface PlannedReminder {
  id: string;
  kind: 'K6' | 'K7';
  baslik: string;
  govde: string;
  /** K6: bildirimin gösterileceği gün (YYYY-AA-GG). K7'de yok: her ayın 1'i tekrarlanır. */
  tarih?: string;
  saat: number;
}

/** iOS aynı anda en fazla 64 bekleyen yerel bildirim tutar; biraz pay bırakılır. */
export const MAX_PLANNED = 60;

function formatDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

function when(gunOnce: number): string {
  if (gunOnce === 0) return 'bugün';
  if (gunOnce === 1) return 'yarın';
  return `${gunOnce} gün sonra`;
}

export function planReminders(
  dues: readonly Due[],
  settings: ReminderSettings,
  bugun: string,
  suAnkiSaat: number,
): PlannedReminder[] {
  const out: PlannedReminder[] = [];

  if (settings.k6) {
    const k6: PlannedReminder[] = [];
    for (const d of dues) {
      const gun = addDays(d.tarih, -settings.gunOnce);
      const gelecek = gun > bugun || (gun === bugun && settings.saat > suAnkiSaat);
      if (!gelecek) continue;
      const tarihMetni = `${formatDate(d.tarih)}${d.tahmini ? ', tahmini tarih' : ''}`;
      k6.push({
        id: `k6-${d.tur}-${d.sourceId}-${d.tarih}`,
        kind: 'K6',
        baslik: d.tur === 'kart' ? 'Kart son ödeme günü yaklaşıyor' : 'Taksit vadesi yaklaşıyor',
        govde:
          d.tur === 'kart'
            ? `${d.ad} ekstresi için son ödeme ${when(settings.gunOnce)} (${tarihMetni}).`
            : `${d.ad}: ${d.tutar !== undefined ? `${formatTL(d.tutar)} ` : ''}taksit ${when(settings.gunOnce)} (${tarihMetni}).`,
        tarih: gun,
        saat: settings.saat,
      });
    }
    k6.sort((a, b) => (a.tarih! < b.tarih! ? -1 : a.tarih! > b.tarih! ? 1 : a.id.localeCompare(b.id)));
    out.push(...k6.slice(0, MAX_PLANNED - (settings.k7 ? 1 : 0)));
  }

  if (settings.k7) {
    out.push({
      id: 'k7-yedek',
      kind: 'K7',
      baslik: 'Yedek zamanı',
      govde: "Ayın ilk günü: Ayarlar'dan JSON yedeği al ve Dosyalara kaydet.",
      saat: settings.saat,
    });
  }
  return out;
}
