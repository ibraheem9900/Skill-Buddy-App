/**
 * capabilities.ts — ONE flag per backend-dependent feature.
 *
 * Rule (Part 4): read openapi.json FIRST. If the endpoint exists the feature is
 * implemented and its flag is ON. If it does not exist, the screen is built
 * against the contract in docs/backend-handover-all.md, tested with mocks, and
 * the flag is OFF — the controls are hidden, never dead buttons.
 *
 * A runtime 404/405 also switches a flag off FOR THE SESSION (never persisted):
 * if the backend changes under the app, the UI degrades instead of showing a
 * broken button. `disableCapability` is what a hook calls when it sees one.
 *
 * AUDIT (openapi.json, 2026-11-28):
 *   chat             OFF — no conversation/message endpoint exists
 *   call             OFF — no masked-call/session endpoint exists
 *   changeRequests   OFF — no change-request endpoint exists
 *   jobVersions      OFF — no versions endpoint (only status_history)
 *   recommendationTrigger OFF — no trigger endpoint; the backend runs on create
 *   restartTimer     ON  — POST /jobs/{job_id}/restart-timer exists
 *   providerCancel   ON  — POST /jobs/{job_id}/provider-cancel exists
 *   savedCardStatus  OFF — no payment-method/saved-card endpoint (dummy layer)
 *   noProvidersFlag  OFF — JobResponse has no "no providers matched" field
 *   notifications    OFF — no notifications/inbox endpoint (chat notification)
 */

export type CapabilityKey =
  | 'chat'
  | 'call'
  | 'changeRequests'
  | 'jobVersions'
  | 'recommendationTrigger'
  | 'restartTimer'
  | 'providerCancel'
  | 'savedCardStatus'
  | 'noProvidersFlag'
  | 'notifications';

/** The build-time truth, from the audit above. */
export const DEFAULT_CAPABILITIES: Readonly<Record<CapabilityKey, boolean>> = {
  chat: false,
  call: false,
  changeRequests: false,
  jobVersions: false,
  recommendationTrigger: false,
  restartTimer: true,
  providerCancel: true,
  savedCardStatus: false,
  noProvidersFlag: false,
  notifications: false,
};

/** Flags switched off at runtime by a 404/405 (session only, never persisted). */
const disabledForSession = new Set<CapabilityKey>();

/** Is the feature usable right now? */
export function isCapabilityEnabled(key: CapabilityKey): boolean {
  return DEFAULT_CAPABILITIES[key] === true && !disabledForSession.has(key);
}

/** A 404/405 seen at runtime: hide the feature for the rest of the session. */
export function disableCapability(key: CapabilityKey): void {
  disabledForSession.add(key);
}

/**
 * Map an HTTP status to a capability decision. 404/405 (and 501) mean "this
 * backend does not have it"; everything else is a transient error and must NOT
 * disable the feature.
 */
export function capabilityFromStatus(key: CapabilityKey, status: number | null | undefined): boolean {
  if (status === 404 || status === 405 || status === 501) {
    disableCapability(key);
    return false;
  }
  return isCapabilityEnabled(key);
}

/** Tests only: reset the session overrides. */
export function resetCapabilities(): void {
  disabledForSession.clear();
}

/** Every flag with its current state (for the diagnostics row in the report). */
export function capabilitySnapshot(): Record<CapabilityKey, boolean> {
  const keys = Object.keys(DEFAULT_CAPABILITIES) as CapabilityKey[];
  return keys.reduce(
    (acc, key) => {
      acc[key] = isCapabilityEnabled(key);
      return acc;
    },
    {} as Record<CapabilityKey, boolean>
  );
}
