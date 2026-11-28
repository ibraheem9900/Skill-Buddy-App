/**
 * bossFeedback.ts — the pure rules behind the boss-feedback round.
 *
 * One module, no React and no axios, so every rule here is unit-testable and the
 * screens only render what these functions decide:
 *
 *   P1-A  day add / day delete gates + renumbering
 *   P1-B  the Edit Job "did anything change" question (dirty check)
 *   P1-C  "Place a new bid" after a REJECTED / WITHDRAWN bid, and the honest
 *         footer line for a decided bid
 *   P2    the SHARED 7-day strip's single-selection behaviour
 *   P3-C  the profile stat formatting (credit score, monthly income)
 *
 * Nothing here invents a backend rule: every gate mirrors the live contract
 * (openapi.json) and the boss's own written acceptance criteria.
 */

import type { BidResponse } from '@/types';

/* ══════════════════════════════════════════════════════════════════════════
 * P1-A — days: the gates and the renumbering
 * ══════════════════════════════════════════════════════════════════════════ */

/** A multiple-day job can never be reduced below two days. */
export const MIN_MULTI_DAYS = 2;

/** Why a delete is refused, as a translation key; null = it may proceed. */
export type DayDeleteBlockKey = 'editday_err_single_day' | 'editday_err_min_days';

/**
 * Whether the trash icon on a Day card may delete that day.
 *
 *  • a single-day job has exactly one day and cannot delete it;
 *  • a multiple-day job keeps at least two days.
 */
export function canDeleteDay(totalDays: number, isMultiDay: boolean): boolean {
  if (!Number.isFinite(totalDays) || totalDays < 1) return false;
  if (!isMultiDay) return false;
  return totalDays > MIN_MULTI_DAYS;
}

/** The translated reason a delete was refused, or null when it is allowed. */
export function dayDeleteBlockKey(
  totalDays: number,
  isMultiDay: boolean
): DayDeleteBlockKey | null {
  if (canDeleteDay(totalDays, isMultiDay)) return null;
  return isMultiDay ? 'editday_err_min_days' : 'editday_err_single_day';
}

/** The parts of a day card that carry a date. */
export interface DatedDay {
  date: string | null;
}

/**
 * Days in DATE ORDER with a fresh 1-based `dayNumber` each.
 *
 * The boss's rule is that "Day 1, Day 2 …" always follows the calendar, so a
 * day added in the middle or a day deleted anywhere renumbers the whole list.
 * Days without a date keep their relative order at the end (a draft day that
 * still has to be given a date).
 */
export function renumberDays<T extends DatedDay>(
  days: T[]
): (T & { dayNumber: number })[] {
  const withIndex = days.map((day, index) => ({ day, index }));
  withIndex.sort((a, b) => {
    const aDate = a.day.date ?? '';
    const bDate = b.day.date ?? '';
    if (aDate === bDate) return a.index - b.index;
    if (aDate === '') return 1;
    if (bDate === '') return -1;
    return aDate < bDate ? -1 : 1;
  });
  return withIndex.map((entry, position) => ({
    ...entry.day,
    dayNumber: position + 1,
  }));
}

/**
 * The date a new day should get: the first day of the offered window that no
 * day uses yet. null when every offered day already has a day card.
 */
export function nextFreeDayKey(usedDates: (string | null)[], windowKeys: string[]): string | null {
  const used = new Set(usedDates.filter((date): date is string => typeof date === 'string'));
  for (const key of windowKeys) {
    if (!used.has(key)) return key;
  }
  return null;
}

/** "Day 1, Day 2…" — always the day label, never "Task N". */
export function dayLabel(dayNumber: number): string {
  return `Day ${dayNumber}`;
}

/* ══════════════════════════════════════════════════════════════════════════
 * P1-B — Edit Job: is there really something to save?
 *
 * THE BUG THIS FIXES. The old screen compared only the payload it had built,
 * so a description the user had just typed could be dropped by an intermediate
 * step and "Save and repost" then claimed "No changes yet". The comparison here
 * is between the INITIAL SNAPSHOT and the CURRENT state, field by field, so a
 * change can never be invisible.
 * ══════════════════════════════════════════════════════════════════════════ */

