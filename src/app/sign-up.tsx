import { useSignUp } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { CodeForm } from '@/components/CodeForm';
import { Screen } from '@/components/Screen';
import { FormError, TextField } from '@/components/TextField';
import { clerkMessage } from '@/lib/clerkErrors';
import { hasErrors, isEmail, toSingaporePhone, type Errors } from '@/lib/validation';
import { colors, fonts } from '@/theme';

type Field = 'firstName' | 'lastName' | 'phone' | 'email' | 'password';

const EMPTY: Record<Field, string> = { firstName: '', lastName: '', phone: '', email: '', password: '' };

function validate(values: Record<Field, string>) {
  const errors: Errors<Field> = {};
  if (!values.firstName.trim()) errors.firstName = 'Enter your first name.';
  if (!values.lastName.trim()) errors.lastName = 'Enter your last name.';
  if (!toSingaporePhone(values.phone)) errors.phone = 'Enter an 8-digit Singapore phone number.';
  if (!isEmail(values.email)) errors.email = 'Enter a valid email address.';
  // Clerk checks the length and strength, so the rules live in one place.
  if (!values.password) errors.password = 'Enter a password.';
  return errors;
}

export default function SignUpScreen() {
  const { signUp, errors: clerkErrors } = useSignUp();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Errors<Field>>({});
  const [formError, setFormError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(false);

  const change = (field: Field) => (text: string) => {
    setValues((current) => ({ ...current, [field]: text }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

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
    const found = validate(values);
    setErrors(found);
    if (hasErrors(found)) return;

    const created = await run(() =>
      signUp.password({
        emailAddress: values.email.trim(),
        password: values.password,
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        // Copied into the customer's database profile after sign-in.
        unsafeMetadata: { phone: toSingaporePhone(values.phone) },
      }),
    );
    if (created && (await run(() => signUp.verifications.sendEmailCode()))) setVerifying(true);
  }

  async function verify(code: string) {
    if (!(await run(() => signUp.verifications.verifyEmailCode({ code })))) return;
    if (signUp.status !== 'complete') {
      setFormError('Your account needs more details. Please contact us.');
      return;
    }
    // The root layout switches to the signed-in screens once the session is active.
    await run(() => signUp.finalize());
  }

  if (verifying) {
    return (
      <Screen title="Check your email" onBack={() => setVerifying(false)}>
        <CodeForm
          email={values.email.trim()}
          error={formError}
          loading={loading}
          onSubmit={verify}
          onResend={() => run(() => signUp.verifications.sendEmailCode())}
        />
      </Screen>
    );
  }

  const { fields } = clerkErrors;
  const emailError = errors.email ?? (fields.emailAddress ? formError : undefined);
  const passwordError = errors.password ?? (fields.password ? formError : undefined);

  return (
    <Screen title="Create Account" onBack={() => router.back()}>
      <View style={styles.fields}>
        <TextField
          label="First Name"
          value={values.firstName}
          onChangeText={change('firstName')}
          error={errors.firstName}
          autoComplete="given-name"
          autoCapitalize="words"
          maxLength={60}
        />
        <TextField
          label="Last Name"
          value={values.lastName}
          onChangeText={change('lastName')}
          error={errors.lastName}
          autoComplete="family-name"
          autoCapitalize="words"
          maxLength={60}
        />
        <TextField
          label="Phone Number"
          value={values.phone}
          onChangeText={change('phone')}
          error={errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        <TextField
          label="Email Address"
          value={values.email}
          onChangeText={change('email')}
          error={emailError}
          keyboardType="email-address"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextField
          label="Password"
          password
          value={values.password}
          onChangeText={change('password')}
          error={passwordError}
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      {!!formError && !emailError && !passwordError && <FormError message={formError} />}
      <View style={styles.action}>
        <Button label="Sign Up" loading={loading} onPress={submit} />
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerText}>Already have an account?</Text>
        <Pressable
          accessibilityRole="link"
          hitSlop={14}
          onPress={() => router.replace('/sign-in')}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text style={styles.footerLink}>Sign in</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: {
    gap: 9,
  },
  action: {
    marginTop: 22,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 5,
    marginTop: 24,
  },
  footerText: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  footerLink: {
    color: colors.brown,
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.6,
  },
});
