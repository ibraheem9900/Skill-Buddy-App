import {
  createSessionToken,
  distanceMeters,
  isInTallinn,
  isInsideRectangle,
  mapToAddressFields,
  normalizeName,
  parseAutocomplete,
  parsePlaceDetails,
  parseReverseGeocode,
  placesLanguage,
  postalCodeFillRate,
  type AddressComponent,
} from '../places';

/** The same Tallinn box config/places.ts ships (kept local: the test harness
 *  has no alias rewriting for config/, only for lib/). */
const RECT = {
  low: { latitude: 59.3, longitude: 24.55 },
  high: { latitude: 59.5, longitude: 24.95 },
};

/**
 * The address-search rules that must hold before a build goes out:
 *   • only Tallinn (EE) is a usable result — Tartu, Viimsi, Maardu, Riga are not;
 *   • the districts (Kesklinn, Mustamäe, Lasnamäe, Nõmme, Pirita, Haabersti,
 *     Kristiine, Põhja-Tallinn, Old Town) all pass, because Google names the
 *     locality and puts the district in sublocality;
 *   • only street / house number / postal code are taken from Google;
 *   • the Details parse refuses junk coordinates and keeps the four fields;
 *   • the session token is a v4 UUID.
 */

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function check(label: string, condition: boolean) {
  if (condition) passed += 1;
  else failures.push(label);
}

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

const part = (longText: string, types: string[], shortText = longText): AddressComponent => ({
  longText,
  shortText,
  types,
});

const estonia = part('Estonia', ['country'], 'EE');
const harju = part('Harju maakond', ['administrative_area_level_1'], 'Harju');

const tallinn = (district: string): AddressComponent[] => [
  estonia,
  harju,
  part('Tallinn', ['administrative_area_level_2', 'locality']),
  part(district, ['sublocality', 'sublocality_level_1']),
  part('Akadeemia tee', ['route'], 'Akadeemia tee'),
  part('15', ['street_number']),
  part('12618', ['postal_code']),
];

/* ── The Tallinn rule ─────────────────────────────────────────────────────── */

for (const district of [
  'Kesklinn',
  'Mustamäe',
  'Lasnamäe',
  'Nõmme',
  'Pirita',
  'Haabersti',
  'Kristiine',
  'Põhja-Tallinn',
  'Old Town',
]) {
  check(`${district} is inside Tallinn`, isInTallinn(tallinn(district)));
}

// Google sometimes puts the locality in postal_town / admin_area_level_2 only.
check(
  'postal_town naming Tallinn passes',
  isInTallinn([estonia, part('Tallinn', ['postal_town']), part('Pikk', ['route'])])
);
check(
  'the Russian spelling of Tallinn passes',
  isInTallinn([estonia, part('Таллин', ['locality']), part('Pikk', ['route'])])
);
check(
  'a premise without a locality falls back to the formatted line',
  isInTallinn(
    [estonia, part('Viru väljak 4', ['premise'])],
    'Viru väljak 4, Tallinn, Estonia'
  )
);
check('a formatted line without Tallinn does not pass', !isInTallinn([estonia], 'Narva, Estonia'));

const outOfArea: [string, AddressComponent[]][] = [
  ['Tartu', [estonia, harju, part('Tartu', ['locality'])]],
  ['Viimsi', [estonia, harju, part('Viimsi', ['locality'])]],
  ['Maardu', [estonia, harju, part('Maardu', ['locality'])]],
  ['Riga', [part('Latvia', ['country'], 'LV'), part('Rīga', ['locality'])]],
];
for (const [name, components] of outOfArea) {
  check(`${name} is outside the service area`, !isInTallinn(components));
}

check('an empty component list is outside', !isInTallinn([]));
check('a missing country is outside', !isInTallinn([part('Tallinn', ['locality'])]));
check('normalizeName drops diacritics', normalizeName('Nõmme') === 'nomme');

/* ── Field mapping ────────────────────────────────────────────────────────── */

const fields = mapToAddressFields(tallinn('Mustamäe'));
eq('street comes from route', fields.street, 'Akadeemia tee');
eq('house number comes from street_number', fields.houseNumber, '15');
eq('postal code comes from postal_code', fields.postalCode, '12618');
eq(
  // City/county are READ from Google now (shown read-only, never typed);
  // country never is — it stays the service area's own value.
  'city and county are read, country is not',
  Object.keys(fields).sort().join(','),
  'city,county,houseNumber,postalCode,street'
);
eq('the city is Google\'s locality', fields.city, 'Tallinn');
eq('the county is Google\'s admin area', fields.county, 'Harju maakond');
const streetOnly = mapToAddressFields([estonia, part('Narva mnt', ['route'])]);
eq('a street-only result leaves the house number empty', streetOnly.houseNumber, '');
eq('a street-only result still gives the street', streetOnly.street, 'Narva mnt');

/* ── Autocomplete parsing ─────────────────────────────────────────────────── */

