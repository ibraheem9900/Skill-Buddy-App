/**
 * lib/mapPin.ts — the pure rules of the map pin.
 *
 * No React, no react-native-maps, no fetch: every rule the pin obeys (the 30 m
 * address-refresh threshold, keeping a house number Google does not know, the
 * gesture filter, the map-availability guard, the 20-character house number) is
 * here and unit tested in lib/__tests__/addressMap.test.ts.
 */

import { ADDRESS_REFRESH_MIN_METERS, type LatLng } from '../config/places';
import { distanceMeters, type AddressFields } from './places';

/** The live backend's `house_number` maximum. */
export const HOUSE_NUMBER_MAX_LENGTH = 20;

/** True when the value cannot be sent to `house_number` (max 20). */
export function houseNumberTooLong(value: string): boolean {
  return value.trim().length > HOUSE_NUMBER_MAX_LENGTH;
}

/**
 * Should moving the pin re-resolve the address text?
 *
 * false → only the coordinates change (`pin_adjusted`), the typed address stays.
 * true  → reverse geocode and let street / house / postal follow the pin.
 * No previous point at all means there is nothing to preserve, so it refreshes.
 */
export function shouldRefreshAddress(
  lastResolved: LatLng | null | undefined,
  pin: LatLng,
  minMeters: number = ADDRESS_REFRESH_MIN_METERS
): boolean {
  if (!lastResolved) return true;
  return distanceMeters(lastResolved, pin) >= minMeters;
}

/**
 * Reverse-geocoded fields merged into what the form already had.
 *
 * A house number Google does not return is KEPT (the user may have typed it or
 * the previous street-level result had it) — it is never blanked by a street-
 * only pin. Same for the postal code. A field Google does know wins.
 */
export function mergePinFields(
  previous: AddressFields,
  incoming: AddressFields | null | undefined
): AddressFields {
  if (!incoming) return { ...previous };
  return {
    street: incoming.street || previous.street,
    houseNumber: incoming.houseNumber || previous.houseNumber,
    postalCode: incoming.postalCode || previous.postalCode,
  };
}

/**
 * Did the user move the map, or did the app animate the camera?
 *
 * Only gestures may trigger a reverse geocode: `animateToRegion` (re-centre,
 * opening on a saved point) fires onRegionChangeComplete too, with
 * `isGesture: false`.
 */
export function regionChangeIsGesture(
  details: { isGesture?: boolean } | null | undefined
): boolean {
  return details?.isGesture === true;
}

/**
 * The runtime map guard: the native view manager must exist AND the Maps key
 * must be configured. Anything else (an older APK without the native module, a
 * build with no key, the web bundle) → false, and the address flow keeps the
 * search + manual fallback instead of crashing.
 */
export function isMapAvailable(viewManagerPresent: boolean, keyPresent: boolean): boolean {
  return viewManagerPresent === true && keyPresent === true;
}

/** A postal code is still missing → one reverse geocode may fill it. */
export function needsPostalCode(fields: AddressFields | null | undefined): boolean {
  return (fields?.postalCode ?? '').trim().length === 0;
}
