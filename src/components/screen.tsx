import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

/** Tüm sekmelerin ortak iskeleti: büyük başlık + kaydırılabilir içerik. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.content}
          // iOS: içeriği alttaki sekme çubuğunun üstünde bitirir ve klavye açılınca alanı yukarı kaydırır.
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          <ThemedText style={styles.title}>{title}</ThemedText>
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** Yuvarlak köşeli, hafif gölgeli beyaz kart. */
export function Card({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return (
    <ThemedView type="backgroundElement" style={[styles.card, flush ? styles.flush : styles.padded]}>
      {children}
    </ThemedView>
  );
}

/** Kart içinde ince ayırıcı çizgi. */
export function Divider() {
  return <ThemedView type="border" style={styles.divider} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  content: {
    paddingHorizontal: Spacing.three,
    // Sekme çubuğunun altında kalmaması için ekstra boşluk (son butonlar tam görünsün).
    paddingBottom: Spacing.six + BottomTabInset,
    gap: 14,
  },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '700', marginTop: Spacing.two },
  card: {
    borderRadius: 22,
    shadowColor: '#1B1F3B',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  padded: { padding: 18, gap: 6 },
  flush: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth },
});