/** One day as the dirty check sees it. */
export interface EditableDay {
  /** `YYYY-MM-DD`, or null for a day that still needs a date. */
  date: string | null;
  /** Server slot codes (08_11, 11_14, … , anytime). Order is irrelevant. */
  slots: string[];
  expectedHours: number;
  note: string;
}

/** The state the Edit Job form compares. */
export interface EditableJob {
  description: string;
  days: EditableDay[];
}

/** Trim + collapse every run of whitespace to one space (the boss's rule). */
export function normalizeDescription(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

/** Slots as an ORDER-INSENSITIVE set: deduplicated and sorted. */
export function normalizeSlots(slots: (string | null | undefined)[] | null | undefined): string[] {
  if (!Array.isArray(slots)) return [];
  const unique = new Set<string>();
  for (const slot of slots) {
    if (typeof slot === 'string' && slot.length > 0) unique.add(slot);
  }
  return [...unique].sort();
}

/** Two slot lists describe the same day even when picked in another order. */
export function sameSlots(a: string[], b: string[]): boolean {
  const left = normalizeSlots(a);
  const right = normalizeSlots(b);
  if (left.length !== right.length) return false;
  return left.every((slot, index) => slot === right[index]);
}

/** Whole-number hours, 1 when the value is unusable. */
export function normalizeHours(value: number | string | null | undefined): number {
  const parsed = typeof value === 'number' ? value : Number(value ?? 1);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.round(parsed));
}

/** One day compared on its date, its slot SET, its hours and its note. */
export function sameDay(a: EditableDay, b: EditableDay): boolean {
  return (
    (a.date ?? '') === (b.date ?? '') &&
    sameSlots(a.slots, b.slots) &&
    normalizeHours(a.expectedHours) === normalizeHours(b.expectedHours) &&
    normalizeDescription(a.note) === normalizeDescription(b.note)
  );
}

/** What changed between two day lists — used by the tests and the report. */
export interface DayDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

/**
 * Compare two day lists BY DATE: a date present on one side only is an
 * add/remove, and a date present on both whose fields differ is a change. The
 * day NUMBER is deliberately not compared — it is derived from the date.
 */
export function diffDays(initial: EditableDay[], current: EditableDay[]): DayDiff {
  const keyOf = (day: EditableDay, index: number) => day.date ?? `#${index}`;
  const initialByKey = new Map<string, EditableDay>();
  initial.forEach((day, index) => initialByKey.set(keyOf(day, index), day));
  const currentByKey = new Map<string, EditableDay>();
  current.forEach((day, index) => currentByKey.set(keyOf(day, index), day));

  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];

  for (const key of currentByKey.keys()) {
    if (!initialByKey.has(key)) added.push(key);
  }
  for (const [key, day] of initialByKey) {
    const now = currentByKey.get(key);
    if (!now) removed.push(key);
    else if (!sameDay(day, now)) changed.push(key);
  }
  return { added, removed, changed };
}

/**
 * THE dirty check. True when the CURRENT state differs from the INITIAL one in
 * the description, in the days present, or in any day's slots / hours / note.
 */
export function jobEditHasChanges(initial: EditableJob, current: EditableJob): boolean {
  if (normalizeDescription(initial.description) !== normalizeDescription(current.description)) {
    return true;
  }
  const diff = diffDays(initial.days ?? [], current.days ?? []);
  return diff.added.length > 0 || diff.removed.length > 0 || diff.changed.length > 0;
}

/**
 * A slot set for the single-day form: the chosen choices as server codes, and
 * `anytime` always ALONE (the backend rejects anytime combined with a window).
 */
export function normalizeAnytime(slots: string[]): string[] {
  const list = normalizeSlots(slots);
  return list.includes('anytime') ? ['anytime'] : list;
}

