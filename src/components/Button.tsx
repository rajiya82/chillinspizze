import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors, fonts } from '@/theme';

type Props = {
  label: string;
  onPress: () => void;
  /** Filled pills, except `text`, which has no background. */
  variant?: 'primary' | 'accept' | 'reject' | 'text';
  loading?: boolean;
  disabled?: boolean;
  /** Smaller, for buttons inside a card. */
  compact?: boolean;
};

const FILL = {
  primary: [colors.cinnamon, colors.cinnamonPressed],
  accept: [colors.leaf, colors.leafPressed],
  reject: [colors.red, colors.redPressed],
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  compact = false,
}: Props) {
  const fill = variant === 'text' ? null : FILL[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: loading, disabled: loading || disabled }}
      disabled={loading || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        fill && styles.filled,
        fill && { backgroundColor: fill[pressed ? 1 : 0] },
        compact && styles.compact,
        ((pressed && !fill) || disabled) && styles.faded,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fill ? colors.white : colors.brown} />
      ) : (
        <Text
          style={[styles.label, compact && styles.compactLabel, { color: fill ? colors.white : colors.brown }]}
          maxFontSizeMultiplier={1.4}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 999,
  },
  filled: {
    minHeight: 52,
  },
  compact: {
    minHeight: 44,
    paddingHorizontal: 20,
  },
  faded: {
    opacity: 0.5,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
  },
  compactLabel: {
    fontSize: 15,
  },
});
