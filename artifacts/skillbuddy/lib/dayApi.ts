/**
 * dayApi.ts
 *
 * The rules for one job DAY (the API's `JobMilestone`): the optional client
 * note, the partial PATCH body and the day ids the endpoints take.
 *
 * ── CONTRACT CAPTURED FROM THE LIVE /openapi.json (2026-11-24) ─────────────
 *   JobMilestoneResponse.note      string | null   — READ works today
 *   JobMilestoneCreate             date, time_slots, expected_hours  (no note)
 *   JobMilestoneUpdate             date?, time_slots?, expected_hours? (no note)
 *   PATCH /jobs/{job_id}/milestones/{milestone_id}  — the Edit Day endpoint
 * So a note the backend returns can exist but cannot be SET through the API
 * yet. This module prepares the exact body; the backend patch in
 * docs/backend-patches adds the `note` field that makes it writable.
 *
 * Pure: no React, no axios.
 */

import type { UpdateJobMilestoneRequest } from '@/types';

/** The maximum the backend will accept for one day's note. */
export const DAY_NOTE_MAX = 500;

/**
 * A note as the API should store it: trimmed, control characters removed except
 * newlines/tabs, blank lines collapsed, and `null` when nothing is left.
 * Never truncates silently — validation reports the overflow instead.
 */
export function normalizeDayNote(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    // Control characters (C0/C1 and DEL) except \n and \t.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    // Any single newline becomes a real line break; no CRLF leftovers.
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Is the note short enough for the backend's 500-character ceiling? */
export function isDayNoteWithinLimit(raw: string | null | undefined): boolean {
  return normalizeDayNote(raw) === null ? true : (normalizeDayNote(raw) as string).length <= DAY_NOTE_MAX;
}

/** Characters still available, for the `123 / 500` counter. */
export function dayNoteRemaining(raw: string | null | undefined): number {
  const normalized = normalizeDayNote(raw);
  const used = normalized === null ? 0 : normalized.length;
  return Math.max(0, DAY_NOTE_MAX - used);
}

/** `true` for a positive integer id (job, day or bid). */
export function isValidApiId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * A partial PATCH body that carries ONLY the fields the caller changed.
 * `undefined` means "leave it alone" — sending a null would clear the field on
 * the backend, so unset keys are dropped instead of null-filled.
 */
export function buildDayUpdate(input: {
  date?: string | null;
  timeSlots?: string[] | null;
  expectedHours?: number | null;
  note?: string | null;
}): UpdateJobMilestoneRequest {
  const body: UpdateJobMilestoneRequest = {};
  if (input.date !== undefined && input.date !== null) body.date = input.date;
  if (input.timeSlots !== undefined && input.timeSlots !== null) {
    body.time_slots = Array.from(new Set(input.timeSlots.filter((code) => typeof code === 'string' && code.length > 0)));
  }
  if (input.expectedHours !== undefined && input.expectedHours !== null) {
    body.expected_hours = input.expectedHours;
  }
  if (input.note !== undefined) body.note = normalizeDayNote(input.note);
  return body;
}

/** Would this body actually change anything? (Guards a pointless PATCH.) */
export function hasDayUpdate(body: UpdateJobMilestoneRequest): boolean {
  return (
    body.date !== undefined ||
    body.time_slots !== undefined ||
    body.expected_hours !== undefined ||
    body.note !== undefined
  );
}

/**
 * The day number a row shows: `day_number` when the backend sends it, else the
 * milestone's own `sequence` (the live schema's equivalent, 1-based).
 */
export function dayNumberOf(
  day: { day_number?: number | null; sequence?: number | null },
  index: number
): number {
  const explicit = day.day_number;
  if (typeof explicit === 'number' && Number.isInteger(explicit) && explicit > 0) return explicit;
  const sequence = day.sequence;
  if (typeof sequence === 'number' && Number.isInteger(sequence) && sequence > 0) return sequence;
  return index + 1;
}