/* ══════════════════════════════════════════════════════════════════════════
 * P1-C — a new bid after the client rejected the last one
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * Exactly the job fields these gates read. Declared locally (rather than as a
 * Pick of JobResponse) so a partial object in a test or a cached snapshot can be
 * passed without inventing the other fifty fields of the response.
 */
export interface NewBidJob {
  is_bidding_open?: boolean | null;
  status?: string | null;
  assigned_provider_id?: number | null;
  bidding_ends_at?: string | null;
  remaining_bidding_seconds?: number | null;
}

/**
 * "One ACTIVE bid (PENDING or ACCEPTED) per provider per job."
 *
 * A new bid is therefore allowed when this provider's own bid is REJECTED or
 * WITHDRAWN, the job's bidding window the backend reports is still open, and no
 * provider has been assigned. Everything else hides the button and names why.
 */
export function canPlaceNewBid(
  bid: Pick<BidResponse, 'status'> | null | undefined,
  job: NewBidJob | null | undefined,
  role: string | null | undefined
): boolean {
  if (typeof role !== 'string' || role.toUpperCase() !== 'PROVIDER') return false;
  if (!bid || !job) return false;
  if (bid.status !== 'REJECTED' && bid.status !== 'WITHDRAWN') return false;
  if (job.assigned_provider_id != null) return false;
  return isJobBiddingOpen(job);
}

/**
 * The job's bidding window, read exactly the way lib/bid reads it: the explicit
 * `is_bidding_open` flag wins, and the deadline is the fallback. Kept local so
 * this module has no circular import with lib/bid.
 */
function isJobBiddingOpen(job: NewBidJob): boolean {
  if (job.is_bidding_open === true) return true;
  if (job.is_bidding_open === false) return false;
  const status = typeof job.status === 'string' ? job.status.toUpperCase() : '';
  if (status !== 'OPEN' && status !== 'PUBLISHED') return false;
  const endsAt = job.bidding_ends_at ? Date.parse(job.bidding_ends_at) : NaN;
  if (Number.isFinite(endsAt)) return endsAt > Date.now();
  return true;
}

/** Why the "Place a new bid" button is hidden, as a translation key. */
export type NewBidBlockKey =
  | 'jobd_bid_new_closed'
  | 'jobd_bid_new_assigned'
  | 'jobd_bid_new_pending';

/**
 * The translated reason the button is not offered, or null when it is.
 * Order matters: an assigned job is a decided job whatever the clock says.
 */
export function newBidBlockKey(
  bid: Pick<BidResponse, 'status'> | null | undefined,
  job: NewBidJob | null | undefined,
  role: string | null | undefined
): NewBidBlockKey | null {
  if (canPlaceNewBid(bid, job, role)) return null;
  if (job && job.assigned_provider_id != null) return 'jobd_bid_new_assigned';
  if (bid && (bid.status === 'PENDING' || bid.status === 'ACCEPTED')) return 'jobd_bid_new_pending';
  return 'jobd_bid_new_closed';
}

/** The exact translation keys the footer line may resolve to. */
export type BidOutcomeKey =
  | 'jobd_bid_next_pending'
  | 'jobd_bid_next_accepted'
  | 'jobd_bid_next_rejected'
  | 'jobd_bid_next_declined'
  | 'jobd_bid_next_withdrawn'
  | 'jobd_bid_next_expired';

/**
 * The footer line under "Your bid". The old copy claimed "The client selected
 * another provider." for EVERY rejected bid, which is wrong whenever the client
 * simply declined and the job is still open. The assignment is what decides.
 */
