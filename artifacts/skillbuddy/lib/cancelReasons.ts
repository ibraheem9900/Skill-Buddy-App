/**
 * cancelReasons.ts — the predefined Cancel Job reasons (boss's item 7).
 *
 * THE CONTRACT (read from openapi.json, not invented): POST
 * /api/v1/jobs/{job_id}/cancel takes JobCancelRequest = { reason: string,
 * 3..255 chars, NO enum; notes?: string | null; acknowledge_fee?: boolean }.
 * There is no `reason_code` field, so NONE is sent.
 *
 * For that reason the CANONICAL ENGLISH LABEL is what goes on the wire for a
 * predefined choice — providers and admins therefore always read the same value
 * regardless of the user's app language. Only "Other" sends typed text.
 *
 * Labels are translation keys so the user sees their own language; the wire
 * value is fixed English and lives here, once.
 */

export type CancelReasonCode =
  | 'PLANS_CHANGED'
  | 'FOUND_ANOTHER_PROVIDER'
  | 'BOOKED_BY_MISTAKE'
  | 'BIDS_TOO_EXPENSIVE'
  | 'NO_SUITABLE_BIDS'
  | 'WRONG_JOB_DETAILS'
  | 'PROVIDER_UNAVAILABLE'
  | 'OTHER';

export interface CancelReasonOption {
  code: CancelReasonCode;
  /** i18next key the radio row shows. */
  labelKey: string;
  /** The exact string sent for this choice — canonical English. */
  canonicalLabel: string;
}

/** The boss's list, in the boss's order. */
export const CANCEL_REASONS: readonly CancelReasonOption[] = [
  { code: 'PLANS_CHANGED', labelKey: 'cancel_reason_plans', canonicalLabel: 'My plans changed' },
  {
    code: 'FOUND_ANOTHER_PROVIDER',
    labelKey: 'cancel_reason_found_other',
    canonicalLabel: 'I found another provider',
  },
  {
    code: 'BOOKED_BY_MISTAKE',
    labelKey: 'cancel_reason_booked_mistake',
    canonicalLabel: 'I booked by mistake',
  },
  {
    code: 'BIDS_TOO_EXPENSIVE',
    labelKey: 'cancel_reason_too_expensive',
    canonicalLabel: 'The bids are too expensive',
  },
  {
    code: 'NO_SUITABLE_BIDS',
    labelKey: 'cancel_reason_no_bids',
    canonicalLabel: 'No suitable bids received',
  },
  {
    code: 'WRONG_JOB_DETAILS',
    labelKey: 'cancel_reason_wrong_details',
    canonicalLabel: 'I entered the wrong job details',
  },
  {
    code: 'PROVIDER_UNAVAILABLE',
    labelKey: 'cancel_reason_provider_unavailable',
    canonicalLabel: 'The provider is no longer available',
  },
  { code: 'OTHER', labelKey: 'cancel_reason_other', canonicalLabel: 'Other' },
] as const;

/** The option behind a code, or null for "nothing chosen yet". */
export function cancelReasonOption(
  code: CancelReasonCode | null | undefined
): CancelReasonOption | null {
  if (!code) return null;
  return CANCEL_REASONS.find((option) => option.code === code) ?? null;
}

/** "Other" is the only choice that reveals (and requires) free text. */
export function isOtherReason(code: CancelReasonCode | null | undefined): boolean {
  return code === 'OTHER';
}

/** What the form holds. */
export interface CancelReasonForm {
  code: CancelReasonCode | null;
  otherText: string;
}

/** Same 3–255 range the backend declares for `reason`. */
export const OTHER_REASON_MIN = 3;
export const OTHER_REASON_MAX = 255;

export type CancelReasonFormError =
  | 'jobd_cancel_err_reason_required'
  | 'cancel_reason_other_required'
  | 'jobd_cancel_err_reason_short';

/**
 * Why the form cannot be sent yet, or null. A predefined choice always passes;
 * "Other" must hold 3–255 trimmed characters (the counter's live character
 * count includes spaces, the validation is on the trimmed value).
 */
export function cancelReasonFormError(form: CancelReasonForm): CancelReasonFormError | null {
  if (!form.code) return 'jobd_cancel_err_reason_required';
  if (!isOtherReason(form.code)) return null;
  const text = form.otherText.trim();
  if (text.length === 0) return 'cancel_reason_other_required';
  if (text.length < OTHER_REASON_MIN) return 'jobd_cancel_err_reason_short';
  return null;
}

/** The Cancel button is disabled exactly while there is an error. */
export function canSubmitCancelReason(form: CancelReasonForm): boolean {
  return cancelReasonFormError(form) === null;
}

/**
 * The body's `reason` string: the canonical English label for a predefined
 * choice, the trimmed typed text for "Other". Null while the form is invalid,
 * so an invalid form can never build a request.
 */
export function resolveCancelReasonPayload(form: CancelReasonForm): string | null {
  if (!canSubmitCancelReason(form)) return null;
  if (isOtherReason(form.code)) return form.otherText.trim();
  return cancelReasonOption(form.code)?.canonicalLabel ?? null;
}
