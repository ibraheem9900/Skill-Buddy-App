/**
 * pilotAccess.ts — WHO may see the pilot side of the app.
 *
 * Three independent gates, all checked BEFORE a screen renders or a request is
 * made:
 *   1. ROLE      a CLIENT session never gets the pilot dashboard, the feed, the
 *                wallet, earnings, payouts, performance or the bid form.
 *   2. PROFILE   a PROVIDER role without a provider profile (`404` on
 *                /providers/profile) goes to the "Join as SkillBuddy Pilot"
 *                flow, not to an empty dashboard.
 *   3. SUSPENSION a suspended pilot sees only the blocking screen.
 *
 * Deep links and direct `router.push` calls are covered because the route list
 * below is matched on the pathname, not on how the user got there.
 */

/** Every route that only a registered, active pilot may open. */
export const PILOT_ONLY_ROUTES = [
  '/provider',
  '/profile/earnings',
  '/profile/performance',
  '/profile/payout',
  '/profile/wallet',
  '/profile/professional',
  '/profile/skills',
  '/profile/documents',
  '/profile/certifications',
  '/job/', // only the /job/{id}/bid child is pilot-only — checked separately
] as const;

/** Routes that take a job id and are pilot-only as a whole. */
const PILOT_ONLY_JOB_SUFFIXES = ['/bid'] as const;

export type PilotAccess = 'ok' | 'client_role' | 'needs_profile' | 'suspended';

/** Normalise a pathname so '/profile/wallet?x=1' and '(tabs)' variants match. */
export function normalizePath(pathname: string | null | undefined): string {
  if (typeof pathname !== 'string') return '';
  const withoutQuery = pathname.split('?')[0].split('#')[0];
  const withoutGroups = withoutQuery.replace(/\/\([^)]+\)/g, '');
  const trimmed = withoutGroups.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Is this pathname pilot-only? (Client-visible job details are NOT.) */
export function isPilotOnlyRoute(pathname: string | null | undefined): boolean {
  const path = normalizePath(pathname);
  if (!path) return false;
  for (const route of PILOT_ONLY_ROUTES) {
    if (route.endsWith('/')) {
      // '/job/' entries are matched by suffix below.
      continue;
    }
    if (path === route || path.startsWith(`${route}/`)) return true;
  }
  return PILOT_ONLY_JOB_SUFFIXES.some((suffix) => path.endsWith(suffix));
}

export interface PilotAccessInput {
  role: string | null | undefined;
  /** Provider profile state from useProviderProfile: 'ready' means a profile exists. */
  profileStatus: string | null | undefined;
  suspended?: boolean;
}

/**
 * The single decision function. Order matters: a CLIENT session is never shown a
 * pilot screen, a suspension beats everything, and only then does the missing
 * profile matter.
 */
export function pilotAccessFor(input: PilotAccessInput): PilotAccess {
  if ((input.role ?? '').toUpperCase() !== 'PROVIDER') return 'client_role';
  if (input.suspended === true) return 'suspended';
  if (input.profileStatus !== 'ready') return 'needs_profile';
  return 'ok';
}

/** Where a blocked pilot route sends the user. */
export function pilotAccessRedirect(access: PilotAccess): string | null {
  switch (access) {
    case 'client_role':
      return '/(tabs)';
    case 'needs_profile':
      return '/profile/create-provider';
    case 'suspended':
      return null; // the blocking screen is rendered instead of navigation
    default:
      return null;
  }
}

/**
 * May the pilot job feed be requested at all? The feed is never called for a
 * client session, without an approved skill, or for a suspended pilot. This is
 * the app-side half of the security gap; the server must enforce it too.
 */
export function shouldRequestPilotFeed(input: {
  role: string | null | undefined;
  profileStatus: string | null | undefined;
  suspended?: boolean;
  approvedSkillCount: number;
  hasLocation: boolean;
}): boolean {
  if (pilotAccessFor(input) !== 'ok') return false;
  if (!input.hasLocation) return false;
  return input.approvedSkillCount > 0;
}
