/**
 * GlassSheet — a bottom sheet that respects the system navigation bar.
 *
 * Uses a plain Modal (no new dependency), a dimmed backdrop and an OPAQUE theme
 * surface (it used to blur the screen behind, which read as a broken,
 * see-through sheet); the content is padded by `max(insets.bottom, 16)` so the
 * last control is never under the Android 3-button bar or the iOS home
 * indicator. Fade-in only.
 */
import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { GLASS_RADIUS } from './theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Set false for sheets that must be dismissed by an action only. */
  dismissOnBackdrop?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export default function GlassSheet({
  visible,
  onClose,
  title,
  children,
  dismissOnBackdrop = true,
  style,
  testID,
}: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}
          onPress={dismissOnBackdrop ? onClose : undefined}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          testID={testID}
          style={[
            styles.sheetShadow,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            style,
          ]}
        >
          {/* OPAQUE theme surface — a sheet must never let the screen behind
              (or the list text under it) show through. */}
          <View
            style={[
              styles.sheet,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: c.border }]} />
            {title ? (
              <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            <View style={styles.content}>{children}</View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheetShadow: {
    borderTopLeftRadius: GLASS_RADIUS + 4,
    borderTopRightRadius: GLASS_RADIUS + 4,
  },
  sheet: {
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: GLASS_RADIUS + 4,
    borderTopRightRadius: GLASS_RADIUS + 4,
    overflow: 'hidden',
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginBottom: 8 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 17, paddingHorizontal: 20, marginBottom: 8 },
  content: { paddingHorizontal: 20 },
});
