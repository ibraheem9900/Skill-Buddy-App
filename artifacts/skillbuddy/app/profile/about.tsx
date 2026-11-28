import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import LogoImage from '@/components/LogoImage';
import { COMPANY_DESCRIPTION, COMPANY_NAME, SUPPORT_EMAIL } from '@/config/contact';

/** Item 15/16 — About Us: name, version, description, legal links, support. */
export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const version = Constants.expoConfig?.version ?? '—';

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('about_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={styles.brand}>
          <LogoImage height={44} />
          <Text style={[styles.name, { color: c.text }]}>SkillBuddy</Text>
          <Text style={[styles.version, { color: c.mutedForeground }]}>{`${t('about_version')} ${version}`}</Text>
        </View>

        <Text style={[styles.description, { color: c.text }]}>{COMPANY_DESCRIPTION}</Text>
        <Text style={[styles.company, { color: c.mutedForeground }]}>{COMPANY_NAME}</Text>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <TouchableOpacity style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]} onPress={() => router.push('/profile/legal?type=terms' as any)}>
            <Feather name="file-text" size={18} color={c.primary} />
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('profile_terms')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]} onPress={() => router.push('/profile/legal?type=privacy' as any)}>
            <Feather name="shield" size={18} color={c.primary} />
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('profile_privacy')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.row} onPress={() => router.push('/profile/contact-support' as any)}>
            <Feather name="message-circle" size={18} color={c.primary} />
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('support_title')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} style={styles.emailRow}>
          <Text style={[styles.email, { color: c.primary }]}>{SUPPORT_EMAIL}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  brand: { alignItems: 'center', gap: 6, marginTop: 12, marginBottom: 20 },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 20 },
  version: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  description: { fontFamily: 'Manrope_400Regular', fontSize: 14, lineHeight: 21, marginBottom: 8 },
  company: { fontFamily: 'Manrope_500Medium', fontSize: 12, marginBottom: 20 },
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 14 },
  emailRow: { alignItems: 'center', paddingVertical: 20 },
  email: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
});
