/**
 * components/ServiceAreaLockedFields.tsx
 *
 * Country (and County/City) are FIXED for now: the app only serves Tallinn, and
 * the values are the backend's own dropdown names (Estonia / Harju / Tallinn),
 * not Google's. The rows are read-only and say so, instead of offering a picker
 * whose only useful answer is this one.
 *
 * The ids behind them come from `useServiceAreaIds` — the public geo endpoints —
 * so the payload is identical to what the old cascade produced.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { ACTIVE_SERVICE_AREA } from '@/config/places';

interface Props {
  showCounty?: boolean;
  /** Shown under the rows — the "why can't I change it" answer. */
  hint?: boolean;
}

export default function ServiceAreaLockedFields({ showCounty = true, hint = true }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const area = ACTIVE_SERVICE_AREA;

  const row = (labelKey: 'addr_c_country' | 'addr_c_county' | 'addr_c_city', value: string) => (
    <View style={styles.row} key={labelKey}>
      <Text style={[styles.label, { color: c.mutedForeground }]}>{t(labelKey)}</Text>
      <View style={[styles.valueWrap, { backgroundColor: c.input, borderColor: c.border }]}>
        <Text style={[styles.value, { color: c.text }]} numberOfLines={1}>
          {value}
        </Text>
        <Feather name="lock" size={13} color={c.mutedForeground} />
      </View>
    </View>
  );

  return (
    <View style={styles.wrap}>
      {row('addr_c_country', area.countryName)}
      {showCounty && area.county ? row('addr_c_county', area.county) : null}
      {row('addr_c_city', area.city)}
      {hint ? (
        <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('places_area_locked_hint')}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 6 },
  row: { marginBottom: 12 },
  label: { fontFamily: 'Manrope_500Medium', fontSize: 12, marginBottom: 6 },
  valueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  value: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 14 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: -2, marginBottom: 8, lineHeight: 16 },
});
