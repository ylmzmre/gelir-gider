// Kart uyarıları K1-K5 (saf fonksiyonlar). Ne zaman çalışacağını ekranlar belirler;
// hangi uyarının "yeni" olduğunu veritabanı tarafı (src/db/alerts.ts) alert_state ile bulur.

import { formatTL } from '../lib/money';
import { daysBetween } from './dates';

export interface CardLimits {
  id: number;
  ad: string;
  gercek_limit: number | null;
  guncel_kullanilan_limit: number | null;
  limit_guncelleme_tarihi: string | null;
  kisisel_aylik_limit: number | null;
  kisisel_borc_limit: number | null;
}

export type AlertCode = 'K1' | 'K2' | 'K3' | 'K4' | 'K5';

export interface Alert {
  kod: AlertCode;
  sourceId: number;
  /** K4 için ay (YYYY-AA), diğerleri için '-'. alert_state anahtarının parçasıdır. */
  ay: string;
  seviye: 'uyari' | 'kritik';
  mesaj: string;
  detay: string;
}

export interface StaleHint {
  sourceId: number;
  mesaj: string;
}

export const STALE_DAYS = 7;

/** "%80'ine", "%90'ına", "%100'üne" gibi Türkçe hâl ekli yüzde. Bilinmeyen eşik için genel biçim. */
function yuzde(n: number): string {
  const ek: Record<number, string> = { 70: "ine", 75: "ine", 80: "ine", 85: "ine", 90: "ına", 95: "ine", 100: "üne" };
  return ek[n] ? `%${n}'${ek[n]}` : `%${n} seviyesine`;
}

export const alertKey = (a: Pick<Alert, 'kod' | 'sourceId' | 'ay'>) => `${a.kod}|${a.sourceId}|${a.ay}`;

/**
 * Ulaşılmış tüm uyarılar (K1-K3'te alt eşikler de dahil). esikler: [%80, %90, %100] gibi artan yüzdeler.
 * aySpend: kartın bu ayki harcaması (kuruş), harcama görünümüne göre.
 */
export function reachedAlerts(
  cards: readonly CardLimits[],
  aySpend: ReadonlyMap<number, number>,
  esikler: readonly [number, number, number],
  ay: string,
): Alert[] {
  const out: Alert[] = [];
  const codes = ['K1', 'K2', 'K3'] as const;
  for (const c of cards) {
    const used = c.guncel_kullanilan_limit;
    const real = c.gercek_limit;
    if (used !== null && real !== null && real > 0) {
      codes.forEach((kod, i) => {
        if (used * 100 >= real * esikler[i]) {
          out.push({
            kod,
            sourceId: c.id,
            ay: '-',
            seviye: i === 2 ? 'kritik' : 'uyari',
            mesaj: `${c.ad} gerçek limitinin ${yuzde(esikler[i])} ulaştı`,
            detay: `Kullanılan ${formatTL(used)} / limit ${formatTL(real)}`,
          });
        }
      });
    }
    const spend = aySpend.get(c.id) ?? 0;
    if (c.kisisel_aylik_limit !== null && spend > c.kisisel_aylik_limit) {
      out.push({
        kod: 'K4',
        sourceId: c.id,
        ay,
        seviye: 'kritik',
        mesaj: `${c.ad} bu ay kişisel aylık harcama limitini aştı`,
        detay: `Bu ay ${formatTL(spend)} / kişisel limit ${formatTL(c.kisisel_aylik_limit)}`,
      });
    }
    if (used !== null && c.kisisel_borc_limit !== null && used > c.kisisel_borc_limit) {
      out.push({
        kod: 'K5',
        sourceId: c.id,
        ay: '-',
        seviye: 'kritik',
        mesaj: `${c.ad} kişisel toplam borç limitini aştı`,
        detay: `Kullanılan ${formatTL(used)} / kişisel borç limiti ${formatTL(c.kisisel_borc_limit)}`,
      });
    }
  }
  return out;
}

/** Aynı kartta K1-K3'ten yalnızca en yükseği; K4 ve K5 olduğu gibi. Kartlara göre sıralı. */
export function highestPerCard(alerts: readonly Alert[]): Alert[] {
  const best = new Map<number, Alert>();
  const rest: Alert[] = [];
  for (const a of alerts) {
    if (a.kod === 'K1' || a.kod === 'K2' || a.kod === 'K3') {
      const cur = best.get(a.sourceId);
      if (!cur || a.kod > cur.kod) best.set(a.sourceId, a);
    } else rest.push(a);
  }
  return [...best.values(), ...rest].sort((x, y) => x.sourceId - y.sourceId || x.kod.localeCompare(y.kod));
}

/** Kayıtlı durum (alert_state) ile karşılaştırır: yeni ulaşılanlar ve artık geçerli olmayıp temizlenecekler. */
export function diffAlerts(
  reached: readonly Alert[],
  stateKeys: ReadonlySet<string>,
): { yeni: Alert[]; temizlenen: string[] } {
  const reachedKeys = new Set(reached.map(alertKey));
  return {
    yeni: reached.filter((a) => !stateKeys.has(alertKey(a))),
    temizlenen: [...stateKeys].filter((k) => !reachedKeys.has(k)),
  };
}

/** Güncel kullanılan limiti girilmiş ama 7 günden eski olan kartlar için küçük hatırlatma. */
export function staleHints(cards: readonly CardLimits[], bugun: string): StaleHint[] {
  const out: StaleHint[] = [];
  for (const c of cards) {
    if (c.guncel_kullanilan_limit === null || c.limit_guncelleme_tarihi === null) continue;
    const yas = daysBetween(c.limit_guncelleme_tarihi, bugun);
    if (yas > STALE_DAYS) out.push({ sourceId: c.id, mesaj: `${c.ad}: kullanılan limit ${yas} gün önce güncellendi, bankadaki değere göre güncelle` });
  }
  return out;
}
