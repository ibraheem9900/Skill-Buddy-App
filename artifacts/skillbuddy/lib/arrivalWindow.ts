/**
 * arrivalWindow.ts — the provider's "I have arrived" 5-minute client response.
 *
 * PRODUCT RULE (the task's own wording): when the provider reports arrival the
 * client has FIVE minutes to respond. The window is absolute, derived from the
 * server's `arrived_at` — never a tick counter — so a backgrounded app shows the
 * truth the moment it returns.
 *
 * THIS IS NOT WIRED TO A SCREEN YET: POST /jobs/{job_id}/arrived and GET
 * /jobs/{job_id}/arrival both answer 404 on the live API (checked 2026-12-03), so
 * the arrival button is hidden and nothing here is rendered. The helper exists so
 * the rule is decided and tested ONCE, and a screen can adopt it unchanged when
 * the backend ships the endpoint.
 *
 * An unparseable `arrived_at` is "undecided" (no deadline, not expired) — the UI
 * must never start a countdown from a wrong number.
 */

export const ARRIVAL_RESPONSE_MINUTES = 5;
export const ARRIVAL_RESPONSE_MS = ARRIVAL_RESPONSE_MINUTES * 60_000;

export interface ArrivalWindowState {
  /** The server's arrival instant, or null when it is unknown/unreadable. */
  arrivedAtMs: number | null;
  /** When the client's 5 minutes run out, or null when undecided. */
  deadlineMs: number | null;
  /** Milliseconds left, clamped at 0. 0 when undecided. */
  remainingMs: number;
  /** True ONLY once a real deadline has passed. */
  expired: boolean;
  /** Non-expired windows are still waiting for the client. */
  awaitingClient: boolean;
  /** `mm:ss`, clamped at 00:00; '' when undecided. */
  label: string;
}

/** The undecided state — no arrival has been reported (or it was unreadable). */
export const NO_ARRIVAL: ArrivalWindowState = {
  arrivedAtMs: null,
  deadlineMs: null,
  remainingMs: 0,
  expired: false,
  awaitingClient: false,
  label: '',
};

function toMs(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Milliseconds → `mm:ss`, never negative; '' for an undecided window. */
export function arrivalCountdownLabel(remainingMs: number | null | undefined): string {
  if (typeof remainingMs !== 'number' || !Number.isFinite(remainingMs) || remainingMs <= 0) {
    return '00:00';
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * The window for a job whose provider reported arrival at `arrivedAt`.
 * `arrivedAt` may be the server's ISO string or already-parsed epoch ms.
 */
export function arrivalWindow(
  arrivedAt: string | number | null | undefined,
  nowMs: number
): ArrivalWindowState {
  const arrivedAtMs = toMs(arrivedAt);
  if (arrivedAtMs === null) return NO_ARRIVAL;

  const deadlineMs = arrivedAtMs + ARRIVAL_RESPONSE_MS;
  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const expired = remainingMs === 0;

  return {
    arrivedAtMs,
    deadlineMs,
    remainingMs,
    expired,
    awaitingClient: !expired,
    label: arrivalCountdownLabel(remainingMs),
  };
}
