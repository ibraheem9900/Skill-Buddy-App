/**
 * constants/pricing.ts — THE points rule, in one place.
 *
 * Product rule: **1 credit point = €0.10**, i.e. 10 points = €1.00, 300 points =
 * €30.00.
 *
 * ROUNDING (one rule, written here and nowhere else):
 *   euro cents → points is rounded **HALF UP to whole points**.
 *     €0.99 → 9.9 → 10 pts      €0.94 → 9.4 → 9 pts
 *     €0.95 → 9.5 → 10 pts      €0.05 → 0.5 → 1 pt
 *   points → euro cents is exact (points × 10), never rounded.
 *
 * Money is integer cents everywhere. A price is never a float and a points
 * figure is never a float on screen; see lib/pricePoints.ts.
 */

/** Cents in one credit point: €0.10. */
export const CENTS_PER_POINT = 10;

/** The documented rounding mode for cents → points. */
export const POINTS_ROUNDING = 'HALF_UP' as const;

/** The suffix shown after a points figure (translated per locale in the UI). */
export const POINTS_SUFFIX = 'pts';
