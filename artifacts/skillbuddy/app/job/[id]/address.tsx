import React, { useCallback, useRef, useState } from 'react';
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
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import BrandedLoader from '@/components/BrandedLoader';
import { useJobDetail } from '@/hooks/useJobDetail';
import { invalidateJobList } from '@/hooks/useJobList';
import { authApi } from '@/services/api';
import { firstErrorMessage } from '@/lib/jobList';
import PlacesAddressSearch from '@/components/PlacesAddressSearch';
import ServiceAreaLockedFields from '@/components/ServiceAreaLockedFields';
import AddressMapPicker from '@/components/AddressMapPicker';
import useServiceAreaIds from '@/hooks/useServiceAreaIds';
import useMapAvailability from '@/hooks/useMapAvailability';
import { useAddressSelection } from '@/hooks/useAddressSelection';
import {
  addressFieldKeyboard,
  addressFieldMaxLength,
  addressFieldReturnKey,
  isAddressField,
} from '@/lib/addressFields';
import {
  buildCreateJobAddressRequest,
  canAddJobAddress,
  jobHasAddress,
  mapJobAddressErrors,
  selectCity,
  selectCountry,
  selectCounty,
  validateJobAddress,
  type JobAddressField,
} from '@/lib/jobAddress';
import { houseNumberTooLong } from '@/lib/mapPin';

/**
 * Add Job Address — POST /api/v1/jobs/{job_id}/address (schema JobAddressCreate).
 *
 * Reached from Job Details when the loaded job reports NO address and is
 * editable. Country / County / City are FIXED to the service area and come from
 * useServiceAreaIds (the public geo endpoints) — the old country → county → city
 * pickers were removed, so there is exactly ONE mechanism left.
 *
 * CREATE-ONLY: this screen never edits an existing address (that is
 * PATCH /jobs/{job_id}/address, a separate task), so it refuses to POST when
 * the job already has one — it says so and sends the user back.
 *
 * COORDINATES come from the place picked in Google search or from the map pin
 * (AddressMapPicker). A job address without a point is invisible to the nearby
 * feed, so saving still requires one; without the native map the search is the
 * only source and the screen behaves exactly as before.
 */
