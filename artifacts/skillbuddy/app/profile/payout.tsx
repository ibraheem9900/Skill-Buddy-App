import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import PilotRouteGate from '@/components/PilotRouteGate';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { authApi } from '@/services/api';
import { formatIban, maskIban, validateIban } from '@/lib/iban';

/**
 * Item 10 — payout account: Account Holder Name + IBAN, nothing else.
 *
 * The backend stores the IBAN encrypted and returns ONLY `iban_masked`; this
 * screen never keeps a full IBAN after saving. Editing asks for confirmation.
 * No card number, CVC or expiry is collected for payouts.
 */
function PayoutScreenInner() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [holder, setHolder] = useState<string | null>(null);
  const [masked, setMasked] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftHolder, setDraftHolder] = useState('');
  const [draftIban, setDraftIban] = useState('');
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await authApi.getPayoutAccount();
      setAvailable(true);
      setHolder(data?.account_holder ?? null);
      setMasked(data?.iban_masked ?? null);
      setUpdatedAt(data?.updated_at ?? null);
      setEditing(!data?.iban_masked);
      setDraftHolder(data?.account_holder ?? '');
      setDraftIban('');
    } catch {
      setAvailable(false);
      setEditing(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const iban = validateIban(draftIban);
  const holderValid = draftHolder.trim().length >= 2;
  const formValid = holderValid && iban.valid;

  const ibanErrorKey = !iban.error
    ? null
    : iban.error === 'required'
      ? 'payout_err_required'
      : iban.error === 'length'
        ? 'payout_err_length'
        : iban.error === 'checksum'
          ? 'payout_err_checksum'
          : iban.error === 'country'
            ? 'payout_err_country'
            : 'payout_err_format';

  const save = async () => {
    if (!formValid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const { data } = await authApi.savePayoutAccount({
        account_holder: draftHolder.trim(),
        iban: iban.normalized,
      });
      setHolder(data?.account_holder ?? draftHolder.trim());
      setMasked(data?.iban_masked ?? maskIban(iban.normalized));
      setUpdatedAt(data?.updated_at ?? new Date().toISOString());
      setEditing(false);
      setShowErrors(false);
      setDraftIban('');
      Alert.alert(t('payout_saved_title'), t('payout_saved_msg'));
    } catch (err: any) {
      if (err?.response?.status === 404 || err?.response?.status === 405) setAvailable(false);
      else Alert.alert(t('payout_title'), t('payout_err_save'));
    } finally {
      setSaving(false);
    }
  };

  const confirmEdit = () => {
    if (!masked) {
      setEditing(true);
      return;
    }
    Alert.alert(t('payout_edit_confirm_title'), t('payout_edit_confirm_msg'), [
      { text: t('action_cancel'), style: 'cancel' },
      { text: t('payout_edit'), onPress: () => setEditing(true) },
    ]);
  };

  const remove = () => {
    Alert.alert(t('payout_remove_confirm_title'), t('payout_remove_confirm_msg'), [
      { text: t('action_cancel'), style: 'cancel' },
      {
        text: t('payout_remove'),
        style: 'destructive',
        onPress: async () => {
          try {
            await authApi.deletePayoutAccount();
            setMasked(null);
            setHolder(null);
            setEditing(true);
          } catch {
            Alert.alert(t('payout_title'), t('payout_err_save'));
          }
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('payout_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('payout_hint')}</Text>

        {loading ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} />
        ) : !available ? (
          <View style={[styles.notice, { backgroundColor: c.muted, borderColor: c.border }]}>
            <Feather name="info" size={16} color={c.mutedForeground} />
            <Text style={[styles.noticeText, { color: c.text }]}>{t('payout_unavailable')}</Text>
          </View>
        ) : (
          <>
            {masked && !editing ? (
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <Text style={[styles.cardLabel, { color: c.mutedForeground }]}>{t('payout_holder')}</Text>
                <Text style={[styles.cardValue, { color: c.text }]}>{holder ?? '—'}</Text>
                <Text style={[styles.cardLabel, { color: c.mutedForeground }]}>{t('payout_iban')}</Text>
                <Text style={[styles.cardValue, { color: c.text }]}>{masked}</Text>
                {updatedAt ? (
                  <Text style={[styles.updated, { color: c.mutedForeground }]}>
                    {t('payout_updated', { date: updatedAt.slice(0, 10) })}
                  </Text>
                ) : null}
                <View style={styles.rowActions}>
                  <TouchableOpacity style={[styles.secondary, { borderColor: c.border }]} onPress={confirmEdit}>
                    <Text style={[styles.secondaryText, { color: c.text }]}>{t('payout_edit')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.secondary, { borderColor: c.destructive }]} onPress={remove}>
                    <Text style={[styles.secondaryText, { color: c.destructive }]}>{t('payout_remove')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.form}>
                <Text style={[styles.label, { color: c.text }]}>{t('payout_holder')}</Text>
                <TextInput
                  value={draftHolder}
                  onChangeText={setDraftHolder}
                  placeholder={t('payout_holder_placeholder')}
                  placeholderTextColor={c.mutedForeground}
                  style={[
                    styles.input,
                    { backgroundColor: c.card, borderColor: showErrors && !holderValid ? c.destructive : c.border, color: c.text },
                  ]}
                  autoCapitalize="words"
                />
                {showErrors && !holderValid ? (
                  <Text style={[styles.err, { color: c.destructive }]}>{t('payout_err_holder')}</Text>
                ) : null}

                <Text style={[styles.label, { color: c.text }]}>{t('payout_iban')}</Text>
                <TextInput
                  value={draftIban}
                  onChangeText={setDraftIban}
                  placeholder="EE38 2200 2210 2014 5685"
                  placeholderTextColor={c.mutedForeground}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    { backgroundColor: c.card, borderColor: showErrors && !iban.valid ? c.destructive : c.border, color: c.text },
                  ]}
                />
                {draftIban.length > 0 && iban.valid ? (
                  <Text style={[styles.ok, { color: c.success }]}>{formatIban(iban.normalized)}</Text>
                ) : null}
                {showErrors && ibanErrorKey ? (
                  <Text style={[styles.err, { color: c.destructive }]}>{t(ibanErrorKey as any)}</Text>
                ) : null}

                <TouchableOpacity
                  style={[styles.primary, { backgroundColor: formValid ? c.primary : c.muted }]}
                  onPress={() => void save()}
                  disabled={!formValid || saving}
                >
                  {saving ? (
                    <ActivityIndicator color={c.primaryForeground} />
                  ) : (
                    <Text style={[styles.primaryText, { color: formValid ? c.primaryForeground : c.mutedForeground }]}>
                      {t('payout_save')}
                    </Text>
                  )}
                </TouchableOpacity>

                {masked ? (
                  <TouchableOpacity onPress={() => { setEditing(false); setDraftIban(''); setShowErrors(false); }} style={styles.cancel}>
                    <Text style={[styles.secondaryText, { color: c.mutedForeground }]}>{t('action_cancel')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          </>
        )}

        <Text style={[styles.privacy, { color: c.mutedForeground }]}>{t('payout_privacy')}</Text>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

/** Pilot-only: a client-role deep link is redirected by the guard. */
export default function PayoutScreen() {
  return (
    <PilotRouteGate>
      <PayoutScreenInner />
    </PilotRouteGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19, marginBottom: 18 },
  notice: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: 12, padding: 14, alignItems: 'flex-start' },
  noticeText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 4 },
  cardLabel: { fontFamily: 'Manrope_600SemiBold', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 8 },
  cardValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 15, letterSpacing: 0.6 },
  updated: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 8 },
  rowActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  form: { gap: 6 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: 'Manrope_500Medium', fontSize: 14 },
  ok: { fontFamily: 'Manrope_500Medium', fontSize: 12, letterSpacing: 0.5 },
  err: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  secondary: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  privacy: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 17, marginTop: 24 },
});