const autocompletePayload = {
  suggestions: [
    {
      placePrediction: {
        placeId: 'abc',
        types: ['street_address'],
        structuredFormat: { mainText: { text: 'Akadeemia tee 15' }, secondaryText: { text: 'Tallinn, Estonia' } },
        text: { text: 'Akadeemia tee 15, Tallinn, Estonia' },
      },
    },
    { placePrediction: { text: { text: 'no id, dropped' } } },
    {
      placePrediction: {
        placeId: 'def',
        types: ['route'],
        text: { text: 'Narva mnt, Tallinn, Estonia' },
      },
    },
  ],
};
const suggestions = parseAutocomplete(autocompletePayload);
eq('the id-less suggestion is dropped', suggestions.length, 2);
eq('the top primary text is kept', suggestions[0].primary, 'Akadeemia tee 15');
eq('the secondary text is kept', suggestions[0].secondary, 'Tallinn, Estonia');
eq('a suggestion without structuredFormat uses text', suggestions[1].primary, 'Narva mnt, Tallinn, Estonia');
eq('the suggestion limit is applied', parseAutocomplete(autocompletePayload, 1).length, 1);
eq('an empty payload yields nothing', parseAutocomplete({}).length, 0);

/* ── Details parsing ──────────────────────────────────────────────────────── */

const details = parsePlaceDetails({
  id: 'ChIJabc',
  formattedAddress: 'Akadeemia tee 15, 12618 Tallinn, Estonia',
  location: { latitude: 59.396799, longitude: 24.6642473 },
  addressComponents: tallinn('Mustamäe').map((row) => ({
    longText: row.longText,
    shortText: row.shortText,
    types: row.types,
  })),
});
check('details parse into a place', details !== null);
eq('the place id survives', details?.id, 'ChIJabc');
eq('the latitude survives', details?.location.latitude, 59.396799);
check('the details are inside Tallinn', isInTallinn(details?.components));
check(
  'a details payload without a location is refused',
  parsePlaceDetails({ id: 'x', formattedAddress: 'somewhere' }) === null
);
check(
  'out-of-range coordinates are refused',
  parsePlaceDetails({ id: 'x', location: { latitude: 95, longitude: 24 } }) === null
);

/* ── Reverse geocode parsing ──────────────────────────────────────────────── */

const reversed = parseReverseGeocode({
  status: 'OK',
  results: [
    {
      formatted_address: 'Akadeemia tee 15, Tallinn, Estonia',
      place_id: 'ChIJabc',
      geometry: { location: { lat: 59.396799, lng: 24.6642473 } },
      address_components: [
        { long_name: 'Estonia', short_name: 'EE', types: ['country'] },
        { long_name: 'Tallinn', short_name: 'Tallinn', types: ['locality'] },
        { long_name: 'Akadeemia tee', short_name: 'Akadeemia tee', types: ['route'] },
        { long_name: '15', short_name: '15', types: ['street_number'] },
        { long_name: '12618', short_name: '12618', types: ['postal_code'] },
      ],
    },
  ],
});
check('a reverse result parses', reversed !== null);
eq('the reverse street is mapped', mapToAddressFields(reversed?.components).street, 'Akadeemia tee');
eq('the reverse postal code is mapped', mapToAddressFields(reversed?.components).postalCode, '12618');
check('the reverse result is inside Tallinn', isInTallinn(reversed?.components));
check('ZERO_RESULTS is a failure', parseReverseGeocode({ status: 'ZERO_RESULTS', results: [] }) === null);

/* ── Geometry, postal fill rate, token ───────────────────────────────────── */

const centre = { latitude: 59.437, longitude: 24.7536 };
check('the city centre is inside the rectangle', isInsideRectangle(centre, RECT));
check(
  'Tartu is outside the rectangle',
  !isInsideRectangle({ latitude: 58.3776, longitude: 26.729 }, RECT)
);
check('two identical points are 0 m apart', distanceMeters(centre, centre) < 0.001);
check(
  'Tallinn centre to Tartu is roughly 160 km',
  distanceMeters(centre, { latitude: 58.3776, longitude: 26.729 }) > 150000 &&
    distanceMeters(centre, { latitude: 58.3776, longitude: 26.729 }) < 175000
);
eq(
  'postal fill rate counts only filled rows',
  postalCodeFillRate([{ postalCode: '12618' }, { postalCode: '' }, { postalCode: '10111' }]),
  2 / 3
);
eq('an empty fill rate is zero', postalCodeFillRate([]), 0);

const token = createSessionToken();
check(
  'the session token is a v4 UUID',
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token)
);
check('two tokens differ', createSessionToken() !== createSessionToken());

/* ── Language ─────────────────────────────────────────────────────────────── */

eq('English stays English', placesLanguage('en'), 'en');
eq('Estonian passes through', placesLanguage('et'), 'et');
eq('Latvian passes through', placesLanguage('lv'), 'lv');
eq('Lithuanian passes through', placesLanguage('lt'), 'lt');
eq('German passes through', placesLanguage('de'), 'de');
eq('an unknown language falls back to English', placesLanguage('xx'), 'en');

console.log(`places: ${passed} checks, ${failures.length} failure(s)`);
for (const failure of failures) console.log(`  ✗ ${failure}`);
