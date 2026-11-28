/**
 * components/PlacesDevPanel.tsx — __DEV__ ONLY accuracy harness.
 *
 * Paste addresses (one per line) and it runs the SAME code path the screen uses:
 * Autocomplete → top suggestion → Place Details → isInTallinn → postal code.
 * Each row gets a Google Maps link so the coordinates can be compared by eye,
 * and the footer summarises the postal-code fill rate.
 *
 * It is rendered only when `__DEV__` is true, so production builds never show it
 * and never spend a request on it.
 */

import React, { useCallback, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import DotsLoader from '@/components/DotsLoader';
import {
  ACTIVE_SERVICE_AREA,
  INCLUDED_PRIMARY_TYPES,
  MAX_SUGGESTIONS_SHOWN,
  PLACES_AVAILABLE,
  SERVICE_AREAS,
} from '@/config/places';
import {
  distanceMeters,
  formatPoint,
  isInTallinn,
  mapToAddressFields,
  mapsLink,
  parseAutocomplete,
  parsePlaceDetails,
  placesLanguage,
  postalCodeFillRate,
  createSessionToken,
  type PlaceDetails,
} from '@/lib/places';
import { autocomplete, getPlaceDetails } from '@/services/places';

const SAMPLE_QUERIES = [
  'Akadeemia tee 15',
  'Narva mnt 5',
  'Mustamäe tee 24',
  'Lasnamäe Centrum',
  'Nõmme turu',
  'Pirita Selver',
  'Haabersti ristmik',
  'Kristiine Keskus',
  'Põhja-Tallinn Telliskivi',
  'Vanalinn Rataskaevu 6',
  'Liivalaia 45',
  'Sõpruse puiestee 19',
  'Paldiski mnt 100',
  'Pärnu mnt 139',
  'Tartu mnt 80',
  'Ehitajate tee 5',
  'Kopli 96',
  'Ülemiste Keskus',
  'tartu',
  'viimsi',
  'maardu',
  'riga',
].join('\n');

interface Row {
  query: string;
  suggestion: string | null;
  formatted: string | null;
  point: string | null;
  inArea: boolean;
  postal: string | null;
  link: string | null;
  metresFromAreaCentre: number | null;
  error?: string;
}

export default function PlacesDevPanel() {
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [queries, setQueries] = useState(SAMPLE_QUERIES);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setRows([]);
    const token = createSessionToken();
    const out: Row[] = [];
    const lines = queries
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      try {
        const suggestions = await autocomplete({
          input: line,
          sessionToken: token,
          languageCode: placesLanguage(language),
        });
        const top = suggestions[0] ?? null;
        if (!top) {
          out.push({
            query: line,
            suggestion: null,
            formatted: null,
            point: null,
            inArea: false,
            postal: null,
            link: null,
            metresFromAreaCentre: null,
            error: 'no suggestion',
          });
          continue;
        }
        const details: PlaceDetails | null = await getPlaceDetails(top.placeId, { sessionToken: token });
        if (!details) {
          out.push({
            query: line,
            suggestion: top.primary,
            formatted: null,
            point: null,
            inArea: false,
            postal: null,
            link: null,
            metresFromAreaCentre: null,
            error: 'details failed',
          });
          continue;
        }
        const fields = mapToAddressFields(details.components);
        const centre = {
          latitude: (ACTIVE_SERVICE_AREA.rectangle.low.latitude + ACTIVE_SERVICE_AREA.rectangle.high.latitude) / 2,
          longitude: (ACTIVE_SERVICE_AREA.rectangle.low.longitude + ACTIVE_SERVICE_AREA.rectangle.high.longitude) / 2,
        };
        out.push({
          query: line,
          suggestion: `${top.primary}${top.secondary ? ` — ${top.secondary}` : ''}`,
          formatted: details.formattedAddress,
          point: formatPoint(details.location),
          inArea: isInTallinn(details.components, details.formattedAddress),
          postal: fields.postalCode || null,
          link: mapsLink(details.location),
          metresFromAreaCentre: Math.round(distanceMeters(centre, details.location)),
        });
      } catch (error) {
        out.push({
          query: line,
          suggestion: null,
          formatted: null,
          point: null,
          inArea: false,
          postal: null,
          link: null,
          metresFromAreaCentre: null,
          error: (error as Error)?.message ?? 'failed',
        });
      }
      setRows([...out]);
    }
    setRunning(false);
  }, [language, queries, running]);

  if (!__DEV__) return null;

  const fillRate = postalCodeFillRate(rows.filter((row) => row.inArea).map((row) => ({ postalCode: row.postal ?? '' })));
  const rejected = rows.filter((row) => !row.inArea).length;

  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.card }]}>
      <TouchableOpacity onPress={() => setOpen((value) => !value)} style={styles.head} accessibilityRole="button">
        <Feather name="terminal" size={15} color={c.primary} />
        <Text style={[styles.title, { color: c.text }]}>{t('places_dev_title')}</Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.mutedForeground} />
      </TouchableOpacity>

      {open ? (
        <View style={styles.body}>
          <Text style={[styles.meta, { color: c.mutedForeground }]}>
            {`${SERVICE_AREAS.length} area · ${ACTIVE_SERVICE_AREA.city} · types ${
              INCLUDED_PRIMARY_TYPES ? INCLUDED_PRIMARY_TYPES.join('/') : 'none'
            } · max ${MAX_SUGGESTIONS_SHOWN}`}
          </Text>
          <TextInput
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.input }]}
            value={queries}
            onChangeText={setQueries}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={t('places_dev_queries')}
            placeholderTextColor={c.mutedForeground}
          />
          <TouchableOpacity
            onPress={() => void run()}
            disabled={running || !PLACES_AVAILABLE}
            style={[styles.runBtn, { backgroundColor: c.primary, opacity: running || !PLACES_AVAILABLE ? 0.5 : 1 }]}
          >
            {running ? (
              <DotsLoader color={c.primaryForeground} size={5} gap={4} />
            ) : (
              <Text style={[styles.runText, { color: c.primaryForeground }]}>{t('places_dev_run')}</Text>
            )}
          </TouchableOpacity>

          <ScrollView style={styles.results} nestedScrollEnabled>
            {rows.map((row) => (
              <View key={row.query} style={[styles.result, { borderColor: c.border }]}>
                <Text style={[styles.resultQuery, { color: c.text }]}>{row.query}</Text>
                <Text style={[styles.resultLine, { color: c.mutedForeground }]} numberOfLines={2}>
                  {row.suggestion ?? row.error ?? '—'}
                </Text>
                <Text style={[styles.resultLine, { color: c.mutedForeground }]} numberOfLines={2}>
                  {row.formatted ?? '—'}
                </Text>
                <View style={styles.badges}>
                  <Text style={[styles.badge, { color: row.inArea ? c.primary : c.destructive }]}>
                    {row.inArea ? t('places_dev_in_area') : t('places_dev_out_area')}
                  </Text>
                  <Text style={[styles.badge, { color: c.mutedForeground }]}>
                    {`${t('places_dev_postal')}: ${row.postal ?? '—'}`}
                  </Text>
                  <Text style={[styles.badge, { color: c.mutedForeground }]}>{row.point ?? '—'}</Text>
                  {row.metresFromAreaCentre != null ? (
                    <Text style={[styles.badge, { color: c.mutedForeground }]}>
                      {`${row.metresFromAreaCentre} m`}
                    </Text>
                  ) : null}
                </View>
                {row.link ? (
                  <TouchableOpacity onPress={() => void Linking.openURL(row.link as string)}>
                    <Text style={[styles.link, { color: c.primary }]}>{t('places_dev_open_maps')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
          </ScrollView>

          {rows.length > 0 ? (
            <Text style={[styles.summary, { color: c.text }]}>
              {`${Math.round(fillRate * 100)}% postal · ${rejected}/${rows.length} outside`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, marginTop: 18, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  title: { flex: 1, fontFamily: 'Manrope_700Bold', fontSize: 13 },
  body: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  meta: { fontFamily: 'Manrope_400Regular', fontSize: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: 'Manrope_400Regular',
    fontSize: 12,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  runBtn: { borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  runText: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
  results: { maxHeight: 320 },
  result: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 8, gap: 3 },
  resultQuery: { fontFamily: 'Manrope_700Bold', fontSize: 12 },
  resultLine: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  badge: { fontFamily: 'Manrope_600SemiBold', fontSize: 10 },
  link: { fontFamily: 'Manrope_700Bold', fontSize: 11, marginTop: 2 },
  summary: { fontFamily: 'Manrope_700Bold', fontSize: 12 },
});
