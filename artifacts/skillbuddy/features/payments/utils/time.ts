/**
 * time.ts — the payment flow's time formatting.
 *
 * The payment window is shown as `mm:ss` (the specification's countdown), unlike
 * the bidding countdown in lib/countdown which uses "9m 58s". Both exist for a
 * reason: the bid timer is a chip, this one is a prominent payment deadline.
 */

/** Remaining milliseconds → `09:58`. Never negative; clamps at 00:00. */
export function formatMmSs(ms: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Whole seconds left, clamped at 0 — for accessibility labels and urgency. */
export function remainingSeconds(ms: number): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return 0;
  return Math.floor(ms / 1000);
}

/** Epoch ms → `HH:MM` for a receipt timestamp (device-local, digits only). */
export function timeOfDay(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Epoch ms → `DD.MM.YYYY HH:MM` for a receipt timestamp. */
export function receiptDateTime(ms: number): string {
  const date = new Date(ms);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()} ${timeOfDay(ms)}`;
}
