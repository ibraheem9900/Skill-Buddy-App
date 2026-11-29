import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useRole } from '@/context/RoleContext';
import useProviderProfile from '@/hooks/useProviderProfile';
import { evaluateSuspension, isPilotBlocked } from '@/lib/suspension';
import { pilotAccessFor, type PilotAccess } from '@/lib/pilotAccess';

/**
 * usePilotGuard — the ONE route guard for pilot-only screens.
 *
 * It turns lib/pilotAccess (already unit-tested) into a render decision:
 *   • auth or the saved ROLE still loading  → not ready (caller shows a loader)
 *   • CLIENT role                           → redirect to the user's own home
 *   • PROVIDER role without a pilot profile → redirect (no pilot screen)
 *   • suspended pilot                       → redirect; the tabs' SuspensionGate
 *                                             renders the blocking screen
 *   • ready pilot                           → the screen may render
 *
 * NOTHING IS RENDERED WHILE UNDECIDED: the caller gates its content on `ready`,
 * so a pilot screen never flashes for someone who is not a pilot. The guard is
 * null-safe by construction: no user, no role, no profile and a failed profile
 * read all produce a decision instead of a crash.
 */
export interface PilotGuardResult {
  /** True only when the caller may render the pilot screen. */
  ready: boolean;
  /** The lib/pilotAccess verdict, or null while still undecided. */
  access: PilotAccess | null;
}

export function usePilotGuard({
  enabled = true,
  redirectTo = '/(tabs)',
}: {
  /** Wallet/Home are dual-role: pass false in the client role. */
  enabled?: boolean;
  redirectTo?: string;
} = {}): PilotGuardResult {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { activeRole, isRoleLoading } = useRole();
  const { status: profileStatus, profile, load } = useProviderProfile();
  const [redirecting, setRedirecting] = useState(false);

  // The pilot profile is the authoritative "is this a registered pilot?" answer.
  // Read it once the role is known to be PROVIDER (the hook caches the result).
  useEffect(() => {
    if (!enabled || authLoading || isRoleLoading || !isAuthenticated) return;
    if (activeRole !== 'PROVIDER') return;
    if (profileStatus === 'idle') void load();
  }, [enabled, authLoading, isRoleLoading, isAuthenticated, activeRole, profileStatus, load]);

  // Wait for auth and the stored role before deciding anything. RouteGate handles
  // a signed-out user; this only has to avoid redirecting on a guess.
  const decided = !authLoading && !isRoleLoading && isAuthenticated;

  // A PROVIDER role whose profile is still being read is NOT a missing profile.
  const profilePending =
    profileStatus === 'idle' || profileStatus === 'loading';

  const suspended = isPilotBlocked(evaluateSuspension(profile), activeRole);

  /**
   * A failed profile read is a network problem, not proof that the account is
   * not a pilot: the screens keep their own retry/error state rather than
   * kicking a legitimate pilot home. A 404 ('none') is the real non-pilot answer.
   */
  const access: PilotAccess | null =
    !enabled || !decided || (activeRole === 'PROVIDER' && profilePending)
      ? null
      : pilotAccessFor({
          role: activeRole,
          profileStatus: profileStatus === 'error' ? 'ready' : profileStatus,
          suspended,
        });

  const shouldRedirect = access !== null && access !== 'ok';

  useEffect(() => {
    if (!shouldRedirect || redirecting) return;
    setRedirecting(true);
    router.replace(redirectTo as any);
  }, [shouldRedirect, redirecting, redirectTo, router]);

  if (!enabled) return { ready: true, access: null };
  return { ready: access === 'ok' && !redirecting, access };
}

export default usePilotGuard;
