/**
 * hooks/useMapAvailability.ts — can this build show the native map?
 *
 * TRUE only when the native map view manager is registered AND the Maps key is
 * configured (lib/mapPin.isMapAvailable). On an APK built without the map, or a
 * bundle with no key, this is false and the address screens fall back to search
 * + fields — the app never imports a native view it does not have.
 *
 * ── WHICH NAME ────────────────────────────────────────────────────────────
 * react-native-maps registers a DIFFERENT view manager per architecture:
 *   • New Architecture (Fabric, the default on this SDK): `RNMapsMapView` /
 *     `RNMapsGoogleMapView` (src/specs/NativeComponentMapView.ts).
 *   • Old Architecture (Paper): `AIRMap`.
 * Every name is checked, so the picker works on both.
 *
 * ── WHICH API ─────────────────────────────────────────────────────────────
 * `UIManager.getViewManagerConfig` is not reliable on React Native 0.86: the
 * bridgeless UIManager only answers it when the native ViewConfig interop layer
 * is on (otherwise it raises a soft error and returns null). The supported
 * question is `UIManager.hasViewManagerConfig`, which asks the native component
 * registry directly. That is tried first; `getViewManagerConfig` stays as the
 * fallback for older React Native.
 */

import { useMemo } from 'react';
import { UIManager } from 'react-native';
import { MAPS_CONFIGURED } from '@/config/places';
import { isMapAvailable } from '@/lib/mapPin';

/** Every name react-native-maps can register its map view under. */
const MAP_VIEW_MANAGER_NAMES = ['RNMapsMapView', 'RNMapsGoogleMapView', 'AIRMap'] as const;

/**
 * true = registered, false = definitively not registered,
 * null = this React Native offers no way to ask.
 */
function viewManagerRegistered(name: string): boolean | null {
  const manager = UIManager as unknown as {
    hasViewManagerConfig?: (viewManagerName: string) => boolean;
    getViewManagerConfig?: (viewManagerName: string) => unknown;
  };
  try {
    if (typeof manager.hasViewManagerConfig === 'function') {
      return manager.hasViewManagerConfig(name) === true;
    }
    if (typeof manager.getViewManagerConfig === 'function') {
      return manager.getViewManagerConfig(name) != null;
    }
  } catch {
    return null;
  }
  return null;
}

function viewManagerPresent(): boolean {
  let answered = false;
  for (const name of MAP_VIEW_MANAGER_NAMES) {
    const registered = viewManagerRegistered(name);
    if (registered === true) return true;
    if (registered === false) answered = true;
  }
  // No registry API to ask: the key plus a loadable module is the best evidence.
  return !answered;
}

export default function useMapAvailability(): boolean {
  // The view manager registry does not change while the app runs.
  return useMemo(() => isMapAvailable(viewManagerPresent(), MAPS_CONFIGURED), []);
}
