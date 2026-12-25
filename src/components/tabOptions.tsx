import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import type { ColorValue } from 'react-native';

import { colors, fonts } from '@/theme';

/** The look shared by the customer and kitchen tab bars. */
export const tabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.cinnamon,
  tabBarInactiveTintColor: colors.textMuted,
  tabBarLabelStyle: { fontFamily: fonts.semiBold, fontSize: 12 },
  tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.border },
  sceneStyle: { backgroundColor: colors.surface },
  tabBarHideOnKeyboard: true,
} as const;

/** A tab's name, with a filled icon while it is chosen. */
export const tab = (title: string, icon: IoniconsIconName, chosenIcon: IoniconsIconName) => ({
  title,
  tabBarIcon: ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <Ionicons name={focused ? chosenIcon : icon} size={25} color={color} />
  ),
});
