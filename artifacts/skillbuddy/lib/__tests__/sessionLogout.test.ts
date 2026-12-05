/**
 * Logout must be COMPLETE and race-free.
 *
 * The boss's bug: log out → Login screen → kill/reopen → signed in again. The
 * tokens had been deleted, but a token refresh that finished afterwards wrote
 * fresh ones back. These checks pin the epoch guard, the awaited storage wipe,
 * the timeout fallback and the cold-start rule.
 */
import {
  ACCESS_TOKEN_KEY,
  AUTH_STORAGE_KEYS,
  REFRESH_TOKEN_KEY,
  beginLogout,
  clearAuthStorage,
  currentSessionEpoch,
  hasStoredSession,
  isSessionCurrent,
  runLogout,
  withTimeout,
  writeSessionTokens,
  type AuthStorage,
} from '../sessionLogout';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean) {
  if (ok) {
    passed += 1;
  } else {
    failures.push(label);
    console.log(`FAIL ${label}`);
  }
}

function eq<T>(label: string, actual: T, expected: T) {
  check(`${label} (got ${String(actual)}, want ${String(expected)})`, actual === expected);
}

/** In-memory SecureStore stand-in with optional per-key hooks. */
function fakeStorage(seed: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(seed));
  const deletes: string[] = [];
  const writes: string[] = [];
  const storage: AuthStorage = {
    getItem: async (key) => (data.has(key) ? data.get(key)! : null),
    setItem: async (key, value) => {
      writes.push(key);
      data.set(key, value);
    },
    deleteItem: async (key) => {
      deletes.push(key);
      data.delete(key);
    },
  };
  return { storage, data, deletes, writes };
}

const SIGNED_IN = {
  [ACCESS_TOKEN_KEY]: 'access-a',
  [REFRESH_TOKEN_KEY]: 'refresh-a',
};

