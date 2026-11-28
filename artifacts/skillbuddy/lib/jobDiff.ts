/**
 * jobDiff.ts — ORIGINAL vs EDITED for the job "Compare" screen.
 *
 * The versions endpoint does NOT exist (only `status_history` on the job), so
 * the capability is OFF and no version is ever faked on the device. This helper
 * is pure and unit-tested: when versions arrive from the backend it is the only
 * place that decides what changed, so the UI stays dumb.
 *
 * A day is identified by its DATE; inside a day the slot set, expected hours and
 * note are compared independently. Price and total hours are job-level rows.
 */

export interface JobVersionDay {
  date: string;
  slots?: string[] | null;
  expected_hours?: number | null;
  note?: string | null;
}

export interface JobVersionLike {
  version?: number | null;
  description?: string | null;
  expected_hours?: number | null;
  final_price?: string | number | null;
  days?: readonly JobVersionDay[] | null;
}

export type FieldState = 'SAME' | 'CHANGED' | 'ADDED' | 'REMOVED';

export interface FieldDiff<T> {
  state: FieldState;
  before: T | null;
  after: T | null;
}

export interface DayDiff {
  date: string;
  state: 'SAME' | 'CHANGED' | 'ADDED' | 'REMOVED';
  slots: FieldDiff<string[]>;
  hours: FieldDiff<number>;
  note: FieldDiff<string>;
}

export interface JobDiff {
  description: FieldDiff<string>;
  expectedHours: FieldDiff<number>;
  price: FieldDiff<string>;
  days: DayDiff[];
  changedCount: number;
}

function normalizeSlots(slots: string[] | null | undefined): string[] {
  return [...(slots ?? [])].map((slot) => slot.trim().toUpperCase()).filter(Boolean).sort();
}

function sameSlots(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((slot, index) => slot === b[index]);
}

function field<T>(before: T | null, after: T | null): FieldDiff<T> {
  if (before === null && after === null) return { state: 'SAME', before, after };
  if (before === null) return { state: 'ADDED', before, after };
  if (after === null) return { state: 'REMOVED', before, after };
  return { state: before === after ? 'SAME' : 'CHANGED', before, after };
}

/** Price compared on its string form, trimmed (cents equality is the UI's job). */
function priceDiff(before: string | number | null | undefined, after: string | number | null | undefined): FieldDiff<string> {
  const a = before === null || before === undefined ? null : String(before).trim();
  const b = after === null || after === undefined ? null : String(after).trim();
  return field(a, b);
}

export function diffJobVersions(original: JobVersionLike, edited: JobVersionLike): JobDiff {
  const beforeDays = new Map<string, JobVersionDay>();
  for (const day of original.days ?? []) beforeDays.set(day.date, day);
  const afterDays = new Map<string, JobVersionDay>();
  for (const day of edited.days ?? []) afterDays.set(day.date, day);

  const dates = Array.from(new Set([...beforeDays.keys(), ...afterDays.keys()])).sort();
  const days: DayDiff[] = dates.map((date) => {
    const before = beforeDays.get(date) ?? null;
    const after = afterDays.get(date) ?? null;
    const beforeSlots = normalizeSlots(before?.slots);
    const afterSlots = normalizeSlots(after?.slots);
    const slots: FieldDiff<string[]> = {
      state: before === null ? 'ADDED' : after === null ? 'REMOVED' : sameSlots(beforeSlots, afterSlots) ? 'SAME' : 'CHANGED',
      before: before === null ? null : beforeSlots,
      after: after === null ? null : afterSlots,
    };
    const hours = field<number>(before?.expected_hours ?? null, after?.expected_hours ?? null);
    const note = field<string>(before?.note?.trim() || null, after?.note?.trim() || null);
    const state: DayDiff['state'] =
      before === null ? 'ADDED' : after === null ? 'REMOVED' : slots.state !== 'SAME' || hours.state !== 'SAME' || note.state !== 'SAME' ? 'CHANGED' : 'SAME';
    return { date, state, slots, hours, note };
  });

  const description = field<string>(original.description?.trim() || null, edited.description?.trim() || null);
  const expectedHours = field<number>(original.expected_hours ?? null, edited.expected_hours ?? null);
  const price = priceDiff(original.final_price, edited.final_price);

  const changedCount =
    (description.state === 'SAME' ? 0 : 1) +
    (expectedHours.state === 'SAME' ? 0 : 1) +
    (price.state === 'SAME' ? 0 : 1) +
    days.filter((day) => day.state !== 'SAME').length;

  return { description, expectedHours, price, days, changedCount };
}

/** Has anything changed at all? (the "no changes recorded" state) */
export function hasChanges(diff: JobDiff): boolean {
  return diff.changedCount > 0;
}

/** "Changes only": drop the unchanged days, keep the job-level rows as-is. */
export function daysForView(diff: JobDiff, changesOnly: boolean): DayDiff[] {
  return changesOnly ? diff.days.filter((day) => day.state !== 'SAME') : diff.days;
}
