/**
 * config/places.ts — ONE place for every Google Places setting.
 *
 * Values come from the app's own .env (gitignored) through EXPO_PUBLIC_*
 * variables, which Expo inlines at build time. Missing values never crash the
 * app: the module simply reports `PLACES_CONFIGURED = false`, the search UI
 * says search is unavailable and the form stays usable by hand.
 *
 * NO KEY IS EVER LOGGED OR RENDERED: only booleans derived from it leave this
 * module.
 */

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** low = south-west corner, high = north-east corner (Places API convention). */
export interface PlacesRectangle {
  low: LatLng;
  high: LatLng;
}

/**
 * One serviced city. Adding a city later is ONE entry here — everything else
 * (rectangle, validation, locked Country/City fields) reads from the active
 * entry.
 */
export interface ServiceArea {
  /** ISO 3166-1 alpha-2, uppercase — what Google returns as `country`. */
  country: string;
  /** Backend country name (GET /api/v1/countries/ → "Estonia"). */
  countryName: string;
  /** Backend county name, or null when a form has no county level. */
  county: string | null;
  /** Backend city name (GET /api/v1/counties/{id}/cities → "Tallinn"). */
  city: string;
  /** Accepted spellings of `city` in Google's locality components. */
  cityNames: string[];
  rectangle: PlacesRectangle;
}

/**
 * Tallinn's built-up area, deliberately a little larger than the city limits so
 * the bordering districts (Pirita, Haabersti, Nõmme, Lasnamäe, Põhja-Tallinn)
 * are all reachable. The authoritative check is `isInTallinn` on the returned
 * address components; the rectangle only narrows the search.
 */
const TALLINN_RECTANGLE: PlacesRectangle = {
  low: { latitude: 59.35, longitude: 24.55 },
  high: { latitude: 59.52, longitude: 24.95 },
};

export const SERVICE_AREAS: ServiceArea[] = [
  {
    country: 'EE',
    countryName: 'Estonia',
    county: 'Harju',
    city: 'Tallinn',
    // Russian/Latvian/Lithuanian spellings appear when that UI language asks
    // Google for the same place.
    cityNames: ['tallinn', 'таллин', 'таллін', 'talinas', 'reval'],
    rectangle: TALLINN_RECTANGLE,
  },
];

export const ACTIVE_SERVICE_AREA: ServiceArea = SERVICE_AREAS[0];

/** Global kill switch — set false to disable every Google call at once. */
export const PLACES_ENABLED = true;

/* ─────────────────────────────────────────────────────────────── inputs ── */

export const GOOGLE_PLACES_ANDROID_KEY =
  process.env.EXPO_PUBLIC_GOOGLE_PLACES_ANDROID_KEY ?? '';
export const ANDROID_PACKAGE =
  process.env.EXPO_PUBLIC_ANDROID_PACKAGE ?? 'com.ibraheem1122.skillbuddy';
export const ANDROID_CERT_SHA1 =
  process.env.EXPO_PUBLIC_ANDROID_CERT_SHA1 ?? '';
/**
 * Android Google Maps SDK key (react-native-maps). Separate from the Places
 * key: different API, different restriction. Read here only — nothing is
 * rendered or logged, just the boolean below.
 */
export const GOOGLE_MAPS_ANDROID_KEY =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? '';

export const MAPS_CONFIGURED = GOOGLE_MAPS_ANDROID_KEY.trim().length > 0;

/** Key + Android app identity present. Nothing else is derived from them. */
export const PLACES_CONFIGURED =
  GOOGLE_PLACES_ANDROID_KEY.trim().length > 0 &&
  ANDROID_PACKAGE.trim().length > 0 &&
  ANDROID_CERT_SHA1.trim().length > 0;

/** True when Google calls may be made at all. */
export const PLACES_AVAILABLE = PLACES_ENABLED && PLACES_CONFIGURED;

/* ──────────────────────────────────────────────────────────── behaviour ── */

/**
 * Characters typed before the first Autocomplete request: ONE. The search must
 * answer from the first letter, so there is no minimum here at all.
 */
