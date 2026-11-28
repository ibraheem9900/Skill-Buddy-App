import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import SosButton from '@/components/SosButton';
import { EMERGENCY_NUMBER } from '@/lib/sos';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '@/config/contact';

/**
 * Items 13/14 — Safety & Help.
 *
 * The SOS button confirms before dialing (SosButton). Tips and FAQ entries are
 * PLACEHOLDER content until the company supplies approved safety guidance.
 */
export default function SafetyScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const TIPS: string[] = [t('safety_tip_1'), t('safety_tip_2'), t('safety_tip_3'), t('safety_tip_4')];

  const LINKS = [
    { icon: 'book-open' as const, labelKey: 'profile_faqs', route: '/profile/faqs' },
    { icon: 'message-circle' as const, labelKey: 'support_title', route: '/profile/contact-support' },
    { icon: 'shield' as const, labelKey: 'profile_privacy', route: '/profile/legal?type=privacy' },
    { icon: 'file' as const, labelKey: 'profile_terms', route: '/profile/legal?type=terms' },
  ];

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('safety_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <SosButton />
        <Text style={[styles.sosNote, { color: c.mutedForeground }]}>
          {t('safety_sos_note', { number: EMERGENCY_NUMBER })}
        </Text>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('safety_tips_title')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          {TIPS.map((tip, index) => (
            <View key={index} style={[styles.tipRow, index < TIPS.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.border }]}>
              <Feather name="check-circle" size={16} color={c.success} />
              <Text style={[styles.tipText, { color: c.text }]}>{tip}</Text>
            </View>
          ))}
        </View>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('safety_help_title')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          {LINKS.map((link, index) => (
            <TouchableOpacity
              key={link.labelKey}
              style={[styles.row, index < LINKS.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.border }]}
              onPress={() => router.push(link.route as any)}
            >
              <Feather name={link.icon} size={18} color={c.primary} />
              <Text style={[styles.rowLabel, { color: c.text }]}>{t(link.labelKey as any)}</Text>
              <Feather name="chevron-right" size={18} color={c.border} />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('support_contact_details')}</Text>
        <TouchableOpacity onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
          <Text style={[styles.contact, { color: c.primary }]}>{SUPPORT_EMAIL}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`)}>
          <Text style={[styles.contact, { color: c.primary }]}>{SUPPORT_PHONE}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  sosNote: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, marginTop: 8, textAlign: 'center' },
  sectionTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 24, marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  tipRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start' },
  tipText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 14 },
  contact: { fontFamily: 'Manrope_500Medium', fontSize: 14, marginBottom: 6 },
});
