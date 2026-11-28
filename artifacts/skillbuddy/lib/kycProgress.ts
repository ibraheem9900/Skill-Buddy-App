/**
 * kycProgress.ts — session evidence that a KYC document was really submitted.
 *
 * WHY IT EXISTS: the pilot stepper asks "has the residence permit / face video
 * been submitted?". The authoritative source is GET /users/verification-status
 * once the backend branch is deployed. Until then that endpoint 404s, so the
 * capture screens themselves record the one fact they can prove: the upload
 * request returned success. Nothing is persisted (a new session re-reads the
 * server) and nothing is asserted when no upload happened.
 *
 * This is NOT document status and never claims approval — the stepper still
 * shows "pending review", and the server's own status wins whenever present.
 */

export type SubmittedDocument = 'permit' | 'face';

const submitted = new Set<SubmittedDocument>();

export function markDocumentSubmitted(document: SubmittedDocument): void {
  submitted.add(document);
}

export function wasDocumentSubmitted(document: SubmittedDocument): boolean {
  return submitted.has(document);
}

/** Only for tests / an account switch. */
export function resetDocumentProgress(): void {
  submitted.clear();
}