export const MIN_CHARS = 1;
/** Quiet time after the last keystroke (short: the list must feel live). */
export const DEBOUNCE_MS = 150;
/** Rows rendered in the suggestion list. */
export const MAX_SUGGESTIONS_SHOWN = 5;

/** Street-level camera. */
export const MAP_INITIAL_ZOOM = 18;
export const MAP_MIN_ZOOM = 10;
export const MAP_MAX_ZOOM = 20;
/** The address screen opens on the city, not on one street (Google-like). */
export const MAP_CITY_ZOOM = 12;
/** Zoom after a suggestion is picked or a pin settles on a street. */
export const MAP_SELECTED_ZOOM = 17;
/**
 * Tallinn centre — the camera target when the screen opens with no saved point.
 * Also the `origin` of the Autocomplete request (Google ranks around it).
 */
export const MAP_FALLBACK_CENTER: LatLng = { latitude: 59.437, longitude: 24.7536 };
/** Origin used for `locationBias.origin` on every Autocomplete call. */
export const AUTOCOMPLETE_ORIGIN: LatLng = MAP_FALLBACK_CENTER;
/** Quiet time after the map stops moving before the pin is reverse geocoded. */
export const PIN_REVERSE_DEBOUNCE_MS = 500;
/** Reverse geocodes inside ONE address entry (moving the pin back and forth). */
export const MAX_REVERSE_GEOCODES_PER_ENTRY = 15;
/**
 * Below this distance from the LAST resolved address only the coordinates move
 * (source `pin_adjusted`); the address text stays. Above it the pin reverse
 * geocodes and the street / house / postal fields follow.
 *
 * 30 m because a street-address reverse geocode snapped "Akadeemia tee 15" to
 * the neighbouring building "Akadeemia tee 11/2": tiny adjustments inside one
 * building must not rewrite a correct address, a real move must.
 */
export const ADDRESS_REFRESH_MIN_METERS = 30;

/**
 * Per-device daily caps (local midnight reset). Street-level Autocomplete and
 * Details both bill per request, and a stuck screen must not spend the day's
 * quota in a minute.
 */
export const DAILY_CAPS = {
  autocomplete: 150,
  details: 20,
  reverseGeocode: 60,
} as const;

/**
 * Exactly the fields the address form needs.
 *
 * `displayName`, `rating`, `photos`, `viewport` and friends are deliberately
 * absent: requesting them moves Place Details into a higher-priced SKU.
 */
export const DETAILS_FIELD_MASK =
  'id,displayName,formattedAddress,location,addressComponents';

/**
 * Place Details language. The app's dropdown values are backend names in
 * English ("Estonia", "Harju", "Tallinn"), and Country/City are fixed from
 * SERVICE_AREAS, so Details is asked in English regardless of the UI language;
 * Autocomplete still follows the UI language. Documented in the report.
 */
export const DETAILS_LANGUAGE = 'en';

/**
 * Address-level primary types only. Left as ONE constant so it can be tuned
 * without touching the screens.
 *
 * VERIFIED LIVE (scripts/places-verify.mjs, 24 Tallinn queries): restricting to
 * street_address/premise/subpremise/route made named places FAIL — "Pirita
 * Selver", "Ülemiste Keskus", "Kristiine Keskus" and "Lasnamäe Centrum" came
 * back as predictions whose Place Details carried NO location, so the app could
 * not use them at all. Without the restriction the same queries resolve to real
 * Tallinn addresses ("Rummu tee 4, 11911 Tallinn"). The Tallinn rectangle plus
 * isInTallinn already keep out-of-area results out, so the restriction is OFF.
 */
export const INCLUDED_PRIMARY_TYPES: string[] | null = null;

/** Shown in __DEV__ only. Never user-facing. */
export const PLACES_DISABLED_DEV_NOTE =
  '[places] disabled: set EXPO_PUBLIC_GOOGLE_PLACES_ANDROID_KEY, EXPO_PUBLIC_ANDROID_PACKAGE and EXPO_PUBLIC_ANDROID_CERT_SHA1 in .env';
