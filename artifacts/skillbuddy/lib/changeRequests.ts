/**
 * changeRequests.ts — the state machine and validation for job changes.
 *
 * The change-request endpoint does NOT exist in openapi.json, so the capability
 * is OFF and the UI stays hidden; this module is the contract's client half and
 * is unit-tested so enabling the flag later is a wiring change only.
 *
 * Rules implemented:
 *   · A TIME request and a PRICE request are SEPARATE rows, with independent
 *     statuses. Declining one never touches the other.
 *   · Price must be strictly greater than the current price (integer cents).
 *   · Added hours must keep every day's work finished by 23:00 — the caller
 *     passes the latest legal total, so the stepper and the validator agree.
 *   · Only a PENDING request may be accepted, declined or cancelled; an expired
 *     request cannot be revived.
 */

import { amountToCents } from './pricePoints';

export type ChangeRequestKind = 'TIME' | 'PRICE';

export type ChangeRequestStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export interface ChangeRequest {
  id: string;
  job_id: string;
  kind: ChangeRequestKind;
  requested_by: 'CLIENT' | 'PROVIDER';
  status: ChangeRequestStatus;
  from_hours?: number | null;
  to_hours?: number | null;
  from_price?: string | number | null;
  to_price?: string | number | null;
  message?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export const CHANGE_REQUEST_STATUSES: ChangeRequestStatus[] = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
];

/** The maximum decimals a price may carry (2, on cents). */
export const MAX_PRICE_DECIMALS = 2;

export interface ValidationResult {
  valid: boolean;
  code: 'OK' | 'NOT_GREATER' | 'INVALID_AMOUNT' | 'TOO_MANY_DECIMALS' | 'OVER_MAX' | 'HOURS_NOT_GREATER' | 'EXCEEDS_DAY_END' | 'NOT_WHOLE_HOURS';
}

/** Price increase: strictly greater, max 2 decimals, sane ceiling. */
export function validatePriceIncrease(
  currentPrice: string | number | null | undefined,
  nextPrice: string | number | null | undefined,
  maxCents = 500_000
): ValidationResult {
  const current = amountToCents(currentPrice);
  const next = amountToCents(nextPrice);
  if (next === null || next <= 0 || current === null) return { valid: false, code: 'INVALID_AMOUNT' };
  if (typeof nextPrice === 'string') {
    const fraction = nextPrice.split(/[.,]/)[1] ?? '';
    if (fraction.length > MAX_PRICE_DECIMALS) return { valid: false, code: 'TOO_MANY_DECIMALS' };
  }
  if (next <= current) return { valid: false, code: 'NOT_GREATER' };
  if (next > maxCents) return { valid: false, code: 'OVER_MAX' };
  return { valid: true, code: 'OK' };
}

/**
 * Added hours: whole hours, strictly more than now, and the new total must still
 * end by 23:00 (`maxTotalHours` comes from the latest slot start / agreed
 * arrival — the same cap the booking step uses).
 */
export function validateHoursIncrease(
  currentHours: number | null | undefined,
  nextHours: number | null | undefined,
  maxTotalHours: number | null | undefined
): ValidationResult {
  if (typeof currentHours !== 'number' || typeof nextHours !== 'number' || !Number.isFinite(currentHours) || !Number.isFinite(nextHours)) {
    return { valid: false, code: 'INVALID_AMOUNT' };
  }
  if (!Number.isInteger(nextHours)) return { valid: false, code: 'NOT_WHOLE_HOURS' };
  if (nextHours <= currentHours) return { valid: false, code: 'HOURS_NOT_GREATER' };
  if (typeof maxTotalHours === 'number' && Number.isFinite(maxTotalHours) && nextHours > maxTotalHours) {
    return { valid: false, code: 'EXCEEDS_DAY_END' };
  }
  return { valid: true, code: 'OK' };
}

/**
 * Build the requests for one submission: one row PER changed item, each PENDING.
 * Unchanged items are omitted (never a no-op request).
 */
export function buildChangeRequests(input: {
  jobId: string;
  currentHours: number;
  currentPrice: string | number;
  nextHours?: number | null;
  nextPrice?: string | number | null;
  message?: string | null;
  now?: string;
}): Array<Omit<ChangeRequest, 'id'>> {
  const now = input.now ?? new Date().toISOString();
  const rows: Array<Omit<ChangeRequest, 'id'>> = [];

  if (typeof input.nextHours === 'number' && input.nextHours !== input.currentHours) {
    rows.push({
      job_id: input.jobId,
      kind: 'TIME',
      requested_by: 'CLIENT',
      status: 'PENDING',
      from_hours: input.currentHours,
      to_hours: input.nextHours,
      message: input.message ?? null,
      created_at: now,
    });
  }

  if (input.nextPrice !== null && input.nextPrice !== undefined && input.nextPrice !== '') {
    const currentCents = amountToCents(input.currentPrice);
    const nextCents = amountToCents(input.nextPrice);
    if (nextCents !== null && nextCents !== currentCents) {
      rows.push({
        job_id: input.jobId,
        kind: 'PRICE',
        requested_by: 'CLIENT',
        status: 'PENDING',
        from_price: input.currentPrice,
        to_price: input.nextPrice,
        message: input.message ?? null,
        created_at: now,
      });
    }
  }

  return rows;
}

const ALLOWED: Record<ChangeRequestStatus, ChangeRequestStatus[]> = {
  PENDING: ['ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
  ACCEPTED: [],
  DECLINED: [],
  CANCELLED: [],
  EXPIRED: [],
};

/** May this transition happen? (terminal states never move again) */
export function canTransition(from: ChangeRequestStatus, to: ChangeRequestStatus): boolean {
  return ALLOWED[from]?.includes(to) ?? false;
}

/** Apply one transition, returning the same row when it is not allowed. */
export function transitionChangeRequest(
  request: ChangeRequest,
  to: ChangeRequestStatus,
  now = new Date().toISOString()
): ChangeRequest {
  if (!canTransition(request.status, to)) return request;
  return { ...request, status: to, resolved_at: now };
}

/** An accepted PRICE request changes the job only; accepted TIME changes hours. */
export function acceptedValuesFor(
  requests: readonly ChangeRequest[]
): { hours: number | null; price: string | number | null } {
  let hours: number | null = null;
  let price: string | number | null = null;
  for (const request of requests) {
    if (request.status !== 'ACCEPTED') continue;
    if (request.kind === 'TIME' && typeof request.to_hours === 'number') hours = request.to_hours;
    if (request.kind === 'PRICE' && request.to_price !== null && request.to_price !== undefined) price = request.to_price;
  }
  return { hours, price };
}

/** Pending rows for a role's action list. */
export function pendingRequests(requests: readonly ChangeRequest[]): ChangeRequest[] {
  return requests.filter((request) => request.status === 'PENDING');
}

/** Does an accepted PRICE increase need an extra payment? (payments are dummy) */
export function needsExtraPayment(requests: readonly ChangeRequest[]): boolean {
  return requests.some((request) => request.kind === 'PRICE' && request.status === 'ACCEPTED');
}
