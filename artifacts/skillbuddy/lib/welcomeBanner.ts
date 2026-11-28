/**
 * welcomeBanner.ts — "show once per user" logic for the Welcome banner.
 *
 * Seen state lives on the device (secure storage), keyed by user id, because
 * the live API has no per-user UI flag. The pure decision is separated from
 * storage so it is testable.
 */

export const WELCOME_STORAGE_PREFIX = 'sb.welcome.seen.v1.';

export function welcomeStorageKey(userId: number | string | null | undefined): string {
  if (userId === null || userId === undefined || String(userId).trim() === '') return '';
  return `${WELCOME_STORAGE_PREFIX}${String(userId).trim()}`;
}

export interface WelcomeDecisionInput {
  signedIn: boolean;
  userId: number | string | null | undefined;
  storedSeenValue: string | null | undefined;
  hasLoaded: boolean;
}

/** Show only for a signed-in user, once the stored flag has been read. */
export function shouldShowWelcome(input: WelcomeDecisionInput): boolean {
  if (!input.signedIn) return false;
  if (!input.hasLoaded) return false;
  if (!welcomeStorageKey(input.userId)) return false;
  return input.storedSeenValue !== 'true';
}

export function welcomeTitle(
  t: (key: any, opts?: any) => string,
  firstName: string | null | undefined
): string {
  const name = (firstName ?? '').trim();
  return name ? t('welcome_title', { name }) : t('welcome_title_generic');
}

/** The action differs by role, never both. */
export function welcomeActionLabel(
  t: (key: any, opts?: any) => string,
  role: 'CLIENT' | 'PROVIDER'
): string {
  return role === 'CLIENT' ? t('welcome_action_client') : t('welcome_action_pilot');
}

export function welcomeActionRoute(role: 'CLIENT' | 'PROVIDER'): string {
  return role === 'CLIENT' ? '/job/post' : '/(tabs)/jobs';
}
