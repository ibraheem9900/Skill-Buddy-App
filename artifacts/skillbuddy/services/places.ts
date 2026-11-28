/**
 * services/places.ts — the ONLY place the app talks to Google.
 *
 * Plain `fetch` (no new native package, no WebView) against:
 *   • Places API (New) Autocomplete   POST /v1/places:autocomplete
 *   • Places API (New) Details        GET  /v1/places/{placeId}
 *   • Geocoding API (reverse)         GET  /maps/api/geocode/json
 *
 * Every request carries the Android app identity headers (X-Android-Package,
 * X-Android-Cert) next to X-Goog-Api-Key, which is what lets an
 * Android-restricted key work. The key is read from config and never logged.
 *
 * Errors are typed and mapped to friendly i18n keys by the caller — a raw
 * status or a JSON body never reaches the UI.
 */

import {
  ANDROID_CERT_SHA1,
  ANDROID_PACKAGE,
  AUTOCOMPLETE_ORIGIN,
  DETAILS_FIELD_MASK,
  DETAILS_LANGUAGE,
  GOOGLE_PLACES_ANDROID_KEY,
  INCLUDED_PRIMARY_TYPES,
  PLACES_AVAILABLE,
} from '@/config/places';
import {
  autocompleteRectangle,
  parseAutocomplete,
  parsePlaceDetails,
  parseReverseGeocode,
  placesErrorKindForStatus,
  type AddressComponent,
  type PlaceDetails,
  type PlaceSuggestion,
  type PlacesErrorKind,
  type ReverseGeocodeResult,
} from '@/lib/places';
import type { LatLng } from '@/config/places';

export class PlacesError extends Error {
  kind: PlacesErrorKind;
  status: number | null;

  constructor(kind: PlacesErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = 'PlacesError';
    this.kind = kind;
    this.status = status;
  }
}

const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const DETAILS_URL = 'https://places.googleapis.com/v1/places';
const GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';

/** Headers shared by every Google call. */
function googleHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Goog-Api-Key': GOOGLE_PLACES_ANDROID_KEY,
    'X-Android-Package': ANDROID_PACKAGE,
    'X-Android-Cert': ANDROID_CERT_SHA1,
    ...extra,
  };
}

function assertAvailable(): void {
  if (!PLACES_AVAILABLE) {
    throw new PlacesError('disabled', 'Places is not configured or is switched off.');
  }
}

/** fetch + status handling, so every caller sees the same typed failure. */
async function googleFetch(
  url: string,
  init: RequestInit
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    // An aborted request is not a failure the UI should report.
    if ((error as { name?: string })?.name === 'AbortError') throw error;
    throw new PlacesError('network', 'Network request failed.');
  }
  if (!response.ok) {
    throw new PlacesError(
      placesErrorKindForStatus(response.status),
      `Google responded ${response.status}.`,
      response.status
    );
  }
  return response;
}

/* ─────────────────────────────────────────────────────────── autocomplete ── */

export interface AutocompleteParams {
  input: string;
  sessionToken: string;
  /** UI language code (en/et/lv/lt/de). */
  languageCode: string;
  signal?: AbortSignal;
}

/**
 * Autocomplete (New). The Tallinn rectangle is a `locationRestriction` (strict:
 * results outside it are not returned). `includedRegionCodes: ['ee']` narrows
 * it to Estonia as well.
 */
export async function autocomplete({
  input,
  sessionToken,
  languageCode,
  signal,
}: AutocompleteParams): Promise<PlaceSuggestion[]> {
  assertAvailable();
  const body: Record<string, unknown> = {
    input,
    sessionToken,
    includedRegionCodes: ['ee'],
    // STRICT: nothing outside the Tallinn rectangle comes back at all.
    locationRestriction: autocompleteRectangle(),
    // Ranking hint around Tallinn centre (the rectangle already filters).
    origin: { ...AUTOCOMPLETE_ORIGIN },
    languageCode,
  };
  if (INCLUDED_PRIMARY_TYPES && INCLUDED_PRIMARY_TYPES.length > 0) {
    body.includedPrimaryTypes = INCLUDED_PRIMARY_TYPES;
  }

  const response = await googleFetch(AUTOCOMPLETE_URL, {
    method: 'POST',
    headers: googleHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    signal,
  });
  const payload = (await response.json()) as Parameters<typeof parseAutocomplete>[0];
  return parseAutocomplete(payload);
}

