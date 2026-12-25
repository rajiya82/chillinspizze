import { router } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { colors } from '@/theme';

// Size of assets/welcome.jpg, and where its empty cream area starts.
const IMAGE_WIDTH = 941;
const IMAGE_HEIGHT = 1672;
const BUTTONS_Y = 1235;

export default function WelcomeScreen() {
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Follow the image's "cover" scaling so the buttons stay under its headline
  // on every screen shape.
  const scale = Math.max(size.width / IMAGE_WIDTH, size.height / IMAGE_HEIGHT);
  const buttonsTop = (size.height - IMAGE_HEIGHT * scale) / 2 + BUTTONS_Y * scale;

  return (
    <View
      style={styles.container}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      <Image
        source={require('../../assets/welcome.jpg')}
        style={styles.image}
        resizeMode="cover"
        fadeDuration={0}
        accessibilityLabel="Home-cooked Sri Lankan meals, delivered"
      />
      {size.height > 0 && (
        <View style={[styles.buttons, { top: buttonsTop }]}>
          <Button label="Create account" onPress={() => router.push('/sign-up')} />
          <Button label="Sign in" variant="text" onPress={() => router.push('/sign-in')} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  image: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  buttons: {
    position: 'absolute',
    alignSelf: 'center',
    width: '86%',
    maxWidth: 420,
    gap: 4,
  },
});