async function main() {
  /* ── 1. clearSession removes every auth key ─────────────────────────────── */

  {
    const fake = fakeStorage({ ...SIGNED_IN, sb_onboarding_seen: 'true', sb_theme: 'dark' });
    const epoch = beginLogout();
    check('logging out starts a new epoch', epoch > 0);
    const cleared = await clearAuthStorage(fake.storage);
    eq('both auth keys are reported cleared', cleared.length, 2);
    eq('the access token is gone', await fake.storage.getItem(ACCESS_TOKEN_KEY), null);
    eq('the refresh token is gone', await fake.storage.getItem(REFRESH_TOKEN_KEY), null);
    eq('the access token delete was awaited', fake.data.has(ACCESS_TOKEN_KEY), false);
    check(
      'non-session preferences survive a logout',
      fake.data.get('sb_onboarding_seen') === 'true' && fake.data.get('sb_theme') === 'dark'
    );
  }

  /* ── 2. The local wipe happens even when the server call fails/times out ── */

  {
    const fake = fakeStorage(SIGNED_IN);
    let called = 0;
    const result = await runLogout({
      storage: fake.storage,
      serverLogout: async () => {
        called += 1;
        throw new Error('network down');
      },
    });
    eq('the server logout was attempted', called, 1);
    eq('a failed server logout is reported as not revoked', result.serverRevoked, false);
    eq('a failed server logout still clears the access token', await fake.storage.getItem(ACCESS_TOKEN_KEY), null);
    eq('a failed server logout still clears the refresh token', await fake.storage.getItem(REFRESH_TOKEN_KEY), null);
  }

  {
    const fake = fakeStorage(SIGNED_IN);
    const startedAt = Date.now();
    const result = await runLogout({
      storage: fake.storage,
      timeoutMs: 30,
      // Never resolves: the local logout must not wait for it.
      serverLogout: () => new Promise<void>(() => {}),
    });
    const elapsed = Date.now() - startedAt;
    eq('a hanging server logout times out', result.serverRevoked, false);
    check(`the timeout is respected (${elapsed} ms)`, elapsed >= 20 && elapsed < 2000);
    eq('a timed-out server logout still clears the access token', await fake.storage.getItem(ACCESS_TOKEN_KEY), null);
    eq('a timed-out server logout still clears the refresh token', await fake.storage.getItem(REFRESH_TOKEN_KEY), null);
  }

  {
    // A key whose delete throws must not keep the other key alive.
    const fake = fakeStorage(SIGNED_IN);
    const storage: AuthStorage = {
      getItem: fake.storage.getItem,
      setItem: fake.storage.setItem,
      deleteItem: async (key) => {
        if (key === ACCESS_TOKEN_KEY) throw new Error('Keychain busy');
        await fake.storage.deleteItem(key);
      },
    };
    await runLogout({ storage });
    eq('one failing delete does not stop the refresh-token delete', await storage.getItem(REFRESH_TOKEN_KEY), null);
  }

  /* ── 3. A token write that lands after logout is discarded ──────────────── */

  {
    const fake = fakeStorage(SIGNED_IN);
    // A refresh captured the session before the user tapped Log Out.
    const refreshEpoch = currentSessionEpoch();
    check('the captured epoch is current before logout', isSessionCurrent(refreshEpoch));

    await runLogout({ storage: fake.storage });
    check('the captured epoch is stale after logout', !isSessionCurrent(refreshEpoch));

    // The refresh now completes and tries to rotate the tokens.
    fake.writes.length = 0;
    const stored = await writeSessionTokens(
      refreshEpoch,
      { accessToken: 'access-late', refreshToken: 'refresh-late' },
      fake.storage
    );
    eq('a late refresh reports that it stored nothing', stored, false);
    eq('a late access token is never written', fake.writes.length, 0);
    eq('storage still has no access token', await fake.storage.getItem(ACCESS_TOKEN_KEY), null);
    eq('storage still has no refresh token', await fake.storage.getItem(REFRESH_TOKEN_KEY), null);
  }

  {
    // Same, but the logout lands BETWEEN the two writes.
    const fake = fakeStorage();
    const epoch = currentSessionEpoch();
    let loggedOut = false;
    const storage: AuthStorage = {
      getItem: fake.storage.getItem,
      setItem: async (key, value) => {
        await fake.storage.setItem(key, value);
        if (key === ACCESS_TOKEN_KEY && !loggedOut) {
          loggedOut = true;
          beginLogout();
        }
      },
      deleteItem: fake.storage.deleteItem,
    };
    const stored = await writeSessionTokens(epoch, { accessToken: 'a-mid', refreshToken: 'r-mid' }, storage);
    eq('a write interrupted by logout reports failure', stored, false);
    eq('the partially written access token is cleaned up', await storage.getItem(ACCESS_TOKEN_KEY), null);
    eq('the refresh token is never stored', await storage.getItem(REFRESH_TOKEN_KEY), null);
  }

  {
    // A write for the CURRENT session is accepted (normal login/refresh path).
    const fake = fakeStorage();
    const epoch = currentSessionEpoch();
    const stored = await writeSessionTokens(epoch, { accessToken: 'ok-a', refreshToken: 'ok-r' }, fake.storage);
    eq('a current-session write succeeds', stored, true);
    eq('the access token is stored', await fake.storage.getItem(ACCESS_TOKEN_KEY), 'ok-a');
    eq('the refresh token is stored', await fake.storage.getItem(REFRESH_TOKEN_KEY), 'ok-r');
  }

  /* ── 4. Boot with empty storage is SIGNED OUT ───────────────────────────── */

  {
    const fake = fakeStorage();
    eq('an empty store has no session', await hasStoredSession(fake.storage), false);

    // After a full logout nothing is stored, so the cold start opens on Login.
    const afterLogout = fakeStorage(SIGNED_IN);
    await runLogout({ storage: afterLogout.storage });
    eq('a store left by logout has no session', await hasStoredSession(afterLogout.storage), false);

    // A user who did NOT log out keeps the stored session.
    eq('a signed-in store still has a session', await hasStoredSession(fakeStorage(SIGNED_IN).storage), true);
  }

  /* ── 5. Extras + sequencing ─────────────────────────────────────────────── */

  {
    const fake = fakeStorage({ ...SIGNED_IN, sb_push_token: 'push-1' });
    const order: string[] = [];
    await runLogout({
      storage: fake.storage,
      extraKeys: ['sb_push_token'],
      cancelPending: () => order.push('cancel'),
      onCleared: () => {
        order.push('cleared');
      },
    });
    eq('extra session data (push token) is cleared', await fake.storage.getItem('sb_push_token'), null);
    eq('in-flight work is cancelled before state cleanup', order[0], 'cancel');
    eq('in-memory cleanup runs after storage', order[1], 'cleared');
    eq('the auth key list is the two token keys', AUTH_STORAGE_KEYS.length, 2);
  }

  {
    // withTimeout resolves, never rejects, on success.
    let ok = false;
    const value = await withTimeout(async () => {
      ok = true;
    }, 50);
    eq('withTimeout reports success', value, true);
    check('withTimeout ran the work', ok);
  }
}

main()
  .then(() => {
    console.log(`sessionLogout: ${passed}/${passed + failures.length} assertions passed`);
    if (failures.length > 0) {
      throw new Error(`${failures.length} sessionLogout assertions failed`);
    }
  })
  .catch((err) => {
    console.log(`sessionLogout: ${passed}/${passed + failures.length} assertions passed`);
    throw err;
  });
