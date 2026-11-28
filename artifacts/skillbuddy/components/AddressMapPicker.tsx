/**
 * components/AddressMapPicker.tsx — the ONE map picker every address surface
 * uses (profile add/edit, the post-a-job address step, both job-address screens).
 *
 * ── WHY A MODAL ────────────────────────────────────────────────────────────
 * It is a full-screen modal, never a block inside the form's ScrollView. A
 * vertical ScrollView steals the vertical drag from a map, which makes panning
 * unusable on Android. Living in its own window means the pan/pinch gestures
 * belong entirely to the map, the form keeps scrolling normally underneath, and
 * nothing has to fight for the touch.
 *
 * ── SAFETY ─────────────────────────────────────────────────────────────────
 * react-native-maps is loaded through `loadMaps()`: a runtime `require` inside a
 * try/catch, executed ONLY after `useMapAvailability()` confirmed both the
 * native view manager ("AIRMap") and the Maps key exist. Without the native
 * module (an older APK) or without the key, the component renders nothing at
 * all and the screens keep their search + manual path. The APK that crashed on
 * startup did so because the native view was autolinked with no key; here the
 * view is never even constructed in that state.
 *
 * ── PIN ────────────────────────────────────────────────────────────────────
 * ONE fixed pin is painted over the centre of the map (pointerEvents="none");
 * the map moves underneath it. Only a GESTURE-end region change is accepted
 * (regionChangeIsGesture), so `animateToRegion` — opening on a saved point or
 * pressing Re-centre — never fires a reverse geocode.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import useMapAvailability from '@/hooks/useMapAvailability';
import {
  MAP_CITY_ZOOM,
  MAP_FALLBACK_CENTER,
  MAP_INITIAL_ZOOM,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  PIN_REVERSE_DEBOUNCE_MS,
  type LatLng,
} from '@/config/places';
import { regionChangeIsGesture } from '@/lib/mapPin';

/** Rough latitudeDelta for a zoom level (Google style, at Tallinn's latitude). */
function deltaForZoom(zoom: number): number {
  return 360 / Math.pow(2, zoom + 1);
}

type MapsModule = typeof import('react-native-maps');

let cachedMaps: MapsModule | null | undefined;

/** Lazy, guarded react-native-maps load — never at module scope. */
function loadMaps(): MapsModule | null {
  if (cachedMaps !== undefined) return cachedMaps;
  try {
    // Metro resolves this statically but only RUNS it here, after the guard.
    cachedMaps = require('react-native-maps') as MapsModule;
  } catch {
    cachedMaps = null;
  }
  return cachedMaps;
}

/** Dark map style — applied only in dark mode, so the map matches the app. */
const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#1b1b1b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9e9e9e' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1b1b1b' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2c2c2c' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#232323' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1f2a22' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#3a3a3a' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#444444' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#4d4d4d' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2a2a2a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#12232b' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#5b7c88' }] },
];

export interface AddressMapPickerProps {
  visible: boolean;
  /** Camera start: selection / stored coordinates, or null for "place the pin". */
  initialPoint: LatLng | null;
  /** Live result from the parent's selection (updates as the pin settles). */
  addressText?: string | null;
  /** The pin's last result was outside Tallinn. */
  outside?: boolean;
  /** The pin sits somewhere with no street/building. */
  noAddress?: boolean;
  /** A reverse geocode for the current pin is in flight. */
  busy?: boolean;
  /** Called on gesture end (debounced, one call per settle). */
  onSettle: (point: LatLng) => void;
  onClose: () => void;
}

