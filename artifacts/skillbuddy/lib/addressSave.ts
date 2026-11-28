/**
 * lib/addressSave.ts — the request body and the error text of a saved address.
 *
 * ── VERIFIED AGAINST THE LIVE OPENAPI (2026-11-22) ────────────────────────
 * `GET https://api.skillbuddy.zeyshan.com/openapi.json` declares:
 *
 *   AddressCreate / AddressUpdate: latitude, longitude, country_id, county_id,
 *     city_id, house_number (max 20), street_address (max 255), postal_code
 *     (max 20), landmark (max 255), formatted_address (max 500). No required
 *     fields, NO `is_default`, NO `apartment`, NO `label`.
 *   Paths: GET/POST/PUT/DELETE `/api/v1/addresses` (the user's ONE address)
 *     plus GET/PUT/DELETE `/api/v1/addresses/{address_id}`.
 *
 * Consequences encoded here:
 *   • `is_default` is NOT sent — it is not part of the schema, and a strict
 *     model would answer 422 for it (this is the likely cause of the blanket
 *     "could not be saved" error the screen used to show).
 *   • The POST is only for a user with NO address: the live backend answers
 *     409 "User already has an address." for everyone else. The screen
 *     therefore PUTs `/api/v1/addresses` when a saved address exists.
 *   • There is no apartment field. The optional Apartment / Office Number is
 *     carried in `landmark` (the only free-text slot in the schema) so it is
 *     not lost — reported as a backend gap.
 */

export interface AddressSaveInput {
  streetAddress: string;
  houseNumber: string;
  postalCode: string;
  formattedAddress: string;
  apartment: string;
  latitude: number | null;
  longitude: number | null;
  countryId: number | null;
  countyId: number | null;
  cityId: number | null;
}

/** Exactly the AddressCreate / AddressUpdate body — nothing else. */
export interface AddressSavePayload {
  country_id: number;
  county_id: number | null;
  city_id: number;
  street_address: string;
  house_number: string | null;
  postal_code: string | null;
  landmark: string | null;
  formatted_address: string | null;
  latitude: number | null;
  longitude: number | null;
}

const trimmedOrNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

/** 20-character schema limit on house_number — "12A" is kept, junk is cut. */
export function clampHouseNumber(value: string): string {
  return value.trim().slice(0, 20);
}

export function clampPostalCode(value: string): string {
  return value.trim().slice(0, 20);
}

export function buildAddressSavePayload(input: AddressSaveInput): AddressSavePayload {
  const street = input.streetAddress.trim();
  return {
    country_id: input.countryId ?? 0,
    county_id: input.countyId,
    city_id: input.cityId ?? 0,
    street_address: street.slice(0, 255),
    house_number: trimmedOrNull(clampHouseNumber(input.houseNumber)),
    postal_code: trimmedOrNull(clampPostalCode(input.postalCode)),
    // No apartment field exists: the free-text slot carries it.
    landmark: trimmedOrNull(input.apartment.slice(0, 255)),
    formatted_address: trimmedOrNull(input.formattedAddress.slice(0, 500)),
    latitude: input.latitude,
    longitude: input.longitude,
  };
}

/** A payload the backend will accept: ids + street + both coordinates. */
export function isSavableAddress(payload: AddressSavePayload): boolean {
  return (
    payload.country_id > 0 &&
    payload.city_id > 0 &&
    payload.street_address.length > 0 &&
    typeof payload.latitude === 'number' &&
    typeof payload.longitude === 'number'
  );
}

/* ─────────────────────────────────────────────────────────────── errors ── */

export interface AddressSaveFailure {
  /** The translated key to show, or null when the server supplied real text. */
  messageKey: string | null;
  /** The server's own sentence (422 detail / 409 detail), shown verbatim. */
  serverMessage: string | null;
  /** 422 detail[] mapped by field name. */
  fieldErrors: Record<string, string>;
  status: number | null;
}

const ADDRESS_FIELDS = [
  'country_id',
  'county_id',
  'city_id',
  'house_number',
  'street_address',
  'postal_code',
  'landmark',
  'formatted_address',
  'latitude',
  'longitude',
  'is_default',
];

/** Pydantic's "Value error, X" prefix is noise to a user. */
function cleanMessage(message: unknown): string {
  if (typeof message !== 'string') return '';
  return message.startsWith('Value error, ') ? message.slice('Value error, '.length) : message;
}

/**
 * Turn an axios failure into (a) the real backend text whenever there is one
 * and (b) the generic key only for a network failure. Never both.
 */
export function describeAddressSaveError(error: unknown): AddressSaveFailure {
  const err = error as {
    response?: { status?: number; data?: { detail?: unknown; message?: unknown } };
    message?: string;
  };
  const status = err?.response?.status ?? null;
  const data = err?.response?.data;

  if (!err?.response) {
    return { messageKey: 'addr_c_err_network', serverMessage: null, fieldErrors: {}, status: null };
  }
  if (status === 401) {
    return { messageKey: 'addr_c_err_session', serverMessage: null, fieldErrors: {}, status };
  }

  const detail = data?.detail;
  const fieldErrors: Record<string, string> = {};
  const general: string[] = [];

  if (Array.isArray(detail)) {
    for (const row of detail as { loc?: unknown; msg?: unknown }[]) {
      const field = Array.isArray(row?.loc) ? String(row.loc[row.loc.length - 1]) : null;
      const message = cleanMessage(row?.msg);
      if (field && ADDRESS_FIELDS.includes(field) && message) fieldErrors[field] = message;
      else if (message) general.push(message);
    }
  } else if (typeof detail === 'string' && detail.trim()) {
    general.push(detail.trim());
  } else if (typeof data?.message === 'string' && data.message.trim()) {
    general.push(data.message.trim());
  }

  const serverMessage = general.join('\n') || null;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    // Field-level detail is shown on its own; a general sentence only when the
    // server said nothing we could place.
    messageKey:
      serverMessage || hasFieldErrors
        ? null
        : status === 409
          ? 'addr_err_exists'
          : 'addr_c_err_generic',
    serverMessage,
    fieldErrors,
    status,
  };
}
