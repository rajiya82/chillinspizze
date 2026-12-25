import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';

/** Saves the PayNow QR code to the phone's photos. Resolves to false if the customer says no. */
export async function savePayNowQr(): Promise<boolean> {
  // Loaded only when needed, so the payment screen still opens in a build without it.
  const { Asset: Photo, requestPermissionsAsync } = await import('expo-media-library');
  // Only to add a picture, never to see the customer's own photos.
  const { granted } = await requestPermissionsAsync(true);
  if (!granted) return false;

  const [{ localUri }] = await Asset.loadAsync(require('../../assets/paynow-qr.png'));
  if (!localUri) throw new Error('The QR code could not be read');
  // The name the customer sees in their gallery.
  const named = new File(Paths.cache, 'chilli-spizze-paynow-qr.png');
  await new File(localUri).copy(named, { overwrite: true });
  await Photo.create(named.uri);
  return true;
}
