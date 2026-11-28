/**
 * PayCardForm — the ONE card entry form.
 *
 * Used inline on the Payment screen and by the Add Card screen, so the two
 * entry points behave identically. Rules:
 *   • the number is formatted as typed and validated with Luhn;
 *   • expiry becomes MM/YY and must not be in the past;
 *   • the CVC is masked, 3–4 digits;
 *   • inline messages appear under each field, never an alert, never a crash on
 *     empty input;
 *   • "Save this card for future use" is UNCHECKED by default and only shown
 *     when the caller allows it (hidden on the Post-a-Job gate, where saving is
 *     the point of the screen);
 *   • the full number stays in this component's state. It is handed to the
 *     caller ONLY as brand + last four (PCI DSS) — see onValid below.
 */

import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import {
  brandLabel,
  detectCardBrand,
  digitsOnly,
  formatCardNumberInput,
  formatExpiryInput,
  maskLast4,
  validateCardForm,
  type CardFormValues,
  type CardValidationResult,
} from '../utils/cardValidation';

export interface CardFormSubmit {
  values: CardFormValues;
  brand: CardValidationResult['brand'];
  last4: string;
  save: boolean;
}

interface Props {
  /** CTA label (already translated by the caller). */
  submitLabel: string;
  onSubmit: (result: CardFormSubmit) => void;
  submitting?: boolean;
  /** Enable the save checkbox (payment flow). Hidden when false (Post-a-Job gate). */
  showSaveCheckbox?: boolean;
  /** Initial checkbox state; false everywhere in the payment flow. */
  initialSave?: boolean;
  /** Disables the CTA for an outer reason (e.g. the payment window expired). */
  blocked?: boolean;
}

type Field = 'number' | 'expiry' | 'cvc' | 'name';

