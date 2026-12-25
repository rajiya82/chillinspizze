import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { cardText } from '@/components/Card';
import { Page } from '@/components/Page';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

// DRAFT. The owner must check this before launch.
const SECTIONS = [
  {
    title: 'What we collect',
    text: 'Your name, phone number, email, delivery addresses, orders, notes and payment status. We never see your bank details or card numbers.',
  },
  {
    title: 'Why we need it',
    text: 'To cook and deliver your orders, check payments, answer your questions and tell you about new menus.',
  },
  {
    title: 'Who sees it',
    text: 'Our kitchen/admin team. Riders get only your name, phone number, address and meals, and only for orders they deliver. We do not sell your details.',
  },
  {
    title: 'Where it is kept',
    text: 'Your login details are kept by Clerk in the United States. Your addresses and orders are kept by Supabase. If you turn on phone notifications, they are sent through Expo, and Google or Apple.',
  },
  {
    title: 'Your choices',
    text: 'You can change your addresses in the app at any time. You can delete your account from your profile. We then keep past orders without your name, phone number or address. To see or correct your other details, contact us.',
  },
];

export default function PrivacyScreen() {
  return (
    <Page title="Privacy Policy" onBack={goBack}>
      {SECTIONS.map(({ title, text }) => (
        <View key={title} style={styles.section}>
          <Text accessibilityRole="header" style={cardText.title}>
            {title}
          </Text>
          <Text style={cardText.body}>{text}</Text>
        </View>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 4,
    paddingVertical: 4,
  },
});
