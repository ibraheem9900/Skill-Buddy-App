/**
 * AddCardScreen — ONE card form for both entry points.
 *
 *   mode=pay   (from the Payment screen) the card is staged for THIS payment and
 *              the save checkbox is shown, UNCHECKED. It is only saved if the
 *              client ticks it AND the payment succeeds.
 *   mode=save  (from Post-a-Job's "add a payment card" gate, and from the saved
 *              cards list) the card is saved immediately and the checkbox is
 *              hidden, because saving is the reason the screen was opened.
 *
 * The full card number never leaves the form: only brand + last four + expiry
 * reach the service (PCI DSS), and nothing is logged.
 */

import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import PayCardForm, { type CardFormSubmit } from '../components/PayCardForm';
import { DEMO_PAYMENT_JOB_ID } from '../constants/paymentRules';
import * as payments from '../services/paymentsService';
import { parseExpiry } from '../utils/cardValidation';

export default function AddCardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ mode?: string; jobId?: string }>();
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;
  const rawJobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;
  const jobId = rawJobId && rawJobId.length > 0 ? rawJobId : DEMO_PAYMENT_JOB_ID;
  const saveOnly = rawMode === 'save';

  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = useCallback(
    async (result: CardFormSubmit) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        const expiry = parseExpiry(result.values.expiry);
        if (saveOnly) {
          await payments.addCard({
            brand: result.brand,
            last4: result.last4,
            expiryMonth: expiry?.month ?? 1,
            expiryYear: expiry?.year ?? new Date().getFullYear(),
            holderName: result.values.name,
          });
          Alert.alert(t('pay_cards_saved'), undefined, [
            { text: t('pay_ok'), onPress: () => router.back() },
          ]);
        } else {
          await payments.stageNewCard(jobId, result.values, {
            brand: result.brand,
            last4: result.last4,
            save: result.save,
          });
          router.back();
        }
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, saveOnly, jobId, router, t]
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t('pay_cards_add')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={24}
      >
        {saveOnly ? (
          <Text style={[styles.intro, { color: c.mutedForeground }]}>{t('pay_gate_msg')}</Text>
        ) : null}
        <PayCardForm
          submitLabel={saveOnly ? t('pay_cards_add') : t('pay_card_use')}
          onSubmit={(result) => void handleSubmit(result)}
          submitting={submitting}
          showSaveCheckbox={!saveOnly}
          initialSave={false}
        />
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  headerSpacer: { width: 40 },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  intro: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, lineHeight: 18 },
});
