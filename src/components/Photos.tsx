import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';

import { lunchPhotoIndex, type MenuKind, type Region } from '@/lib/menuRules';
import { photoUrl } from '@/lib/photos';
import { colors } from '@/theme';

const LAMPRAIS_PHOTO = require('../../assets/menu-lamprais.jpg');
const LUNCH_PHOTOS = [
  require('../../assets/menu-lunch.jpg'),
  require('../../assets/menu-lunch-2.jpg'),
  require('../../assets/menu-lunch-3.jpg'),
];

// Photos that come with the app, for proteins without an uploaded one. The first
// match is used, so the plain names come last.
const PROTEIN_PHOTOS = [
  { name: /devil.*chicken|chicken.*devil/, source: require('../../assets/protein-devilled-chicken.jpg') },
  { name: /ambul/, source: require('../../assets/protein-fish-ambul-thiyal.jpg') },
  { name: /prawn.*temper|temper.*prawn/, source: require('../../assets/protein-prawn-tempered.jpg') },
  { name: /boiled egg/, source: require('../../assets/protein-boiled-egg.jpg') },
  { name: /egg fry|fried egg/, source: require('../../assets/protein-egg-fry.jpg') },
  { name: /omelet/, source: require('../../assets/protein-omelet.jpg') },
  { name: /prawn/, source: require('../../assets/protein-prawn-curry.jpg') },
  { name: /chicken/, source: require('../../assets/protein-chicken.jpg') },
  { name: /fish/, source: require('../../assets/protein-fish.jpg') },
  { name: /egg/, source: require('../../assets/protein-egg.jpg') },
];

type MenuPhotoProps = {
  /** Without a `photo_path`, a photo that comes with the app is shown. */
  menu: { kind: MenuKind; delivery_date: string; region: Region | null; photo_path?: string | null };
  style: StyleProp<ImageStyle>;
};

export function MenuPhoto({ menu, style }: MenuPhotoProps) {
  const standard =
    menu.kind === 'lunch'
      ? LUNCH_PHOTOS[lunchPhotoIndex(menu.delivery_date, menu.region, LUNCH_PHOTOS.length)]
      : LAMPRAIS_PHOTO;
  return (
    <Image
      source={menu.photo_path ? { uri: photoUrl(menu.photo_path) } : standard}
      style={[styles.loading, style]}
      resizeMode="cover"
    />
  );
}

type ProteinPhotoProps = {
  protein: { name: string; photo_path?: string | null };
  style: { width: number; height: number; borderRadius: number };
};

export function ProteinPhoto({ protein, style }: ProteinPhotoProps) {
  const name = protein.name.toLowerCase();
  const source = protein.photo_path
    ? { uri: photoUrl(protein.photo_path) }
    : PROTEIN_PHOTOS.find((photo) => photo.name.test(name))?.source;
  if (source) return <Image source={source} style={[styles.loading, style]} resizeMode="cover" />;
  return (
    <View style={[styles.icon, style]}>
      <Ionicons name="restaurant" size={32} color={colors.brownIcon} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    backgroundColor: colors.track,
  },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.highlight,
  },
});
