import { useSignIn } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { CodeForm } from '@/components/CodeForm';
import { Screen } from '@/components/Screen';
import { FormError, TextField } from '@/components/TextField';
import { clerkMessage } from '@/lib/clerkErrors';
import { hasErrors, isEmail, type Errors } from '@/lib/validation';

export default function SignInScreen() {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors<'email' | 'password'>>({});
  const [formError, setFormError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(false);

  /** Runs one Clerk step with a spinner. Resolves to true when it worked. */
  async function run(step: () => Promise<{ error: unknown }>) {
    setLoading(true);
    setFormError('');
    try {
      const { error } = await step();
      if (error) setFormError(clerkMessage(error));
      return !error;
    } catch (error) {
      setFormError(clerkMessage(error));
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    const found: typeof errors = {};
    if (!isEmail(email)) found.email = 'Enter a valid email address.';
    if (!password) found.password = 'Enter your password.';
    setErrors(found);
    if (hasErrors(found)) return;

    if (!(await run(() => signIn.password({ emailAddress: email.trim(), password })))) return;

    if (signIn.status === 'complete') {
      // The root layout switches to the signed-in screens once the session is active.
      await run(() => signIn.finalize());
    } else if (
      // Clerk emails a code the first time an account is used on a new phone.
      signIn.supportedSecondFactors.some((factor) => factor.strategy === 'email_code')
    ) {
      if (await run(() => signIn.mfa.sendEmailCode())) setVerifying(true);
    } else {
      setFormError('This account needs another sign-in step. Please contact us.');
    }
  }

  async function verify(code: string) {
    if (!(await run(() => signIn.mfa.verifyEmailCode({ code })))) return;
    await run(() => signIn.finalize());
  }

  if (verifying) {
    return (
      <Screen title="Check your email" onBack={() => setVerifying(false)}>
        <CodeForm
          email={email.trim()}
          error={formError}
          loading={loading}
          onSubmit={verify}
          onResend={() => run(() => signIn.mfa.sendEmailCode())}
        />
      </Screen>
    );
  }

  return (
    <Screen title="Welcome back!" onBack={() => router.back()}>
      <View style={styles.fields}>
        <TextField
          label="Email Address"
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setErrors((current) => ({ ...current, email: undefined }));
          }}
          error={errors.email}
          keyboardType="email-address"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextField
          label="Password"
          password
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setErrors((current) => ({ ...current, password: undefined }));
          }}
          error={errors.password}
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={submit}
        />
      </View>
      {!!formError && <FormError message={formError} />}
      <View style={styles.actions}>
        <Button label="Forgot password?" variant="text" onPress={() => router.push('/forgot-password')} />
        <Button label="Sign In" loading={loading} onPress={submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: {
    gap: 9,
  },
  actions: {
    marginTop: 12,
    gap: 14,
  },
});
