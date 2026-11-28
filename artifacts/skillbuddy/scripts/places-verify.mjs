#!/usr/bin/env node
/**
 * scripts/places-verify.mjs — one-shot accuracy check for the address search.
 *
 * Runs the SAME requests the app makes (Autocomplete New → Place Details New with
 * the app's exact field mask, plus a reverse geocode) against the live Google
 * APIs with the Android-restricted key from .env. It reports, per query:
 *
 *   top suggestion · formatted address · lat/lng · in Tallinn · postal code
 *
 * and a summary: postal fill rate, out-of-area queries rejected, results whose
 * formatted line has no house number, and how the list changes with and without
 * includedPrimaryTypes.
 *
 * It never prints the key. Run: node scripts/places-verify.mjs
 */

import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const at = line.indexOf('=');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    })
);

const KEY = env.EXPO_PUBLIC_GOOGLE_PLACES_ANDROID_KEY;
const PKG = env.EXPO_PUBLIC_ANDROID_PACKAGE;
const CERT = env.EXPO_PUBLIC_ANDROID_CERT_SHA1;
if (!KEY || !PKG || !CERT) {
  console.error('Missing EXPO_PUBLIC_* variables in .env');
  process.exit(1);
}

const HEADERS = {
  'Content-Type': 'application/json',
  'X-Goog-Api-Key': KEY,
  'X-Android-Package': PKG,
  'X-Android-Cert': CERT,
};
const RECT = {
  low: { latitude: 59.3, longitude: 24.55 },
  high: { latitude: 59.5, longitude: 24.95 },
};
const FIELD_MASK = 'id,formattedAddress,location,addressComponents';
const CITY_NAMES = ['tallinn', 'таллин', 'таллін', 'talinas', 'reval'];
const CENTRE = { lat: 59.4, lng: 24.75 };

const IN_AREA_QUERIES = [
  'Akadeemia tee 15',
  'Narva mnt 5',
  'Mustamäe tee 24',
  'Lasnamäe Centrum',
  'Nõmme turu',
  'Pirita Selver',
  'Haabersti ristmik',
  'Kristiine Keskus',
  'Telliskivi 60',
  'Rataskaevu 6',
  'Liivalaia 45',
  'Sõpruse puiestee 19',
  'Paldiski mnt 100',
  'Pärnu mnt 139',
  'Tartu mnt 80',
  'Ehitajate tee 5',
  'Kopli 96',
  'Ülemiste Keskus',
  'Viru väljak 4',
  'Kadaka tee 42',
];
const OUT_OF_AREA_QUERIES = ['tartu', 'viimsi', 'maardu', 'riga'];
const TYPED_QUERIES = ['akeedemia tee', 'akadeemia tee 999', 'narva mnt'];

const norm = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function isInTallinn(components, formatted) {
  const country = components.find((c) => c.types.includes('country'));
  if (!country) return false;
  if (norm(country.shortText || country.longText) !== 'ee') return false;
  const named = components.some((c) => {
    const cityLevel =
      c.types.includes('locality') ||
      c.types.includes('administrative_area_level_2') ||
      c.types.includes('postal_town');
    return cityLevel && CITY_NAMES.includes(norm(c.longText || c.shortText));
  });
  if (named) return true;
  const line = norm(formatted);
  return CITY_NAMES.some((city) => line.includes(city));
}

const metres = (a, b) => {
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

async function autocomplete(input, token, includedPrimaryTypes) {
  const body = {
    input,
    sessionToken: token,
    includedRegionCodes: ['ee'],
    locationRestriction: { rectangle: RECT },
    languageCode: 'en',
  };
  if (includedPrimaryTypes) body.includedPrimaryTypes = includedPrimaryTypes;
  const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`autocomplete ${response.status}`);
  const payload = await response.json();
  return (payload.suggestions ?? [])
    .map((row) => row.placePrediction)
    .filter((p) => p?.placeId)
    .map((p) => ({
      placeId: p.placeId,
      primary: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
      secondary: p.structuredFormat?.secondaryText?.text ?? '',
      types: p.types ?? [],
    }));
}

