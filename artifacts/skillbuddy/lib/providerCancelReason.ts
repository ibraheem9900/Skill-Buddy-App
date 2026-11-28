/**
 * providerCancelReason.ts — the required reason when a pilot cancels an
 * ACCEPTED job.
 *
 * POST /jobs/{job_id}/provider-cancel exists (so the capability is ON), but the
 * spec has no reason field: the handover asks for `reason` + optional `notes`.
 * Only when the backend accepts it is the reason sent; the UI never invents a
 * penalty — any consequence text must come back from the response.
 *
 * The value sent for a preset is the canonical ENGLISH label (stable, not
 * translated); "Other" sends the typed text (3–255 chars, trimmed).
 */

export interface CancelReasonPreset {
  id: string;
  /** i18n key for the label shown to the pilot. */
  labelKey: string;
  /** Exact English value sent to the backend. */
  value: string;
}

export const CANCEL_REASON_PRESETS: CancelReasonPreset[] = [
  { id: 'unwell', labelKey: 'cancel.reason.unwell', value: 'I am unwell' },
  { id: 'transport', labelKey: 'cancel.reason.transport', value: 'Transport or vehicle problem' },
  { id: 'schedule', labelKey: 'cancel.reason.schedule', value: 'Schedule conflict' },
  { id: 'unreachable', labelKey: 'cancel.reason.unreachable', value: 'Client is unreachable' },
  { id: 'safety', labelKey: 'cancel.reason.safety', value: 'Safety concern' },
  { id: 'details_different', labelKey: 'cancel.reason.detailsDifferent', value: 'The job details were different' },
  { id: 'other', labelKey: 'cancel.reason.other', value: 'Other' },
];

export const OTHER_PRESET_ID = 'other';
export const CUSTOM_REASON_MIN = 3;
export const CUSTOM_REASON_MAX = 255;

export interface CancelReasonInput {
  presetId: string | null;
  customText?: string | null;
}

export interface CancelReasonValidation {
  valid: boolean;
  /** The exact value to send, or null when invalid. */
  reason: string | null;
  code: 'OK' | 'NO_PRESET' | 'UNKNOWN_PRESET' | 'CUSTOM_TOO_SHORT' | 'CUSTOM_TOO_LONG' | 'CUSTOM_REQUIRED';
  /** Characters typed, for the counter. */
  length: number;
}

/** Validate the selection and produce the payload value. */
export function validateCancelReason(input: CancelReasonInput): CancelReasonValidation {
  const custom = (input.customText ?? '').trim();
  if (!input.presetId) return { valid: false, reason: null, code: 'NO_PRESET', length: custom.length };
  const preset = CANCEL_REASON_PRESETS.find((entry) => entry.id === input.presetId) ?? null;
  if (!preset) return { valid: false, reason: null, code: 'UNKNOWN_PRESET', length: custom.length };
  if (preset.id !== OTHER_PRESET_ID) {
    return { valid: true, reason: preset.value, code: 'OK', length: 0 };
  }
  if (custom.length === 0) return { valid: false, reason: null, code: 'CUSTOM_REQUIRED', length: 0 };
  if (custom.length < CUSTOM_REASON_MIN) return { valid: false, reason: null, code: 'CUSTOM_TOO_SHORT', length: custom.length };
  if (custom.length > CUSTOM_REASON_MAX) return { valid: false, reason: null, code: 'CUSTOM_TOO_LONG', length: custom.length };
  return { valid: true, reason: custom, code: 'OK', length: custom.length };
}

/** The cancel button is enabled only with a valid reason. */
export function canSubmitCancel(input: CancelReasonInput): boolean {
  return validateCancelReason(input).valid;
}

/** The payload for POST /jobs/{job_id}/provider-cancel. */
export function providerCancelPayload(input: CancelReasonInput): { reason: string } | null {
  const result = validateCancelReason(input);
  return result.valid && result.reason ? { reason: result.reason } : null;
}

/**
 * Consequence text: ONLY what the backend returned. Returns null otherwise, so
 * the screen renders nothing rather than an invented fee.
 */
export function consequenceFromResponse(response: unknown): string | null {
  if (!response || typeof response !== 'object') return null;
  const record = response as Record<string, unknown>;
  for (const key of ['penalty_message', 'consequence', 'cancellation_fee_message']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return null;
}
