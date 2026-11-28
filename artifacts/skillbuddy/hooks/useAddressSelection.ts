/**
 * hooks/useAddressSelection.ts — the one address the form is about.
 *
 * The selection records WHERE its coordinates came from, so the UI can be
 * honest: `search` (Place Details of a picked suggestion) or `pin_adjusted`
 * (the map pin moved). Editing the street/house by hand does not change the
 * coordinates — it only raises the "move the pin or search again" warning,
 * because the pin is still the exact point.
 *
 * ── THE PIN RULES (Part C) ────────────────────────────────────────────────
 * • `moveTo` is called ONCE per gesture settle (the picker debounces it).
 *   Every new call aborts the previous request, so a stale reverse geocode can
 *   never overwrite a newer one.
 * • Within ADDRESS_REFRESH_MIN_METERS (30 m) of the last resolved address ONLY
 *   the coordinates change — the address text and fields stay (Google snaps
 *   "Akadeemia tee 15" to "11/2", and a two-step nudge must not rewrite it).
 * • Beyond that the reverse result updates street / house / postal, but a house
 *   number Google does not return is KEPT.
 * • Outside the Tallinn rectangle NOTHING is requested: coordinates are set,
 *   the state is `outside` and the caller disables Confirm.
 * • A cap (15 per entry / 60 per day) stops the request but still applies the
 *   coordinates, so the pin never becomes useless.
 * • Place Details without a postal code gets ONE reverse geocode at the picked
 *   point (counts against the same caps); if that fails the field stays
 *   editable and saving is never blocked.
 */

import { useCallback, useRef, useState } from 'react';
import {
  ACTIVE_SERVICE_AREA,
  MAX_REVERSE_GEOCODES_PER_ENTRY,
  type LatLng,
} from '@/config/places';
import {
  createSessionToken,
  isInTallinn,
  isInsideRectangle,
  mapToAddressFields,
  placesErrorKey,
  placesLanguage,
  type AddressComponent,
  type AddressFields,
  type PlaceDetails,
  type PlacesErrorKind,
} from '@/lib/places';
import { mergePinFields, shouldRefreshAddress } from '@/lib/mapPin';
import { consume } from '@/lib/placesGuard';
import { PlacesError, getPlaceDetails, reverseGeocode } from '@/services/places';

export type AddressSelectionSource = 'search' | 'pin_adjusted';

export interface AddressSelection {
  source: AddressSelectionSource;
  placeId: string | null;
  latitude: number;
  longitude: number;
  formattedAddress: string;
  components: AddressComponent[];
  /** Street / house / postal as Google knows them (empty when unknown). */
  fields: AddressFields;
  isInTallinn: boolean;
}

export type SelectionStatus =
  | 'idle'
  | 'resolving'
  | 'ready'
  | 'outside'
  | 'no_address'
  | 'error'
  | 'capped'
  | 'disabled';

const EMPTY_FIELDS: AddressFields = { street: '', houseNumber: '', postalCode: '' };

function pinSelection(
  previous: AddressSelection | null,
  point: LatLng,
  fields: AddressFields,
  formattedAddress: string,
  components: AddressComponent[],
  placeId: string | null,
  inArea: boolean
): AddressSelection {
  return {
    source: 'pin_adjusted',
    placeId,
    latitude: point.latitude,
    longitude: point.longitude,
    formattedAddress,
    components,
    fields,
    isInTallinn: inArea,
  };
}

