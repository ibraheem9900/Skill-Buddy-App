/**
 * PayOrderSummaryCard — the transparency breakdown.
 *
 * CLIENT: the bid is the total. Before VAT and VAT are derived from it, the
 * platform fee is struck through with a "Discount" tag (the client pays nothing
 * extra), and the credit points are supplementary information BELOW the total.
 * PROVIDER: the same bid with the platform fee and commission deducted and the
 * payout computed by formula, plus the VAT-responsibility note.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import type { ClientOrderSummary, ProviderPayout } from '../types';
import { formatEur } from '../utils/priceCalculator';

interface ClientProps {
  order: ClientOrderSummary;
  showSecureNote?: boolean;
}

export function PayOrderSummaryCard({ order, showSecureNote = true }: ClientProps) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      {order.lines.map((line, index) => {
        const isTotal = line.labelKey === 'pay_sum_total';
        const isPlatform = line.labelKey === 'pay_sum_platform';
        return (
          <View
            key={line.labelKey}
            style={[
              styles.line,
              isTotal && { borderTopColor: c.border, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
            ]}
          >
            <View style={styles.labelWrap}>
              <Text
                style={[
                  isTotal ? styles.totalLabel : styles.label,
                  { color: isTotal ? c.text : c.mutedForeground },
                  line.struck && { textDecorationLine: 'line-through' },
                ]}
                numberOfLines={2}
              >
                {t(line.labelKey as TranslationKey)}
              </Text>
              {isPlatform ? (
                <View style={[styles.tag, { backgroundColor: c.successLight }]}>
                  <Text style={[styles.tagText, { color: c.success }]}>{t('pay_sum_discount')}</Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[
                isTotal ? styles.totalValue : styles.value,
                { color: isTotal ? c.primary : c.text },
                line.struck && { textDecorationLine: 'line-through' },
              ]}
              numberOfLines={1}
            >
              {formatEur(line.amountCents)}
            </Text>
          </View>
        );
      })}

      <Text style={[styles.points, { color: c.mutedForeground }]}>
        {t('pay_sum_points', { points: order.creditPointsEarned })}
      </Text>

      {showSecureNote ? (
        <View style={[styles.note, { borderTopColor: c.border }]}>
          <Feather name="lock" size={13} color={c.mutedForeground} />
          <Text style={[styles.noteText, { color: c.mutedForeground }]} numberOfLines={3}>
            {t('pay_secure_note')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

interface ProviderProps {
  payout: ProviderPayout;
}

export function PayProviderSummaryCard({ payout }: ProviderProps) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      {payout.lines.map((line) => {
        const isPayout = line.labelKey === 'pay_sum_payout';
        return (
          <View
            key={line.labelKey}
            style={[
              styles.line,
              isPayout && { borderTopColor: c.border, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
            ]}
          >
            <Text
              style={[isPayout ? styles.totalLabel : styles.label, { color: isPayout ? c.text : c.mutedForeground }]}
              numberOfLines={2}
            >
              {t(line.labelKey as TranslationKey)}
            </Text>
            <Text
              style={[isPayout ? styles.totalValue : styles.value, { color: isPayout ? c.primary : c.text }]}
              numberOfLines={1}
            >
              {line.negative ? `−${formatEur(line.amountCents)}` : formatEur(line.amountCents)}
            </Text>
          </View>
        );
      })}

      <View style={[styles.note, { borderTopColor: c.border }]}>
        <Feather name="info" size={13} color={c.mutedForeground} />
        <Text style={[styles.noteText, { color: c.mutedForeground }]} numberOfLines={4}>
          {t('pay_sum_vat_note')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  labelWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  label: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, flexShrink: 1 },
  value: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  totalLabel: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  totalValue: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  tag: { borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  tagText: { fontFamily: 'Manrope_700Bold', fontSize: 9 },
  points: { fontFamily: 'Manrope_500Medium', fontSize: 11, marginTop: 2 },
  note: { borderTopWidth: 1, paddingTop: 10, marginTop: 2, flexDirection: 'row', gap: 6 },
  noteText: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 15, flex: 1 },
});
