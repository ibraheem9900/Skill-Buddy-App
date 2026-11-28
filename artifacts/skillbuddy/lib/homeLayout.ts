/**
 * homeLayout.ts — the ONE Home structure both roles render (boss's item 2).
 *
 * The Client home is the reference. `HOME_SECTIONS` is its section order, and
 * `homeSectionsFor()` returns that same list for BOTH roles: the screen builds
 * one tree and only the OFFERS slot (its title + cards + empty state + "See
 * all" destination) changes. The `top` slot is where the client's activity and
 * booking widgets live; the pilot has no such widget today, so the slot is
 * simply empty — the section ORDER and every shared section (header,
 * categories, Why SkillBuddy?, Invite a friend, tab bar) are identical.
 *
 * This is a pure module so the structural guarantee is a unit test instead of a
 * promise: `homeSectionsFor('CLIENT')` must equal `homeSectionsFor('PROVIDER')`
 * while `offersConfigFor` must differ.
 */

export type HomeRole = 'CLIENT' | 'PROVIDER';

/** Every section of the shared Home, in render order. */
export const HOME_SECTIONS = [
  'top',
  'title',
  'categories',
  'offers',
  'work',
  'why',
  'specials',
  'invite',
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number];

/** The same order for both roles — the sole per-role difference is `offers`. */
export function homeSectionsFor(_role: HomeRole): HomeSectionId[] {
  return [...HOME_SECTIONS];
}

export interface OffersConfig {
  /** Which data/cards fill the slot. */
  kind: 'service' | 'job';
  /** Section heading (i18next key). */
  titleKey: string;
  /** "See all" destination. */
  seeAllHref: string;
  emptyTitleKey: string;
  emptySubKey: string;
}

/**
 * CLIENT → the client's service offers (the reference screen).
 * PILOT   → job offers from GET /providers/me/nearby-jobs, rendered with the
 *           same card component and visual style, under "Jobs for you today".
 */
export function offersConfigFor(role: HomeRole): OffersConfig {
  if (role === 'PROVIDER') {
    return {
      kind: 'job',
      titleKey: 'home_jobs_for_you',
      seeAllHref: '/(tabs)/jobs',
      emptyTitleKey: 'home_jobs_empty',
      emptySubKey: 'home_jobs_empty_sub',
    };
  }
  return {
    kind: 'service',
    titleKey: 'home_popular_services',
    seeAllHref: '/search',
    emptyTitleKey: 'services_empty_title',
    emptySubKey: 'home_offers_empty_sub',
  };
}

/** The pilot's search/filter buttons operate on the jobs feed. */
export function offersSearchHref(role: HomeRole): string {
  return role === 'PROVIDER' ? '/(tabs)/jobs' : '/search';
}
