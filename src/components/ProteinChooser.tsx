import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProteinPhoto } from '@/components/Photos';
import { TextField } from '@/components/TextField';
import type { SavedProtein } from '@/lib/proteins';
import { colors, fonts } from '@/theme';

export const MAX_PROTEINS = 3;

/** A protein on this menu, with the extra price as typed. */
export type ChosenProtein = { id: string; price: string };

type Props = {
  proteins: SavedProtein[];
  chosen: ChosenProtein[];
  onChange: (chosen: ChosenProtein[]) => void;
};

/** Every saved protein, to pick up to 3 for one lunch, then the extra price of each. */
export function ProteinChooser({ proteins, chosen, onChange }: Props) {
  const full = chosen.length >= MAX_PROTEINS;

  return (
    <View style={styles.all}>
      <View style={styles.grid}>
        {proteins.map((protein) => {
          const selected = chosen.some(({ id }) => id === protein.id);
          const disabled = full && !selected;
          return (
            <Pressable
              key={protein.id}
              accessibilityRole="checkbox"
              accessibilityLabel={protein.name}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() =>
                onChange(
                  selected
                    ? chosen.filter(({ id }) => id !== protein.id)
                    : [...chosen, { id: protein.id, price: '' }],
                )
              }
              style={[styles.tile, disabled && styles.disabled]}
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
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add new protein"
          onPress={() => router.push('/protein-form')}
          style={styles.tile}
        >
          <View style={styles.frame}>
            <View style={[styles.photo, styles.add]}>
              <Ionicons name="add" size={32} color={colors.cinnamon} />
            </View>
          </View>
          <Text style={[styles.name, styles.addText]}>Add new</Text>
        </Pressable>
      </View>

      {chosen.map((item) => {
        const protein = proteins.find(({ id }) => id === item.id);
        if (!protein) return null;
        return (
          <View key={item.id} style={styles.row}>
            <View style={styles.rowName}>
              <Text style={styles.rowText}>{protein.name}</Text>
              {!protein.deleted && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${protein.name}`}
                  hitSlop={12}
                  onPress={() => router.push({ pathname: '/protein-form', params: { id: protein.id } })}
                >
                  <Text style={styles.edit}>Edit</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.extra}>
              <TextField
                label="Extra S$"
                accessibilityHint={`Extra price for ${protein.name}`}
                value={item.price}
                onChangeText={(price) =>
                  onChange(chosen.map((old) => (old.id === item.id ? { ...old, price } : old)))
                }
                keyboardType="decimal-pad"
                maxLength={6}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  all: {
    gap: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
  },
  tile: {
    width: '33.33%',
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  frame: {
    marginBottom: 5,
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
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.cinnamon,
  },
  addText: {
    color: colors.cinnamon,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowName: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowText: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 17,
  },
  edit: {
    color: colors.cinnamon,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  extra: {
    width: 120,
  },
});
