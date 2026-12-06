import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { GlassCard, PrimaryButton } from '@/components/ui';

interface Props {
  icon?: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({ icon = 'inbox', title, subtitle, actionLabel, onAction }: Props) {
  const { colors: c } = useTheme();
  return (
    <View style={styles.container}>
      <GlassCard variant="flat" contentStyle={styles.card}>
        <View style={[styles.iconWrap, { backgroundColor: c.primaryLight }]}>
          <Feather name={icon} size={36} color={c.primary} />
        </View>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        {subtitle && <Text style={[styles.subtitle, { color: c.mutedForeground }]}>{subtitle}</Text>}
        {actionLabel && onAction && (
          <PrimaryButton label={actionLabel} onPress={onAction} style={styles.btn} />
        )}
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { padding: 28, alignItems: 'center', gap: 12, maxWidth: 420, width: '100%' },
  iconWrap: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Manrope_600SemiBold', fontSize: 18, textAlign: 'center' },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 8, alignSelf: 'stretch' },
});
