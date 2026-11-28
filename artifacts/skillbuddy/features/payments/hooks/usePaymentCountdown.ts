/**
 * usePaymentCountdown — the 10-minute payment deadline.
 *
 * It counts from an ABSOLUTE timestamp, never from a tick counter, so a
 * backgrounded app (or a suspension that freezes JS timers) shows the truth the
 * moment it returns: the effect recomputes as soon as AppState reports 'active'.
 * The interval is cleared on unmount, so no timer outlives the screen.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { formatMmSs, remainingSeconds } from '../utils/time';

export interface PaymentCountdown {
  remainingMs: number;
  secondsLeft: number;
  /** `mm:ss`, clamped at 00:00. */
  label: string;
  expired: boolean;
  /** Under two minutes — the banner switches to the gold urgency colour. */
  urgent: boolean;
}

export function usePaymentCountdown(
  expiresAtMs: number | null | undefined,
  onExpire?: () => void
): PaymentCountdown {
  const target = typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs) ? expiresAtMs : null;
  const [now, setNow] = useState(() => Date.now());
  const firedRef = useRef(false);
  const targetRef = useRef(target);
  const onExpireRef = useRef(onExpire);

  onExpireRef.current = onExpire;

  useEffect(() => {
    // A NEW deadline is a new window: let expiry fire again for it.
    if (targetRef.current !== target) {
      targetRef.current = target;
      firedRef.current = false;
    }
    setNow(Date.now());
    if (target === null) return;

    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [target]);

  const remainingMs = target === null ? 0 : Math.max(0, target - now);

  useEffect(() => {
    if (target === null || firedRef.current) return;
    if (remainingMs > 0) return;
    firedRef.current = true;
    onExpireRef.current?.();
  }, [remainingMs, target]);

  return useMemo(
    () => ({
      remainingMs,
      secondsLeft: remainingSeconds(remainingMs),
      label: formatMmSs(remainingMs),
      expired: target !== null && remainingMs <= 0,
      urgent: target !== null && remainingMs > 0 && remainingMs <= 120_000,
    }),
    [remainingMs, target]
  );
}
