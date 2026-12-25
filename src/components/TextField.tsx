import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fonts } from '@/theme';

type Props = Omit<TextInputProps, 'style' | 'placeholder' | 'secureTextEntry'> & {
  /** Shown as the placeholder and read out by screen readers. */
  label: string;
  error?: string;
  /** Hides the text and adds the show/hide eye. */
  password?: boolean;
};

export function TextField({ label, error, password = false, ...inputProps }: Props) {
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);

  return (
    <View>
      <View style={[styles.box, focused && styles.boxFocused, !!error && styles.boxError]}>
        <TextInput
          {...inputProps}
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={password && hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxFontSizeMultiplier={1.4}
          style={styles.input}
        />
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden(!hidden)}
            style={styles.eye}
          >
            <Ionicons
              name={hidden ? 'eye-outline' : 'eye-off-outline'}
              size={21}
              color={colors.textMuted}
            />
          </Pressable>
        )}
      </View>
      {!!error && <FormError message={error} />}
    </View>
  );
}

export function FormError({ message }: { message: string }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.error}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    backgroundColor: colors.white,
  },
  boxFocused: {
    borderColor: colors.cinnamon,
  },
  boxError: {
    borderColor: colors.red,
  },
  input: {
    flex: 1,
    paddingHorizontal: 17,
    paddingVertical: 12,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  eye: {
    width: 50,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    marginTop: 5,
    marginHorizontal: 4,
    color: colors.red,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
});
