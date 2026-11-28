import {
  buildAddressSavePayload,
  clampHouseNumber,
  describeAddressSaveError,
  isSavableAddress,
} from '../addressSave';

/**
 * The saved-address request body, pinned to the LIVE OpenAPI (AddressCreate /
 * AddressUpdate): those schemas have no `is_default` and no `apartment`, and
 * latitude/longitude are numbers. The old screen sent `is_default` on every
 * save, which is the most likely reason every save failed.
 */

declare const console: { log: (msg: string) => void };
declare const process: { exitCode: number };

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean) {
  if (ok) passed += 1;
  else failures.push(label);
}

const BASE = {
  streetAddress: 'Akadeemia tee',
  houseNumber: '11/2',
  postalCode: '12618',
  formattedAddress: 'Akadeemia tee 11/2, 12618 Tallinn, Estonia',
  apartment: '',
  latitude: 59.396799,
  longitude: 24.6642473,
  countryId: 1,
  countyId: 1,
  cityId: 1,
};

const body = buildAddressSavePayload(BASE);

check('no is_default key (not in the schema)', !('is_default' in body));
check('no apartment key (not in the schema)', !('apartment' in body));
check('latitude is a number', typeof body.latitude === 'number');
check('longitude is a number', typeof body.longitude === 'number');
check('house number is a string', typeof body.house_number === 'string');
check('empty apartment becomes landmark null', body.landmark === null);
check('street is the street, not the apartment', body.street_address === 'Akadeemia tee');
check('country id kept', body.country_id === 1);
check('city id kept', body.city_id === 1);
check('payload is savable', isSavableAddress(body));

const withApartment = buildAddressSavePayload({ ...BASE, apartment: ' 12 ' });
check('apartment is carried in landmark', withApartment.landmark === '12');

check('house number is capped at 20', clampHouseNumber('x'.repeat(30)).length === 20);

check(
  'no coordinates is not savable',
  !isSavableAddress(buildAddressSavePayload({ ...BASE, latitude: null, longitude: null }))
);
check(
  'no street is not savable',
  !isSavableAddress(buildAddressSavePayload({ ...BASE, streetAddress: '   ' }))
);

/* ── errors: the server's own words win over the generic sentence ── */

const network = describeAddressSaveError(new Error('Network Error'));
check('network failure uses the generic network key', network.messageKey === 'addr_c_err_network');

const conflict = describeAddressSaveError({
  response: { status: 409, data: { detail: 'User already has an address.' } },
});
check('409 detail is shown verbatim', conflict.serverMessage === 'User already has an address.');
check('409 detail suppresses the generic message', conflict.messageKey === null);

const invalid = describeAddressSaveError({
  response: {
    status: 422,
    data: {
      detail: [
        { loc: ['body', 'house_number'], msg: 'String should have at most 20 characters' },
        { loc: ['body', 'is_default'], msg: 'Extra inputs are not permitted' },
      ],
    },
  },
});
check('422 maps the field', !!invalid.fieldErrors.house_number);
check('422 maps an unknown extra field too', !!invalid.fieldErrors.is_default);
check('422 does not fall back to generic', invalid.messageKey === null);

const unauthorized = describeAddressSaveError({ response: { status: 401, data: {} } });
check('401 is the session key', unauthorized.messageKey === 'addr_c_err_session');

if (failures.length > 0) {
  console.log(`addressSave: ${failures.length} failure(s)`);
  for (const failure of failures) console.log(`  ✗ ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`addressSave: ${passed}/${passed} assertions passed`);
}