export default function AddressMapPicker({
  visible,
  initialPoint,
  addressText,
  outside = false,
  noAddress = false,
  busy = false,
  onSettle,
  onClose,
}: AddressMapPickerProps) {
  const insets = useSafeAreaInsets();
  const { colors: c, theme } = useTheme();
  const { t } = useLanguage();
  const mapAvailable = useMapAvailability();

  const mapRef = useRef<any>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;

  const start = useMemo<LatLng>(() => initialPoint ?? MAP_FALLBACK_CENTER, [initialPoint]);
  const startZoom = initialPoint ? MAP_INITIAL_ZOOM : MAP_CITY_ZOOM;

  const [point, setPoint] = useState<LatLng>(start);

  // Opening the picker always lands on the current selection/stored point
  // (or the city centre). animateToRegion is programmatic, so the pin does not
  // reverse geocode just because the camera moved.
  useEffect(() => {
    if (!visible) return;
    setPoint(start);
    const map = mapRef.current;
    if (map && typeof map.animateToRegion === 'function') {
      map.animateToRegion(
        {
          latitude: start.latitude,
          longitude: start.longitude,
          latitudeDelta: deltaForZoom(startZoom),
          longitudeDelta: deltaForZoom(startZoom),
        },
        0
      );
    }
  }, [visible, start, startZoom]);

  const clearTimer = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const handleRegionComplete = useCallback(
    (region: { latitude: number; longitude: number }, details?: { isGesture?: boolean }) => {
      // Programmatic camera moves (open, re-centre) are not edits.
      if (!regionChangeIsGesture(details)) return;
      const next: LatLng = { latitude: region.latitude, longitude: region.longitude };
      setPoint(next);
      clearTimer();
      // One request per settle: the timer is the only caller, and each new
      // settle cancels the pending one.
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        settleRef.current(next);
      }, PIN_REVERSE_DEBOUNCE_MS);
    },
    [clearTimer]
  );

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (!map || typeof map.animateToRegion !== 'function') return;
    map.animateToRegion(
      {
        latitude: start.latitude,
        longitude: start.longitude,
        latitudeDelta: deltaForZoom(startZoom),
        longitudeDelta: deltaForZoom(startZoom),
      },
      300
    );
  }, [start, startZoom]);

  const close = useCallback(() => {
    clearTimer();
    onClose();
  }, [clearTimer, onClose]);

  if (!mapAvailable) return null;

  const maps = loadMaps();
  if (!maps) return null;

  const MapView = ((maps as unknown as { default?: unknown }).default ?? maps) as React.ComponentType<any>;
  const PROVIDER_GOOGLE = (maps as unknown as { PROVIDER_GOOGLE?: string }).PROVIDER_GOOGLE;

  const pinColor = outside ? c.destructive : c.primary;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
          <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
            {t('places_pin_title')}
          </Text>
          <TouchableOpacity
            onPress={close}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t('action_cancel')}
          >
            <Feather name="x" size={20} color={c.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.mapWrap}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={PROVIDER_GOOGLE}
            initialRegion={{
              latitude: start.latitude,
              longitude: start.longitude,
              latitudeDelta: deltaForZoom(startZoom),
              longitudeDelta: deltaForZoom(startZoom),
            }}
            onRegionChangeComplete={handleRegionComplete}
            rotateEnabled={false}
            pitchEnabled={false}
            toolbarEnabled={false}
            showsUserLocation={false}
            showsMyLocationButton={false}
            showsCompass={false}
            showsBuildings
            minZoomLevel={MAP_MIN_ZOOM}
            maxZoomLevel={MAP_MAX_ZOOM}
            loadingEnabled
            loadingBackgroundColor={c.background}
            loadingIndicatorColor={c.primary}
            customMapStyle={theme === 'dark' ? DARK_MAP_STYLE : []}
          />

          {/* FIXED CENTRE PIN — its tip is exactly at the map centre. */}
          <View pointerEvents="none" style={styles.pinWrap}>
            <Feather name="map-pin" size={40} color={pinColor} style={styles.pinIcon} />
            <View style={[styles.pinDot, { backgroundColor: pinColor }]} />
          </View>

          <TouchableOpacity
            onPress={recenter}
            style={[styles.recenter, { backgroundColor: c.surface, borderColor: c.border }]}
            accessibilityRole="button"
            accessibilityLabel={t('places_recenter')}
          >
            <Feather name="crosshair" size={15} color={c.primary} />
            <Text style={[styles.recenterText, { color: c.primary }]}>{t('places_recenter')}</Text>
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: c.surface,
              borderTopColor: c.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={styles.statusRow}>
            {busy ? (
              <Feather name="map-pin" size={15} color={c.mutedForeground} />
            ) : (
              <Feather
                name={outside ? 'alert-circle' : noAddress ? 'alert-triangle' : 'check-circle'}
                size={15}
                color={outside ? c.destructive : noAddress ? c.mutedForeground : c.primary}
              />
            )}
            <Text
              style={[
                styles.statusText,
                { color: outside ? c.destructive : c.text },
              ]}
              numberOfLines={2}
            >
              {outside
                ? t('places_pin_outside')
                : noAddress
                  ? t('places_no_address_here')
                  : addressText || t('places_pin_no_address_yet')}
            </Text>
          </View>

          <Text style={[styles.helper, { color: c.mutedForeground }]}>{t('places_pin_helper')}</Text>
          <Text style={[styles.coords, { color: c.mutedForeground }]}>
            {`${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`}
          </Text>

          <TouchableOpacity
            onPress={close}
            disabled={outside || busy}
            style={[
              styles.useBtn,
              { backgroundColor: c.primary, opacity: outside || busy ? 0.5 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('places_pin_use')}
          >
            <Text style={[styles.useText, { color: c.primaryForeground }]}>{t('places_pin_use')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const PIN_SIZE = 40;

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitle: { flex: 1, fontFamily: 'Manrope_700Bold', fontSize: 17 },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  mapWrap: { flex: 1, overflow: 'hidden' },
  pinWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: PIN_SIZE,
    height: PIN_SIZE,
    marginLeft: -PIN_SIZE / 2,
    // The Feather pin's tip is at the bottom of its box: lift the box by its
    // own height so the tip lands on the centre point.
    marginTop: -PIN_SIZE,
    alignItems: 'center',
  },
  pinIcon: { textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  pinDot: {
    position: 'absolute',
    bottom: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
    opacity: 0.9,
  },
  recenter: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  recenterText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, gap: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  statusText: { flex: 1, fontFamily: 'Manrope_600SemiBold', fontSize: 13, lineHeight: 19 },
  helper: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 17 },
  coords: { fontFamily: 'Manrope_400Regular', fontSize: 10 },

  useBtn: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 2 },
  useText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
});