export default function AddJobAddressScreen() {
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
    refetch,
    applyJob,
  } = useJobDetail(numericId);

  const [houseNumber, setHouseNumber] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [landmark, setLandmark] = useState('');
  const [formattedAddress, setFormattedAddress] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<JobAddressField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The service area is FIXED (Tallinn only): its backend ids come from the
  // public geo endpoints and are the ONLY source of country/county/city here
  // (the old country → county → city pickers were removed with this change).
  const { ids: region } = useServiceAreaIds();
  const { selection, select, moveTo } = useAddressSelection(language);
  const mapAvailable = useMapAvailability();
  const [mapOpen, setMapOpen] = useState(false);
  const inFlight = useRef(false);

  /** The pin settled: the hook applies the 30 m rule and returns the fields. */
  const handlePinSettle = useCallback(
    async (point: { latitude: number; longitude: number }) => {
      const picked = await moveTo(point);
      if (!picked || !picked.isInTallinn) return;
      setHouseNumber((cur) => picked.fields.houseNumber || cur);
      setStreetAddress((cur) => picked.fields.street || cur);
      setPostalCode((cur) => picked.fields.postalCode || cur);
      setFormattedAddress(picked.formattedAddress || '');
    },
    [moveTo]
  );

  const clearError = (field: JobAddressField) => {
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const submit = useCallback(async () => {
    if (!job || submitting || inFlight.current) return;

    const values = {
      countryId: region?.countryId ?? null,
      countyId: region?.countyId ?? null,
      cityId: region?.cityId ?? null,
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

    const validation = validateJobAddress(values);
    if (!validation.ok) {
      setFieldErrors(
        Object.fromEntries(
          Object.entries(validation.fieldErrors).map(([k, v]) => [k, t(v!)])
        ) as Partial<Record<JobAddressField, string>>
      );
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setFormError(null);

    // COORDINATES: the job's address needs a real point or no provider within
    // the radius can ever see the job (the feed is distance-matched). Resolve
    // it from the address text (lib/coordinates) and refuse to save a job
    // address without one — with a message the user can retry.
    // Coordinates come from the place picked in search — never from a
    // geocode of the typed text any more.
    const coordinates = selection
      ? { latitude: selection.latitude, longitude: selection.longitude }
      : null;
    if (!coordinates) {
      inFlight.current = false;
      setSubmitting(false);
      setFormError(t('post_addr_no_coords'));
      return;
    }

    // The ids are non-null once validated.
    const payload = buildCreateJobAddressRequest(
      {
        ...values,
        countryId: region!.countryId,
        countyId: region!.countyId as number,
        cityId: region!.cityId,
      },
      coordinates
    );

    try {
      const { data: createdAddress } = await authApi.createJobAddress(job.id, payload);
      // The 201 body IS the address object, so it is adopted directly — the
      // address in app state comes from the server's response, never from the
      // values typed on this screen.
      invalidateJobList();
      applyJob({ ...job, address: createdAddress });
      setSubmitting(false);
      showAlert({
        title: t('addr_c_success_title'),
        message: t('addr_c_success_msg'),
        icon: 'check-circle',
        buttons: [{ text: t('post_view_job'), onPress: () => router.back() }],
      });
      // Reconcile anything else the server recalculated as a side effect
      // (status, history, flags) without blocking the confirmation.
      void refetch();
    } catch (err: any) {
      setSubmitting(false);
      const status: number | undefined = err?.response?.status;
      const backendMessage = firstErrorMessage(err?.response?.data);

      if (status === 401) {
        showAlert({
          title: t('post_err_session_title'),
          message: t('post_err_session_msg'),
          icon: 'lock',
        });
        router.replace('/(auth)/login' as any);
      } else if (status === 422) {
        const mapped = mapJobAddressErrors(err?.response?.data?.detail);
        setFieldErrors(mapped.fieldErrors);
        setFormError(mapped.formErrors[0] ?? null);
      } else if (status === 404) {
        setFormError(backendMessage ?? t('pub_err_notfound'));
      } else if (status === 409 || status === 400) {
        // Most likely "this job already has an address" — it cannot be created
        // twice, and editing belongs to a different endpoint.
        setFormError(backendMessage ?? t('jobaddr_exists'));
      } else {
        setFormError(backendMessage ?? t('addr_c_err_network'));
      }
      // The job may have changed underneath us (assigned / cancelled / already
      // given an address); re-read it so the screen reflects the truth.
      void refetch();
    } finally {
      inFlight.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, submitting, region, houseNumber, streetAddress, postalCode, landmark, formattedAddress, showAlert, t, router, refetch]);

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
        {header(t('jobaddr_title'))}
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
        {header(t('jobaddr_title'))}
        <View style={styles.stateWrap}>
          <Feather name={unavailable ? 'slash' : 'alert-circle'} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {unavailable ? t('jobd_unavailable_title') : t('jobd_load_error')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {unavailable ? serverMessage ?? t('jobd_unavailable_msg') : t('jobd_load_error_sub')}
          </Text>
          <TouchableOpacity style={[styles.stateBtn, { backgroundColor: c.primary }]} onPress={retry}>
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>
              {t('jobs_retry')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Already has an address, or is not editable: this endpoint is create-only,
  // so there is nothing to do here. Send the user back to the job.
  if (!canAddJobAddress(job)) {
    const existing = jobHasAddress(job);
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('jobaddr_title'))}
        <View style={styles.stateWrap}>
          <Feather name={existing ? 'map-pin' : 'lock'} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {existing ? t('jobaddr_exists') : t('editjob_not_editable_title')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {existing ? t('jobaddr_exists_msg') : t('editjob_not_editable_msg')}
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

  const textField = (
    field: JobAddressField,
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
          { backgroundColor: c.input, color: c.text, borderColor: fieldErrors[field] ? c.destructive : c.border },
        ]}
        placeholder={t(field === 'house_number' ? 'addr_c_house_ph' : 'addr_c_placeholder')}
        placeholderTextColor={c.mutedForeground}
        value={value}
        onChangeText={(v) => {
          onChange(v);
          clearError(field);
        }}
        // FIX (address keyboards): House is TEXT, Apartment numeric — ONE
        // setting in lib/addressFields; letters are never stripped.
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
      {header(t('jobaddr_title'))}

      {/* FIX (keyboard): in edge-to-edge mode the Android window does not
          resize, so the shared aware scroller keeps the focused field above
          the keyboard. */}
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingBottom: styles.scroll.paddingBottom + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={12}
      >
        {formError ? (
          <View style={[styles.banner, { backgroundColor: c.card, borderColor: c.destructive }]}>
            <Feather name="alert-triangle" size={14} color={c.destructive} />
            <Text style={[styles.bannerText, { color: c.text }]}>{formError}</Text>
          </View>
        ) : null}

        {/* Address search replaces the old country → county → city cascade: the
            service area is fixed and the exact point comes from the pick or
            from the pinned map location. */}
        <PlacesAddressSearch
          mode="add"
          onSelect={async (placeId, token) => {
            const picked = await select(placeId, token);
            if (picked && picked.isInTallinn) {
              setHouseNumber((cur) => picked.fields.houseNumber || cur);
              setStreetAddress((cur) => picked.fields.street || cur);
              setPostalCode((cur) => picked.fields.postalCode || cur);
              setFormattedAddress(picked.formattedAddress || '');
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
              {selection ? t('places_pin_action') : t('places_pin_place')}
            </Text>
          </TouchableOpacity>
        ) : null}

        <ServiceAreaLockedFields />

        {textField('house_number', 'addr_c_house', houseNumber, setHouseNumber)}
        {textField('street_address', 'addr_c_street', streetAddress, setStreetAddress, true)}
        {textField('postal_code', 'addr_c_postal', postalCode, setPostalCode, true)}
        {textField('landmark', 'addr_c_landmark', landmark, setLandmark)}
        {textField(
          'formatted_address',
          'addr_c_formatted',
          formattedAddress,
          setFormattedAddress
        )}
        <Text style={[styles.hint, { color: c.mutedForeground }]}>
          {t('addr_c_formatted_hint')}
        </Text>

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: c.primary },
            submitting && styles.submitBtnBusy,
          ]}
          onPress={() => void submit()}
          disabled={submitting}
          activeOpacity={0.85}
        >
          {submitting ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
          <Text style={[styles.submitText, { color: c.primaryForeground }]}>
            {submitting ? t('editjob_saving') : t('addr_c_save')}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollViewCompat>

      <AddressMapPicker
        visible={mapOpen}
        initialPoint={
          selection ? { latitude: selection.latitude, longitude: selection.longitude } : null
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
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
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
