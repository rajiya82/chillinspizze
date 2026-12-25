import { Alert, Linking } from 'react-native';

import { WHATSAPP_NUMBER } from '@/lib/business';

export function openWhatsApp() {
  if (!WHATSAPP_NUMBER) {
    Alert.alert('Coming soon', "Our WhatsApp number isn't set up in the app yet.");
    return;
  }
  Linking.openURL(`https://wa.me/${WHATSAPP_NUMBER.replace(/\D/g, '')}`).catch(() =>
    Alert.alert("We couldn't open WhatsApp", `Message us at ${WHATSAPP_NUMBER}.`),
  );
}
