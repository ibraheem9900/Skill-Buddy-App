/**
 * hooks/useAddressAutocomplete.ts — debounced, cancellable, cached search.
 *
 * The rules the UI depends on:
 *   • ONE character is enough (MIN_CHARS = 1): the request fires from the first
 *     letter typed, after a short 150 ms quiet time;
 *   • one request in flight at a time — the previous one is aborted, and a
 *     late response from an older query is dropped (sequence guard), so stale
 *     results can never overwrite newer ones;
 *   • `suppressNext` swallows the request caused by setting the text
 *     PROGRAMMATICALLY (choosing a suggestion puts the address in the bar) —
 *     the dropdown must not reopen for the address the user just picked;
 *   • `dismiss()` closes the list without forgetting the text (map pan);
 *   • responses are cached for the life of ONE session token;
 *   • the session token is created once per address entry and renewed after
 *     Place Details (the end of a billing session);
 *   • every request is counted against the daily cap before it is sent.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEBOUNCE_MS, MIN_CHARS, PLACES_AVAILABLE } from '@/config/places';
import {
  createSessionToken,
  placesErrorKey,
  placesLanguage,
  type PlaceSuggestion,
} from '@/lib/places';
import { consume } from '@/lib/placesGuard';
import { PlacesError, autocomplete } from '@/services/places';

export type AutocompleteStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'empty'
  | 'error'
  | 'capped'
  | 'disabled';

export function useAddressAutocomplete(language: string) {
  const [query, setQueryState] = useState('');
  const [status, setStatus] = useState<AutocompleteStatus>(
    PLACES_AVAILABLE ? 'idle' : 'disabled'
  );
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  /**
   * The dropdown is open while the user is editing. It is closed explicitly
   * after a pick / on blur / when the map takes over, and only a real edit of
   * the text opens it again.
   */
  const [open, setOpen] = useState(false);

  const sessionTokenRef = useRef(createSessionToken());
  const cacheRef = useRef(new Map<string, PlaceSuggestion[]>());
  const abortRef = useRef<AbortController | null>(null);
  const sequenceRef = useRef(0);
  const mountedRef = useRef(true);
  /** Set when the text is written by code (selection / map move). */
  const suppressRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const abortInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const runQuery = useCallback(
    async (text: string) => {
      const token = sessionTokenRef.current;
      const cached = cacheRef.current.get(text);
      if (cached) {
        setSuggestions(cached);
        setStatus(cached.length > 0 ? 'ready' : 'empty');
        setErrorKey(null);
        return;
      }

      abortInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      const sequence = sequenceRef.current + 1;
      sequenceRef.current = sequence;

      setStatus('loading');
      setErrorKey(null);

      const allowed = await consume('autocomplete');
      if (!allowed) {
        if (mountedRef.current && sequenceRef.current === sequence) {
          setStatus('capped');
          setErrorKey(placesErrorKey('capped'));
        }
        return;
      }

      try {
        const rows = await autocomplete({
          input: text,
          sessionToken: token,
          languageCode: placesLanguage(language),
          signal: controller.signal,
        });
        if (!mountedRef.current || sequenceRef.current !== sequence) return;
        cacheRef.current.set(text, rows);
        setSuggestions(rows);
        setStatus(rows.length > 0 ? 'ready' : 'empty');
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return;
        if (!mountedRef.current || sequenceRef.current !== sequence) return;
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn('[places] autocomplete failed', (error as PlacesError)?.kind ?? 'unknown');
        }
        const kind = error instanceof PlacesError ? error.kind : 'unknown';
        setSuggestions([]);
        setStatus(kind === 'capped' ? 'capped' : 'error');
        setErrorKey(placesErrorKey(kind));
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [abortInFlight, language]
  );

  // Debounce: one timer per keystroke, cancelled on the next one or on unmount.
  useEffect(() => {
    if (!PLACES_AVAILABLE) {
      setStatus('disabled');
      return;
    }
    const text = query.trim();
    if (text.length < MIN_CHARS) {
      abortInFlight();
      sequenceRef.current += 1;
      setSuggestions([]);
      setStatus('idle');
      setErrorKey(null);
      return;
    }
    if (suppressRef.current) {
      // Programmatic text: no request, no dropdown. The flag is one-shot.
      suppressRef.current = false;
      abortInFlight();
      sequenceRef.current += 1;
      setSuggestions([]);
      setStatus('idle');
      setErrorKey(null);
      return;
    }
    const timer = setTimeout(() => {
      void runQuery(text);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, runQuery, abortInFlight]);

  /** The user edited the field: this is a real search, open the list again. */
  const setQuery = useCallback((text: string) => {
    suppressRef.current = false;
    setQueryState(text);
    setOpen(text.trim().length > 0);
  }, []);

  /**
   * Write text WITHOUT searching — after a suggestion is picked or the pin
   * settles. Closes the list so the form is never covered by stale rows.
   */
  const setQuerySilently = useCallback((text: string) => {
    suppressRef.current = true;
    setOpen(false);
    setSuggestions([]);
    setStatus(PLACES_AVAILABLE ? 'idle' : 'disabled');
    setQueryState(text);
  }, []);

  /** Hide the list (blur / map interaction) but keep the query and results. */
  const dismiss = useCallback(() => {
    setOpen(false);
  }, []);

  /** A fresh billing session for the next address entry. */
  const renewSession = useCallback(() => {
    sessionTokenRef.current = createSessionToken();
    cacheRef.current.clear();
  }, []);

  /** Clear the field, the list and the open state. */
  const clear = useCallback(() => {
    abortInFlight();
    sequenceRef.current += 1;
    suppressRef.current = false;
    setOpen(false);
    setQueryState('');
    setSuggestions([]);
    setStatus(PLACES_AVAILABLE ? 'idle' : 'disabled');
    setErrorKey(null);
  }, [abortInFlight]);

  /** "Try again" — re-runs the current query without waiting for a keystroke. */
  const retry = useCallback(() => {
    const text = query.trim();
    if (text.length < MIN_CHARS) return;
    cacheRef.current.delete(text);
    void runQuery(text);
  }, [query, runQuery]);

  return {
    query,
    setQuery,
    setQuerySilently,
    open,
    dismiss,
    status,
    suggestions,
    errorKey,
    sessionToken: sessionTokenRef.current,
    renewSession,
    clear,
    retry,
  };
}
