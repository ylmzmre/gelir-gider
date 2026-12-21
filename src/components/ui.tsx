import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { addMonths } from '@/domain/dates';
import { useTheme } from '@/hooks/use-theme';
import { monthLabel } from '@/lib/format';

// ---------------------------------------------------------------- Seçim ve düğmeler

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

/** Seçilebilir hap. Renk verilirse seçiliyken o renkle dolar, seçili değilken ikon o renkte görünür. */
export function Chip({
  label,
  selected,
  onPress,
  color,
  symbol,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  color?: string;
  symbol?: SFSymbol;
}) {
  const theme = useTheme();
  const base = color ?? theme.accent;
  const fg = selected ? '#FFFFFF' : theme.text;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: selected ? base : theme.backgroundElement, borderColor: selected ? base : theme.border },
      ]}>
      {symbol && <SymbolView name={symbol} size={15} tintColor={selected ? '#FFFFFF' : base} />}
      <ThemedText type="small" style={{ color: fg }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  variant = 'primary',
  color,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  color?: string;
}) {
  const theme = useTheme();
  const background =
    variant === 'primary'
      ? (color ?? theme.accent)
      : variant === 'danger'
        ? theme.negative
        : theme.backgroundSelected;
  const fg = variant === 'secondary' ? theme.text : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}>
      <ThemedText type="smallBold" style={{ color: fg }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; color?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundSelected }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && { backgroundColor: o.color ?? theme.accent }]}>
            <ThemedText
              type="smallBold"
              style={{ color: active ? '#FFFFFF' : theme.textSecondary, textAlign: 'center' }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

export function MonthPicker({ ay, onChange }: { ay: string; onChange: (ay: string) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.monthRow, { backgroundColor: theme.backgroundElement }]}>
      <Pressable onPress={() => onChange(addMonths(ay, -1))} hitSlop={12} style={styles.monthArrow}>
        <SymbolView name="chevron.left" size={18} tintColor={theme.accent} />
      </Pressable>
      <ThemedText type="smallBold">{monthLabel(ay)}</ThemedText>
      <Pressable onPress={() => onChange(addMonths(ay, 1))} hitSlop={12} style={styles.monthArrow}>
        <SymbolView name="chevron.right" size={18} tintColor={theme.accent} />
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- Görsel parçalar

/** Renkli yuvarlak köşeli ikon kutusu. */
export function Avatar({ symbol, color, size = 40 }: { symbol: SFSymbol; color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <SymbolView name={symbol} size={size * 0.48} tintColor="#FFFFFF" />
    </View>
  );
}

/** value: 0..1 arası doluluk. Taşarsa tamamen dolu görünür. */
export function ProgressBar({ value, color, height = 8 }: { value: number; color: string; height?: number }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: theme.backgroundSelected, overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

/** Parçaların oranını gösteren tek çubuk. */
export function StackedBar({ segments, height = 12 }: { segments: { value: number; color: string }[]; height?: number }) {
  const theme = useTheme();
  const parts = segments.filter((s) => s.value > 0);
  return (
    <View
      style={{
        flexDirection: 'row',
        height,
        borderRadius: height,
        overflow: 'hidden',
        backgroundColor: theme.backgroundSelected,
        gap: 2,
      }}>
      {parts.map((s, i) => (
        <View key={i} style={{ flex: s.value, backgroundColor: s.color }} />
      ))}
    </View>
  );
}

export function SectionHeader({ title, right }: { title: string; right?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {title}
      </ThemedText>
      {right ? (
        <ThemedText type="small" themeColor="textSecondary">
          {right}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Rakamların hizalı görünmesi için sabit genişlikli rakam yazı tipi. */
export const NUMERIC = { fontVariant: ['tabular-nums'] as const };

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  button: {
    paddingHorizontal: Spacing.four,
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: 'center',
  },
  segmented: { flexDirection: 'row', borderRadius: 14, padding: 3 },
  segment: { flex: 1, paddingVertical: 10, borderRadius: 11 },
  field: { gap: Spacing.one },
  input: {
    fontSize: 16,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  monthArrow: { padding: 12 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: Spacing.two,
  },
});