export function bidOutcomeKey(
  bid: { status?: string | null } | null | undefined,
  job: { assigned_provider_id?: number | null } | null | undefined
): BidOutcomeKey | null {
  const status = bid?.status;
  if (!status) return null;
  switch (status) {
    case 'PENDING':
      return 'jobd_bid_next_pending';
    case 'ACCEPTED':
      return 'jobd_bid_next_accepted';
    case 'REJECTED':
      // Only a job that really went to someone else may say so.
      return job && job.assigned_provider_id != null
        ? 'jobd_bid_next_rejected'
        : 'jobd_bid_next_declined';
    case 'WITHDRAWN':
      return 'jobd_bid_next_withdrawn';
    case 'EXPIRED':
      return 'jobd_bid_next_expired';
    default:
      return null;
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * P2 — one shared 7-day strip, two selection modes
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * The next selection after tapping `key`, honouring the mode:
 *   maxSelectable === 1 → the tapped day REPLACES the choice (a second tap on
 *                          the only selected day keeps it — a single-day job
 *                          always needs exactly one day);
 *   maxSelectable >  1 → toggle, and never exceed the maximum.
 */
export function toggleDaySelection(
  selectedKeys: string[],
  key: string,
  maxSelectable = 7
): string[] {
  const current = Array.isArray(selectedKeys) ? selectedKeys.filter(Boolean) : [];
  const limit = Math.max(1, Math.floor(maxSelectable) || 1);

  if (limit === 1) return [key];

  if (current.includes(key)) {
    // Keep at least one day selected in a multi-day list too.
    return current.length <= 1 ? current : current.filter((entry) => entry !== key);
  }
  if (current.length >= limit) return current;
  return [...current, key];
}

/**
 * The day selected when the screen opens: normally today, but the first day of
 * the window that still has an available slot when today has none left.
 */
export function defaultDayKey(
  windowKeys: string[],
  isAvailable: (key: string) => boolean
): string | null {
  for (const key of windowKeys) {
    if (isAvailable(key)) return key;
  }
  return windowKeys.length > 0 ? windowKeys[0] : null;
}

/** "1 of 7 days selected" — the strip's own counter line. */
export function selectedCountLabel(selected: number): string {
  return String(Math.max(0, selected));
}

/* ══════════════════════════════════════════════════════════════════════════
 * P3-C — profile stats formatting (display only, never arithmetic on the phone)
 * ══════════════════════════════════════════════════════════════════════════ */

/** A stat the backend has not answered for yet is an em dash, never a fake 0. */
export const STAT_PLACEHOLDER = '—';

/** A whole-number count; null/undefined → the placeholder. */
export function formatCount(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return STAT_PLACEHOLDER;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return STAT_PLACEHOLDER;
  return Math.trunc(parsed).toLocaleString('en-US');
}

/** The client's credit score: the wallet's total points, 0 when none. */
export function formatCreditScore(points: number | string | null | undefined): string {
  if (points === null || points === undefined || points === '') return '0';
  const parsed = typeof points === 'number' ? points : Number(points);
  if (!Number.isFinite(parsed)) return '0';
  return Math.trunc(parsed).toLocaleString('en-US');
}

/**
 * The provider's net payout for the current calendar month, from INTEGER CENTS
 * the backend computed. Formatted like "€0" / "€1,250.50" — never derived from
 * a payout formula on the phone.
 */
export function formatMonthlyIncome(cents: number | string | null | undefined): string {
  const parsed = typeof cents === 'number' ? cents : Number(cents ?? 0);
  const safe = Number.isFinite(parsed) ? parsed : 0;
  const negative = safe < 0;
  const absolute = Math.abs(Math.round(safe));
  const euros = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  const euroText = euros.toLocaleString('en-US');
  const body = remainder === 0 ? euroText : `${euroText}.${String(remainder).padStart(2, '0')}`;
  return `${negative ? '-' : ''}€${body}`;
}

/**
 * The month a monthly-income payload covers, as a `YYYY-MM` key in
 * Europe/Tallinn — the provider's own reporting month.
 */
export function currentMonthKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Tallinn',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/** The 7 offered day keys, today first, as device-local `YYYY-MM-DD`. */
export function dayWindowKeys(now: Date = new Date(), length = 7): string[] {
  const keys: string[] = [];
  for (let index = 0; index < length; index += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index);
    const pad = (value: number) => String(value).padStart(2, '0');
    keys.push(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
  }
  return keys;
}
