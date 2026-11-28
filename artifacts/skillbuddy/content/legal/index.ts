/**
 * Legal content source.
 *
 * One file per language; every paragraph is a marked placeholder because the
 * company has not supplied approved legal text. Swapping in the final text is
 * a content-only change (no code), and the versions recorded with consents live
 * in `config/legal.ts`.
 */
import type { LegalContent, LegalDocKey } from './types';
import { en } from './en';
import { et } from './et';
import { lv } from './lv';
import { lt } from './lt';
import { de } from './de';

const CONTENT: Record<string, LegalContent> = { en, et, lv, lt, de };

/** Falls back to English for any language without a content file yet. */
export function legalContent(language: string | null | undefined): LegalContent {
  return CONTENT[(language ?? 'en').toLowerCase()] ?? en;
}

export function legalDoc(language: string | null | undefined, key: LegalDocKey) {
  return legalContent(language)[key];
}

export type { LegalContent, LegalDoc, LegalDocKey, LegalSection } from './types';