async function details(placeId, token) {
  const url =
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}` +
    `?sessionToken=${encodeURIComponent(token)}&languageCode=en`;
  const response = await fetch(url, {
    headers: { 'X-Goog-Api-Key': KEY, 'X-Android-Package': PKG, 'X-Android-Cert': CERT, 'X-Goog-FieldMask': FIELD_MASK },
  });
  if (!response.ok) throw new Error(`details ${response.status}`);
  const raw = await response.json();
  const components = (raw.addressComponents ?? []).map((c) => ({
    longText: c.longText ?? '',
    shortText: c.shortText ?? '',
    types: c.types ?? [],
  }));
  const pickup = (type) => components.find((c) => c.types.includes(type))?.longText ?? '';
  return {
    id: raw.id,
    formattedAddress: raw.formattedAddress ?? '',
    location: raw.location,
    components,
    street: pickup('route'),
    houseNumber: pickup('street_number'),
    postalCode: pickup('postal_code'),
  };
}

async function reverseGeocode(lat, lng) {
  const url =
    `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}` +
    `&language=en&result_type=street_address|premise|route&key=${encodeURIComponent(KEY)}`;
  const response = await fetch(url, {
    headers: { 'X-Goog-Api-Key': KEY, 'X-Android-Package': PKG, 'X-Android-Cert': CERT },
  });
  const payload = await response.json();
  const first = payload.results?.[0];
  return {
    http: response.status,
    status: payload.status,
    formatted: first?.formatted_address ?? null,
    components: (first?.address_components ?? []).map((c) => ({
      longText: c.long_name ?? '',
      shortText: c.short_name ?? '',
      types: c.types ?? [],
    })),
  };
}

async function runRow(query, token, includedPrimaryTypes) {
  const suggestions = await autocomplete(query, token, includedPrimaryTypes);
  const top = suggestions[0];
  if (!top) return { query, suggestions: 0, note: 'no suggestion' };
  const place = await details(top.placeId, token);
  return {
    query,
    suggestions: suggestions.length,
    suggestion: top.primary,
    secondary: top.secondary,
    types: top.types,
    formatted: place.formattedAddress,
    lat: place.location.latitude,
    lng: place.location.longitude,
    inArea: isInTallinn(place.components, place.formattedAddress),
    postal: place.postalCode || null,
    street: place.street,
    houseNumber: place.houseNumber || null,
    metresFromCentre: Math.round(metres(CENTRE, place.location)),
  };
}

const token = () => crypto.randomUUID();
const results = [];

for (const query of [...IN_AREA_QUERIES, ...OUT_OF_AREA_QUERIES, ...TYPED_QUERIES]) {
  try {
    results.push(await runRow(query, token(), null));
  } catch (error) {
    results.push({ query, error: String(error.message ?? error) });
  }
}

const withTypes = results.filter((r) => !r.error);
const withoutTypes = [];
for (const query of ['Akadeemia tee 15', 'Narva mnt 5', 'Pirita Selver', 'tartu']) {
  try {
    withoutTypes.push(await runRow(query, token(), ['street_address', 'premise', 'subpremise', 'route']));
  } catch (error) {
    withoutTypes.push({ query, error: String(error.message ?? error) });
  }
}

const reverse = [];
for (const [lat, lng, label] of [
  [59.396799, 24.6642473, 'Akadeemia tee 15'],
  [59.437, 24.7536, 'Tallinn centre'],
  [58.3776, 26.729, 'Tartu (outside)'],
]) {
  try {
    reverse.push({ label, lat, lng, ...(await reverseGeocode(lat, lng)) });
  } catch (error) {
    reverse.push({ label, error: String(error.message ?? error) });
  }
}

const inArea = withTypes.filter((r) => r.inArea);
const inAreaQueries = new Set(IN_AREA_QUERIES);
const inAreaOfList = withTypes.filter((r) => inAreaQueries.has(r.query) && r.inArea);
const outAreaQueries = new Set(OUT_OF_AREA_QUERIES);
const rejected = withTypes.filter((r) => outAreaQueries.has(r.query) && !r.inArea).length;
const leaked = withTypes.filter((r) => !outAreaQueries.has(r.query) && !r.inArea);
const postalFilled = inAreaOfList.filter((r) => r.postal).length;
const noHouseNumber = inArea.filter((r) => !r.houseNumber);

console.log('\n=== PER QUERY ===');
for (const row of results) {
  if (row.error) {
    console.log(`${row.query.padEnd(22)} ERROR ${row.error}`);
    continue;
  }
  console.log(
    `${row.query.padEnd(22)} | ${row.inArea ? 'IN ' : 'OUT'} | ${String(row.postal ?? '—').padEnd(5)} | ` +
      `${row.lat?.toFixed(5)},${row.lng?.toFixed(5)} | ${row.formatted}`
  );
}

console.log('\n=== SUMMARY ===');
console.log(`in-area results: ${inAreaOfList.length}/${IN_AREA_QUERIES.length}`);
console.log(
  `postal fill rate (in-area): ${inAreaOfList.filter((r) => r.postal).length}/${inAreaOfList.length} = ` +
    `${Math.round((inAreaOfList.filter((r) => r.postal).length / Math.max(inAreaOfList.length, 1)) * 100)}%`
);
console.log(`out-of-area queries rejected: ${rejected}/${OUT_OF_AREA_QUERIES.length}`);
console.log(`suggestions outside Tallinn: ${leaked.length}`);
console.log(`in-area results without a house number: ${noHouseNumber.length} (${noHouseNumber.map((r) => r.query).join(', ') || 'none'})`);


console.log('\n=== includedPrimaryTypes: on vs off ===');
for (const query of ['Akadeemia tee 15', 'Narva mnt 5', 'Pirita Selver', 'tartu']) {
  const on = withTypes.find((r) => r.query === query);
  const off = withoutTypes.find((r) => r.query === query);
  console.log(`${query.padEnd(18)} on: ${on?.formatted ?? '—'} || off: ${off?.formatted ?? '—'}`);
}

console.log('\n=== reverse geocode ===');
for (const row of reverse) {
  console.log(
    `${row.label.padEnd(20)} http=${row.http ?? '—'} status=${row.status ?? '—'} inTallinn=${
      row.components ? isInTallinn(row.components, row.formatted) : '—'
    } postal=${row.components?.find((c) => c.types.includes('postal_code'))?.longText ?? '—'} | ${row.formatted ?? row.error}`
  );
}
