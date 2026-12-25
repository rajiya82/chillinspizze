import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { colors, fonts } from '@/theme';

type Props = {
  title?: string;
  /** Leave out on tab screens, which have no screen behind them. */
  onBack?: () => void;
  /** What useLoad returned, for pull to refresh, errors and the spinner. */
  source?: {
    data: unknown;
    error?: string;
    reload: () => void;
    refreshing: boolean;
    pull: () => void;
  };
  /** Stays in place above the scrolling part. */
  top?: ReactNode;
  children: ReactNode;
};

/** A screen with a centred title. With `source`, children show once there is data. */
export function Page({ title, onBack, source, top, children }: Props) {
  return (
    <SafeAreaView edges={onBack ? ['top', 'bottom'] : ['top']} style={styles.fill}>
      {(title || onBack) && <PageHeader title={title} onBack={onBack} />}
      {top && <View style={styles.top}>{top}</View>}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          source && (
            <RefreshControl
              refreshing={source.refreshing}
              onRefresh={source.pull}
              colors={[colors.cinnamon]}
              tintColor={colors.cinnamon}
            />
          )
        }
      >
        {source?.error && (
          <View style={styles.error}>
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {source.error}
            </Text>
            <Button label="Try again" variant="text" onPress={source.reload} />
          </View>
        )}
        {!source || source.data !== undefined
          ? children
          : !source.error && <ActivityIndicator color={colors.cinnamon} style={styles.loading} />}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PageHeader({ title, onBack }: { title?: string; onBack?: () => void }) {
  return (
    <View style={styles.header}>
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={25} color={colors.cinnamonPressed} />
        </Pressable>
      )}
      <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>
        {title}
      </Text>
    </View>
  );
}

export function EmptyMessage({ title, text }: { title: string; text?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!text && <Text style={[styles.message, styles.centred]}>{text}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  header: {
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 8,
    paddingHorizontal: 56,
  },
  back: {
    position: 'absolute',
    left: 12,
    zIndex: 1,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 22,
    textAlign: 'center',
  },
  top: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
  },
  loading: {
    marginTop: 48,
  },
  error: {
    gap: 4,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  centred: {
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 48,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 19,
    textAlign: 'center',
  },
});
