/**
 * components/AddressEditorScreen.tsx — THE Add Address and Edit Address screen.
 *
 * Both routes render this component; `mode` only changes the title, where the
 * starting address comes from, and which write is used. Everything else — the
 * read-only address, the map, the apartment field, the default toggle, the
 * confirm button and the error handling — is literally the same code.
 *
 * ── LAYOUT (Google Maps behaviour) ────────────────────────────────────────
 *   • search bar over the top of the map (Google Places Autocomplete, from the
 *     FIRST character);
 *   • the Google map fills the body and is visible the moment the screen opens,
 *     centred on Tallinn (or on the saved point when editing);
 *   • the bottom panel holds the read-only address, the optional Apartment /
 *     Office Number, the default toggle and Confirm.
 *
 * ── WHAT THE USER CANNOT TYPE ─────────────────────────────────────────────
 * County, City, Street, House number and Postal code are DERIVED from Google
 * (Place Details on a suggestion, reverse geocode on a moved pin) and shown
 * read-only. The only inputs are the search bar, the apartment number and the
 * default switch.
 *
 * ── SAVING ────────────────────────────────────────────────────────────────
 * The payload is `lib/addressSave.buildAddressSavePayload` — exactly the live
 * AddressCreate/AddressUpdate schema (no `is_default`, no `apartment`, numeric
 * latitude/longitude). A user who already has an address is updated through
 * `PUT /api/v1/addresses` because POST answers 409 for them.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import PlacesAddressSearch from '@/components/PlacesAddressSearch';
import AddressMap, { type AddressMapHandle } from '@/components/AddressMap';
import useAddresses from '@/hooks/useAddresses';
import useServiceAreaIds from '@/hooks/useServiceAreaIds';
import { useAddressSelection, type AddressSelection } from '@/hooks/useAddressSelection';
import { authApi, BASE_URL } from '@/services/api';
import { markNearbyStale } from '@/lib/nearbyStale';
import { addressCoordinates } from '@/lib/providerAddress';
import { MAP_SELECTED_ZOOM, type LatLng } from '@/config/places';
import {
  buildAddressSavePayload,
  describeAddressSaveError,
  isSavableAddress,
  type AddressSaveFailure,
} from '@/lib/addressSave';
import type { AddressResponse } from '@/types';

export interface AddressEditorScreenProps {
  mode: 'add' | 'edit';
  /** Required in edit mode. */
  addressId?: number;
}

