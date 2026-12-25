import { Image, StyleSheet, Text, View } from 'react-native';

import { initials } from '@/lib/orderView';
import { colors, fonts } from '@/theme';

/** The person's photo, or their initials when they have none. */
export function Avatar({ name, photo, size = 50 }: { name: string; photo?: string; size?: number }) {
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (photo) return <Image source={{ uri: photo }} style={shape} />;
  return (
    <View style={[styles.initials, shape]}>
      <Text style={[styles.text, { fontSize: size * 0.34 }]} maxFontSizeMultiplier={1.2}>
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  initials: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.highlightBorder,
    backgroundColor: colors.highlight,
  },
  text: {
    color: colors.brown,
    fontFamily: fonts.bold,
  },
});
