/**
 * sessionLogout.ts — the ONE implementation of "end this session".
 *
 * THE BUG THIS EXISTS FOR (reported by the boss): after Log Out the Login screen
 * appeared, but killing and reopening the app signed the user straight back in.
 *
 * Root cause: `AuthContext.clearSession()` deleted both tokens, but the axios
 * 401 interceptor and `refreshAccessToken()` had no notion of "the session has
 * ended". The logout POST revokes the access token server-side, so the requests
 * that were still in flight answered 401, the interceptor spent the (still
 * valid) refresh token, and the rotated tokens were written back to SecureStore
 * AFTER the delete. The next cold start found an access token, called
 * GET /users/me and restored the session.
 *
 * FIX: one monotonic session epoch. `beginLogout()` bumps it immediately, before
 * any await; every token write carries the epoch it was created under and is
 * discarded (and cleaned up) when that epoch is stale. Storage keys are deleted
 * with awaited, individually isolated removals, and the server logout is a
 * short-timeout best effort that can never block or undo the local wipe.
 *
 * This module is framework-free on purpose: no React, no React Native, no
 * SecureStore. The app passes a storage adapter; the lib tests pass a fake.
 */

export const ACCESS_TOKEN_KEY = 'sb_access_token';
export const REFRESH_TOKEN_KEY = 'sb_refresh_token';

/** Every persisted auth credential. Nothing else in storage is a session. */
export const AUTH_STORAGE_KEYS: readonly string[] = [ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY];

export interface AuthStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

/** How long the server-side logout may hold up the local wipe. */
export const SERVER_LOGOUT_TIMEOUT_MS = 3000;

let sessionEpoch = 0;

/** The epoch every in-flight auth operation compares itself against. */
export function currentSessionEpoch(): number {
  return sessionEpoch;
}

/** TRUE while `epoch` still identifies the live session. */
export function isSessionCurrent(epoch: number): boolean {
  return epoch === sessionEpoch;
}

/**
 * Step 1 of a logout: invalidate the session synchronously. Called before any
 * await so a refresh that completes afterwards can never be mistaken for the
 * current session. Returns the new epoch (useful for tests).
 */
export function beginLogout(): number {
  sessionEpoch += 1;
  return sessionEpoch;
}

/**
 * Boot check: a session may be restored ONLY when an access token is actually
 * present. After a logout nothing is stored, so this is false and the app opens
 * on the Login screen.
 */
export async function hasStoredSession(storage: AuthStorage): Promise<boolean> {
  try {
    const token = await storage.getItem(ACCESS_TOKEN_KEY);
    return typeof token === 'string' && token.length > 0;
  } catch {
    return false;
  }
}

async function deleteQuietly(storage: AuthStorage, key: string): Promise<void> {
  try {
    await storage.deleteItem(key);
  } catch {
    // A single failed removal must not stop the others: one leftover token is
    // exactly the bug we are fixing.
  }
}

/**
 * Await the removal of EVERY persisted auth item (plus any app-specific extras
 * such as a "remember me" or push-token association). Resolves after all
 * removals have been attempted; never rejects.
 */
export async function clearAuthStorage(
  storage: AuthStorage,
  extraKeys: readonly string[] = []
): Promise<string[]> {
  const keys: string[] = [];
  for (const key of [...AUTH_STORAGE_KEYS, ...extraKeys]) {
    if (key && keys.indexOf(key) === -1) keys.push(key);
  }
  await Promise.all(keys.map((key) => deleteQuietly(storage, key)));
  return keys;
}

/**
 * Write rotated tokens ONLY for the epoch that requested them. A refresh that
 * finishes after a logout returns false and leaves storage empty; if the logout
 * lands in the middle of the two writes, the partial write is cleaned up.
 */
export async function writeSessionTokens(
  epoch: number,
  tokens: SessionTokens,
  storage: AuthStorage
): Promise<boolean> {
  if (!isSessionCurrent(epoch)) return false;
  try {
    await storage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    if (!isSessionCurrent(epoch)) {
      await clearAuthStorage(storage);
      return false;
    }
    await storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    if (!isSessionCurrent(epoch)) {
      await clearAuthStorage(storage);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Run `work`, resolving TRUE when it succeeded within `timeoutMs` and FALSE
 * otherwise. Never rejects and never leaves the timer behind.
 */
export function withTimeout(work: () => Promise<unknown>, timeoutMs = SERVER_LOGOUT_TIMEOUT_MS): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), Math.max(0, timeoutMs));
    Promise.resolve()
      .then(work)
      .then(
        () => finish(true),
        () => finish(false)
      );
  });
}

export interface RunLogoutOptions {
  storage: AuthStorage;
  /** POST /auth/logout — best effort, capped by `timeoutMs`. */
  serverLogout?: () => Promise<unknown>;
  timeoutMs?: number;
  /** Any other persisted session flag this app owns (none today). */
  extraKeys?: readonly string[];
  /** Cancel in-flight requests / queued token refresh before the wipe. */
  cancelPending?: () => void;
  /** Runs ONLY after storage is cleared: in-memory state, caches, navigation. */
  onCleared?: () => void | Promise<void>;
}

export interface LogoutResult {
  serverRevoked: boolean;
  clearedKeys: string[];
}

/**
 * The full logout sequence:
 *   1. mark the session logged-out (epoch bump, synchronous),
 *   2. cancel in-flight requests / pending refresh,
 *   3. try the server logout with a short timeout (failure is irrelevant),
 *   4. AWAIT removal of every persisted auth item,
 *   5. clear in-memory auth state/caches via `onCleared`.
 * Callers navigate only after this promise resolves.
 */
export async function runLogout(options: RunLogoutOptions): Promise<LogoutResult> {
  beginLogout();

  try {
    options.cancelPending?.();
  } catch {
    // Cancelling is best effort; the epoch guard already protects storage.
  }

  let serverRevoked = false;
  if (options.serverLogout) {
    serverRevoked = await withTimeout(options.serverLogout, options.timeoutMs ?? SERVER_LOGOUT_TIMEOUT_MS);
  }

  const clearedKeys = await clearAuthStorage(options.storage, options.extraKeys);

  if (options.onCleared) {
    try {
      await options.onCleared();
    } catch {
      // The session is already gone from storage; state cleanup must not
      // resurrect it or reject the logout.
    }
  }

  return { serverRevoked, clearedKeys };
}
