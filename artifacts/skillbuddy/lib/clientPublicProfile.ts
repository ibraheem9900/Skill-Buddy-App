/**
 * clientPublicProfile.ts — how a CLIENT's public card is described to a pilot.
 *
 * The contract (docs/backend-patches/part1.md §6) is deliberately narrow:
 * first name, last initial, avatar, member since, rating, total jobs, total
 * reviews, credibility. No e-mail, phone, address or document field exists, and
 * this module only ever reads those eight.
 *
 * NOTHING IS PADDED. A new client has `rating: null` and `total_reviews: 0`;
 * that renders "No reviews yet", not "0.0". A missing number is omitted from
 * the stats rather than shown as 0.
 */

export interface ClientPublicProfileLike {
  client_id?: number | null;
  first_name?: string | null;
  last_initial?: string | null;
  avatar_url?: string | null;
  member_since?: string | null;
  rating?: number | null;
  total_reviews?: number | null;
  total_jobs?: number | null;
  credibility_score?: number | null;
}

export interface ClientStat {
  key: 'rating' | 'jobs' | 'reviews' | 'credibility';
  value: string;
}

/** `Mari K.` — never more than the contract allows. */
export function clientDisplayName(profile: ClientPublicProfileLike | null | undefined): string {
  const first = (profile?.first_name ?? '').trim();
  const initial = (profile?.last_initial ?? '').trim().charAt(0).toUpperCase();
  if (!first && !initial) return '';
  if (!initial) return first;
  return `${first} ${initial}.`.trim();
}

/** The avatar fallback letter (first name, else the initial, else "?"). */
export function clientInitial(profile: ClientPublicProfileLike | null | undefined): string {
  const first = (profile?.first_name ?? '').trim().charAt(0);
  if (first) return first.toUpperCase();
  const initial = (profile?.last_initial ?? '').trim().charAt(0);
  return initial ? initial.toUpperCase() : '?';
}

/** `March 2025`, or '' when the date is missing/unreadable. */
export function memberSinceLabel(
  iso: string | null | undefined,
  locale: string
): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
  } catch {
    return `${date.getMonth() + 1}/${date.getFullYear()}`;
  }
}

/** The stat row — only values the server actually sent. */
export function clientStats(profile: ClientPublicProfileLike | null | undefined): ClientStat[] {
  if (!profile) return [];
  const stats: ClientStat[] = [];
  if (typeof profile.rating === 'number' && Number.isFinite(profile.rating)) {
    stats.push({ key: 'rating', value: profile.rating.toFixed(1) });
  }
  if (typeof profile.total_jobs === 'number' && profile.total_jobs >= 0) {
    stats.push({ key: 'jobs', value: String(profile.total_jobs) });
  }
  if (typeof profile.total_reviews === 'number' && profile.total_reviews >= 0) {
    stats.push({ key: 'reviews', value: String(profile.total_reviews) });
  }
  if (typeof profile.credibility_score === 'number' && Number.isFinite(profile.credibility_score)) {
    stats.push({ key: 'credibility', value: `${Math.round(profile.credibility_score)}%` });
  }
  return stats;
}

/** Does this response carry a usable card at all? */
export function hasClientCard(profile: ClientPublicProfileLike | null | undefined): boolean {
  if (!profile) return false;
  return typeof profile.client_id === 'number' && clientDisplayName(profile).length > 0;
}

/** No rating yet is said in words, never as 0.0. */
export function ratingLabel(profile: ClientPublicProfileLike | null | undefined): string | null {
  if (typeof profile?.rating === 'number' && Number.isFinite(profile.rating)) {
    return profile.rating.toFixed(1);
  }
  return null;
}

/** The route to the full client profile, or null without a real id. */
export function clientProfileRoute(jobId: number | null, clientId: number | null | undefined): string | null {
  if (jobId === null || typeof clientId !== 'number' || !Number.isFinite(clientId)) return null;
  return `/job/${jobId}/client?clientId=${clientId}`;
}
