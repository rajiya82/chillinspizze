import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Tone } from '@/lib/orderView';
import { colors, fonts } from '@/theme';

/** A white box. With `onPress` the whole box is a button. */
export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (!onPress) return <View style={styles.card}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const TONES: Record<Tone, { backgroundColor: string; borderColor: string; color: string }> = {
  green: {
    backgroundColor: colors.tagGreen,
    borderColor: colors.tagGreenBorder,
    color: colors.tagGreenText,
  },
  yellow: {
    backgroundColor: colors.tagYellow,
    borderColor: colors.tagYellowBorder,
    color: colors.brown,
  },
  red: { backgroundColor: colors.tagRed, borderColor: colors.tagRedBorder, color: colors.redPressed },
  grey: { backgroundColor: colors.track, borderColor: colors.border, color: colors.textMuted },
};

export function Tag({ label, tone }: { label: string; tone: Tone }) {
  return <Text style={[styles.tag, TONES[tone]]}>{label}</Text>;
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
});

/** Text styles shared by the cards. */
export const cardText = StyleSheet.create({
  title: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 17,
  },
  body: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
  },
  strong: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  muted: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  heading: {
    marginTop: 8,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18,
  },
});
