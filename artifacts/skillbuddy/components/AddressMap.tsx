/**
 * components/AddressMap.tsx — the always-visible Google map of the address sheet.
 *
 * ── WHY INLINE (NOT A MODAL) ───────────────────────────────────────────────
 * The map is part of the screen from the moment it opens: search bar on top,
 * map filling the body, panel at the bottom. It is NOT inside a ScrollView, so
 * its pan/pinch gestures belong to the map and never fight the sheet.
 *
 * ── PIN ────────────────────────────────────────────────────────────────────
 * A FIXED pin is painted over the centre of the map (pointerEvents="none"); the
 * map moves underneath it, exactly like Google Maps / Uber. While the user drags,
 * the pin is lifted; when the gesture ends the screen is told the new centre
 * (once, after PIN_REVERSE_DEBOUNCE_MS) and reverse geocodes it.
 * Only GESTURE region changes count: our own `animateTo` is programmatic.
 *
 * ── SAFETY ─────────────────────────────────────────────────────────────────
 * react-native-maps is required lazily after `useMapAvailability()` confirmed
 * both the native view manager and the Maps key, so an older APK without the
 * native module renders the fallback card instead of crashing.
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import useMapAvailability from '@/hooks/useMapAvailability';
import {
  MAP_CITY_ZOOM,
  MAP_FALLBACK_CENTER,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  PIN_REVERSE_DEBOUNCE_MS,
  type LatLng,
} from '@/config/places';
import { regionChangeIsGesture } from '@/lib/mapPin';

/** Rough latitudeDelta for a zoom level (Google style, at Tallinn's latitude). */
export function deltaForZoom(zoom: number): number {
  return 360 / Math.pow(2, zoom + 1);
}

type MapsModule = typeof import('react-native-maps');

let cachedMaps: MapsModule | null | undefined;

