import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { BrandSplash } from '@/components/BrandSplash';
import { clearCart } from '@/lib/cart';
import { useIsAdmin } from '@/lib/useIsAdmin';
import { colors } from '@/theme';

// Keep the native splash up until BrandSplash has its image ready.
SplashScreen.preventAutoHideAsync();

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
if (!publishableKey) {
  throw new Error('Add EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY to the .env file');
}

/** With no connection Clerk never finishes loading, so stop waiting and open the app. */
const AUTH_TIMEOUT_MS = 10_000;

export default function RootLayout() {
  return (
    <ClerkProvider publishableKey={publishableKey!} tokenCache={tokenCache}>
      <App />
    </ClerkProvider>
  );
}

function App() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const isAdmin = useIsAdmin(userId);
  const checkingRole = !!isSignedIn && isAdmin === undefined;
  // Named for every guard, because the router's own choice depends on file names.
  const home = !isSignedIn || checkingRole ? 'index' : isAdmin ? '(admin)' : '(customer)';
  const onPhoto = usePathname() === '/';
  const [showSplash, setShowSplash] = useState(true);
  const [opened, setOpened] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const ready = (fontsLoaded || !!fontError) && ((isLoaded && !checkingRole) || timedOut);
  // Once open, the screens stay mounted while a new sign-in is checked.
  if (ready && !opened) setOpened(true);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), AUTH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // A cart belongs to whoever filled it.
  useEffect(() => clearCart, [userId]);

  return (
    <View style={styles.container}>
      <StatusBar style={onPhoto && !showSplash ? 'light' : 'dark'} />
      {opened && (
        <Stack screenOptions={{ headerShown: false, contentStyle: styles.screen }}>
          <Stack.Protected guard={home === 'index'} redirectTo={home}>
            <Stack.Screen name="index" />
            <Stack.Screen name="sign-up" />
            <Stack.Screen name="sign-in" />
            <Stack.Screen name="forgot-password" />
          </Stack.Protected>
          <Stack.Protected guard={home === '(customer)'} redirectTo={home}>
            <Stack.Screen name="(customer)" />
            <Stack.Screen name="meal" />
            <Stack.Screen name="cart" />
            <Stack.Screen name="addresses" />
            <Stack.Screen name="address-form" />
            <Stack.Screen name="regions" />
            <Stack.Screen name="order" />
            <Stack.Screen name="pay" />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="privacy" />
            <Stack.Screen name="delete-account" />
          </Stack.Protected>
          <Stack.Protected guard={home === '(admin)'} redirectTo={home}>
            <Stack.Screen name="(admin)" />
            <Stack.Screen name="menu-details" />
            <Stack.Screen name="protein-form" />
            <Stack.Screen name="published-menus" />
            <Stack.Screen name="cooking-list" />
            <Stack.Screen name="delivery-list" />
            <Stack.Screen name="payments" />
            <Stack.Screen name="all-orders" />
            <Stack.Screen name="customer" />
          </Stack.Protected>
        </Stack>
      )}
      {opened && checkingRole && (
        <View style={styles.checking}>
          <ActivityIndicator size="large" color={colors.cinnamon} />
        </View>
      )}
      {showSplash && <BrandSplash ready={opened} onFinish={() => setShowSplash(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  checking: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  screen: {
    backgroundColor: colors.surface,
  },
});