export default function AddressEditorScreen({ mode, addressId }: AddressEditorScreenProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const { address: saved, getById, load, setAddress, refresh } = useAddresses();
  const { ids: region, status: regionStatus, reload: reloadRegion } = useServiceAreaIds();
  const { selection, status: selectionStatus, select, moveTo } = useAddressSelection(language);

  const mapRef = useRef<AddressMapHandle>(null);
  const panelScrollRef = useRef<ScrollView>(null);

  /**
   * P1-D — the KEYBOARD HEIGHT, tracked directly.
   *
   * KeyboardAvoidingView alone is not enough with Android edge-to-edge enabled
   * (the window does not resize, so nothing is pushed up and the Apartment /
   * Office Number field, the toggle and Save end up behind the keyboard). The
   * listeners below give the real height on both platforms, which is then used
   * as bottom padding on the panel and as the trigger that shrinks the map.
   */
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setKeyboardHeight(event.endCoordinates?.height ?? 0)
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const keyboardOpen = keyboardHeight > 0;

  const [source, setSource] = useState<AddressResponse | null>(null);
  const [loadingSource, setLoadingSource] = useState(mode === 'edit');

  const [streetAddress, setStreetAddress] = useState('');
  const [houseNumber, setHouseNumber] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [county, setCounty] = useState('');
  const [formattedAddress, setFormattedAddress] = useState('');
  const [apartment, setApartment] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  /** A point exists from a saved address, a suggestion or a moved pin. */
  const [storedPoint, setStoredPoint] = useState<LatLng | null>(null);

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [failure, setFailure] = useState<AddressSaveFailure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [panelExpanded, setPanelExpanded] = useState(true);

  /* ─────────────────────────────────────────── load the starting address ── */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (mode === 'edit' && addressId) {
          const found = (saved && saved.id === addressId ? saved : null) ?? (await getById(addressId));
          if (!cancelled) setSource(found ?? null);
        } else {
          // Add: the account has at most ONE address; if it exists, this screen
          // edits it (POST would answer 409). `load()` updates the hook's state,
          // which the effect below picks up when it lands.
          await load();
        }
      } finally {
        if (!cancelled) setLoadingSource(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, addressId]);

  /** Add mode: adopt the address the hook loaded (it was null when we asked). */
  useEffect(() => {
    if (mode === 'add' && !source && saved) setSource(saved);
  }, [mode, source, saved]);

  useEffect(() => {
    if (!source) return;
    setStreetAddress(source.street_address ?? '');
    setHouseNumber(source.house_number ?? '');
    setPostalCode(source.postal_code ?? '');
    setFormattedAddress(source.formatted_address ?? '');
    setApartment(source.landmark ?? '');
    setIsDefault(!!source.is_default);
    const point = addressCoordinates(source);
    setStoredPoint(point);
    if (point) mapRef.current?.animateTo(point, MAP_SELECTED_ZOOM);
  }, [source]);

  /* ─────────────────────────────────────────────────── apply a location ── */

  const applySelection = useCallback((picked: AddressSelection) => {
    // A place can have a name and no `route` (a mall, a terminal). The street
    // field then takes the first line of the formatted address, so a pickup is
    // never blocked by an empty street.
    const street =
      picked.fields.street ||
      picked.formattedAddress.split(',')[0]?.trim() ||
      '';
    setStreetAddress(street);
    setHouseNumber(picked.fields.houseNumber || '');
    setPostalCode(picked.fields.postalCode || '');
    setCity(picked.fields.city ?? '');
    setCounty(picked.fields.county ?? '');
    setFormattedAddress(picked.formattedAddress);
    setStoredPoint({ latitude: picked.latitude, longitude: picked.longitude });
    setFieldErrors({});
    setFailure(null);
  }, []);

  /** A suggestion was picked: Details → form fields → camera at street level. */
  const handleSelect = useCallback(
    async (placeId: string, sessionToken: string) => {
      const picked = await select(placeId, sessionToken);
      if (picked) {
        applySelection(picked);
        mapRef.current?.animateTo(
          { latitude: picked.latitude, longitude: picked.longitude },
          MAP_SELECTED_ZOOM
        );
      }
      return picked;
    },
    [applySelection, select]
  );

  /** The pin settled: the hook reverse geocodes it and hands back the fields. */
  const handlePinSettle = useCallback(
    async (point: LatLng) => {
      const picked = await moveTo(point);
      if (picked) applySelection(picked);
    },
    [applySelection, moveTo]
  );

  /* ───────────────────────────────────────────────────────────── payload ── */

  const outside = selection ? !selection.isInTallinn : false;
  const hasLocation = storedPoint !== null && !outside;

  const payload = useMemo(
    () =>
      buildAddressSavePayload({
        streetAddress,
        houseNumber,
        postalCode,
        formattedAddress,
        apartment,
        latitude: storedPoint?.latitude ?? null,
        longitude: storedPoint?.longitude ?? null,
        countryId: region?.countryId ?? null,
        countyId: region?.countyId ?? null,
        cityId: region?.cityId ?? null,
      }),
    [streetAddress, houseNumber, postalCode, formattedAddress, apartment, storedPoint, region]
  );

  const confirmDisabled =
    saving ||
    success ||
    loadingSource ||
    selectionStatus === 'resolving' ||
    !hasLocation ||
    !isSavableAddress(payload);

  const readOnlyLine = formattedAddress.trim() || `${streetAddress} ${houseNumber}`.trim();

  /* ─────────────────────────────────────────────────────────────── save ── */

  const handleSave = useCallback(async () => {
    if (confirmDisabled) return;
    setFailure(null);
    setFieldErrors({});
    setSaving(true);

    // The full request, for the diagnosis log (no token is ever printed).
    const method = source ? 'PUT' : 'POST';
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.log('[address-save] request', {
        method,
        url: source
          ? `${BASE_URL}/api/v1/addresses/${source.id}`
          : `${BASE_URL}/api/v1/addresses`,
        body: payload,
      });
    }

    try {
      const written = source
        ? await authApi.updateAddress(source.id, payload)
        : await authApi.createAddress(payload);
      setAddress(written.data);
      markNearbyStale();
      // The saved list must show the new values immediately.
      await refresh();
      setSuccess(true);
      setTimeout(() => router.back(), 900);
    } catch (error: any) {
      // The exact status + body, so a backend rejection is never guessed at.
      // eslint-disable-next-line no-console
      console.warn('[address-save] failed', {
        status: error?.response?.status ?? null,
        body: error?.response?.data ?? error?.message ?? null,
      });
      const described = describeAddressSaveError(error);
      setFailure(described);
      setFieldErrors(described.fieldErrors);
    } finally {
      setSaving(false);
    }
  }, [
    confirmDisabled,
    payload,
    refresh,
    router,
    setAddress,
    source,
  ]);

  /* ──────────────────────────────────────────────────────────────── view ── */

  return (
    <View style={[styles.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>
          {t(mode === 'edit' ? 'addr_e_title' : 'addr_c_title')}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* The map SHRINKS to a compact height while the keyboard is open and is
          restored the moment it closes. */}
      <View style={keyboardOpen ? styles.mapAreaCompact : styles.mapArea}>
        <AddressMap
          ref={mapRef}
          initialPoint={storedPoint}
          onSettle={handlePinSettle}
          onGestureStart={() => {
            if (panelExpanded) setPanelExpanded(false);
          }}
          outside={outside}
        />

        <View style={styles.searchWrap}>
          <PlacesAddressSearch
            mode={mode}
            externalAddress={formattedAddress || null}
            onSelect={handleSelect}
            onFocusChange={(focused) => setPanelExpanded(!focused)}
          />
        </View>

        {outside ? (
          <View
            style={[
              styles.outsideBanner,
              { backgroundColor: c.surface, borderColor: c.destructive },
            ]}
          >
            <Feather name="alert-circle" size={15} color={c.destructive} />
            <Text style={[styles.outsideText, { color: c.destructive }]}>
              {t('places_outside_area')}
            </Text>
          </View>
        ) : null}
      </View>

      {/* P1-D — the panel is padded by the REAL keyboard height, so the
          apartment field, the default toggle and Save always sit ABOVE the
          keyboard (works with Android edge-to-edge enabled, where the window
          does not resize). */}
      <View style={[styles.panelHost, keyboardOpen && { paddingBottom: keyboardHeight }]}>
        <View
          style={[
            styles.panel,
            {
              backgroundColor: c.surface,
              borderTopColor: c.border,
              paddingBottom: keyboardOpen ? 12 : Math.max(insets.bottom, 12),
            },
          ]}
        >
          <ScrollView
            ref={panelScrollRef}
            style={[styles.panelScroll, keyboardOpen && styles.panelScrollCompact]}
            contentContainerStyle={styles.panelContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            {panelExpanded ? (
              <>
                {/* ── the address, exactly as it will be saved ── */}
                <View style={[styles.addressCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Feather
                    name={hasLocation ? 'map-pin' : 'search'}
                    size={16}
                    color={hasLocation ? c.primary : c.mutedForeground}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.addressText,
                        { color: readOnlyLine ? c.text : c.mutedForeground },
                      ]}
                      numberOfLines={3}
                    >
                      {readOnlyLine || t('addr_no_location')}
                    </Text>
                    {readOnlyLine && (city || county || postalCode) ? (
                      <Text style={[styles.addressMeta, { color: c.mutedForeground }]}>
                        {[city, county, postalCode].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  {selectionStatus === 'resolving' ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : null}
                </View>

                {!readOnlyLine ? (
                  <Text style={[styles.hint, { color: c.mutedForeground }]}>
                    {t('addr_readonly_hint')}
                  </Text>
                ) : null}

                {/* ── the ONLY text input: a real flat / office number ── */}
                <Text style={[styles.label, { color: c.text }]}>{t('post_addr_apartment')}</Text>
                <View
                  style={[styles.inputRow, { backgroundColor: c.input, borderColor: c.border }]}
                >
                  <TextInput
                    style={[styles.input, { color: c.text }]}
                    value={apartment}
                    onChangeText={setApartment}
                    placeholder={t('post_addr_apartment_ph')}
                    placeholderTextColor={c.mutedForeground}
                    maxLength={40}
                    editable={!saving}
                    returnKeyType="done"
                    // P1-D — bring the focused field into view above the keyboard.
                    onFocus={() => {
                      setTimeout(
                        () => panelScrollRef.current?.scrollTo({ y: 96, animated: true }),
                        60
                      );
                    }}
                  />
                </View>

                {/* ── default toggle ── */}
                <View style={[styles.defaultRow, { borderColor: c.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.defaultLabel, { color: c.text }]}>
                      {t('addr_c_default')}
                    </Text>
                    <Text style={[styles.defaultHint, { color: c.mutedForeground }]}>
                      {t(source ? 'addr_c_default_hint' : 'addr_default_single_note')}
                    </Text>
                  </View>
                  <Switch
                    value={isDefault}
                    onValueChange={setIsDefault}
                    trackColor={{ true: c.primary }}
                    disabled={saving}
                  />
                </View>

                {Object.keys(fieldErrors).length > 0 ? (
                  <Text style={[styles.fieldError, { color: c.destructive }]}>
                    {Object.values(fieldErrors).join('\n')}
                  </Text>
                ) : null}

                {failure ? (
                  <View
                    style={[styles.errorBox, { backgroundColor: c.card, borderColor: c.destructive }]}
                  >
                    <Feather name="alert-circle" size={15} color={c.destructive} />
                    <Text style={[styles.errorText, { color: c.destructive }]}>
                      {failure.serverMessage ??
                        t((failure.messageKey ?? 'addr_c_err_generic') as any)}
                    </Text>
                  </View>
                ) : null}

                {success ? (
                  <View style={[styles.successBox, { backgroundColor: c.card, borderColor: c.primary }]}>
                    <Feather name="check-circle" size={15} color={c.primary} />
                    <Text style={[styles.successText, { color: c.primary }]}>
                      {t(mode === 'edit' ? 'addr_e_success_msg' : 'addr_c_success_msg')}
                    </Text>
                  </View>
                ) : null}

                {regionStatus === 'error' ? (
                  <TouchableOpacity onPress={() => void reloadRegion()}>
                    <Text style={[styles.fieldError, { color: c.destructive }]}>
                      {t('addr_c_err_geo')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            ) : null}

            {/* ── confirm ── */}
            <TouchableOpacity
              style={[
                styles.submitBtn,
                { backgroundColor: c.primary, opacity: confirmDisabled ? 0.45 : 1 },
              ]}
              onPress={() => void handleSave()}
              disabled={confirmDisabled}
              accessibilityRole="button"
              accessibilityLabel={t('places_confirm')}
            >
              {saving ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Text style={[styles.submitText, { color: c.primaryForeground }]}>
                  {t(mode === 'edit' ? 'addr_e_save' : 'addr_c_save')}
                </Text>
              )}
            </TouchableOpacity>

            {!hasLocation ? (
              <Text style={[styles.footerHint, { color: c.mutedForeground }]}>
                {t('addr_no_location')}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  mapArea: { flex: 1, minHeight: 180 },
  mapAreaCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 150, height: 150, minHeight: 0 },
  searchWrap: { position: 'absolute', top: 12, left: 16, right: 16, zIndex: 40 },
  outsideBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  outsideText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, flex: 1 },
  panelHost: { flexShrink: 1 },
  panel: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 12, flexShrink: 1 },
  panelScroll: { maxHeight: 320, flexGrow: 0 },
  panelScrollCompact: { maxHeight: 190 },
  panelContent: { paddingBottom: 4 },
  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  addressText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, lineHeight: 20 },
  addressMeta: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 2 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 8, lineHeight: 16 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, marginTop: 12, marginBottom: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  input: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 14, paddingVertical: 10 },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 12,
  },
  defaultLabel: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  defaultHint: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  fieldError: { fontFamily: 'Manrope_500Medium', fontSize: 11, marginTop: 8, lineHeight: 16 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  errorText: { fontFamily: 'Manrope_400Regular', fontSize: 12, flex: 1, lineHeight: 17 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  successText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, flex: 1 },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  footerHint: { fontFamily: 'Manrope_400Regular', fontSize: 11, textAlign: 'center', marginTop: 8 },
});
