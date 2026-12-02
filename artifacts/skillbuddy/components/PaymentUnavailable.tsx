/**
 * PaymentUnavailable — what a payment route shows while the payment provider is
 * not connected.
 *
 * The payment screens in features/payments render from a local mock service (its
 * own file says "TODO API" on every call). Showing that to a real client would
 * invent a job, a card and a successful charge, so every /payment* route renders
 * this honest state instead while PAYMENT_UI_ENABLED is false. No button, no
 * fake receipt, no dead end.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import EmptyState from '@/components/EmptyState';

export default function PaymentUnavailable() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <View style={{ width: 40 }} />
      </View>
      <EmptyState
        icon="credit-card"
        title={t('pay_ui_unavailable_title')}
        subtitle={t('pay_ui_unavailable_sub')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
});
