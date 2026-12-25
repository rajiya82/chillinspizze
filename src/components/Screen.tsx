import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts } from '@/theme';

type Props = {
  title: string;
  onBack: () => void;
  backLabel?: string;
  children: ReactNode;
};

/** The back arrow, large title and scrolling body shared by every inner screen. */
export function Screen({ title, onBack, backLabel = 'Go back', children }: Props) {
  return (
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
          >
            <Ionicons name="arrow-back" size={25} color={colors.cinnamonPressed} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>
            {title}
          </Text>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  back: {
    width: 48,
    height: 48,
    marginTop: 8,
    marginLeft: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPressed: {
    opacity: 0.5,
  },
  title: {
    marginTop: 14,
    marginBottom: 24,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 26,
  },
});
