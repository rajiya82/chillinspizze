import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { colors, fonts } from '@/theme';

export type Option<Value> = {
  value: Value;
  label: string;
  /** Why this option can't be chosen, such as "Published". */
  unavailable?: string;
  /** Where several can be chosen: this one can't be combined with others. */
  alone?: boolean;
};

type Props<Value> = {
  label: string;
  /** The text shown on the field. */
  display: string;
  icon?: 'calendar-outline' | 'chevron-down';
  value?: Value;
  /** Leave out for a field that can't be changed. */
  options?: Option<Value>[];
  onChange?: (value: Value) => void;
  /** With these two, several options can be chosen. */
  values?: Value[];
  onChangeValues?: (values: Value[]) => void;
  /** Smaller, for filters beside each other. */
  compact?: boolean;
};

/** A labelled box that opens a list of choices from the bottom of the screen. */
export function SelectField<Value extends string | number>({
  label,
  display,
  icon = 'chevron-down',
  value,
  options,
  onChange,
  values,
  onChangeValues,
  compact,
}: Props<Value>) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const close = () => setOpen(false);
  const free = options?.filter((option) => !option.unavailable && !option.alone).map((option) => option.value) ?? [];
  const allChosen = !!values && free.length > 0 && free.every((option) => values.includes(option));
  const choose = ({ value: option, alone }: Option<Value>) => {
    if (values) {
      const others = values.filter((old) => old !== option && !options?.some((one) => one.alone && one.value === old));
      onChangeValues?.(values.includes(option) ? others : alone ? [option] : [...others, option]);
      return;
    }
    close();
    onChange?.(option);
  };

  return (
    <>
      <Pressable
        accessibilityRole={options ? 'button' : 'text'}
        accessibilityLabel={`${label}, ${display}`}
        disabled={!options}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.box, compact && styles.compactBox, pressed && styles.pressed]}
      >
        <View style={styles.texts}>
          <Text style={[styles.label, compact && styles.compactLabel]}>{label}</Text>
          <Text style={[styles.display, compact && styles.compactDisplay]}>{display}</Text>
        </View>
        {options && <Ionicons name={icon} size={compact ? 20 : 24} color={colors.text} />}
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable accessibilityLabel="Close" onPress={close} style={styles.backdrop} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            {label}
          </Text>
          <ScrollView>
            {options?.map((option) => {
              const selected = values ? values.includes(option.value) : option.value === value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole={values ? 'checkbox' : 'radio'}
                  accessibilityState={{
                    ...(values ? { checked: selected } : { selected }),
                    disabled: !!option.unavailable,
                  }}
                  disabled={!!option.unavailable}
                  onPress={() => choose(option)}
                  style={({ pressed }) => [
                    styles.option,
                    selected && styles.optionSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.optionText, !!option.unavailable && styles.muted]}>
                    {option.label}
                  </Text>
                  {option.unavailable ? (
                    <Text style={styles.reason}>{option.unavailable}</Text>
                  ) : (
                    selected && <Ionicons name="checkmark" size={22} color={colors.cinnamon} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
          {values && (
            <View style={styles.sheetActions}>
              {free.length > 1 && (
                <Button
                  label={allChosen ? 'Clear all' : 'Choose all'}
                  variant="text"
                  compact
                  onPress={() => onChangeValues?.(allChosen ? [] : free)}
                />
              )}
              <Button label="Done" onPress={close} />
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  pressed: {
    opacity: 0.7,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  label: {
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  display: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 18,
  },
  compactBox: {
    flex: 1,
    minHeight: 58,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  compactLabel: {
    fontSize: 13,
  },
  compactDisplay: {
    fontSize: 15,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(31, 21, 18, 0.45)',
  },
  sheet: {
    maxHeight: '70%',
    marginTop: 'auto',
    paddingTop: 20,
    paddingHorizontal: 16,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.surface,
  },
  sheetTitle: {
    marginBottom: 10,
    marginLeft: 14,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  sheetActions: {
    gap: 4,
    paddingTop: 10,
  },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  optionSelected: {
    backgroundColor: colors.highlight,
  },
  optionText: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  muted: {
    color: colors.textMuted,
  },
  reason: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
});
