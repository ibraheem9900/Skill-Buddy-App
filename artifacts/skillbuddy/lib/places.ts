/**
 * lib/places.ts — pure address logic shared by the screens, the service and
 * the dev test panel. No React, no fetch, no env: every rule here is unit
 * tested in plain node (lib/__tests__/places.test.ts).
 */

import {
  ACTIVE_SERVICE_AREA,
  MAX_SUGGESTIONS_SHOWN,
  type LatLng,
  type PlacesRectangle,
  type ServiceArea,
} from '../config/places';

/* ─────────────────────────────────────────────────────────── Google types ── */

/** One `addressComponents[]` entry as Places API (New) returns it. */
export interface AddressComponent {
  longText: string;
  shortText: string;
  types: string[];
}

/** Place Details (New) reduced to the four requested fields. */
export interface PlaceDetails {
  id: string;
  formattedAddress: string;
  location: LatLng;
  components: AddressComponent[];
  /** Google's own viewport for the place, when the panel asks for it. */
  viewport?: PlacesRectangle;
}

export interface PlaceSuggestion {
  placeId: string;
  /** Bold first line. */
  primary: string;
  /** Muted second line ("Tallinn, Estonia"). */
  secondary: string;
  /** Raw types of the prediction, useful for debugging in the dev panel. */
  types: string[];
}

/**
 * What the address form needs from Google — ALL of it derived, never typed.
 * `city`/`county` are optional so older callers (and the pin merge) keep
 * working while the read-only summary can show them.
 */
export interface AddressFields {
  street: string;
  houseNumber: string;
  postalCode: string;
  /** locality / postal_town, as Google spells it. */
  city?: string;
  /** administrative_area_level_1, as Google spells it. */
  county?: string;
}

/* ────────────────────────────────────────────────────────────────── area ── */

/** Case/space/diacritic-tolerant comparison for city names. */
export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    // Drop combining marks so "Nõmme" matches "nomme" typed by a tester.
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** App language (en/de/et/lv/lt) → Google `languageCode`. All five are supported. */
export function placesLanguage(appLanguage: string): string {
  switch (appLanguage) {
    case 'et':
    case 'lv':
    case 'lt':
    case 'de':
      return appLanguage;
    default:
      return 'en';
  }
}

/**
 * The service area that owns this country, or null.
 * Kept as a lookup so adding a second city only adds a SERVICE_AREAS entry.
 */
export function areaForCountry(
  countryShort: string,
  areas: ServiceArea[] = [ACTIVE_SERVICE_AREA]
): ServiceArea | null {
  const wanted = countryShort.trim().toUpperCase();
  return areas.find((area) => area.country === wanted) ?? null;
}

/**
 * THE Tallinn rule, used on Place Details AND on reverse-geocode results:
 * the country must be EE, and a locality (or the second-level administrative
 * area, which Google uses for Tallinn in some results) must name the city.
 *
 * `formattedAddress` is accepted as a last resort because a premise result in
 * a Tallinn district can omit the locality entirely while still saying
 * "…, Tallinn, Estonia" in the formatted line.
 */
export function isInServiceArea(
  components: AddressComponent[] | null | undefined,
  formattedAddress?: string | null,
  area: ServiceArea = ACTIVE_SERVICE_AREA
): boolean {
  if (!components || components.length === 0) return false;

  const country = components.find((part) => part.types.includes('country'));
  if (!country) return false;
  if (normalizeName(country.shortText || country.longText) !== area.country.toLowerCase()) {
    return false;
  }

  const wanted = area.cityNames.map(normalizeName);
  const named = components.some((part) => {
    const isCityLevel =
      part.types.includes('locality') ||
      part.types.includes('administrative_area_level_2') ||
      part.types.includes('postal_town');
    if (!isCityLevel) return false;
    const value = normalizeName(part.longText || part.shortText);
    return wanted.includes(value);
  });
  if (named) return true;

  if (formattedAddress) {
    const line = normalizeName(formattedAddress);
    return wanted.some((city) => line.includes(city));
  }
  return false;
}

/** Convenience wrapper for the active area (Tallinn). */
export function isInTallinn(
  components: AddressComponent[] | null | undefined,
  formattedAddress?: string | null
): boolean {
  return isInServiceArea(components, formattedAddress, ACTIVE_SERVICE_AREA);
}

