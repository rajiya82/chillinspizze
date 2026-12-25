import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ADDRESS_NAMES, type Address } from '@/lib/addresses';
import { colors, fonts } from '@/theme';

const ICONS = { home: 'home', work: 'briefcase', other: 'location' } as const;

type Props = { address: Address; onPress: () => void };

export function AddressCard({ address, onPress }: Props) {
  const { kind, street, unit, postal_code, region } = address;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens this address to edit it"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <Ionicons name={ICONS[kind]} size={31} color={colors.brownIcon} />
      <View style={styles.details}>
        <View style={styles.heading}>
          <Text style={styles.name}>{ADDRESS_NAMES[kind]}</Text>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{region}</Text>
          </View>
        </View>
        <Text style={styles.address}>{unit ? `${street}, ${unit}` : street}</Text>
        <Text style={styles.address}>S({postal_code})</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 17,
    paddingVertical: 20,
    paddingLeft: 17,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  details: {
    flex: 1,
    gap: 3,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  name: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  address: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
  },
  tag: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.tagGreenBorder,
    borderRadius: 999,
    backgroundColor: colors.tagGreen,
  },
  tagText: {
    color: colors.tagGreenText,
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
});
