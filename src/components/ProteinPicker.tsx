import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProteinPhoto } from '@/components/Photos';
import { formatPrice } from '@/lib/menuRules';
import type { MenuProtein } from '@/lib/menus';
import { colors, fonts } from '@/theme';

type Props = {
  proteins: MenuProtein[];
  selectedId?: string;
  onSelect: (id: string) => void;
};

/** Up to 3 share one row. More than that go on several rows of 3. */
export function ProteinPicker({ proteins, selectedId, onSelect }: Props) {
  const optionStyle = proteins.length > 3 ? styles.third : styles.option;

  return (
    <View accessibilityRole="radiogroup" style={styles.row}>
      {proteins.map((protein) => {
        const selected = protein.id === selectedId;
        return (
          <Pressable
            key={protein.id}
            accessibilityRole="radio"
            accessibilityLabel={`${protein.name}, plus ${formatPrice(protein.price_cents)}`}
            accessibilityState={{ selected }}
            onPress={() => onSelect(protein.id)}
            style={optionStyle}
          >
            <View style={[styles.frame, selected && styles.frameSelected]}>
              <ProteinPhoto protein={protein} style={styles.photo} />
              {selected && (
                <View style={styles.tick}>
                  <Ionicons name="checkmark" size={15} color={colors.white} />
                </View>
              )}
            </View>
            <Text style={[styles.name, selected && styles.nameSelected]}>{protein.name}</Text>
            <Text style={styles.price}>+{formatPrice(protein.price_cents)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 5,
  },
  third: {
    width: '33.33%',
    alignItems: 'center',
    paddingHorizontal: 5,
  },
  frame: {
    marginBottom: 7,
    padding: 3,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 22,
  },
  frameSelected: {
    borderColor: colors.cinnamon,
  },
  photo: {
    width: 78,
    height: 70,
    borderRadius: 17,
  },
  tick: {
    position: 'absolute',
    top: -7,
    right: -7,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.cinnamon,
  },
  name: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15,
    textAlign: 'center',
  },
  nameSelected: {
    fontFamily: fonts.bold,
  },
  price: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
});
