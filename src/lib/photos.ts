import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { newId } from '@/lib/newId';
import { database, withTimeout } from '@/lib/supabase';

const BUCKET = 'menu-photos';
const UPLOAD_TIMEOUT_MS = 60_000;

/** The address of an uploaded photo, from the file name saved in the database. */
export const photoUrl = (path: string) => database().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

/** Lets the admin choose and crop a photo from the phone. Null if they change their mind. */
export async function pickPhoto(aspect: [number, number]): Promise<string | null> {
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect });
  return result.canceled ? null : result.assets[0].uri;
}

/** Shrinks the photo so it loads quickly, uploads it, and returns its file name. */
export async function uploadPhoto(uri: string, width: number): Promise<string> {
  const image = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
  const small = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const path = `${newId()}.jpg`;
  const { error } = await withTimeout(
    database()
      .storage.from(BUCKET)
      .upload(path, await new File(small.uri).arrayBuffer(), {
        contentType: 'image/jpeg',
        // Every upload has a new name, so phones can keep it for a year.
        cacheControl: '31536000',
      }),
    UPLOAD_TIMEOUT_MS,
  );
  if (error) throw error;
  return path;
}