export default function PayCardForm({
  submitLabel,
  onSubmit,
  submitting = false,
  showSaveCheckbox = true,
  initialSave = false,
  blocked = false,
}: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const [values, setValues] = useState<CardFormValues>({ number: '', expiry: '', cvc: '', name: '' });
  const [save, setSave] = useState(initialSave);
  const [touched, setTouched] = useState<Record<Field, boolean>>({
    number: false,
    expiry: false,
    cvc: false,
    name: false,
  });
  const [attempted, setAttempted] = useState(false);

  const validation = useMemo(
    () => validateCardForm(values, Date.now()),
    [values]
  );

  const errorFor = (field: Field): string | null => {
    if (!attempted && !touched[field]) return null;
    const key = validation.errors[field];
    return key ? t(key as TranslationKey) : null;
  };

  const setField = (field: Field, raw: string) => {
    if (field === 'number') {
      setValues((prev) => ({ ...prev, number: formatCardNumberInput(raw) }));
    } else if (field === 'expiry') {
      setValues((prev) => ({ ...prev, expiry: formatExpiryInput(raw) }));
    } else if (field === 'cvc') {
      setValues((prev) => ({ ...prev, cvc: digitsOnly(raw).slice(0, 4) }));
    } else {
      setValues((prev) => ({ ...prev, name: raw.slice(0, 40) }));
    }
  };

  const markTouched = (field: Field) => setTouched((prev) => ({ ...prev, [field]: true }));

  const brand = detectCardBrand(values.number);
  const last4 = digitsOnly(values.number).slice(-4);

  const handleSubmit = () => {
    setAttempted(true);
    if (submitting || blocked) return;
    const result = validateCardForm(values, Date.now());
    if (!result.valid) return;
    // Only brand + last four leave this component — never the PAN.
    onSubmit({ values, brand: result.brand, last4: result.last4, save: showSaveCheckbox ? save : true });
  };

  const inputStyle = (field: Field) => [
    styles.input,
    {
      backgroundColor: c.input,
      color: c.text,
      borderColor: errorFor(field) ? c.destructive : c.border,
    },
  ];

  return (
    <View style={styles.form}>
      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: c.text }]}>{t('pay_card_number')}</Text>
          <Text style={[styles.brandHint, { color: c.mutedForeground }]}>
            {brand === 'unknown' ? maskLast4(last4) : brandLabel(brand)}
          </Text>
        </View>
        <TextInput
          style={inputStyle('number')}
          value={values.number}
          onChangeText={(text) => setField('number', text)}
          onBlur={() => markTouched('number')}
          placeholder="4242 4242 4242 4242"
          placeholderTextColor={c.mutedForeground}
          keyboardType="number-pad"
          autoComplete="cc-number"
          textContentType="creditCardNumber"
          maxLength={23}
          editable={!submitting}
          accessibilityLabel={t('pay_card_number')}
        />
        {errorFor('number') ? (
          <Text style={[styles.error, { color: c.destructive }]}>{errorFor('number')}</Text>
        ) : null}
      </View>

      <View style={styles.split}>
        <View style={[styles.field, styles.half]}>
          <Text style={[styles.label, { color: c.text }]}>{t('pay_card_expiry')}</Text>
          <TextInput
            style={inputStyle('expiry')}
            value={values.expiry}
            onChangeText={(text) => setField('expiry', text)}
            onBlur={() => markTouched('expiry')}
            placeholder="MM/YY"
            placeholderTextColor={c.mutedForeground}
            keyboardType="number-pad"
            autoComplete="cc-exp"
            maxLength={5}
            editable={!submitting}
            accessibilityLabel={t('pay_card_expiry')}
          />
          {errorFor('expiry') ? (
            <Text style={[styles.error, { color: c.destructive }]}>{errorFor('expiry')}</Text>
          ) : null}
        </View>

        <View style={[styles.field, styles.half]}>
          <Text style={[styles.label, { color: c.text }]}>{t('pay_card_cvc')}</Text>
          <TextInput
            style={inputStyle('cvc')}
            value={values.cvc}
            onChangeText={(text) => setField('cvc', text)}
            onBlur={() => markTouched('cvc')}
            placeholder="•••"
            placeholderTextColor={c.mutedForeground}
            keyboardType="number-pad"
            autoComplete="cc-csc"
            secureTextEntry
            maxLength={4}
            editable={!submitting}
            accessibilityLabel={t('pay_card_cvc')}
          />
          {errorFor('cvc') ? (
            <Text style={[styles.error, { color: c.destructive }]}>{errorFor('cvc')}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: c.text }]}>{t('pay_card_name')}</Text>
        <TextInput
          style={inputStyle('name')}
          value={values.name}
          onChangeText={(text) => setField('name', text)}
          onBlur={() => markTouched('name')}
          placeholder={t('pay_card_name')}
          placeholderTextColor={c.mutedForeground}
          autoCapitalize="characters"
          autoComplete="cc-name"
          maxLength={40}
          editable={!submitting}
          accessibilityLabel={t('pay_card_name')}
        />
        {errorFor('name') ? (
          <Text style={[styles.error, { color: c.destructive }]}>{errorFor('name')}</Text>
        ) : null}
      </View>

      {showSaveCheckbox ? (
        <TouchableOpacity
          style={styles.checkRow}
          onPress={() => setSave((value) => !value)}
          disabled={submitting}
          activeOpacity={0.8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: save }}
        >
          <View
            style={[
              styles.checkbox,
              { borderColor: save ? c.primary : c.border, backgroundColor: save ? c.primary : 'transparent' },
            ]}
          >
            {save ? <Feather name="check" size={12} color={c.primaryForeground} /> : null}
          </View>
          <Text style={[styles.checkLabel, { color: c.text }]}>{t('pay_card_save')}</Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={[
          styles.submit,
          { backgroundColor: c.primary },
          (submitting || blocked) && styles.submitBusy,
        ]}
        onPress={handleSubmit}
        disabled={submitting || blocked}
        activeOpacity={0.9}
        accessibilityRole="button"
      >
        {submitting ? (
          <ActivityIndicator size="small" color={c.primaryForeground} />
        ) : (
          <Feather name="lock" size={15} color={c.primaryForeground} />
        )}
        <Text style={[styles.submitText, { color: c.primaryForeground }]} numberOfLines={1}>
          {submitLabel}
        </Text>
      </TouchableOpacity>

      <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('pay_card_hint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  field: { gap: 5 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  brandHint: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontFamily: 'Manrope_500Medium',
    fontSize: 14,
  },
  split: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  error: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { fontFamily: 'Manrope_500Medium', fontSize: 12.5, flex: 1 },
  submit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 24,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  submitBusy: { opacity: 0.7 },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 14, flexShrink: 1 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 15 },
});
