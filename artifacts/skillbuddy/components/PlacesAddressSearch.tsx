/**
 * components/PlacesAddressSearch.tsx — the search bar and its suggestion list.
 *
 * It owns ONLY the search UI: the picked place is resolved by the screen's
 * `useAddressSelection` (passed in as `onSelect`), so the form stays the single
 * owner of the address it is editing.
 *
 * ── CLOSING RULES ─────────────────────────────────────────────────────────
 * A pick MUST leave the form usable: the predictions are dropped, the list is
 * closed, the keyboard is dismissed and the input is blurred. The address text
 * written into the bar afterwards is programmatic, and `useAddressAutocomplete`
 * suppresses the request it would otherwise cause, so the dropdown cannot pop
 * back open over the sheet. It reopens only when the user types again.
 *
 * ── STATES ────────────────────────────────────────────────────────────────
 * idle · loading · results · no results · error with Try Again · offline ·
 * capped · disabled (no key / kill switch).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import DotsLoader from '@/components/DotsLoader';
import { MAX_SUGGESTIONS_SHOWN, PLACES_AVAILABLE, PLACES_DISABLED_DEV_NOTE } from '@/config/places';
import { useAddressAutocomplete } from '@/hooks/useAddressAutocomplete';
import type { AddressSelection } from '@/hooks/useAddressSelection';

interface Props {
  mode?: 'add' | 'edit';
  autoFocus?: boolean;
  disabled?: boolean;
  /**
   * Address text written by the SCREEN (a picked place or a settled pin). When
   * it changes, the bar takes it without searching.
   */
  externalAddress?: string | null;
  onSelect: (placeId: string, sessionToken: string) => Promise<AddressSelection | null>;
  /** Called whenever the bar's text changes (so the screen can react). */
  onTextChange?: (text: string) => void;
  /** Called when the field gains/loses focus (the screen collapses its panel). */
  onFocusChange?: (focused: boolean) => void;
  /** Kept for the job-address screens; the address sheet no longer offers it. */
  onPlacePinRequest?: () => void;
}

