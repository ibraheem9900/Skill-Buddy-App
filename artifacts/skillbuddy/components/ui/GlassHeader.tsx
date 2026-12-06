/**
 * GlassHeader — the safe-area-aware screen header.
 *
 * The optional back button is the 44×44 round glass button, always placed below
 * the status bar (inset top + 8) so it can never sit under it. Titles shrink to
 * one line and the optional `right` slot is free for an action.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { screenTopPadding } from '@/lib/uiLayout';
import { IconButton } from './Buttons';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Adds horizontal padding; tab screens usually want false. */
  inset?: boolean;
}

export default function GlassHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Go back',
  right,
  style,
  inset = true,
}: Props) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.root,
        { paddingTop: screenTopPadding(insets.top) },
        inset && styles.inset,
        style,
      ]}
    >
      {onBack ? <IconButton icon="arrow-left" onPress={onBack} accessibilityLabel={backLabel} /> : null}
      <View style={styles.textCol}>
        <Text
          style={[styles.title, { color: c.text }]}
          numberOfLines={1}
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.subtitle, { color: c.mutedStrong }]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
  },
  inset: { paddingHorizontal: 20 },
  textCol: { flex: 1 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 22 },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 13, marginTop: 3, lineHeight: 18 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
