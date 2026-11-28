/**
 * lib/placesGuard.ts — per-device daily request caps.
 *
 * Google bills Autocomplete, Place Details and Geocoding separately, so a
 * screen left open (or a tester hammering the search) must not be able to spend
 * the whole day's quota. Counters live in AsyncStorage under a local-date key
 * and reset at local midnight by simply rolling the key.
 *
 * There are NO automatic retries anywhere in the Places code: a denied cap is a
 * final state for the day, which is exactly what these counters mean.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { DAILY_CAPS } from '@/config/places';

export type PlacesBucket = 'autocomplete' | 'details' | 'reverseGeocode';

export type PlacesUsage = Record<PlacesBucket, number>;

const EMPTY_USAGE: PlacesUsage = { autocomplete: 0, details: 0, reverseGeocode: 0 };

const KEY_PREFIX = 'sb_places_usage_';

/** Local calendar day, YYYY-MM-DD (local midnight, not UTC). */
export function localDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function storageKey(now: Date = new Date()): string {
  return `${KEY_PREFIX}${localDateKey(now)}`;
}

/** Cap for one bucket. */
export function capFor(bucket: PlacesBucket): number {
  return DAILY_CAPS[bucket];
}

/** True when the bucket still has room (usage < cap). */
export function hasRoom(usage: PlacesUsage, bucket: PlacesBucket): boolean {
  return usage[bucket] < capFor(bucket);
}

/** A safe counter payload from whatever was stored (junk → zeros). */
export function parseUsage(raw: string | null | undefined): PlacesUsage {
  if (!raw) return { ...EMPTY_USAGE };
  try {
    const parsed = JSON.parse(raw) as Partial<PlacesUsage>;
    const pick = (value: unknown): number =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
    return {
      autocomplete: pick(parsed.autocomplete),
      details: pick(parsed.details),
      reverseGeocode: pick(parsed.reverseGeocode),
    };
  } catch {
    return { ...EMPTY_USAGE };
  }
}

/** Serialised counters (injectable for tests, so no storage is touched there). */
export interface UsageStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
}

const asyncStorageAdapter: UsageStore = {
  read: (key) => AsyncStorage.getItem(key),
  write: (key, value) => AsyncStorage.setItem(key, value),
};

/** In-memory mirror so a burst of keystrokes does not re-read storage each time. */
let cached: { key: string; usage: PlacesUsage } | null = null;

export function resetGuardCache(): void {
  cached = null;
}

export async function readUsage(
  store: UsageStore = asyncStorageAdapter,
  now: Date = new Date()
): Promise<PlacesUsage> {
  const key = storageKey(now);
  if (cached?.key === key) return { ...cached.usage };
  const usage = parseUsage(await store.read(key));
  cached = { key, usage };
  return { ...usage };
}

/**
 * Count ONE request against its bucket.
 *
 * Returns false when the cap is already reached and NOTHING should be sent —
 * the caller shows the "unavailable right now" state instead of calling Google.
 */
export async function consume(
  bucket: PlacesBucket,
  store: UsageStore = asyncStorageAdapter,
  now: Date = new Date()
): Promise<boolean> {
  const key = storageKey(now);
  const usage = await readUsage(store, now);
  if (!hasRoom(usage, bucket)) return false;
  const next: PlacesUsage = { ...usage, [bucket]: usage[bucket] + 1 };
  cached = { key, usage: next };
  await store.write(key, JSON.stringify(next));
  return true;
}

/** Dev-only counter dump (no keys, no coordinates). */
export function describeUsage(usage: PlacesUsage): string {
  return (['autocomplete', 'details', 'reverseGeocode'] as PlacesBucket[])
    .map((bucket) => `${bucket} ${usage[bucket]}/${capFor(bucket)}`)
    .join(' · ');
}