export function isInsideRectangle(point: LatLng, rectangle: PlacesRectangle): boolean {
  return (
    point.latitude >= rectangle.low.latitude &&
    point.latitude <= rectangle.high.latitude &&
    point.longitude >= rectangle.low.longitude &&
    point.longitude <= rectangle.high.longitude
  );
}

/** True when the point is both inside the rectangle and named Tallinn. */
export function isUsablePoint(
  point: LatLng,
  components?: AddressComponent[] | null,
  formattedAddress?: string | null
): boolean {
  if (!isInsideRectangle(point, ACTIVE_SERVICE_AREA.rectangle)) return false;
  if (components === undefined) return true;
  return isInTallinn(components, formattedAddress);
}

/** `locationRestriction` for the Autocomplete request (rectangle, strict). */
export function autocompleteRectangle(
  area: ServiceArea = ACTIVE_SERVICE_AREA
): { rectangle: { low: LatLng; high: LatLng } } {
  return {
    rectangle: {
      low: { ...area.rectangle.low },
      high: { ...area.rectangle.high },
    },
  };
}

/** Centre of the service area — the camera target for the (future) map. */
export function serviceAreaCenter(area: ServiceArea = ACTIVE_SERVICE_AREA): LatLng {
  return {
    latitude: (area.rectangle.low.latitude + area.rectangle.high.latitude) / 2,
    longitude: (area.rectangle.low.longitude + area.rectangle.high.longitude) / 2,
  };
}

/* ─────────────────────────────────────────────────────── field mapping ── */

function component(components: AddressComponent[], type: string): AddressComponent | null {
  return components.find((part) => part.types.includes(type)) ?? null;
}

/**
 * Google components → the form's editable fields.
 *
 * ONLY these three are taken from Google: street_number → house/building
 * number, route → street, postal_code → postal code.
 *
 * Country, county and city are NOT read from here — they are fixed from
 * SERVICE_AREAS and mapped onto the backend's existing dropdown values
 * (Estonia / Harju / Tallinn). Apartment / Office Number is always manual.
 */
export function mapToAddressFields(
  components: AddressComponent[] | null | undefined
): AddressFields {
  if (!components) return { street: '', houseNumber: '', postalCode: '', city: '', county: '' };
  const route = component(components, 'route');
  const number = component(components, 'street_number');
  const postal = component(components, 'postal_code');
  const city =
    component(components, 'locality') ??
    component(components, 'postal_town') ??
    component(components, 'administrative_area_level_2');
  const county = component(components, 'administrative_area_level_1');
  return {
    street: (route?.longText ?? '').trim(),
    houseNumber: (number?.longText ?? '').trim(),
    postalCode: (postal?.longText ?? '').trim(),
    city: (city?.longText ?? '').trim(),
    county: (county?.longText ?? '').trim(),
  };
}

/**
 * Postal-code fill rate helper for the dev panel: one line per query so the
 * report can quote a real number instead of an impression.
 */
export function postalCodeFillRate(results: { postalCode: string }[]): number {
  if (results.length === 0) return 0;
  const filled = results.filter((row) => row.postalCode.trim().length > 0).length;
  return filled / results.length;
}

/* ─────────────────────────────────────────────────────── response shapes ── */

interface RawAutocompleteResponse {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      types?: string[];
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }[];
}

/** Autocomplete (New) → at most MAX_SUGGESTIONS_SHOWN usable rows. */
export function parseAutocomplete(
  payload: RawAutocompleteResponse | null | undefined,
  limit: number = MAX_SUGGESTIONS_SHOWN
): PlaceSuggestion[] {
  const rows = payload?.suggestions ?? [];
  const out: PlaceSuggestion[] = [];
  for (const row of rows) {
    const prediction = row.placePrediction;
    if (!prediction?.placeId) continue;
    const primary = prediction.structuredFormat?.mainText?.text?.trim();
    const secondary = prediction.structuredFormat?.secondaryText?.text?.trim();
    const fallback = prediction.text?.text?.trim() ?? '';
    if (!primary && !fallback) continue;
    out.push({
      placeId: prediction.placeId,
      primary: primary || fallback,
      secondary: secondary ?? '',
      types: prediction.types ?? [],
    });
    if (out.length >= limit) break;
  }
  return out;
}

