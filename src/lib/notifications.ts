// Yerel bildirimlerin kurulması (cihazda çalışır; bilgisayarda test edilmez).
// Planın kendisi src/domain/reminders.ts içinde hesaplanır ve testlidir.

import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';

import { collectDues, getReminderSettings } from '@/db/reminders';
import { todayISO } from '@/domain/dates';
import { planReminders } from '@/domain/reminders';

export type IzinDurumu = 'verildi' | 'sorulmadi' | 'reddedildi';

/** Uygulama açıkken gelen bildirim de üstte banner olarak görünsün. */
export function setupNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function izinDurumu(): Promise<IzinDurumu> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'verildi';
  return p.status === 'undetermined' ? 'sorulmadi' : 'reddedildi';
}

/** iOS izin penceresini açar (yalnızca daha önce sorulmamışsa pencere çıkar). */
export async function izinIste(): Promise<IzinDurumu> {
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) return 'verildi';
  return p.status === 'undetermined' ? 'sorulmadi' : 'reddedildi';
}

// Eşzamanlı çağrılar sıraya girer; aksi halde biri iptal ederken diğeri kurabilir.
let kuyruk: Promise<unknown> = Promise.resolve();

/**
 * Bekleyen bildirimleri siler ve güncel plana göre yeniden kurar. İzin yoksa hiçbir şey kurmaz.
 * Uygulama açılırken, kalem/ekstre değişince ve ayarlar değişince çağrılır. Kurulan bildirim sayısını döndürür.
 */
export function syncNotifications(db: SQLiteDatabase): Promise<number> {
  const is = kuyruk.then(async () => {
    const p = await Notifications.getPermissionsAsync();
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!p.granted) return 0;

    const now = new Date();
    const plan = planReminders(await collectDues(db, todayISO(now)), await getReminderSettings(db), todayISO(now), now.getHours());
    for (const r of plan) {
      if (r.kind === 'K7') {
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.baslik, body: r.govde },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day: 1, hour: r.saat, minute: 0 },
        });
      } else {
        const [y, m, d] = r.tarih!.split('-').map(Number);
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.baslik, body: r.govde },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, r.saat, 0, 0) },
        });
      }
    }
    return plan.length;
  });
  kuyruk = is.catch(() => undefined);
  return is;
}

/** 5 saniye sonra bir deneme bildirimi gösterir. Uygulamayı arka plana atınca banner olarak görünür. */
export async function sendTestNotification(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Deneme bildirimi', body: 'Bildirimler çalışıyor.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  });
}
