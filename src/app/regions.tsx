import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, cardText } from '@/components/Card';
import { Page } from '@/components/Page';
import { TextField } from '@/components/TextField';
import { codesLabel, regionForPostalCode, REGIONS } from '@/lib/regions';
import { colors, fonts } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/addresses'));

/** Finds the region of a postal code, and lists them all. `canAdd` offers to save the address. */
export default function RegionsScreen() {
  const { canAdd } = useLocalSearchParams<{ canAdd?: string }>();
  const [postalCode, setPostalCode] = useState('');
  const code = postalCode.trim();
  const region = regionForPostalCode(code);

  return (
    <Page title="Check My Region" onBack={goBack}>
      <TextField
        label="Postal Code"
        value={postalCode}
        onChangeText={setPostalCode}
        error={code.length === 6 && !region ? 'Enter a valid 6-digit Singapore postal code.' : undefined}
        keyboardType="number-pad"
        autoComplete="postal-code"
        maxLength={6}
      />
      {region ? (
        <View accessibilityLiveRegion="polite" style={styles.result}>
          <Text style={cardText.body}>{code} is in</Text>
          <Text style={styles.region}>{region}</Text>
          <Text style={[cardText.body, styles.centred]}>
            You can order weekday lunches marked {region}, and weekend lamprais.
          </Text>
          {canAdd && (
            <Button
              label="Add this address"
              variant="text"
              compact
              onPress={() => router.push({ pathname: '/address-form', params: { postalCode: code } })}
            />
          )}
        </View>
      ) : (
        <Text style={cardText.body}>Enter a postal code to see which menus can be delivered there.</Text>
      )}

      <Text accessibilityRole="header" style={cardText.heading}>
        All regions
      </Text>
      {REGIONS.map((item) => (
        <Card key={item.name}>
          <View style={styles.heading}>
            <Text style={cardText.title}>{item.name}</Text>
            <Text style={styles.codes}>{codesLabel(item)}</Text>
          </View>
          <Text style={cardText.body}>{item.areas}</Text>
        </Card>
      ))}
      <Text style={cardText.muted}>The numbers are the first 2 digits of the postal code.</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  result: {
    alignItems: 'center',
    gap: 4,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.tagGreenBorder,
    borderRadius: 16,
    backgroundColor: colors.tagGreen,
  },
  region: {
    color: colors.tagGreenText,
    fontFamily: fonts.bold,
    fontSize: 24,
  },
  centred: {
    textAlign: 'center',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  codes: {
    color: colors.cinnamon,
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
});
