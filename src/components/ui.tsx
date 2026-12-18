import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addMonths } from '@/domain/dates';
import { monthLabel } from '@/lib/format';

export const ACCENT = '#3c87f7';
export const DANGER = '#d64545';

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? ACCENT : theme.backgroundElement }]}>
      <ThemedText type="small" style={{ color: selected ? '#ffffff' : theme.text }}>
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
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
}) {
  const theme = useTheme();
  const background =
    variant === 'primary' ? ACCENT : variant === 'danger' ? DANGER : theme.backgroundSelected;
  const color = variant === 'secondary' ? theme.text : '#ffffff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, { backgroundColor: background, opacity: disabled ? 0.5 : 1 }]}>
      <ThemedText type="smallBold" style={{ color }}>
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
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundElement }]}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          style={[styles.segment, o.value === value && { backgroundColor: ACCENT }]}>
          <ThemedText
            type="smallBold"
            style={{ color: o.value === value ? '#ffffff' : theme.text, textAlign: 'center' }}>
            {o.label}
          </ThemedText>
        </Pressable>
      ))}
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
          { color: theme.text, backgroundColor: theme.backgroundElement },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

export function MonthPicker({ ay, onChange }: { ay: string; onChange: (ay: string) => void }) {
  return (
    <View style={styles.monthRow}>
      <Pressable onPress={() => onChange(addMonths(ay, -1))} hitSlop={12}>
        <ThemedText type="subtitle" style={styles.arrow}>
          ‹
        </ThemedText>
      </Pressable>
      <ThemedText type="smallBold">{monthLabel(ay)}</ThemedText>
      <Pressable onPress={() => onChange(addMonths(ay, 1))} hitSlop={12}>
        <ThemedText type="subtitle" style={styles.arrow}>
          ›
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  button: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  segmented: { flexDirection: 'row', borderRadius: Spacing.three, padding: 3 },
  segment: { flex: 1, paddingVertical: Spacing.two, borderRadius: Spacing.three - 3 },
  field: { gap: Spacing.one },
  input: {
    fontSize: 16,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { paddingHorizontal: Spacing.three, lineHeight: 36 },
});
