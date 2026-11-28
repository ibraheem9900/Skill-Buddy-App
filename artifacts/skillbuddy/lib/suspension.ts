/**
 * suspension.ts — is this PILOT suspended?
 *
 * TWO SOURCES, in this order:
 *   1. a BACKEND flag on GET /api/v1/providers/profile — authoritative and
 *      always wins when present;
 *   2. the LOCAL rating rule, because the live profile response has NO
 *      suspension field today (verified against openapi.json: ProviderProfileResponse
 *      carries is_active, star_rating, total_reviews … and nothing about
 *      suspension). The rule is frozen in constants/suspension.ts.
 *
 * The fallback is exact:
 *   suspended  ⟺  total_reviews >= MIN_REVIEWS_FOR_SUSPENSION
 *                 AND star_rating < SUSPENSION_RATING_THRESHOLD
 * so 4.0 is fine, 3.99 is not, and a pilot with no reviews is never suspended by
 * the local rule. An unreadable rating is treated as "no rating", never as 0.
 *
 * A SUSPENDED current_status (the provider status feed) counts as a backend flag
 * too, so a status-only suspension is honoured.
 */

import {
  MIN_REVIEWS_FOR_SUSPENSION,
  SUSPENSION_RATING_THRESHOLD,
} from '../constants/suspension';

/** The profile fields this module reads (a structural subset of ProviderProfile). */
export interface ProviderProfileLike {
  is_active?: boolean | null;
  star_rating?: number | string | null;
  total_reviews?: number | null;
  /** Backend flag variants, whichever the API ships first. */
  is_suspended?: boolean | null;
  suspended?: boolean | null;
  suspension_status?: string | null;
  suspended_until?: string | null;
  suspension?: { active?: boolean | null; status?: string | null; suspended_until?: string | null } | null;
  current_status?: { status?: string | null } | null;
}

export type SuspensionSource = 'backend_flag' | 'rating' | 'none';

export interface SuspensionState {
  suspended: boolean;
  source: SuspensionSource;
  /** Why, in a short machine token the screen can translate. */
  reason: 'backend' | 'rating' | null;
  rating: number | null;
  reviews: number;
  /** ISO date the backend says a suspension ends, when it sends one. */
  until: string | null;
}

const NONE: SuspensionState = {
  suspended: false,
  source: 'none',
  reason: null,
  rating: null,
  reviews: 0,
  until: null,
};

function toRating(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** A suspension field that is present and says "yes". */
function backendSaysSuspended(profile: ProviderProfileLike | null | undefined): {
  active: boolean;
  until: string | null;
} {
  if (!profile) return { active: false, until: null };
  const until =
    (typeof profile.suspended_until === 'string' && profile.suspended_until) ||
    (typeof profile.suspension?.suspended_until === 'string' && profile.suspension.suspended_until) ||
    null;

  if (profile.is_suspended === true) return { active: true, until };
  if (profile.suspended === true) return { active: true, until };
  if (profile.suspension?.active === true) return { active: true, until };

  const status = (profile.suspension_status ?? profile.suspension?.status ?? '').toString().toUpperCase();
  if (status === 'SUSPENDED' || status === 'ACTIVE') return { active: true, until };

  // The dedicated status feed's latest status can also carry it.
  const current = (profile.current_status?.status ?? '').toString().toUpperCase();
  if (current === 'SUSPENDED') return { active: true, until };

  return { active: false, until };
}

/**
 * Evaluate the suspension state for a pilot profile.
 *
 * `null`/`undefined` (no profile loaded yet, or no pilot profile at all) is
 * NEVER suspended: an unknown state must not block a legitimate pilot.
 */
export function evaluateSuspension(
  profile: ProviderProfileLike | null | undefined,
  options: { threshold?: number; minReviews?: number } = {}
): SuspensionState {
  if (!profile) return NONE;

  const threshold = options.threshold ?? SUSPENSION_RATING_THRESHOLD;
  const minReviews = options.minReviews ?? MIN_REVIEWS_FOR_SUSPENSION;
  const rating = toRating(profile.star_rating);
  const reviews = toCount(profile.total_reviews);
  const backend = backendSaysSuspended(profile);

  if (backend.active) {
    return {
      suspended: true,
      source: 'backend_flag',
      reason: 'backend',
      rating,
      reviews,
      until: backend.until,
    };
  }

  if (rating !== null && reviews >= minReviews && rating < threshold) {
    return {
      suspended: true,
      source: 'rating',
      reason: 'rating',
      rating,
      reviews,
      until: null,
    };
  }

  return { suspended: false, source: 'none', reason: null, rating, reviews, until: null };
}

/**
 * The one gate query used by screens and guards: is the PILOT view blocked?
 * The client role is never blocked by a pilot suspension.
 */
export function isPilotBlocked(
  state: SuspensionState | null | undefined,
  activeRole: string | null | undefined
): boolean {
  return activeRole === 'PROVIDER' && state?.suspended === true;
}

/** Copy for the reason line: the backend's rule or the local rating rule. */
export function suspensionReasonKey(state: SuspensionState | null | undefined): 'susp_reason_backend' | 'susp_reason_rating' {
  return state?.reason === 'backend' ? 'susp_reason_backend' : 'susp_reason_rating';
}
