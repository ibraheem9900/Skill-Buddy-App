import { useCallback, useEffect, useState } from 'react';
import { getSecureItem, setSecureItem } from '@/lib/secureStorage';
import { shouldShowWelcome, welcomeStorageKey } from '@/lib/welcomeBanner';

/**
 * Item 1 — "seen" state for the Welcome banner, per user id, in secure storage
 * (the live API has no UI flag). Never reappears once dismissed, even offline.
 */
export function useWelcomeSeen(userId: number | string | null | undefined, signedIn: boolean) {
  const [ready, setReady] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const key = welcomeStorageKey(userId);
    if (!key) {
      setReady(true);
      return;
    }
    getSecureItem(key)
      .then((value) => {
        if (alive) setSeen(value);
      })
      .catch(() => {
        if (alive) setSeen(null);
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const dismiss = useCallback(async () => {
    const key = welcomeStorageKey(userId);
    setSeen('true');
    if (key) {
      try {
        await setSecureItem(key, 'true');
      } catch {
        // Local state already hides it for this session.
      }
    }
  }, [userId]);

  return {
    visible: shouldShowWelcome({ signedIn, userId, storedSeenValue: seen, hasLoaded: ready }),
    dismiss,
    ready,
  };
}

export default useWelcomeSeen;