function loadMaps(): MapsModule | null {
  if (cachedMaps !== undefined) return cachedMaps;
  try {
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

export interface AddressMapHandle {
  /** Programmatic camera move — never treated as a user edit. */
  animateTo: (point: LatLng, zoom?: number) => void;
}

export interface AddressMapProps {
  /** Camera target on first render (a picked point, a saved point, or null). */
  initialPoint?: LatLng | null;
  /** The map settled (gesture end) on these coordinates. */
  onSettle: (point: LatLng) => void;
  /** A gesture started — the sheet collapses its panel while dragging. */
  onGestureStart?: () => void;
  /** Painted red when the current point is outside the service area. */
  outside?: boolean;
}

const AddressMap = forwardRef<AddressMapHandle, AddressMapProps>(function AddressMap(
  { initialPoint = null, onSettle, onGestureStart, outside = false },
  ref
) {
  const { colors: c, theme } = useTheme();
  const { t } = useLanguage();
  const mapAvailable = useMapAvailability();

  const mapRef = useRef<any>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;
  const gestureStartRef = useRef(onGestureStart);
  gestureStartRef.current = onGestureStart;

  const start = useMemo<LatLng>(() => initialPoint ?? MAP_FALLBACK_CENTER, [initialPoint]);
  const startZoom = initialPoint ? MAP_CITY_ZOOM + 3 : MAP_CITY_ZOOM;

  const [point, setPoint] = useState<LatLng>(start);
  const [usingMyLocation, setUsingMyLocation] = useState(false);
  const lift = useRef(new Animated.Value(0)).current;

  const animate = useCallback((target: LatLng, zoom: number) => {
    const map = mapRef.current;
    if (!map || typeof map.animateToRegion !== 'function') return;
    map.animateToRegion(
      {
        latitude: target.latitude,
        longitude: target.longitude,
        latitudeDelta: deltaForZoom(zoom),
        longitudeDelta: deltaForZoom(zoom),
      },
      350
    );
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      animateTo: (target: LatLng, zoom = 17) => {
        setPoint(target);
        animate(target, zoom);
      },
    }),
    [animate]
  );

  // `initialRegion` covers the first render; later moves go through animateTo()
  // so a settled pin never snaps the camera back.

  const clearTimer = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const handleRegionComplete = useCallback(
    (region: { latitude: number; longitude: number }, details?: { isGesture?: boolean }) => {
      Animated.spring(lift, { toValue: 0, useNativeDriver: true, friction: 7 }).start();
      // Programmatic camera moves are not edits.
      if (!regionChangeIsGesture(details)) return;
      const next: LatLng = { latitude: region.latitude, longitude: region.longitude };
      setPoint(next);
      clearTimer();
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        settleRef.current(next);
      }, PIN_REVERSE_DEBOUNCE_MS);
    },
    [clearTimer, lift]
  );

  /**
   * "My current location" is only offered when the app ALREADY holds the
   * permission — we never prompt from this screen.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!cancelled) setUsingMyLocation(permission.status === 'granted');
      } catch {
        if (!cancelled) setUsingMyLocation(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const goToMyLocation = useCallback(async () => {
    try {
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const target = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setPoint(target);
      animate(target, 17);
      settleRef.current(target);
    } catch {
      // No fix: the map stays where it is.
    }
  }, [animate]);

  if (!mapAvailable) {
    return (
      <View style={[styles.unavailable, { backgroundColor: c.card, borderColor: c.border }]}>
        <Feather name="map" size={22} color={c.mutedForeground} />
        <Text style={[styles.unavailableText, { color: c.mutedForeground }]}>
          {t('places_map_unavailable')}
        </Text>
      </View>
    );
  }

  const maps = loadMaps();
  if (!maps) {
    return (
      <View style={[styles.unavailable, { backgroundColor: c.card, borderColor: c.border }]}>
        <Feather name="map" size={22} color={c.mutedForeground} />
        <Text style={[styles.unavailableText, { color: c.mutedForeground }]}>
          {t('places_map_unavailable')}
        </Text>
      </View>
    );
  }

  const MapView = ((maps as unknown as { default?: unknown }).default ?? maps) as React.ComponentType<any>;
  const PROVIDER_GOOGLE = (maps as unknown as { PROVIDER_GOOGLE?: string }).PROVIDER_GOOGLE;
  const pinColor = outside ? c.destructive : c.primary;

  return (
    <View style={styles.wrap}>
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
        onPanDrag={() => {
          gestureStartRef.current?.();
        }}
        onRegionChange={() => {
          Animated.spring(lift, { toValue: -14, useNativeDriver: true, friction: 7 }).start();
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

      {/* FIXED CENTRE PIN — tip exactly at the map centre, lifted while panning. */}
      <View pointerEvents="none" style={styles.pinWrap}>
        <Animated.View style={{ transform: [{ translateY: lift }] }}>
          <Feather name="map-pin" size={42} color={pinColor} style={styles.pinIcon} />
          <View style={[styles.pinDot, { backgroundColor: pinColor }]} />
        </Animated.View>
      </View>

      {usingMyLocation ? (
        <TouchableOpacity
          onPress={() => void goToMyLocation()}
          style={[styles.locate, { backgroundColor: c.surface, borderColor: c.border }]}
          accessibilityRole="button"
          accessibilityLabel={t('places_my_location')}
        >
          <Feather name="crosshair" size={17} color={c.primary} />
        </TouchableOpacity>
      ) : null}

      {/* P1-D — the raw "59.43651, 24.75246" chip is gone from the UI. The
          coordinates stay in state (and in the saved payload); they are simply
          no longer printed on the map. */}
    </View>
  );
});

export default AddressMap;

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden' },
  unavailable: {
    flex: 1,
    margin: 16,
    borderWidth: 1,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 20,
  },
  unavailableText: { fontFamily: 'Manrope_400Regular', fontSize: 12, textAlign: 'center', lineHeight: 17 },
  pinWrap: {
    position: 'absolute',
    top: '50%',
    left: 0,
    right: 0,
    marginTop: -42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinIcon: { textAlign: 'center' },
  pinDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    alignSelf: 'center',
    marginTop: -3,
  },
  locate: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coords: {
    position: 'absolute',
    left: 12,
    bottom: 14,
    fontFamily: 'Manrope_400Regular',
    fontSize: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
