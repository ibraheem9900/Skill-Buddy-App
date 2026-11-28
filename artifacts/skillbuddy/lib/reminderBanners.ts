/**
 * reminderBanners.ts — the single-banner queue.
 *
 * Four banners can compete. Exactly one is visible at a time, chosen by the
 * fixed priority below: a payment due beats an appointment, an appointment
 * beats the documents banner, and the welcome banner is the fallback. The
 * component only renders what `pickVisibleBanner` returns.
 */

export type BannerKind = 'welcome' | 'documents' | 'reminder' | 'payment';

export const BANNER_PRIORITY: Record<BannerKind, number> = {
  payment: 40,
  reminder: 30,
  documents: 20,
  welcome: 10,
};

export interface BannerCandidate {
  kind: BannerKind;
  /** Stable id (job id, payment id, 'welcome', 'documents'). */
  id: string;
  /** Higher wins within the same kind (e.g. the earliest due payment). */
  urgency?: number;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  createdAt?: number;
}

export function compareBanners(a: BannerCandidate, b: BannerCandidate): number {
  const byKind = BANNER_PRIORITY[b.kind] - BANNER_PRIORITY[a.kind];
  if (byKind !== 0) return byKind;
  const byUrgency = (b.urgency ?? 0) - (a.urgency ?? 0);
  if (byUrgency !== 0) return byUrgency;
  return (a.createdAt ?? 0) - (b.createdAt ?? 0);
}

/** Deterministic: the winner never depends on array order. */
export function pickVisibleBanner(candidates: readonly BannerCandidate[]): BannerCandidate | null {
  if (!candidates.length) return null;
  let best = candidates[0];
  for (const candidate of candidates) {
    if (compareBanners(candidate, best) < 0) best = candidate;
  }
  return best;
}

/** Everything except the winner, for "+N more". */
export function otherBanners(
  candidates: readonly BannerCandidate[],
  winner: BannerCandidate | null
): BannerCandidate[] {
  if (!winner) return [...candidates].sort(compareBanners);
  return candidates
    .filter((candidate) => !(candidate.kind === winner.kind && candidate.id === winner.id))
    .sort(compareBanners);
}

export function moreLabel(t: (key: any, opts?: any) => string, count: number): string {
  return t('banner_more', { n: count });
}

/** Appointment banner copy for the two roles. */
export function appointmentBannerText(
  t: (key: any, opts?: any) => string,
  role: 'CLIENT' | 'PROVIDER',
  when: string
): { title: string; subtitle: string } {
  return role === 'CLIENT'
    ? { title: t('banner_appt_client', { when }), subtitle: t('banner_appt_client_sub') }
    : { title: t('banner_appt_pilot', { when }), subtitle: t('banner_appt_pilot_sub') };
}