/* ──────────────────────────────────────────────────────────────── details ── */

export interface DetailsParams {
  sessionToken: string;
  languageCode?: string;
  signal?: AbortSignal;
}

/**
 * Place Details (New) with EXACTLY the four needed fields. The session token is
 * sent so Autocomplete + this Details call bill as one session.
 */
export async function getPlaceDetails(
  placeId: string,
  {
    sessionToken,
    languageCode = DETAILS_LANGUAGE,
    signal,
  }: DetailsParams
): Promise<PlaceDetails | null> {
  assertAvailable();
  const url =
    `${DETAILS_URL}/${encodeURIComponent(placeId)}` +
    `?sessionToken=${encodeURIComponent(sessionToken)}` +
    `&languageCode=${encodeURIComponent(languageCode)}`;

  const response = await googleFetch(url, {
    method: 'GET',
    headers: googleHeaders({ 'X-Goog-FieldMask': DETAILS_FIELD_MASK }),
    signal,
  });
  const payload = (await response.json()) as Parameters<typeof parsePlaceDetails>[0];
  return parsePlaceDetails(payload);
}

/* ────────────────────────────────────────────────────────── reverse geocode ── */

export interface ReverseGeocodeParams {
  point: LatLng;
  languageCode: string;
  signal?: AbortSignal;
}

/**
 * Reverse geocode a moved pin.
 *
 * Google Geocoding API first (street/premise/route results only, so a pin in the
 * middle of a field still resolves to a street rather than a district). If the
 * key refuses the Geocoding API (403/REQUEST_DENIED) the app does NOT weaken the
 * key restriction: it falls back to expo-location's on-device reverse geocoder,
 * which is already installed in this build. When neither works the pin keeps its
 * coordinates and the form keeps the last address text (the caller decides).
 */
export async function reverseGeocode({
  point,
  languageCode,
  signal,
}: ReverseGeocodeParams): Promise<ReverseGeocodeResult | null> {
  assertAvailable();
  const url =
    `${GEOCODE_URL}?latlng=${point.latitude},${point.longitude}` +
    `&language=${encodeURIComponent(languageCode)}` +
    `&result_type=street_address|premise|route` +
    `&key=${encodeURIComponent(GOOGLE_PLACES_ANDROID_KEY)}`;

  try {
    const response = await googleFetch(url, {
      method: 'GET',
      headers: googleHeaders(),
      signal,
    });
    const payload = (await response.json()) as Parameters<typeof parseReverseGeocode>[0];
    const parsed = parseReverseGeocode(payload);
    if (parsed) return parsed;
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') throw error;
    const kind = error instanceof PlacesError ? error.kind : 'unknown';
    if (kind !== 'forbidden' && kind !== 'invalid') {
      // Network/server trouble: nothing better to try.
      if (kind === 'network') throw error;
    }
  }
  return reverseGeocodeWithDevice(point);
}

/** expo-location fallback (already a dependency of this build). */
async function reverseGeocodeWithDevice(
  point: LatLng
): Promise<ReverseGeocodeResult | null> {
  try {
    const Location = await import('expo-location');
    const rows = await Location.reverseGeocodeAsync({
      latitude: point.latitude,
      longitude: point.longitude,
    });
    const first = rows?.[0];
    if (!first) return null;
    const components: AddressComponent[] = [];
    const push = (longText?: string | null, shortText?: string | null, type?: string) => {
      if (!type || !longText) return;
      components.push({ longText, shortText: shortText ?? longText, types: [type] });
    };
    push(first.country, first.isoCountryCode, 'country');
    push(first.region, first.region, 'administrative_area_level_1');
    push(first.city, first.city, 'locality');
    push(first.district, first.district, 'sublocality');
    push(first.street, first.street, 'route');
    push(first.streetNumber, first.streetNumber, 'street_number');
    push(first.postalCode, first.postalCode, 'postal_code');

    const line = [first.street, first.streetNumber, first.city, first.country]
      .filter(Boolean)
      .join(', ');
    if (components.length === 0 && !line) return null;
    return { formattedAddress: line, components, placeId: null };
  } catch {
    return null;
  }
}
