/**
 * InvoiceBreakdown — the client's order summary, from GET /jobs/{id}/invoice.
 *
 * Every figure is the server's own (net, VAT rate and amount, platform fee,
 * total, amount paid); no VAT percentage is computed in the app. The card is
 * simply absent when the backend has no invoice, so it can never show an
 * invented €0.00 breakdown or a breakdown for somebody else's job.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import Price from '@/components/Price';
import { useJobInvoice } from '@/hooks/useJobInvoice';
import {
  buildInvoiceSummary,
  centsToAmount,
  invoiceStatusKey,
  type InvoiceLine,
  type InvoiceSummary,
} from '@/lib/invoiceSummary';

interface Props {
  /** A numeric job id; null hides the card. */
  jobId: number | null;
  /** Only the client who owns the job sees its invoice. */
  visible?: boolean;
}

function lineLabelKey(line: InvoiceLine): string {
  if (line.key === 'platform_fee') return 'invoice_platform_fee';
  if (line.key === 'total') return 'invoice_total';
  if (line.key === 'paid') return 'invoice_amount_paid';
  return 'invoice_subtotal';
}

export default function InvoiceBreakdown({ jobId, visible = true }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { status, invoice } = useJobInvoice(visible ? jobId : null);
  const summary: InvoiceSummary | null = buildInvoiceSummary(invoice);

  if (!visible || status !== 'ready' || !summary) return null;

  const statusKey = invoiceStatusKey(summary.status);
  const dueLabel =
    summary.dueDateIso !== null
      ? t('invoice_due_date', {
          date: new Date(summary.dueDateIso).toLocaleDateString(),
        })
      : null;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.text }]}>{t('invoice_title')}</Text>
        {statusKey ? (
          <View style={[styles.chip, { backgroundColor: c.primaryLight }]}>
            <Text style={[styles.chipText, { color: c.primary }]}>{t(statusKey as any)}</Text>
          </View>
        ) : null}
      </View>

      {summary.lines.map((line) => {
        const amount = centsToAmount(line.cents);
        if (amount === null) return null;
        const label =
          line.key === 'vat' && summary.vatRatePercent !== null
            ? t('invoice_vat_with_rate', { rate: summary.vatRatePercent })
            : t(lineLabelKey(line) as any);
        return (
          <View key={line.key} style={styles.row}>
            <Text
              style={[
                line.emphasis ? styles.totalLabel : styles.label,
                { color: line.emphasis ? c.text : c.mutedForeground },
              ]}
            >
              {label}
            </Text>
            <Price
              amount={amount}
              variant="compact"
              hidePoints
              trimCents={false}
              muted={!line.emphasis}
            />
          </View>
        );
      })}

      {dueLabel ? (
        <View style={styles.note}>
          <Feather name="calendar" size={12} color={c.mutedForeground} />
          <Text style={[styles.noteText, { color: c.mutedForeground }]}>{dueLabel}</Text>
        </View>
      ) : null}

      {summary.escrowReleased ? (
        <View style={styles.note}>
          <Feather name="unlock" size={12} color={c.mutedForeground} />
          <Text style={[styles.noteText, { color: c.mutedForeground }]}>
            {t('invoice_escrow_released')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    marginTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  chip: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 10.5 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13 },
  totalLabel: { flex: 1, fontFamily: 'Manrope_700Bold', fontSize: 14 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  noteText: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, flex: 1 },
});