export function useAddressSelection(language: string) {
  const [selection, setSelectionState] = useState<AddressSelection | null>(null);
  const [status, setStatus] = useState<SelectionStatus>('idle');
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const selectionRef = useRef<AddressSelection | null>(null);
  /** The point the CURRENT address text was resolved from (the 30 m origin). */
  const lastResolvedRef = useRef<LatLng | null>(null);
  const reverseCountRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const store = useCallback((next: AddressSelection | null) => {
    selectionRef.current = next;
    setSelectionState(next);
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    reverseCountRef.current = 0;
    lastResolvedRef.current = null;
    store(null);
    setStatus('idle');
    setErrorKey(null);
  }, [store]);

  /** Place Details for a typed suggestion — the ONLY source of search coordinates. */
  const select = useCallback(
    async (placeId: string, sessionToken: string) => {
      if (abortRef.current) return null;
      setStatus('resolving');
      setErrorKey(null);

      const allowed = await consume('details');
      if (!allowed) {
        setStatus('capped');
        setErrorKey(placesErrorKey('capped'));
        return null;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const details: PlaceDetails | null = await getPlaceDetails(placeId, {
          sessionToken,
          languageCode: placesLanguage(language),
          signal: controller.signal,
        });
        if (!details) {
          setStatus('error');
          setErrorKey('places_no_results');
          return null;
        }
        const inArea =
          isInTallinn(details.components, details.formattedAddress) &&
          isInsideRectangle(details.location, ACTIVE_SERVICE_AREA.rectangle);

        let fields = mapToAddressFields(details.components);

        // Postal-code gap: ONE reverse geocode at the picked point. It counts
        // against the same caps, and a failure leaves the field editable.
        if (inArea && !fields.postalCode) {
          const postalAllowed = await consume('reverseGeocode');
          if (postalAllowed) {
            try {
              const postal = await reverseGeocode({
                point: details.location,
                languageCode: placesLanguage(language),
                signal: controller.signal,
              });
              const parsed = postal ? mapToAddressFields(postal.components) : null;
              if (parsed?.postalCode) fields = { ...fields, postalCode: parsed.postalCode };
            } catch {
              // Abort or failure: the postal code simply stays manual.
            }
          }
        }

        const next: AddressSelection = {
          source: 'search',
          placeId: details.id,
          latitude: details.location.latitude,
          longitude: details.location.longitude,
          formattedAddress: details.formattedAddress,
          components: details.components,
          fields,
          isInTallinn: inArea,
        };
        store(next);
        lastResolvedRef.current = details.location;
        reverseCountRef.current = 0;
        setStatus(inArea ? 'ready' : 'outside');
        setErrorKey(inArea ? null : 'places_outside_area');
        return next;
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return null;
        const kind: PlacesErrorKind = error instanceof PlacesError ? error.kind : 'unknown';
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.warn('[places] details failed', kind);
        }
        setStatus(kind === 'capped' ? 'capped' : 'error');
        setErrorKey(placesErrorKey(kind));
        return null;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [language, store]
  );

  /**
   * The map pin settled at `point` (gesture end only — the picker debounces and
   * cancels). Always returns the selection so the caller can apply fields and
   * coordinates.
   */
  const moveTo = useCallback(
    async (point: LatLng): Promise<AddressSelection | null> => {
      const previous = selectionRef.current;
      const inside = isInsideRectangle(point, ACTIVE_SERVICE_AREA.rectangle);

      // Outside Tallinn: no request, coordinates only, Confirm disabled.
      if (!inside) {
        const next = pinSelection(
          previous,
          point,
          previous?.fields ?? EMPTY_FIELDS,
          previous?.formattedAddress ?? '',
          previous?.components ?? [],
          null,
          false
        );
        store(next);
        setStatus('outside');
        setErrorKey('places_outside_area');
        return next;
      }

      const refresh = shouldRefreshAddress(lastResolvedRef.current, point);

      // Inside a building's radius: the address text is still right, only the
      // coordinates move. No request is spent.
      if (!refresh) {
        const next = pinSelection(
          previous,
          point,
          previous?.fields ?? EMPTY_FIELDS,
          previous?.formattedAddress ?? '',
          previous?.components ?? [],
          previous?.placeId ?? null,
          true
        );
        store(next);
        lastResolvedRef.current = point;
        setStatus('ready');
        setErrorKey(null);
        return next;
      }

      // Per-entry cap: the pin still sets the coordinates, fields stay manual.
      if (reverseCountRef.current >= MAX_REVERSE_GEOCODES_PER_ENTRY) {
        const next = pinSelection(
          previous,
          point,
          previous?.fields ?? EMPTY_FIELDS,
          previous?.formattedAddress ?? '',
          previous?.components ?? [],
          null,
          true
        );
        store(next);
        setStatus('capped');
        setErrorKey(placesErrorKey('capped'));
        return next;
      }

      setStatus('resolving');
      const allowed = await consume('reverseGeocode');
      if (!allowed) {
        const next = pinSelection(
          previous,
          point,
          previous?.fields ?? EMPTY_FIELDS,
          previous?.formattedAddress ?? '',
          previous?.components ?? [],
          null,
          true
        );
        store(next);
        setStatus('capped');
        setErrorKey(placesErrorKey('capped'));
        return next;
      }

      reverseCountRef.current += 1;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await reverseGeocode({
          point,
          languageCode: placesLanguage(language),
          signal: controller.signal,
        });

        const named = !!result && isInTallinn(result.components, result.formattedAddress);
        if (!named && !result) {
          // Nothing there: coordinates stand, the address text is unchanged.
          const next = pinSelection(
            previous,
            point,
            previous?.fields ?? EMPTY_FIELDS,
            previous?.formattedAddress ?? '',
            previous?.components ?? [],
            null,
            true
          );
          store(next);
          setStatus('no_address');
          setErrorKey('places_no_address_here');
          return next;
        }

        const fields = mergePinFields(
          previous?.fields ?? EMPTY_FIELDS,
          mapToAddressFields(result?.components)
        );
        const next = pinSelection(
          previous,
          point,
          fields,
          result?.formattedAddress || previous?.formattedAddress || '',
          result?.components ?? previous?.components ?? [],
          result?.placeId ?? null,
          named
        );
        store(next);
        setStatus(named ? 'ready' : 'outside');
        setErrorKey(named ? null : 'places_outside_area');
        if (named) lastResolvedRef.current = point;
        return next;
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return null;
        const kind: PlacesErrorKind = error instanceof PlacesError ? error.kind : 'unknown';
        // The coordinates are still valid: keep them and let the user type.
        const next = pinSelection(
          previous,
          point,
          previous?.fields ?? EMPTY_FIELDS,
          previous?.formattedAddress ?? '',
          previous?.components ?? [],
          null,
          true
        );
        store(next);
        setStatus(kind === 'capped' ? 'capped' : 'error');
        setErrorKey(placesErrorKey(kind));
        return next;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [language, store]
  );

  return {
    selection,
    status,
    errorKey,
    select,
    moveTo,
    reset,
    /** A brand-new token for the next address entry. */
    newSessionToken: createSessionToken,
  };
}
