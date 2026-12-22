import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Card } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow } from '@/components/ui';
import { getReminderSettings, setReminderSettings } from '@/db/reminders';
import type { ReminderSettings } from '@/domain/reminders';
import { izinDurumu, izinIste, sendTestNotification, syncNotifications, type IzinDurumu } from '@/lib/notifications';

const GUNLER = [0, 1, 2, 3, 5, 7];
const SAATLER = [8, 9, 10, 12, 18, 20];

export function NotificationSettings() {
  const db = useSQLiteContext();
  const [s, setS] = useState<ReminderSettings | null>(null);
  const [izin, setIzin] = useState<IzinDurumu | null>(null);
  const [adet, setAdet] = useState<number | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setS(await getReminderSettings(db));
    setIzin(await izinDurumu());
    setAdet(await syncNotifications(db));
  }, [db]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function degistir(yeni: ReminderSettings) {
    setS(yeni);
    try {
      await setReminderSettings(db, yeni);
      setAdet(await syncNotifications(db));
    } catch (e) {
      setMesaj(e instanceof Error ? e.message : 'Kaydedilemedi.');
    }
  }

  async function hepsiniKapat() {
    setMesaj(null);
    await degistir({ ...s!, k6: false, k7: false });
    setMesaj('Tüm planlı bildirimler silindi. Tekrar açana kadar yeni bildirim kurulmayacak.');
  }

  async function hepsiniAc() {
    setMesaj(null);
    await degistir({ ...s!, k6: true, k7: true });
  }

  async function izinVer() {
    setMesaj(null);
    setIzin(await izinIste());
    setAdet(await syncNotifications(db));
  }

  async function dene() {
    setMesaj(null);
    try {
      await sendTestNotification();
      setMesaj('5 saniye içinde bir bildirim gelecek. Uygulamayı arka plana atarsan ekranın üstünde görünür.');
    } catch (e) {
      setMesaj(e instanceof Error ? e.message : 'Deneme bildirimi kurulamadı.');
    }
  }

  if (s === null) return null;

  return (
    <Card>
      <ThemedText type="smallBold">Bildirimler</ThemedText>

      {izin === 'verildi' ? (
        <ThemedText type="small" themeColor="textSecondary">
          İzin verildi. {adet !== null ? `${adet} bildirim planlı.` : ''}
        </ThemedText>
      ) : izin === 'sorulmadi' ? (
        <View style={{ gap: 8 }}>
          <ThemedText type="small" themeColor="textSecondary">
            Hatırlatmalar için bildirim izni gerekiyor.
          </ThemedText>
          <Button title="Bildirimlere izin ver" onPress={izinVer} />
        </View>
      ) : izin === 'reddedildi' ? (
        <ThemedText type="small" themeColor="textSecondary">
          Bildirim izni kapalı. iPhone'da Ayarlar → Bildirimler bölümünden (Expo Go için) izin ver, sonra bu ekrana geri dön.
        </ThemedText>
      ) : null}

      <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 8 }}>
        Hatırlatmalar
      </ThemedText>
      <ChipRow>
        <Chip
          label="Son ödeme ve taksit"
          symbol={s.k6 ? 'checkmark.circle.fill' : 'circle'}
          selected={s.k6}
          onPress={() => degistir({ ...s, k6: !s.k6 })}
        />
        <Chip
          label="Aylık yedek (her ayın 1'i)"
          symbol={s.k7 ? 'checkmark.circle.fill' : 'circle'}
          selected={s.k7}
          onPress={() => degistir({ ...s, k7: !s.k7 })}
        />
      </ChipRow>

      <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 8 }}>
        Son ödemeden kaç gün önce
      </ThemedText>
      <ChipRow>
        {GUNLER.map((g) => (
          <Chip
            key={g}
            label={g === 0 ? 'Aynı gün' : `${g} gün`}
            selected={s.gunOnce === g}
            onPress={() => degistir({ ...s, gunOnce: g })}
          />
        ))}
      </ChipRow>

      <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: 8 }}>
        Saat
      </ThemedText>
      <ChipRow>
        {SAATLER.map((h) => (
          <Chip
            key={h}
            label={`${String(h).padStart(2, '0')}:00`}
            selected={s.saat === h}
            onPress={() => degistir({ ...s, saat: h })}
          />
        ))}
      </ChipRow>

      <View style={{ marginTop: 8, gap: 8 }}>
        {s.k6 || s.k7 ? (
          <Button title="Tüm bildirimleri kapat ve sil" variant="secondary" onPress={hepsiniKapat} />
        ) : (
          <Button title="Tüm bildirimleri aç" variant="secondary" onPress={hepsiniAc} />
        )}
        {izin === 'verildi' && <Button title="Deneme bildirimi gönder" variant="secondary" onPress={dene} />}
        {izin !== 'sorulmadi' && (
          <Button title="iPhone bildirim ayarlarını aç" variant="secondary" onPress={() => Linking.openSettings()} />
        )}
      </View>
      {izin === 'verildi' && (
        <ThemedText type="small" themeColor="textSecondary">
          Verdiğin izni geri almak için iPhone ayarlarını aç, bildirimleri kapat. İzin kapanınca bu uygulama bildirim kuramaz.
        </ThemedText>
      )}
      {mesaj && (
        <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 6 }}>
          {mesaj}
        </ThemedText>
      )}
    </Card>
  );
}
