import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import BrandedLoader from '@/components/BrandedLoader';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useJobDetail } from '@/hooks/useJobDetail';
import { useRepostJob } from '@/hooks/useRepostJob';
import PlacesAddressSearch from '@/components/PlacesAddressSearch';
import ServiceAreaLockedFields from '@/components/ServiceAreaLockedFields';
import AddressMapPicker from '@/components/AddressMapPicker';
import useServiceAreaIds from '@/hooks/useServiceAreaIds';
import useMapAvailability from '@/hooks/useMapAvailability';
import { useAddressSelection } from '@/hooks/useAddressSelection';
import { buildCreateJobAddressRequest } from '@/lib/jobAddress';
import {
  addressFieldKeyboard,
  addressFieldMaxLength,
  addressFieldReturnKey,
  isAddressField,
} from '@/lib/addressFields';
import { composeFormattedAddress } from '@/lib/jobCreate';
import {
  canUpdateJobAddress,
  hydrateFromCachedAddress,
  validateJobAddressUpdate,
  type JobAddressUpdateField,
  type JobAddressUpdateValues,
} from '@/lib/jobAddressUpdate';
import { houseNumberTooLong } from '@/lib/mapPin';

/**
 * Edit Job Address — PATCH /api/v1/jobs/{job_id}/address (schema JobAddressUpdate).
 *
 * EDIT-ONLY: reached from Job Details when the loaded job reports it ALREADY has an
 * address and is editable. The form is pre-filled from the cached JobAddressResponse
 * (house_number, street_address, postal_code, landmark, formatted_address, the selected
 * country/county/city, and the map pin latitude/longitude parsed from the response
 * strings), so the user edits existing values rather than blank fields.
 *
 * MAP-PICKER AWARE: the screen exposes latitude/longitude as numeric inputs (and a
 * "map pin" placeholder) so a future map picker can drive them directly. On prefill
 * the cached coordinate STRINGS are parsed via parseCoordinate and passed to the form;
 * on submit they are sent as NUMBERS (the backend returns them as strings on 200, which
 * the caller adopts as the truth — never parses them into the cached object).
 *
 * FULL BODY: the complete JobAddressUpdate object is sent every time (partial bodies are
 * NOT confirmed for this endpoint, so the full-body rule is followed). When the user
 * changes the map pin or address text, formatted_address is kept consistent with the
 * edited location (a fallback is composed only when the user left it blank).
 *
 * AREA: country / county / city are FIXED to the service area and come from
 * useServiceAreaIds — the old country → county → city pickers were removed, so
 * there is exactly ONE mechanism left. The pin (AddressMapPicker) can adjust the
 * stored point; without the native map the stored pair is kept unchanged.
 *
 * SOURCE OF TRUTH: on success the cached job address is replaced by the full 200
 * response (never merged from locally-guessed values), the job list is invalidated, and
 * the user is sent back to Job Details where the refreshed address (and pin) is shown.
 *
 * Submit button is disabled while the request is in flight (double-submission guard), and
 * 422 detail[] is mapped to field-specific messages.
 */
