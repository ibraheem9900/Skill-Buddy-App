/**
 * requiredDocuments.ts — THE one place that defines what a verified account
 * needs, and whether a missing document blocks an action.
 *
 * BLOCK_ACTIONS_WITHOUT_DOCS is the only switch: false (default) shows the
 * banner and lets the action continue; true disables the primary button.
 * Changing the required set below is enough for the whole app.
 */

export const DOCUMENT_TYPES = {
  residencePermitFront: 'residence_permit_front',
  residencePermitBack: 'residence_permit_back',
  faceVideo: 'face_video',
} as const;

export type RequiredDocumentType = (typeof DOCUMENT_TYPES)[keyof typeof DOCUMENT_TYPES];

export interface RequiredDocumentDef {
  type: RequiredDocumentType;
  labelKey: string;
}

export const REQUIRED_DOCUMENTS: readonly RequiredDocumentDef[] = [
  { type: DOCUMENT_TYPES.residencePermitFront, labelKey: 'docs_req_permit_front' },
  { type: DOCUMENT_TYPES.residencePermitBack, labelKey: 'docs_req_permit_back' },
  { type: DOCUMENT_TYPES.faceVideo, labelKey: 'docs_req_face_video' },
];

/** Default: banner only, never a dead end. */
export const BLOCK_ACTIONS_WITHOUT_DOCS = false;

export type DocumentState = 'missing' | 'pending' | 'approved' | 'rejected';

export interface DocumentStatusEntry {
  type: string;
  status?: string | null;
}

function normalise(value: unknown): DocumentState {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (lower === 'approved' || lower === 'verified') return 'approved';
  if (lower === 'pending' || lower === 'in_review' || lower === 'submitted') return 'pending';
  if (lower === 'rejected' || lower === 'reupload') return 'rejected';
  return 'missing';
}

/** A document counts as present once it is submitted (pending is not missing). */
export function isDocumentSatisfied(status: DocumentState): boolean {
  return status === 'pending' || status === 'approved';
}

export function missingRequiredDocuments(
  entries: readonly DocumentStatusEntry[] | null | undefined
): RequiredDocumentDef[] {
  const byType = new Map<string, DocumentState>();
  for (const entry of entries ?? []) {
    if (entry && typeof entry.type === 'string') byType.set(entry.type, normalise(entry.status));
  }
  return REQUIRED_DOCUMENTS.filter((doc) => !isDocumentSatisfied(byType.get(doc.type) ?? 'missing'));
}

export type DocumentsGate = 'none' | 'banner' | 'block';

/** What the post-job / bid screens should do given the document state. */
export function documentsGate(
  entries: readonly DocumentStatusEntry[] | null | undefined,
  blockActions: boolean = BLOCK_ACTIONS_WITHOUT_DOCS
): { gate: DocumentsGate; missing: RequiredDocumentDef[] } {
  const missing = missingRequiredDocuments(entries);
  if (missing.length === 0) return { gate: 'none', missing };
  return { gate: blockActions ? 'block' : 'banner', missing };
}

/** One-line status text: "2 of 3 documents submitted". */
export function documentsProgressLabel(
  t: (key: any, opts?: any) => string,
  entries: readonly DocumentStatusEntry[] | null | undefined
): string {
  const total = REQUIRED_DOCUMENTS.length;
  const missing = missingRequiredDocuments(entries).length;
  const submitted = total - missing;
  return t('docs_progress', { done: submitted, total });
}
