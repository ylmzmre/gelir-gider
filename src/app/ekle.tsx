import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

export default function AddEntryScreen() {
  return (
    <Screen title="Ekle">
      <Card>
        <ThemedText type="smallBold">Hızlı kalem girişi (Faz 1)</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Tutar, kaynak, kategori. Kaynak kart ise taksit sayısı da sorulacak.
        </ThemedText>
      </Card>
    </Screen>
  );
}
