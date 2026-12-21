import { Pressable, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { ThemedText } from '@/components/themed-text';
import { Avatar, NUMERIC } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

/** Listelerde kullanılan tek satır: renkli ikon, başlık, alt satır ve sağda tutar. */
export function EntryRow({
  symbol,
  color,
  title,
  sub,
  amount,
  income,
  badge,
  onPress,
}: {
  symbol: SFSymbol;
  color: string;
  title: string;
  sub: string;
  amount: string;
  income?: boolean;
  badge?: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 }}>
      <Avatar symbol={symbol} color={color} />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {title}
        </ThemedText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {sub}
          </ThemedText>
          {badge ? (
            <View style={{ backgroundColor: theme.backgroundSelected, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11, lineHeight: 15 }}>
                {badge}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </View>
      <ThemedText type="smallBold" style={[NUMERIC, income ? { color: theme.positive } : undefined]}>
        {income ? '+' : ''}
        {amount}
      </ThemedText>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{content}</Pressable> : content;
}
