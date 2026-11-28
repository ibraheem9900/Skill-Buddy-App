import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { documentsProgressLabel, type DocumentStatusEntry } from '@/lib/requiredDocuments';

/**
 * Item 8 — the "Submit your documents to continue" banner used before posting
 * a job and before placing a bid. Blocking is decided elsewhere
 * (BLOCK_ACTIONS_WITHOUT_DOCS); this component never disables the primary
 * action itself.
 */
export default function DocumentsGateBanner({
  documents,
  onPress,
  style,
}: {
  documents: DocumentStatusEntry[];
  onPress: () => void;
  style?: object;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.card, { backgroundColor: '#FFF6E8', borderColor: '#F0C36D' }, style]}>
      <View style={styles.head}>
        <Feather name="alert-circle" size={16} color="#8A5A00" />
        <Text style={styles.title}>{t('docs_banner_title')}</Text>
      </View>
      <Text style={styles.body}>{t('docs_banner_body')}</Text>
      <Text style={styles.progress}>{documentsProgressLabel(t, documents)}</Text>
      <TouchableOpacity style={styles.action} onPress={onPress} accessibilityRole="button">
        <Text style={styles.actionText}>{t('docs_banner_action')}</Text>
        <Feather name="arrow-right" size={14} color="#8A5A00" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: 'Manrope_700Bold', fontSize: 13, color: '#8A5A00' },
  body: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 17, color: '#8A5A00' },
  progress: { fontFamily: 'Manrope_500Medium', fontSize: 11, color: '#8A5A00' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  actionText: { fontFamily: 'Manrope_700Bold', fontSize: 12, color: '#8A5A00', textDecorationLine: 'underline' },
});
