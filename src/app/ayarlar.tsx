import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

export default function SettingsScreen() {
  return (
    <Screen title="Ayarlar">
      <Card>
        <ThemedText type="smallBold">Yakında</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Kaynaklar, kategoriler, tekrarlayan kalemler, bildirim saati ve CSV/JSON dışa aktarma
          burada olacak (Faz 1-2).
        </ThemedText>
      </Card>
    </Screen>
  );
}