interface RawPlaceDetails {
  id?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  addressComponents?: {
    longText?: string;
    shortText?: string;
    types?: string[];
  }[];
  viewport?: {
    low?: { latitude?: number; longitude?: number };
    high?: { latitude?: number; longitude?: number };
  };
}

/** Place Details (New) → the app's typed shape, or null when unusable. */
export function parsePlaceDetails(raw: RawPlaceDetails | null | undefined): PlaceDetails | null {
  const id = raw?.id?.trim();
  const latitude = raw?.location?.latitude;
  const longitude = raw?.location?.longitude;
  if (!id || typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

  const components: AddressComponent[] = (raw?.addressComponents ?? [])
    .filter((part) => typeof part.longText === 'string')
    .map((part) => ({
      longText: part.longText ?? '',
      shortText: part.shortText ?? '',
      types: part.types ?? [],
    }));

  const low = raw?.viewport?.low;
  const high = raw?.viewport?.high;
  const viewport =
    typeof low?.latitude === 'number' &&
    typeof low?.longitude === 'number' &&
    typeof high?.latitude === 'number' &&
    typeof high?.longitude === 'number'
      ? {
          low: { latitude: low.latitude, longitude: low.longitude },
          high: { latitude: high.latitude, longitude: high.longitude },
        }
      : undefined;

  return {
    id,
    formattedAddress: (raw?.formattedAddress ?? '').trim(),
    location: { latitude, longitude },
    components,
    viewport,
  };
}

interface RawGeocodeResponse {
  status?: string;
  results?: {
    formatted_address?: string;
    place_id?: string;
    geometry?: { location?: { lat?: number; lng?: number } };
    address_components?: {
      long_name?: string;
      short_name?: string;
      types?: string[];
    }[];
  }[];
}

export interface ReverseGeocodeResult {
  formattedAddress: string;
  components: AddressComponent[];
  placeId: string | null;
}

/** Geocoding API response → the same component shape Details returns. */
export function parseReverseGeocode(
  payload: RawGeocodeResponse | null | undefined
): ReverseGeocodeResult | null {
  const first = payload?.results?.[0];
  if (!first) return null;
  if (payload?.status && payload.status !== 'OK') return null;
  const components: AddressComponent[] = (first.address_components ?? [])
    .filter((part) => typeof part.long_name === 'string')
    .map((part) => ({
      longText: part.long_name ?? '',
      shortText: part.short_name ?? '',
      types: part.types ?? [],
    }));
  return {
    formattedAddress: (first.formatted_address ?? '').trim(),
    components,
    placeId: first.place_id ?? null,
  };
}

/* ────────────────────────────────────────────────────────────── display ── */

/** "59.43700, 24.75360" — the address preview line. */
export function formatPoint(point: LatLng | null | undefined): string | null {
  if (!point) return null;
  return `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}

/** A Google Maps link for manual comparison in the dev panel. */
export function mapsLink(point: LatLng): string {
  return `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`;
}

/** Metres between two points (haversine) — the "> 100 m off" check. */
export function distanceMeters(from: LatLng, to: LatLng): number {
  const R = 6371008.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(to.latitude - from.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/* ───────────────────────────────────────────────────────── session token ── */

/**
 * Random UUID v4 in plain JS — no new dependency.
 *
 * One token per address entry, reused for every Autocomplete call and for the
 * single Details call that ends it; then a fresh token.
 */
export function createSessionToken(): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } })
    .crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  // RFC 4122 version 4 + variant bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* ───────────────────────────────────────────────────────────────── errors ── */

export type PlacesErrorKind =
  | 'disabled'
  | 'capped'
  | 'forbidden'
  | 'network'
  | 'invalid'
  | 'unknown';

/** Message key per failure — never a raw status code in the UI. */
export function placesErrorKey(kind: PlacesErrorKind): string {
  switch (kind) {
    case 'disabled':
    case 'forbidden':
      return 'places_search_unavailable';
    case 'capped':
      return 'places_search_unavailable_now';
    case 'network':
      return 'places_offline';
    case 'invalid':
      return 'places_no_results';
    default:
      return 'places_search_error';
  }
}

/** Status → kind. 403 is the restricted-key case the user must be told about. */
export function placesErrorKindForStatus(status: number): PlacesErrorKind {
  if (status === 403 || status === 401) return 'forbidden';
  if (status === 429) return 'capped';
  if (status === 400) return 'invalid';
  if (status >= 500) return 'unknown';
  return 'unknown';
}
