/**
 * constants/suspension.ts — THE ONE PLACE the suspension rule is written down.
 *
 * The app surfaces a full-screen, non-dismissible suspension screen in the PILOT
 * role when the pilot's rating has dropped below this threshold. The numbers are
 * product rules, not derived from an API, so they live here and nowhere else:
 * a change of policy is a one-line edit, and every test reads the same constant.
 *
 * NEEDS BOSS CONFIRMATION (see docs/part3-report.md):
 *   • is a rating of exactly 4.0 acceptable? (implemented: yes — strictly below)
 *   • how many reviews must exist before the rating counts? (implemented: 1, so
 *     a single bad review can suspend a pilot)
 *   • does a suspension also block the client role? (implemented: no)
 *   • how does a pilot appeal / get reinstated? (implemented: contact support)
 *
 * A backend suspension flag ALWAYS wins over these local numbers.
 */

/** A pilot is suspended while the star rating is strictly below this value. */
export const SUSPENSION_RATING_THRESHOLD = 4.0;

/**
 * Minimum number of reviews before the local rating rule may apply.
 *
 * 1 means "any review below 4.0 suspends". This is deliberately conservative
 * about hiding information: with 0 reviews the rule never fires (a new pilot is
 * not suspended), and with 4.0 exactly it never fires either.
 */
export const MIN_REVIEWS_FOR_SUSPENSION = 1;

/** Copy placeholder shown on the screen until Legal writes the recovery text. */
export const SUSPENSION_RECOVERY_IS_PLACEHOLDER = true;
