import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';

/**
 * Item 7 — the client-only "Join as SkillBuddy Pilot" card at the top of the
 * offers slot. Rendered only when the user has NO pilot profile at all (the
 * caller decides via lib/joinPilot).
 */
export default function JoinPilotCard({ onPress }: { onPress: () => void }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: c.card, borderColor: c.primary }]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={t('join_pilot_title')}
    >
      <View style={[styles.icon, { backgroundColor: c.primary }]}>
        <Feather name="briefcase" size={20} color={c.primaryForeground} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: c.text }]}>{t('join_pilot_title')}</Text>
        <Text style={[styles.body, { color: c.mutedForeground }]}>{t('join_pilot_body')}</Text>
      </View>
      <View style={styles.action}>
        <Text style={[styles.actionText, { color: c.primary }]}>{t('join_pilot_action')}</Text>
        <Feather name="arrow-right" size={15} color={c.primary} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 14, padding: 14, marginHorizontal: 16, marginBottom: 14 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  body: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, marginTop: 2 },
  action: { alignItems: 'center', gap: 2 },
  actionText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
});
