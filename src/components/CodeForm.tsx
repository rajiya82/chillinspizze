import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { colors, fonts } from '@/theme';

type Props = {
  email: string;
  error?: string;
  loading: boolean;
  onSubmit: (code: string) => void;
  onResend: () => Promise<boolean>;
};

/** Asks for the 6-digit code Clerk emails during sign-up, sign-in and password reset. */
export function CodeForm({ email, error, loading, onSubmit, onResend }: Props) {
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);

  return (
    <View style={styles.form}>
      <Text style={styles.message}>
        {resent ? 'We sent a new code to ' : 'Enter the 6-digit code we sent to '}
        <Text style={styles.email}>{email}</Text>
      </Text>
      <TextField
        label="Verification Code"
        value={code}
        onChangeText={setCode}
        error={error}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
      />
      <View style={styles.actions}>
        <Button label="Verify" loading={loading} onPress={() => onSubmit(code.trim())} />
        <Button
          label="Send a new code"
          variant="text"
          onPress={async () => {
            setResent(await onResend());
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 16,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  email: {
    color: colors.text,
    fontFamily: fonts.semiBold,
  },
  actions: {
    marginTop: 4,
    gap: 4,
  },
});
