/**
 * serviceAvailability.ts — "is this service bookable?" from real fields only.
 *
 * GET /services/{id} returns `is_active` and `status`; the list row does not
 * carry them, so a missing flag means "unknown" and the card stays enabled
 * (nothing is disabled on a guess). An inactive service renders disabled with
 * the existing translated label (svcd_unavailable) and no booking button.
 */

export interface ServiceAvailabilityLike {
  is_active?: boolean | null;
  status?: string | null;
}

const INACTIVE_STATUSES = new Set(['INACTIVE', 'DISABLED', 'ARCHIVED', 'DELETED']);

/** True unless the backend explicitly says the service is unavailable. */
export function isServiceAvailable(service: ServiceAvailabilityLike | null | undefined): boolean {
  if (!service) return true;
  if (service.is_active === false) return false;
  const status = (service.status ?? '').trim().toUpperCase();
  if (status.length > 0 && INACTIVE_STATUSES.has(status)) return false;
  return true;
}
