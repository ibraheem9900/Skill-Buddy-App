import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import BackButton from '@/components/BackButton';
import { useLanguage } from '@/context/LanguageContext';
import type { LanguageCode } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useRole } from '@/context/RoleContext';
import { useClientProfile } from '@/hooks/useClientProfile';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

const LANGUAGES: { code: LanguageCode; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'de', name: 'German' },
  { code: 'et', name: 'Estonian' },
  { code: 'lv', name: 'Latvian' },
  { code: 'lt', name: 'Lithuanian' },
];

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c, theme, toggleTheme } = useTheme();
  const [notifBooking, setNotifBooking] = useState(true);
  const [notifOffers, setNotifOffers] = useState(true);
  const [notifChat, setNotifChat] = useState(true);
  const { language, setLanguage, t } = useLanguage();
  const { user } = useAuth();
  const { activeRole } = useRole();
  const { updateLanguage } = useClientProfile();
  const [langSaving, setLangSaving] = useState<LanguageCode | null>(null);

  /**
   * Language row tap: for signed-in CLIENT-role users the choice is persisted
   * to the backend first (PATCH /api/v1/clients/profile — preferred_language
   * is its ONLY editable field); the app's UI language switches only after a
   * confirmed 200 (mirrors the web app's handleLanguageChange). Provider-role
   * or signed-out users keep the local-only switch. `langSaving` disables the
   * other rows meanwhile — no double submissions.
   */
  const handleLanguagePress = (code: LanguageCode) => {
    if (langSaving || language === code) return;
    setLangSaving(code);
    (async () => {
      try {
        if (user && activeRole === 'CLIENT') {
          await updateLanguage(code);
        }
        setLanguage(code);
        Alert.alert(t('settings_language'), t('clang_saved'));
      } catch (err: any) {
        if (err?.response?.status === 422) {
          console.warn('clients/profile 422:', JSON.stringify(err.response.data));
          Alert.alert(t('settings_language'), t('clang_err_invalid'));
        } else if (err?.response) {
          Alert.alert(t('settings_language'), t('clang_err_generic'));
        } else {
          Alert.alert(t('settings_language'), t('clang_err_network'), [
            { text: t('clang_retry'), onPress: () => handleLanguagePress(code) },
            { text: t('action_cancel'), style: 'cancel' },
          ]);
        }
      } finally {
        setLangSaving(null);
      }
    })();
  };

  return (
    <View style={[styles.root, { backgroundColor: 'transparent', paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('settings_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('settings_appearance')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_dark_mode')}</Text>
            <Switch value={theme === 'dark'} onValueChange={() => toggleTheme()} trackColor={{ true: c.primary }} />
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('settings_notifications')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: c.border }]}>
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_booking_updates')}</Text>
            <Switch value={notifBooking} onValueChange={setNotifBooking} trackColor={{ true: c.primary }} />
          </View>
          <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: c.border }]}>
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_offers')}</Text>
            <Switch value={notifOffers} onValueChange={setNotifOffers} trackColor={{ true: c.primary }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_chat_messages')}</Text>
            <Switch value={notifChat} onValueChange={setNotifChat} trackColor={{ true: c.primary }} />
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('settings_language')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          {LANGUAGES.map((lang, i) => (
            <TouchableOpacity
              key={lang.code}
              style={[styles.row, i < LANGUAGES.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.border }]}
              onPress={() => handleLanguagePress(lang.code)}
              disabled={langSaving !== null}
            >
              <Text style={[styles.rowLabel, { color: c.text }]}>{lang.name}</Text>
              {langSaving === lang.code ? (
                <ActivityIndicator size="small" color={c.primary} />
              ) : (
                language === lang.code && <Feather name="check" size={18} color={c.primary} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* Payment methods — the saved-card screen is still the mock service and
            every payment route is gated by PAYMENT_UI_ENABLED, so this row is hidden
            rather than leading into an "unavailable" dead end. */}
        {PAYMENT_UI_ENABLED ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>
              {t('settings_payment')}
            </Text>
            <TouchableOpacity
              style={[styles.card, styles.row, { backgroundColor: c.card, borderColor: c.border }]}
              onPress={() => router.push('/payment/saved-cards' as any)}
            >
              <View style={styles.paymentRow}>
                <Feather name="credit-card" size={16} color={c.primary} />
                <Text style={[styles.rowLabel, { color: c.text }]}>{t('pay_cards_title')}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={c.border} />
            </TouchableOpacity>
          </>
        ) : null}

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('settings_account')}</Text>
        <TouchableOpacity
          style={[styles.card, styles.row, { backgroundColor: c.card, borderColor: c.border, borderBottomWidth: 1, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
          onPress={() => router.push('/profile/change-password' as any)}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_change_password')}</Text>
          <Feather name="chevron-right" size={18} color={c.border} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.card, styles.row, { backgroundColor: c.card, borderColor: c.border, borderTopWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 }]}
          onPress={() => router.push('/profile/sessions' as any)}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>{t('sess_title')}</Text>
          <Feather name="chevron-right" size={18} color={c.border} />
        </TouchableOpacity>

        {/* Support & legal — items 15/16/19. Privacy is deliberately the LAST row. */}
        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('settings_support_legal')}</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <TouchableOpacity
            style={[styles.row, { borderBottomWidth: 1, borderBottomColor: c.border }]}
            onPress={() => router.push('/profile/about' as any)}
          >
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('about_title')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, { borderBottomWidth: 1, borderBottomColor: c.border }]}
            onPress={() => router.push('/profile/contact-support' as any)}
          >
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('support_title')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/profile/legal?type=terms' as any)}
          >
            <Text style={[styles.rowLabel, { color: c.text }]}>{t('profile_terms')}</Text>
            <Feather name="chevron-right" size={18} color={c.border} />
          </TouchableOpacity>
        </View>

        {/* Danger zone */}
        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('da_danger_zone')}</Text>
        <TouchableOpacity
          style={[styles.card, styles.row, { backgroundColor: c.card, borderColor: c.border }]}
          onPress={() => router.push('/profile/deactivate-account' as any)}
        >
          <Text style={[styles.rowLabel, { color: c.destructive }]}>{t('da_title')}</Text>
          <Feather name="chevron-right" size={18} color={c.border} />
        </TouchableOpacity>

        {/* VERY BOTTOM of the list, as required. */}
        <TouchableOpacity
          style={[styles.card, styles.row, { backgroundColor: c.card, borderColor: c.border, marginTop: 20 }]}
          onPress={() => router.push('/profile/legal?type=privacy' as any)}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>{t('settings_privacy_policy')}</Text>
          <Feather name="chevron-right" size={18} color={c.border} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  sectionTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 20, marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { fontFamily: 'Manrope_500Medium', fontSize: 14 },
  paymentRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
