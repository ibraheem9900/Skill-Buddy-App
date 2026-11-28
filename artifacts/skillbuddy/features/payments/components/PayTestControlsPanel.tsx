/**
 * PayTestControlsPanel — TEMPORARY developer panel (mock data only).
 *
 * Enabled by PAYMENT_MOCK_CONTROLS_ENABLED. It switches the mock statistics,
 * saved cards, credit balance, payment result and timer so every screen and
 * every eligibility state can be reached on a normal build.
 *
 * REMOVE THIS WHOLE COMPONENT (and its use in PaymentScreen) when the real API
 * is connected: it exists only because the backend is not.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { PAYMENT_WINDOW_MS } from '../constants/paymentRules';
import type { MockControls } from '../types';

interface Props {
  controls: MockControls;
  onChange: (patch: Partial<MockControls>) => void;
  onOpenJob: () => void;
  onOpenProvider: () => void;
  onReset: () => void;
}

interface ChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
}

function Chip({ label, active, onPress }: ChipProps) {
  const { colors: c } = useTheme();
  return (
    <TouchableOpacity
      style={[
        styles.chip,
        {
          backgroundColor: active ? c.primary : c.card,
          borderColor: active ? c.primary : c.border,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, { color: active ? c.primaryForeground : c.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function PayTestControlsPanel({
  controls,
  onChange,
  onOpenJob,
  onOpenProvider,
  onReset,
}: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.muted }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen((value) => !value)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Feather name="tool" size={14} color={c.mutedForeground} />
        <Text style={[styles.title, { color: c.text }]}>{t('pay_test_title')}</Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.mutedForeground} />
      </TouchableOpacity>

      {open ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.body}>
          <Text style={[styles.note, { color: c.mutedForeground }]}>{t('pay_test_note')}</Text>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_tasks')}</Text>
          <View style={styles.chips}>
            {[3, 20, 25].map((value) => (
              <Chip
                key={value}
                label={String(value)}
                active={controls.completedTasks === value}
                onPress={() => onChange({ completedTasks: value })}
              />
            ))}
          </View>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_bill')}</Text>
          <View style={styles.chips}>
            {[3000, 15000].map((value) => (
              <Chip
                key={value}
                label={value === 3000 ? '€30' : '€150'}
                active={controls.billCents === value}
                onPress={() => onChange({ billCents: value })}
              />
            ))}
          </View>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_cards')}</Text>
          <View style={styles.chips}>
            <Chip
              label={t('pay_test_none')}
              active={controls.savedCards === 'none'}
              onPress={() => onChange({ savedCards: 'none' })}
            />
            <Chip
              label={t('pay_test_one')}
              active={controls.savedCards === 'one'}
              onPress={() => onChange({ savedCards: 'one' })}
            />
          </View>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_credits')}</Text>
          <View style={styles.chips}>
            {[50, 500].map((value) => (
              <Chip
                key={value}
                label={`${value} p`}
                active={controls.creditPoints === value}
                onPress={() => onChange({ creditPoints: value })}
              />
            ))}
          </View>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_result')}</Text>
          <View style={styles.chips}>
            <Chip
              label={t('pay_test_success')}
              active={controls.nextResult === 'success'}
              onPress={() => onChange({ nextResult: 'success' })}
            />
            <Chip
              label={t('pay_test_fail')}
              active={controls.nextResult === 'fail'}
              onPress={() => onChange({ nextResult: 'fail' })}
            />
          </View>

          <Text style={[styles.group, { color: c.mutedStrong }]}>{t('pay_test_timer')}</Text>
          <View style={styles.chips}>
            <Chip
              label="10:00"
              active={controls.paymentWindowMs === PAYMENT_WINDOW_MS}
              onPress={() => onChange({ paymentWindowMs: PAYMENT_WINDOW_MS })}
            />
            <Chip
              label="0:15"
              active={controls.paymentWindowMs === 15_000}
              onPress={() => onChange({ paymentWindowMs: 15_000 })}
            />
          </View>

          <View style={[styles.shortcuts, { borderTopColor: c.border }]}>
            <TouchableOpacity style={styles.link} onPress={onOpenJob} activeOpacity={0.8}>
              <Feather name="external-link" size={13} color={c.primary} />
              <Text style={[styles.linkText, { color: c.primary }]}>{t('pay_test_open_job')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.link} onPress={onOpenProvider} activeOpacity={0.8}>
              <Feather name="external-link" size={13} color={c.primary} />
              <Text style={[styles.linkText, { color: c.primary }]}>{t('pay_test_open_provider')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.link} onPress={onReset} activeOpacity={0.8}>
              <Feather name="refresh-cw" size={13} color={c.mutedForeground} />
              <Text style={[styles.linkText, { color: c.mutedForeground }]}>{t('pay_test_reset')}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, marginTop: 8, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 11 },
  title: { flex: 1, fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  body: { paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
  note: { fontFamily: 'Manrope_400Regular', fontSize: 10.5, lineHeight: 14, marginBottom: 2 },
  group: { fontFamily: 'Manrope_600SemiBold', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, minWidth: 44, alignItems: 'center' },
  chipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  shortcuts: { borderTopWidth: 1, marginTop: 8, paddingTop: 8, gap: 8 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  linkText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11.5 },
});
