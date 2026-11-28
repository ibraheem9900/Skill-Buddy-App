import { useCallback, useEffect, useState } from 'react';
import { authApi } from '@/services/api';
import type { DocumentStatusEntry } from '@/lib/requiredDocuments';

/**
 * The user's verification state for the ACTIVE role.
 *
 * Live API: no endpoint yet → the request fails and we fall back to "pending"
 * with `fromServer: false`, which is the honest default for a new profile.
 * After the backend branch is deployed the same hook returns the real values
 * (status, reason, documents to re-upload, per-document statuses).
 */
export interface KycStatusState {
  status: string;
  reason: string | null;
  reupload: string[];
  documents: DocumentStatusEntry[];
  fromServer: boolean;
  loading: boolean;
  refresh: () => void;
}

const FALLBACK: Omit<KycStatusState, 'loading' | 'refresh'> = {
  status: 'pending',
  reason: null,
  reupload: [],
  documents: [],
  fromServer: false,
};

export function useKycStatus(role: 'CLIENT' | 'PROVIDER', enabled = true): KycStatusState {
  const [state, setState] = useState(FALLBACK);
  const [loading, setLoading] = useState(enabled);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    authApi
      .getVerificationStatus(role)
      .then(({ data }) => {
        if (!alive) return;
        setState({
          status: data?.status ?? 'pending',
          reason: data?.reason ?? null,
          reupload: Array.isArray(data?.reupload) ? data.reupload : [],
          documents: Array.isArray(data?.documents) ? data.documents : [],
          fromServer: true,
        });
      })
      .catch(() => {
        if (alive) setState(FALLBACK);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [enabled, role, nonce]);

  return { ...state, loading, refresh };
}

export default useKycStatus;
