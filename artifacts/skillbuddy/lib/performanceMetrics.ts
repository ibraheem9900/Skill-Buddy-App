/**
 * performanceMetrics.ts — provider performance tiles.
 *
 * UNITS / SCALES (from openapi + live payloads):
 *  - star_rating: number 0–5, one decimal
 *  - total_reviews: integer count
 *  - total_jobs_completed: integer count
 *  - acceptance_rate: fraction 0–1 (live value e.g. 0.92) → shown as %
 *  - response_time_avg: MINUTES (provider summary) → shown as "x min"
 *  - credibility_score: integer, no documented bound → shown as sent
 *  - badge_count / badge_tier: integer count / null until the backend adds it
 *  - monthly_income_cents: integer CENTS → EUR
 *  - on-time arrival rate / cancellation rate: NOT available from the API
 *    (no arrival-vs-proposed timestamps, no cancelled/withdrawn counters on the
 *    provider summary) → shown as "—" and listed as a backend gap.
 */

export type PerformancePeriod = 'month' | 'last3' | 'all';

export const PERFORMANCE_PERIODS: readonly PerformancePeriod[] = ['month', 'last3', 'all'];

export interface ProviderMetricsSource {
  star_rating?: number | null;
  total_reviews?: number | null;
  total_jobs_completed?: number | null;
  acceptance_rate?: number | null;
  response_time_avg?: number | null;
  credibility_score?: number | null;
  badge_count?: number | null;
  badge_tier?: string | null;
  monthly_income_cents?: number | null;
  on_time_rate?: number | null;
  cancellation_rate?: number | null;
}

export interface MetricTile {
  key: string;
  labelKey: string;
  value: string;
  /** false → render the neutral "—" placeholder, never a fake number. */
  available: boolean;
}

export const METRIC_PLACEHOLDER = '—';

function fixed(value: number, digits: number): string {
  return value.toFixed(digits);
}

export function formatRating(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return METRIC_PLACEHOLDER;
  return fixed(Math.min(5, value), 1);
}

/** 0.92 → "92 %". Values above 1 are treated as already-percent. */
export function formatRate(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return METRIC_PLACEHOLDER;
  const percent = value <= 1 ? value * 100 : value;
  return `${Math.round(percent)} %`;
}

export function formatMinutes(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return METRIC_PLACEHOLDER;
  if (value < 1) return '<1 min';
  return `${Math.round(value)} min`;
}

export function formatCount(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return METRIC_PLACEHOLDER;
  return String(Math.round(value));
}

export function formatCredibility(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return METRIC_PLACEHOLDER;
  return String(Math.round(value));
}

export function formatEuroCents(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return METRIC_PLACEHOLDER;
  return `€${(value / 100).toFixed(2)}`;
}

/**
 * Metrics for the selected period. The provider summary is a single snapshot
 * (no history), so the period only changes income: month = the current month,
 * "last 3 months" and "all time" need a backend period parameter and fall back
 * to the same snapshot with the period chip still selected (documented gap).
 */
export function buildMetricTiles(
  source: ProviderMetricsSource | null | undefined,
  _period: PerformancePeriod
): MetricTile[] {
  const s = source ?? {};
  const rating = formatRating(s.star_rating);
  const reviews = formatCount(s.total_reviews);
  const tier = (s.badge_tier ?? '').trim();

  return [
    { key: 'rating', labelKey: 'perf_rating', value: rating === METRIC_PLACEHOLDER ? rating : `${rating} ★`, available: rating !== METRIC_PLACEHOLDER },
    { key: 'reviews', labelKey: 'perf_reviews', value: reviews, available: reviews !== METRIC_PLACEHOLDER },
    { key: 'jobs', labelKey: 'perf_jobs', value: formatCount(s.total_jobs_completed), available: typeof s.total_jobs_completed === 'number' },
    { key: 'acceptance', labelKey: 'perf_acceptance', value: formatRate(s.acceptance_rate), available: typeof s.acceptance_rate === 'number' },
    { key: 'response', labelKey: 'perf_response', value: formatMinutes(s.response_time_avg), available: typeof s.response_time_avg === 'number' },
    { key: 'on_time', labelKey: 'perf_on_time', value: formatRate(s.on_time_rate), available: typeof s.on_time_rate === 'number' },
    { key: 'cancellation', labelKey: 'perf_cancellation', value: formatRate(s.cancellation_rate), available: typeof s.cancellation_rate === 'number' },
    { key: 'credibility', labelKey: 'perf_credibility', value: formatCredibility(s.credibility_score), available: typeof s.credibility_score === 'number' },
    { key: 'badges', labelKey: 'perf_badges', value: tier ? `${formatCount(s.badge_count)} · ${tier}` : formatCount(s.badge_count), available: typeof s.badge_count === 'number' },
    { key: 'income', labelKey: 'perf_income', value: formatEuroCents(s.monthly_income_cents), available: typeof s.monthly_income_cents === 'number' },
  ];
}
