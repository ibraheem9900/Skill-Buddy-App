/**
 * apiErrors.ts
 *
 * Maps the backend's machine-readable error codes (and, as a fallback, the HTTP
 * status) onto ONE i18n key per case, so a screen renders a translated sentence
 * instead of the server's English `detail` text.
 *
 * ── WHERE THE CODES COME FROM ──────────────────────────────────────────────
 * The live backend answers FastAPI validation errors as
 *   { "detail": [ { "loc": [...], "msg": "...", "type": "..." } ] }
 * and business-rule refusals as `detail` with a stable code in the message for
 * the rules the audit found missing (SLOT_*, EXPECTED_HOURS_*, DAY_*, ...).
 * The codes below are the agreed contract (docs/api-audit-bids.md, section
 * "Error codes"); anything unknown falls back to the status-based key and then
 * to `api_err_generic`, so a new server code can never blank a screen.
 *
 * Pure: no axios, no fetch, no React. Callers pass the pieces they already have:
 *   apiErrorKey({ code: body.error?.code ?? null, status: err.response?.status })
 */

/** Every key this module can return — all exist in en/de/et/lv/lt. */
export type ApiErrorKey =
  | 'api_err_generic'
  | 'api_err_network'
  | 'api_err_slot_required'
  | 'api_err_slot_unknown'
  | 'api_err_slot_duplicate'
  | 'api_err_slot_anytime_exclusive'
  | 'api_err_slot_in_past'
  | 'api_err_expected_hours_invalid'
  | 'api_err_expected_hours_too_high'
  | 'api_err_day_note_too_long'
  | 'api_err_min_days_required'
  | 'api_err_not_job_owner'
  | 'api_err_job_not_editable'
  | 'api_err_day_date_exists'
  | 'api_err_address_outside_service_area'
  | 'api_err_price_invalid';

/**
 * Backend code → i18n key. Keys are the canonical UPPER_SNAKE codes from the
 * backend patch (docs/backend-patches); the aliases on the right cover the
 * `type` values FastAPI emits for the same situation, so a 422 produced by
 * Pydantic (before our rule code runs) still lands on a readable message.
 */
export const API_ERROR_KEYS: Record<string, ApiErrorKey> = {
  SLOT_REQUIRED: 'api_err_slot_required',
  SLOT_UNKNOWN: 'api_err_slot_unknown',
  SLOT_DUPLICATE: 'api_err_slot_duplicate',
  SLOT_ANYTIME_EXCLUSIVE: 'api_err_slot_anytime_exclusive',
  SLOT_IN_PAST: 'api_err_slot_in_past',
  EXPECTED_HOURS_INVALID: 'api_err_expected_hours_invalid',
  EXPECTED_HOURS_TOO_HIGH: 'api_err_expected_hours_too_high',
  DAY_NOTE_TOO_LONG: 'api_err_day_note_too_long',
  MIN_DAYS_REQUIRED: 'api_err_min_days_required',
  NOT_JOB_OWNER: 'api_err_not_job_owner',
  JOB_NOT_EDITABLE: 'api_err_job_not_editable',
  DAY_DATE_EXISTS: 'api_err_day_date_exists',
  ADDRESS_OUTSIDE_SERVICE_AREA: 'api_err_address_outside_service_area',
  PRICE_INVALID: 'api_err_price_invalid',
  // FastAPI/Pydantic type aliases for the same refusals.
  string_too_long: 'api_err_day_note_too_long',
  greater_than: 'api_err_price_invalid',
  less_than_equal: 'api_err_price_invalid',
};

/** HTTP status → i18n key, used when no code is present or the code is unknown. */
const STATUS_KEYS: Record<number, ApiErrorKey> = {
  401: 'api_err_generic',
  403: 'api_err_not_job_owner',
  404: 'api_err_generic',
  409: 'api_err_job_not_editable',
  422: 'api_err_generic',
};

export interface ApiErrorInput {
  /** The backend's machine-readable code, if the response carried one. */
  code?: string | null;
  /** `error.response?.status` from axios, or null for a transport failure. */
  status?: number | null;
  /** True when the request never reached the server (timeout / no network). */
  network?: boolean;
}

/**
 * The i18n key for a failed request.
 *
 * Precedence: transport failure → known code → status → generic. An unknown
 * code never wins over a known status (a new server rule on a 409 still reads
 * as "no longer editable"), which is the safer failure mode.
 */
export function apiErrorKey(input: ApiErrorInput): ApiErrorKey {
  if (input.network) return 'api_err_network';
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  if (code.length > 0 && API_ERROR_KEYS[code]) return API_ERROR_KEYS[code];
  const status = typeof input.status === 'number' ? input.status : null;
  if (status !== null && STATUS_KEYS[status]) return STATUS_KEYS[status];
  return 'api_err_generic';
}

/**
 * Pull a machine-readable code out of whatever the backend sent.
 *
 * Two shapes are recognised:
 *   { error: { code: "SLOT_IN_PAST" } }        — the structured wrapper
 *   { detail: "SLOT_IN_PAST: ..." }            — a plain detail string whose
 *                                                first token is the code
 * Anything else is null, and the caller falls back to the status.
 */
export function apiErrorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const wrapped = record.error;
  if (wrapped && typeof wrapped === 'object') {
    const code = (wrapped as Record<string, unknown>).code;
    if (typeof code === 'string' && code.trim().length > 0) return code.trim();
  }
  const detail = record.detail;
  if (typeof detail === 'string') {
    const match = /^([A-Z][A-Z0-9_]{2,}):/.exec(detail.trim());
    if (match) return match[1];
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (first && typeof first === 'object') {
      const type = (first as Record<string, unknown>).type;
      if (typeof type === 'string' && type.trim().length > 0) return type.trim();
    }
  }
  return null;
}
