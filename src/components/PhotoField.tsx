import type { ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { friendlyError } from '@/lib/errors';
import { pickPhoto, uploadPhoto } from '@/lib/photos';

type Props = {
  /** The current photo. */
  children: ReactNode;
  /** The file name of the uploaded photo, or null for the standard one. */
  value: string | null;
  onChange: (path: string | null) => void;
  uploading: boolean;
  onUploading: (uploading: boolean) => void;
  aspect: [number, number];
  /** How wide the saved photo is, in pixels. */
  width: number;
};

/** A photo with buttons to upload another one, or go back to the standard one. */
export function PhotoField({ children, value, onChange, uploading, onUploading, aspect, width }: Props) {
  async function upload() {
    onUploading(true);
    try {
      const uri = await pickPhoto(aspect);
      if (uri) onChange(await uploadPhoto(uri, width));
    } catch (error) {
      console.warn('Could not upload the photo', error);
      Alert.alert(
        "We couldn't upload that photo",
        friendlyError(error, 'Check your connection and try again, or choose another photo.'),
      );
    }
    onUploading(false);
  }

  return (
    <View style={styles.field}>
      {children}
      <View style={styles.buttons}>
        <Button
          label={value ? 'Change photo' : 'Upload a photo'}
          variant="text"
          compact
          loading={uploading}
          onPress={upload}
        />
        {value && !uploading && (
          <Button label="Remove my photo" variant="text" compact onPress={() => onChange(null)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 4,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
