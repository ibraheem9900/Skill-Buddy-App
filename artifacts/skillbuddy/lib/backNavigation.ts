/**
 * backNavigation.ts — what the circular back button does, in one tested place.
 *
 * THE BUG (boss's item 3). Every screen used `router.back()`. The Job Details
 * screen is reached in two ways that leave NO history entry behind:
 *   • right after publishing, because the wizard finishes with
 *     `router.replace('/job/{id}')` — replace does not create a back entry;
 *   • from a deep link / notification, where the app opens straight on the job.
 * In both cases `back()` is a silent no-op, so the button "does nothing".
 *
 * The rule is therefore: go back when the navigator really can, otherwise land
 * on the Jobs tab (the screen the user would expect). The decision is pure so it
 * can be tested without a navigator, and it is the ONE fallback used by the
 * shared <BackButton> and by the Android hardware back on Job Details.
 */

/** Where the fallback goes — the Jobs tab, not the app's first screen. */
export const BACK_FALLBACK_HREF = '/(tabs)/jobs' as const;

export type BackAction = 'back' | 'jobs-tab';

/**
 * 'back' when there is history, 'jobs-tab' when there is none. `undefined`
 * (a navigator that cannot answer yet) is treated as "no history", because a
 * silent no-op is the exact failure being fixed.
 */
export function resolveBackAction(canGoBack: boolean | null | undefined): BackAction {
  return canGoBack === true ? 'back' : 'jobs-tab';
}
