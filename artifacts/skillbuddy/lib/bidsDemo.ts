/**
 * bidsDemo.ts
 *
 * The demo offers behind `USE_REAL_BIDS_API = false` in lib/bidsAdapter.
 *
 * These are NOT shown by default and are never mixed with real data: the flag is
 * TRUE, and the Bids screen reads GET /api/v1/jobs/{job_id}/bids. This exists so
 * the screen can still be previewed on a device with no session.
 *
 * The shapes mirror the live `BidResponse` schema exactly (decimal STRINGS for
 * money and distance, nullable photo/message) so the adapter is exercised the
 * same way by real and demo rows.
 */

import type { BidResponse, JobBidsResponse } from '@/types';

function demoBid(input: Partial<BidResponse> & { id: number; name: string }): BidResponse {
  return {
    id: input.id,
    job_id: input.job_id ?? 0,
    provider: {
      id: input.provider?.id ?? input.id,
      name: input.name,
      profile_photo_url: input.provider?.profile_photo_url ?? null,
      star_rating: input.provider?.star_rating ?? 4.5,
      badge_count: input.provider?.badge_count ?? 2,
      badge_tier: input.provider?.badge_tier ?? 'Silver',
      credibility_score: input.provider?.credibility_score ?? 70,
      acceptance_rate: input.provider?.acceptance_rate ?? 84,
      response_time_avg: input.provider?.response_time_avg ?? 12,
      total_jobs_completed: input.provider?.total_jobs_completed ?? 27,
    },
    offered_price: input.offered_price ?? '45',
    total_eta_minutes: input.total_eta_minutes ?? 120,
    message: input.message ?? null,
    milestones: input.milestones ?? [],
    status: input.status ?? 'PENDING',
    is_favourite: input.is_favourite ?? false,
    favourited_at: input.favourited_at ?? null,
    distance_km: input.distance_km ?? '1.4',
    distance_score: 10,
    star_rating_score: 9,
    badge_tier_score: 8,
    credibility_score: 7,
    total_score: 34,
    is_recommended: input.is_recommended ?? false,
    accepted_at: null,
    rejected_at: null,
    rejection_reason: null,
    withdrawn_at: null,
    expired_at: null,
    expiry_reason: null,
    created_at: input.created_at ?? new Date().toISOString(),
    updated_at: input.updated_at ?? new Date().toISOString(),
  };
}

export const DEMO_BIDS: JobBidsResponse = {
  job_id: 0,
  recommended: [
    demoBid({ id: 1, name: 'Mari Tamm', offered_price: '45', distance_km: '0.4', is_recommended: true }),
    demoBid({ id: 2, name: 'Jaan Kask', offered_price: '52.50', distance_km: '1.8' }),
  ],
  other_offers: [demoBid({ id: 3, name: 'Anna Saar', offered_price: '38', distance_km: '3.2' })],
  favourites: [],
  total_bids: 3,
};
