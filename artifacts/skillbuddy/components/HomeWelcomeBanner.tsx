import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { welcomeActionLabel, welcomeTitle } from '@/lib/welcomeBanner';

/** Item 1 — first-time Welcome banner. Shown once, dismissible, role-aware. */
export default function HomeWelcomeBanner({
  firstName,
  role,
  onDismiss,
  onAction,
}: {
  firstName: string;
  role: 'CLIENT' | 'PROVIDER';
  onDismiss: () => void;
  onAction: () => void;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.primary }]}>
      <View style={[styles.icon, { backgroundColor: c.accent }]}>
        <Feather name="smile" size={18} color={c.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: c.text }]}>{welcomeTitle(t, firstName)}</Text>
        <Text style={[styles.body, { color: c.mutedForeground }]}>{t('welcome_body')}</Text>
        <TouchableOpacity onPress={onAction} style={styles.action} accessibilityRole="button">
          <Text style={[styles.actionText, { color: c.primary }]}>{welcomeActionLabel(t, role)}</Text>
          <Feather name="arrow-right" size={14} color={c.primary} />
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        onPress={onDismiss}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t('welcome_dismiss')}
      >
        <Feather name="x" size={18} color={c.mutedForeground} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: 14, padding: 14, marginHorizontal: 16, marginTop: 10 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  body: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 17, marginTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  actionText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
});
