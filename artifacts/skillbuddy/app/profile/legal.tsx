import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import { legalDoc } from '@/content/legal';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/config/legal';
import { SUPPORT_EMAIL } from '@/config/contact';

/**
 * Item 18 — Terms, Privacy and About, rendered from content/legal/<lang>.ts.
 *
 * NONE of this is legal advice or approved text: every paragraph is a marked
 * placeholder until the company supplies the final wording (see
 * docs/part1-handover.md). The structure is translated; the texts are not yet.
 */
export default function LegalScreen() {
  const { type } = useLocalSearchParams<{ type?: string }>();
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();

  const key = type === 'privacy' || type === 'terms' || type === 'about' ? type : 'about';
  const doc = legalDoc(language, key);
  const version = key === 'terms' ? TERMS_VERSION : key === 'privacy' ? PRIVACY_VERSION : null;

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t(doc.titleKey as any)}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.placeholder, { backgroundColor: '#FFF6E8', borderColor: '#F0C36D' }]}>
          <Feather name="alert-circle" size={15} color="#8A5A00" />
          <Text style={styles.placeholderText}>{t('legal_placeholder_note')}</Text>
        </View>

        {doc.intro ? <Text style={[styles.paragraph, { color: c.text }]}>{doc.intro}</Text> : null}

        {doc.sections.map((section, index) => (
          <View key={`${section.heading}-${index}`} style={styles.section}>
            <Text style={[styles.heading, { color: c.text }]}>{section.heading}</Text>
            {section.paragraphs.map((paragraph, pIndex) => (
              <Text key={pIndex} style={[styles.paragraph, { color: c.mutedForeground }]}>
                {paragraph}
              </Text>
            ))}
          </View>
        ))}

        <View style={[styles.footer, { borderTopColor: c.border }]}>
          {version ? (
            <Text style={[styles.meta, { color: c.mutedForeground }]}>{t('legal_version', { version })}</Text>
          ) : null}
          <Text style={[styles.meta, { color: c.mutedForeground }]} selectable>
            {SUPPORT_EMAIL}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  placeholder: { flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 18, alignItems: 'flex-start' },
  placeholderText: { flex: 1, fontFamily: 'Manrope_600SemiBold', fontSize: 12, lineHeight: 18, color: '#8A5A00' },
  section: { marginBottom: 18 },
  heading: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginBottom: 6 },
  paragraph: { fontFamily: 'Manrope_400Regular', fontSize: 14, lineHeight: 22, marginBottom: 8 },
  footer: { borderTopWidth: 1, paddingTop: 14, marginTop: 8, gap: 4 },
  meta: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
});
