/**
 * hooks/useServiceAreaIds.ts — the backend ids behind the locked fields.
 *
 * Country / county / city are NEVER taken from Google: they come from
 * SERVICE_AREAS (Estonia, Harju, Tallinn) and are mapped onto the backend's own
 * dropdown values through the public geo endpoints, so the payload carries the
 * same ids the old cascade pickers produced. Cached per session — opening a
 * second address screen costs no requests.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ACTIVE_SERVICE_AREA } from '@/config/places';
import { authApi } from '@/services/api';

export interface ServiceAreaIds {
  countryId: number;
  countyId: number | null;
  cityId: number;
}

interface Cache {
  value: ServiceAreaIds | null;
  promise: Promise<ServiceAreaIds> | null;
}

const cache: Cache = { value: null, promise: null };

export function resetServiceAreaCache(): void {
  cache.value = null;
  cache.promise = null;
}

function sameName(a: string | undefined, b: string | null): boolean {
  if (!b) return false;
  return (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
}

async function resolveIds(): Promise<ServiceAreaIds> {
  const { data: countries } = await authApi.getCountries();
  const countryRow =
    countries.find((row) => (row.iso2 ?? '').toUpperCase() === ACTIVE_SERVICE_AREA.country) ??
    countries.find((row) => sameName(row.name, ACTIVE_SERVICE_AREA.countryName));
  if (!countryRow) throw new Error('Service-area country is missing from /countries');

  let countyId: number | null = null;
  if (ACTIVE_SERVICE_AREA.county) {
    const { data: counties } = await authApi.getCounties(countryRow.id);
    const countyRow = counties.find((row) => sameName(row.name, ACTIVE_SERVICE_AREA.county));
    if (!countyRow) throw new Error('Service-area county is missing from /counties');
    countyId = countyRow.id;
  }

  const { data: cities } = await authApi.getCities(countyId ?? countryRow.id);
  const cityRow = cities.find((row) => sameName(row.name, ACTIVE_SERVICE_AREA.city));
  if (!cityRow) throw new Error('Service-area city is missing from /cities');

  return { countryId: countryRow.id, countyId, cityId: cityRow.id };
}

export default function useServiceAreaIds() {
  const [ids, setIds] = useState<ServiceAreaIds | null>(cache.value);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    cache.value ? 'ready' : 'loading'
  );
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (cache.value) {
      setIds(cache.value);
      setStatus('ready');
      return cache.value;
    }
    setStatus('loading');
    try {
      if (!cache.promise) cache.promise = resolveIds();
      const value = await cache.promise;
      cache.value = value;
      cache.promise = null;
      if (mounted.current) {
        setIds(value);
        setStatus('ready');
      }
      return value;
    } catch {
      cache.promise = null;
      if (mounted.current) setStatus('error');
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { ids, status, reload: load };
}
