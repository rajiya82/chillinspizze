import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { FormError, TextField } from '@/components/TextField';
import { colors, fonts } from '@/theme';

type Props = {
  title: string;
  message: string;
  /** Common answers that fill in the reason. */
  suggestions: string[];
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

/** Asks an admin for a reason. Show it by rendering it, and remove it to close. */
export function ReasonDialog({ title, message, suggestions, confirmLabel, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <View style={styles.box}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.suggestions}>
            {suggestions.map((text) => (
              <Pressable
                key={text}
                accessibilityRole="button"
                onPress={() => {
                  setReason(text);
                  setError(undefined);
                }}
                style={[styles.suggestion, reason === text && styles.chosen]}
              >
                <Text style={styles.suggestionText}>{text}</Text>
              </Pressable>
            ))}
          </View>
          <TextField
            label="Reason"
            value={reason}
            onChangeText={(text) => {
              setReason(text);
              setError(undefined);
            }}
            maxLength={200}
          />
          {!!error && <FormError message={error} />}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button label="Cancel" variant="text" onPress={onCancel} />
            </View>
            <View style={styles.action}>
              <Button
                label={confirmLabel}
                variant="reject"
                onPress={() => (reason.trim() ? onConfirm(reason.trim()) : setError('Enter a reason.'))}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(31, 21, 18, 0.45)',
  },
  box: {
    width: '100%',
    maxWidth: 420,
    gap: 14,
    padding: 20,
    borderRadius: 20,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
  },
  suggestions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  suggestion: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.tagCreamBorder,
    borderRadius: 20,
    backgroundColor: colors.white,
  },
  chosen: {
    backgroundColor: colors.highlight,
  },
  suggestionText: {
    color: colors.brown,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  action: {
    flex: 1,
  },
});
