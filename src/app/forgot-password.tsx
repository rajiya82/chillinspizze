import { useSignIn } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { CodeForm } from '@/components/CodeForm';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { clerkMessage } from '@/lib/clerkErrors';
import { isEmail } from '@/lib/validation';
import { colors, fonts } from '@/theme';

export default function ForgotPasswordScreen() {
  const { signIn } = useSignIn();
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /** Runs one Clerk step with a spinner. Resolves to true when it worked. */
  async function run(request: () => Promise<{ error: unknown }>) {
    setLoading(true);
    setError('');
    try {
      const result = await request();
      if (result.error) setError(clerkMessage(result.error));
      return !result.error;
    } catch (caught) {
      setError(clerkMessage(caught));
      return false;
    } finally {
      setLoading(false);
    }
  }

  const sendCode = () => run(() => signIn.resetPasswordEmailCode.sendCode());

  async function submitEmail() {
    if (!isEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!(await run(() => signIn.create({ identifier: email.trim() })))) return;
    if (await sendCode()) setStep('code');
  }

  async function submitCode(code: string) {
    if (await run(() => signIn.resetPasswordEmailCode.verifyCode({ code }))) setStep('password');
  }

  async function submitPassword() {
    if (!password) {
      setError('Enter a new password.');
      return;
    }
    const saved = await run(() =>
      signIn.resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true }),
    );
    if (!saved) return;
    if (signIn.status === 'complete') {
      await run(() => signIn.finalize());
    } else {
      // The new password is saved, but this phone still needs the normal sign-in check.
      router.back();
    }
  }

  if (step === 'code') {
    return (
      <Screen title="Check your email" onBack={() => setStep('email')}>
        <CodeForm
          email={email.trim()}
          error={error}
          loading={loading}
          onSubmit={submitCode}
          onResend={sendCode}
        />
      </Screen>
    );
  }

  if (step === 'password') {
    return (
      <Screen title="New Password" onBack={() => router.back()}>
        <TextField
          key="password"
          label="New Password"
          password
          value={password}
          onChangeText={setPassword}
          error={error}
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <View style={styles.action}>
          <Button label="Save Password" loading={loading} onPress={submitPassword} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Forgot password?" onBack={() => router.back()}>
      <Text style={styles.message}>We&apos;ll email you a code to set a new password.</Text>
      <TextField
        key="email"
        label="Email Address"
        value={email}
        onChangeText={setEmail}
        error={error}
        keyboardType="email-address"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={styles.action}>
        <Button label="Send Code" loading={loading} onPress={submitEmail} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: {
    marginBottom: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  action: {
    marginTop: 22,
  },
});