export default function PlacesAddressSearch({
  mode = 'add',
  autoFocus = false,
  disabled = false,
  externalAddress = null,
  onSelect,
  onTextChange,
  onFocusChange,
}: Props) {
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const {
    query,
    setQuery,
    setQuerySilently,
    open,
    dismiss,
    status,
    suggestions,
    errorKey,
    sessionToken,
    renewSession,
    clear,
    retry,
  } = useAddressAutocomplete(language);

  const inputRef = useRef<TextInput>(null);
  const [resolving, setResolving] = useState(false);
  const [outsideVisible, setOutsideVisible] = useState(false);
  const outsideFade = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* The screen wrote the address (pick / pin) — take it without searching. */
  useEffect(() => {
    if (externalAddress === null) return;
    setQuerySilently(externalAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalAddress]);

  const showOutside = useCallback(() => {
    setOutsideVisible(true);
    Animated.timing(outsideFade, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      Animated.timing(outsideFade, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => setOutsideVisible(false));
    }, 4500);
  }, [outsideFade]);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    []
  );

  const pick = useCallback(
    async (placeId: string) => {
      if (resolving) return;
      setResolving(true);
      // Close FIRST: the list must never stay over the form while Details runs.
      dismiss();
      Keyboard.dismiss();
      inputRef.current?.blur();
      try {
        const picked = await onSelect(placeId, sessionToken);
        if (picked) {
          // The Details call ends the billing session: a fresh token next time.
          renewSession();
          // Programmatic text — no new autocomplete request, list stays closed.
          setQuerySilently(picked.formattedAddress || query);
          onTextChange?.(picked.formattedAddress || query);
        }
        if (picked && !picked.isInTallinn) showOutside();
      } finally {
        setResolving(false);
      }
    },
    [
      dismiss,
      onSelect,
      onTextChange,
      query,
      renewSession,
      resolving,
      sessionToken,
      setQuerySilently,
      showOutside,
    ]
  );

  const busy = resolving || status === 'loading';
  const showList = open && !disabled && !resolving;

  const stateRow = () => {
    if (busy) {
      return (
        <View style={styles.stateRow}>
          <DotsLoader color={c.mutedForeground} />
          <Text style={[styles.stateText, { color: c.mutedForeground }]}>
            {t('places_searching')}
          </Text>
        </View>
      );
    }
    if (status === 'empty') {
      return (
        <View style={styles.stateRow}>
          <Feather name="search" size={15} color={c.mutedForeground} />
          <Text style={[styles.stateText, { color: c.mutedForeground }]}>
            {t('places_no_results')}
          </Text>
        </View>
      );
    }
    if (status === 'error' || status === 'capped' || status === 'disabled') {
      return (
        <View style={styles.stateRow}>
          <Feather name="alert-circle" size={15} color={c.destructive} />
          <Text style={[styles.stateText, { color: c.mutedForeground, flex: 1 }]}>
            {errorKey ? t(errorKey as any) : t('places_search_unavailable')}
          </Text>
          {status !== 'disabled' ? (
            <TouchableOpacity onPress={retry} hitSlop={8}>
              <Text style={[styles.retry, { color: c.primary }]}>{t('addr_retry')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      );
    }
    return null;
  };

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.bar,
          { backgroundColor: c.surface, borderColor: c.border, opacity: disabled ? 0.6 : 1 },
        ]}
      >
        <Feather name="search" size={17} color={c.mutedForeground} />
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: c.text }]}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            onTextChange?.(text);
          }}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => {
            onFocusChange?.(false);
            dismiss();
          }}
          placeholder={t(mode === 'edit' ? 'places_search_ph_edit' : 'places_search_ph')}
          placeholderTextColor={c.mutedForeground}
          autoFocus={autoFocus}
          editable={!disabled && !resolving}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          accessibilityLabel={t('places_search_ph')}
        />
        {busy ? <DotsLoader color={c.mutedForeground} size={5} gap={4} /> : null}
        {query.length > 0 && !busy ? (
          <TouchableOpacity
            onPress={() => {
              clear();
              onTextChange?.('');
            }}
            hitSlop={10}
            accessibilityLabel={t('action_clear')}
          >
            <Feather name="x-circle" size={16} color={c.mutedForeground} />
          </TouchableOpacity>
        ) : null}
      </View>

      {showList ? (
        <View style={[styles.dropdown, { backgroundColor: c.surface, borderColor: c.border }]}>
          {stateRow()}
          {!busy && status === 'ready'
            ? suggestions.slice(0, MAX_SUGGESTIONS_SHOWN).map((row, index) => (
                <Pressable
                  key={row.placeId}
                  onPress={() => void pick(row.placeId)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      borderTopColor: c.border,
                      borderTopWidth: index === 0 ? 0 : 1,
                      backgroundColor: pressed ? c.card : 'transparent',
                    },
                  ]}
                  accessibilityRole="button"
                >
                  <Feather name="map-pin" size={15} color={c.mutedForeground} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowPrimary, { color: c.text }]} numberOfLines={1}>
                      {row.primary}
                    </Text>
                    {row.secondary ? (
                      <Text
                        style={[styles.rowSecondary, { color: c.mutedForeground }]}
                        numberOfLines={1}
                      >
                        {row.secondary}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))
            : null}

          <View style={[styles.footer, { borderTopColor: c.border }]}>
            <Text style={[styles.attribution, { color: c.mutedForeground }]}>
              {t('places_powered_by')}
            </Text>
          </View>
        </View>
      ) : null}

      {outsideVisible ? (
        <Animated.View
          style={[
            styles.warning,
            {
              backgroundColor: c.card,
              borderColor: c.destructive,
              opacity: outsideFade,
            },
          ]}
        >
          <Feather name="map-pin" size={15} color={c.destructive} />
          <Text style={[styles.warningText, { color: c.destructive }]}>
            {t('places_outside_area')}
          </Text>
        </Animated.View>
      ) : null}

      {__DEV__ && !PLACES_AVAILABLE ? (
        <Text style={[styles.devNote, { color: c.mutedForeground }]}>{PLACES_DISABLED_DEV_NOTE}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 40 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  input: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 14, paddingVertical: 2 },
  dropdown: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 2,
    zIndex: 50,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowText: { flex: 1 },
  rowPrimary: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  rowSecondary: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 1 },
  stateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  stateText: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  retry: { fontFamily: 'Manrope_700Bold', fontSize: 12 },
  footer: { borderTopWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  attribution: { fontFamily: 'Manrope_400Regular', fontSize: 10 },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
  },
  warningText: { fontFamily: 'Manrope_500Medium', fontSize: 12, flex: 1 },
  devNote: { fontFamily: 'Manrope_400Regular', fontSize: 10, marginTop: 6 },
});
