/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */


import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#14151A',
    background: '#F2F3F8',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E6E8F0',
    textSecondary: '#6B7084',
    accent: '#5B5BF0',
    positive: '#0FA968',
    negative: '#EF4465',
    warning: '#E8890C',
    border: '#E8EAF2',
  },
  dark: {
    text: '#F5F6FA',
    background: '#0B0C10',
    backgroundElement: '#17181F',
    backgroundSelected: '#262833',
    textSecondary: '#9A9EB2',
    accent: '#8B8BFF',
    positive: '#34D399',
    negative: '#FB7185',
    warning: '#FBBF24',
    border: '#262833',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Alt sekme çubuğunun, güvenli alan hariç yaklaşık yüksekliği. Ekranların kaydırma alanı bunun üstünde biter. */
export const TabBarHeight = 62;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
