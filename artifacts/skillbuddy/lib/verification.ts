/**
 * verification.ts — ONE mapping for the profile verification pill.
 *
 * The backend reports a per-role verification state; anything unknown or
 * missing is treated as "pending" (a new profile is pending by definition).
 * Colours are semantic tones resolved by the component from the theme, so
 * light/dark both work.
 */

export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'reupload';

export type VerificationTone = 'warning' | 'success' | 'destructive';

export interface VerificationView {
  status: VerificationStatus;
  /** i18next key for the pill label. */
  labelKey: string;
  tone: VerificationTone;
  /** i18next key for the one-line meaning inside the sheet. */
  meaningKey: string;
  /** Primary sheet action, or null when there is nothing to do. */
  action: 'reupload' | 'support' | null;
}

const VIEWS: Record<VerificationStatus, VerificationView> = {
  pending: {
    status: 'pending',
    labelKey: 'vstatus_pending',
    tone: 'warning',
    meaningKey: 'vstatus_pending_meaning',
    action: null,
  },
  approved: {
    status: 'approved',
    labelKey: 'vstatus_approved',
    tone: 'success',
    meaningKey: 'vstatus_approved_meaning',
    action: null,
  },
  rejected: {
    status: 'rejected',
    labelKey: 'vstatus_rejected',
    tone: 'destructive',
    meaningKey: 'vstatus_rejected_meaning',
    action: 'support',
  },
  reupload: {
    status: 'reupload',
    labelKey: 'vstatus_reupload',
    tone: 'warning',
    meaningKey: 'vstatus_reupload_meaning',
    action: 'reupload',
  },
};

/** Normalise whatever the API sent into one of the four states. */
export function normalizeVerificationStatus(value: unknown): VerificationStatus {
  if (typeof value !== 'string') return 'pending';
  const lower = value.trim().toLowerCase();
  if (lower === 'approved' || lower === 'verified' || lower === 'active') return 'approved';
  if (lower === 'rejected' || lower === 'declined' || lower === 'suspended') return 'rejected';
  if (
    lower === 'reupload' ||
    lower === 're_upload' ||
    lower === 'resubmit' ||
    lower === 'needs_reupload'
  ) {
    return 'reupload';
  }
  return 'pending';
}

export function verificationView(status: unknown): VerificationView {
  return VIEWS[normalizeVerificationStatus(status)];
}

/** Human list of documents to re-upload, from the backend, never invented. */
export function reuploadDocumentLabels(
  documents: readonly string[] | null | undefined
): string[] {
  if (!Array.isArray(documents)) return [];
  return documents
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** Sheet is actionable only when the backend gave a reason or a document list. */
export function verificationSheetBody(view: VerificationView, reason: string | null | undefined): {
  showReason: boolean;
  reason: string;
} {
  if (view.status !== 'rejected' && view.status !== 'reupload') {
    return { showReason: false, reason: '' };
  }
  const text = typeof reason === 'string' ? reason.trim() : '';
  return { showReason: text.length > 0, reason: text };
}
