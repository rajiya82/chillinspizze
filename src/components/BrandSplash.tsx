import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet } from 'react-native';

import { colors } from '@/theme';

const VISIBLE_MS = 1800;
const FADE_MS = 350;

type Props = {
  /** Fade out only once the screen behind is ready to show. */
  ready: boolean;
  onFinish: () => void;
};

/** Full-screen brand image shown over the app right after the native splash. */
export function BrandSplash({ ready, onFinish }: Props) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [imageSettled, setImageSettled] = useState(false);
  const [shownLongEnough, setShownLongEnough] = useState(false);
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (!imageSettled) return;

    // The image is on screen, so the native splash can go without a blank flash.
    SplashScreen.hide();
    const timer = setTimeout(() => setShownLongEnough(true), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [imageSettled]);

  useEffect(() => {
    if (!shownLongEnough || !ready) return;

    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: FADE_MS,
      useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished) onFinishRef.current();
    });
    return () => fade.stop();
  }, [shownLongEnough, ready, opacity]);

  return (
    <Animated.View style={[styles.container, { opacity }]}>
      <Image
        source={require('../../assets/splash-screen.png')}
        style={styles.image}
        resizeMode="cover"
        fadeDuration={0}
        // Fires on success and failure, so a bad image can never block the app.
        onLoadEnd={() => setImageSettled(true)}
        accessibilityLabel="Chilli & Spizze, taste of your home delivered"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.cream,
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
