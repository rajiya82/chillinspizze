import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { PhotoField } from '@/components/PhotoField';
import { ProteinPhoto } from '@/components/Photos';
import { Screen } from '@/components/Screen';
import { FormError, TextField } from '@/components/TextField';
import { friendlyError } from '@/lib/errors';
import { deleteProtein, listProteins, saveProtein, type SavedProtein } from '@/lib/proteins';
import { useLoad } from '@/lib/useLoad';
import { colors } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/publish-menu'));

/** Edits the protein with this ID, or adds a new one without it. */
export default function ProteinFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const find = useCallback(
    async () => (id ? ((await listProteins()).find((protein) => protein.id === id) ?? null) : null),
    [id],
  );
  const { data: current, error } = useLoad(find);

  return (
    <Screen title={id ? 'Edit Protein' : 'New Protein'} onBack={goBack}>
      {id && current === undefined ? (
        error ? (
          <FormError message={error} />
        ) : (
          <ActivityIndicator color={colors.cinnamon} style={styles.loading} />
        )
      ) : id && !current ? (
        <FormError message="This protein was deleted. Go back to see the others." />
      ) : (
        <ProteinFields key={id} current={current ?? undefined} />
      )}
    </Screen>
  );
}

function ProteinFields({ current }: { current?: SavedProtein }) {
  const [name, setName] = useState(current?.name ?? '');
  const [photo, setPhoto] = useState(current?.photo_path ?? null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete'>();
  const [nameError, setNameError] = useState<string>();
  const [error, setError] = useState<string>();

  async function run(kind: 'save' | 'delete', change: () => Promise<void>) {
    setError(undefined);
    setBusy(kind);
    try {
      await change();
      goBack();
    } catch (reason) {
      console.warn('Could not change the protein', reason);
      setBusy(undefined);
      if ((reason as { code?: string } | null)?.code === '23505') {
        setNameError('You already have a protein with this name.');
      } else {
        setError(friendlyError(reason, "We couldn't save that. Check your connection and try again."));
      }
    }
  }

  function save() {
    setNameError(name.trim() ? undefined : 'Enter a name, such as Prawn.');
    if (name.trim()) run('save', () => saveProtein({ name: name.trim(), photo_path: photo }, current?.id));
  }

  const confirmDelete = ({ id }: SavedProtein) =>
    Alert.alert('Delete this protein?', 'Menus you already published will keep it.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run('delete', () => deleteProtein(id)) },
    ]);

  return (
    <View style={styles.form}>
      <PhotoField
        value={photo}
        onChange={setPhoto}
        uploading={uploading}
        onUploading={setUploading}
        aspect={[1, 1]}
        width={500}
      >
        <ProteinPhoto protein={{ name, photo_path: photo }} style={styles.photo} />
      </PhotoField>
      <TextField
        label="Protein name"
        value={name}
        onChangeText={setName}
        error={nameError}
        autoCapitalize="words"
        maxLength={40}
      />
      {!!error && <FormError message={error} />}
      <Button label="Save Protein" loading={busy === 'save'} disabled={!!busy || uploading} onPress={save} />
      {current && (
        <Button
          label="Delete protein"
          variant="text"
          loading={busy === 'delete'}
          disabled={!!busy || uploading}
          onPress={() => confirmDelete(current)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 14,
  },
  loading: {
    marginTop: 40,
  },
  photo: {
    width: 150,
    height: 150,
    borderRadius: 24,
  },
});