export default function EditJobAddressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const showAlert = useAppAlert();

  const numericId = /^\d+$/.test(id ?? '') ? Number(id) : null;

  const {
    status: jobStatus,
    job,
    serverMessage,
    retry,
  } = useJobDetail(numericId);

  // Form state — initialised from the cached address once the job is ready.
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [houseNumber, setHouseNumber] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [landmark, setLandmark] = useState('');
  const [formattedAddress, setFormattedAddress] = useState('');
  const [formattedTouched, setFormattedTouched] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<JobAddressUpdateField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const { repost, reposting } = useRepostJob();

  // Fixed service area (Tallinn): ids from the public geo endpoints — the only
  // source of country/county/city on this screen (the old pickers are gone).
  const { ids: region } = useServiceAreaIds();
  const { selection, select, moveTo } = useAddressSelection(language);
  const mapAvailable = useMapAvailability();
  const [mapOpen, setMapOpen] = useState(false);

  /** The pin settled: the hook applies the 30 m rule and returns the fields. */
  const handlePinSettle = useCallback(
    async (point: { latitude: number; longitude: number }) => {
      const picked = await moveTo(point);
      if (!picked || !picked.isInTallinn) return;
      setHouseNumber((cur) => picked.fields.houseNumber || cur);
      setStreetAddress((cur) => picked.fields.street || cur);
      setPostalCode((cur) => picked.fields.postalCode || cur);
      setFormattedAddress(picked.formattedAddress || '');
      setLatitude(picked.latitude);
      setLongitude(picked.longitude);
    },
    [moveTo]
  );

  // Prefill ONCE from the cached address so a background refetch can never wipe the
  // user's edits after they have touched the form. A prefill is skipped once the user
  // has changed anything — we keep what they have.
  const prefillDone = useRef(false);

  // Prefill from the cached address: the stored coordinate pair and the text
  // fields. The area ids come from useServiceAreaIds, never from the address.
  useEffect(() => {
    if (!job || job.address == null || prefillDone.current) return;
    const values = hydrateFromCachedAddress(job.address);
    setLatitude(values.latitude);
    setLongitude(values.longitude);
    setHouseNumber(values.houseNumber);
    setStreetAddress(values.streetAddress);
    setPostalCode(values.postalCode);
    setLandmark(values.landmark);
    setFormattedAddress(values.formattedAddress);
    prefillDone.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.address]);

  const clearError = (field: JobAddressUpdateField) => {
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const submit = useCallback(async () => {
    if (!job || reposting) return;

    const values: JobAddressUpdateValues = {
      countryId: region?.countryId ?? null,
      countyId: region?.countyId ?? null,
      cityId: region?.cityId ?? null,
      latitude,
      longitude,
      houseNumber,
      streetAddress,
      postalCode,
      landmark,
      formattedAddress,
    };

    if (houseNumberTooLong(houseNumber)) {
      setFieldErrors({ house_number: t('places_house_too_long') });
      return;
    }

    const validation = validateJobAddressUpdate(values);
    if (!validation.ok) {
      setFieldErrors(
        Object.fromEntries(
          Object.entries(validation.fieldErrors).map(([k, v]) => [k, t(v!)])
        ) as Partial<Record<JobAddressUpdateField, string>>
      );
      return;
    }

    setFormError(null);

    // COORDINATES: keep the stored pair when it is usable, otherwise geocode
    // the edited text (lib/coordinates). A job address without a point is
    // invisible to the nearby feed, so the edit refuses to save one.
    // Coordinates: the place picked in search when the user changed it,
    // otherwise the pair the job address already had. Never a text geocode.
    const coordinates = selection
      ? { latitude: selection.latitude, longitude: selection.longitude }
      : latitude != null && longitude != null
        ? { latitude, longitude }
        : null;
    if (!coordinates) {
      setFormError(t('post_addr_no_coords'));
      return;
    }

    // EDIT = REPOST: PATCHing the address would keep the old bids. The edited
    // address is carried into a NEW job, which is published before the old job
    // is cancelled (hooks/useRepostJob owns the order).
    const address = buildCreateJobAddressRequest(
      {
        ...values,
        countryId: region!.countryId,
        countyId: region!.countyId as number,
        cityId: region!.cityId,
      },
      coordinates
    );

    const outcome = await repost(job, { address }, t('repost_cancel_reason'));

    if (outcome.ok) {
      showAlert({
        title: t('repost_success_title'),
        message: outcome.feeCharged
          ? `${t('repost_success_msg')} ${t('repost_success_fee')}`
          : t('repost_success_msg'),
        icon: 'check-circle',
      });
      router.replace(`/job/${outcome.job.id}` as any);
      return;
    }

    if (outcome.stage === 'busy') return;

    if (outcome.stage === 'invalid') {
      showAlert({
        title: t('repost_create_failed_title'),
        message: t(
          outcome.reason === 'address' ? 'repost_no_address' : 'repost_no_schedule'
        ),
        icon: 'alert-circle',
      });
      return;
    }

    if (outcome.stage === 'create') {
      showAlert({
        title: t('repost_create_failed_title'),
        message: outcome.message ?? t('repost_create_failed_msg'),
        icon: 'alert-triangle',
      });
      return;
    }

    if (outcome.stage === 'publish') {
      showAlert({
        title: t('repost_publish_failed_title'),
        message: outcome.message ?? t('repost_publish_failed_msg'),
        icon: 'alert-triangle',
        buttons: [
          {
            text: t('repost_publish_failed_open'),
            onPress: () => router.replace(`/job/${outcome.draft.id}` as any),
          },
          { text: t('repost_notice_cancel'), style: 'cancel' },
        ],
      });
      return;
    }

    // The new job is live but the old one is not cancelled: open the old job so
    // it can be cancelled manually.
    showAlert({
      title: t('repost_cancel_failed_title'),
      message: outcome.message ?? t('repost_cancel_failed_msg'),
      icon: 'alert-triangle',
      buttons: [
        {
          text: t('repost_cancel_failed_open'),
          onPress: () => router.replace(`/job/${job.id}` as any),
        },
        { text: t('repost_notice_cancel'), style: 'cancel' },
      ],
    });
  }, [
    job,
    reposting,
    region,
    latitude,
    longitude,
    houseNumber,
    streetAddress,
    postalCode,
    landmark,
    formattedAddress,
    repost,
    showAlert,
    t,
    router,
  ]);

  const header = (title: string) => (
    <View style={[styles.header, { backgroundColor: c.background, borderBottomColor: c.border }]}>
      <BackButton />
      <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (numericId === null) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('jobaddr_update_title'))}
        <View style={styles.stateWrap}>
          <Feather name="slash" size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('jobd_unavailable_title')}</Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {t('jobd_unavailable_msg')}
          </Text>
        </View>
      </View>
    );
  }

  if (jobStatus === 'idle' || jobStatus === 'loading') {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <BrandedLoader size={44} />
      </View>
    );
  }

  if (jobStatus !== 'ready' || !job) {
    const unavailable = jobStatus === 'notfound' || jobStatus === 'forbidden';
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('jobaddr_update_title'))}
        <View style={styles.stateWrap}>
          <Feather
            name={unavailable ? 'slash' : 'alert-circle'}
            size={28}
            color={c.destructive}
          />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {unavailable ? t('jobd_unavailable_title') : t('jobd_load_error')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {unavailable
              ? serverMessage ?? t('jobd_unavailable_msg')
              : t('jobd_load_error_sub')}
          </Text>
          <TouchableOpacity style={[styles.stateBtn, { backgroundColor: c.primary }]} onPress={retry}>
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>{t('jobs_retry')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Edit-only: if the job is not editable, or has no address to edit, there is nothing
  // to do here — send the user back to the job.
  if (!canUpdateJobAddress(job)) {
    const missing = !job.address;
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('jobaddr_update_title'))}
        <View style={styles.stateWrap}>
          <Feather name={missing ? 'map-pin' : 'lock'} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {missing ? t('jobaddr_update_exists') : t('editjob_not_editable_title')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {missing
              ? t('jobaddr_update_exists_msg')
              : t('editjob_not_editable_msg')}
          </Text>
          <TouchableOpacity
            style={[styles.stateBtn, { backgroundColor: c.primary }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>
              {t('jobd_back_to_jobs')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // This screen reuses the existing addr_c_* picker/text labels — only the title and
  // the coordinate-specific keys are new.
  const textField = (
    field: JobAddressUpdateField,
    labelKey: string,
    value: string,
    onChange: (v: string) => void,
    numeric = false
  ) => (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, { color: c.text }]}>{t(labelKey as any)}</Text>
      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: c.input,
            color: c.text,
            borderColor: fieldErrors[field] ? c.destructive : c.border,
          },
        ]}
        placeholder={t(field === 'house_number' ? 'addr_c_house_ph' : 'addr_c_placeholder')}
        placeholderTextColor={c.mutedForeground}
        value={value}
        onChangeText={(v) => {
          onChange(v);
          clearError(field);
        }}
        // FIX (address keyboards): House is TEXT ("Akadeemia tee 11/2"), the
        // Apartment field is numeric by default. Both come from ONE setting in
        // lib/addressFields, and neither strips letters.
        keyboardType={isAddressField(field) ? addressFieldKeyboard(field) : numeric ? 'number-pad' : 'default'}
        maxLength={isAddressField(field) ? addressFieldMaxLength(field) : undefined}
        returnKeyType={isAddressField(field) ? addressFieldReturnKey(field) : 'default'}
      />
      {fieldErrors[field] ? (
        <Text style={[styles.error, { color: c.destructive }]}>{fieldErrors[field]}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {header(t('jobaddr_update_title'))}

      {/* FIX (keyboard): the Android window does NOT resize in edge-to-edge
          mode, so the keyboard used to open over the focused input. The shared
          aware scroller (react-native-keyboard-controller, already in the
          installed APK) lifts the focused field above the keyboard and locks
          in tap persistence + dismiss behaviour. */}
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 20 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={12}
      >
        {formError ? (
          <View style={[styles.banner, { backgroundColor: c.card, borderColor: c.destructive }]}>
            <Feather name="alert-triangle" size={14} color={c.destructive} />
            <Text style={[styles.bannerText, { color: c.text }]}>{formError}</Text>
          </View>
        ) : null}

        {/* Search replaces the cascade; the area is fixed and the point comes
            from the picked place (or the stored pair, unchanged). */}
        <PlacesAddressSearch
          mode="edit"
          onSelect={async (placeId, token) => {
            const picked = await select(placeId, token);
            if (picked && picked.isInTallinn) {
              setHouseNumber((cur) => picked.fields.houseNumber || cur);
              setStreetAddress((cur) => picked.fields.street || cur);
              setPostalCode((cur) => picked.fields.postalCode || cur);
              setFormattedAddress(picked.formattedAddress || '');
              setLatitude(picked.latitude);
              setLongitude(picked.longitude);
            }
            return picked;
          }}
          onPlacePinRequest={() => (mapAvailable ? setMapOpen(true) : undefined)}
        />

        {mapAvailable ? (
          <TouchableOpacity
            onPress={() => setMapOpen(true)}
            style={[styles.mapBtn, { borderColor: c.border, backgroundColor: c.card }]}
            accessibilityRole="button"
          >
            <Feather name="map" size={15} color={c.primary} />
            <Text style={[styles.mapBtnText, { color: c.primary }]}>
              {selection || latitude != null ? t('places_pin_action') : t('places_pin_place')}
            </Text>
          </TouchableOpacity>
        ) : null}

        <ServiceAreaLockedFields />

        {/* FIX (address forms): Latitude/Longitude/"Map pin", Landmark and
            "Full address" are GONE from this form. Their state is kept — the
            prefilled cached values (including the parsed coordinates) are
            re-sent unchanged, and landmark/formatted_address empty stay empty
            — matching the schema, which demands none of them (no required[]). */}

        {/* House / Building Number FIRST, Apartment / Office Number below it. */}
        {textField('house_number', 'addr_c_house', houseNumber, setHouseNumber)}
        {/* Apartment / Office Number: numeric keypad by default (see
            lib/addressFields) — this is the app's `street_address` field. */}
        {textField('street_address', 'addr_c_street', streetAddress, setStreetAddress, true)}
        {textField('postal_code', 'addr_c_postal', postalCode, setPostalCode, true)}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: c.primary },
            reposting && styles.submitBtnBusy,
          ]}
          onPress={() => void submit()}
          disabled={reposting}
          activeOpacity={0.85}
        >
          {reposting ? (
            <ActivityIndicator size="small" color={c.primaryForeground} />
          ) : null}
          <Text style={[styles.submitText, { color: c.primaryForeground }]}>
            {reposting ? t('editjob_saving') : t('addr_u_save')}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollViewCompat>

      <AddressMapPicker
        visible={mapOpen}
        initialPoint={
          selection
            ? { latitude: selection.latitude, longitude: selection.longitude }
            : latitude != null && longitude != null
              ? { latitude, longitude }
              : null
        }
        addressText={selection?.formattedAddress ?? null}
        outside={selection?.isInTallinn === false}
        busy={false}
        onSettle={handlePinSettle}
        onClose={() => setMapOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18, flex: 1, textAlign: 'center' },
  headerSpacer: { width: 36 },
  scroll: { padding: 20, paddingBottom: 60 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginTop: 16, marginBottom: 8 },
  fieldWrap: { marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: 'Manrope_400Regular',
    fontSize: 14,
  },
  error: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 4 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 6, lineHeight: 16 },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  bannerText: { fontFamily: 'Manrope_400Regular', fontSize: 12, flex: 1, lineHeight: 18 },
  submitBtn: {
    marginTop: 28,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnBusy: { opacity: 0.6 },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16, textAlign: 'center' },
  stateSub: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  stateBtn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  stateBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 12,
  },
  mapBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
});