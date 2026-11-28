/**
 * permitCapture.ts — the two-step (front/back) LIVE capture rules.
 *
 * The gallery is deliberately not offered for this flow: the screen imports
 * only expo-camera and this module, and the test suite asserts that no
 * image-library/document-picker call appears in the capture screen's source.
 * `captured_via` tells the backend how the image was produced (the server can
 * only trust the claim, which is documented in the handover).
 */

export const PERMIT_CAPTURE_MODE = 'live_camera' as const;
export const PERMIT_GALLERY_ALLOWED = false;

export const PERMIT_ALLOWED_MIME = ['image/jpeg', 'image/png'] as const;
export const PERMIT_MAX_BYTES = 5 * 1024 * 1024;
/** ID-1 card ratio (85.60 × 53.98 mm). */
export const PERMIT_GUIDE_ASPECT = 1.586;

export type PermitSide = 'front' | 'back';

export interface PermitFileLike {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
}

export type PermitFileError = 'type' | 'size';

export function validatePermitFile(file: PermitFileLike | null | undefined): PermitFileError | null {
  if (!file) return null;
  const mime = (file.mimeType ?? '').toLowerCase();
  // The camera always reports a MIME type; when a platform omits it, accept by
  // extension-free assumption (the backend is the final judge).
  if (mime && !(PERMIT_ALLOWED_MIME as readonly string[]).includes(mime)) return 'type';
  if (typeof file.fileSize === 'number' && file.fileSize > PERMIT_MAX_BYTES) return 'size';
  return null;
}

export interface PermitState {
  front: PermitFileLike | null;
  back: PermitFileLike | null;
}

export function nextPermitSide(state: PermitState): PermitSide | null {
  if (!state.front) return 'front';
  if (!state.back) return 'back';
  return null;
}

/** Both sides are required before the form can be submitted. */
export function canSubmitPermit(state: PermitState): boolean {
  if (!state.front || !state.back) return false;
  return validatePermitFile(state.front) === null && validatePermitFile(state.back) === null;
}

/** Progress copy: "Step 1 of 2 — front". */
export function permitStepCopy(
  t: (key: any, opts?: any) => string,
  side: PermitSide
): { step: string; title: string } {
  return {
    step: t('permit_step_of', { n: side === 'front' ? 1 : 2, total: 2 }),
    title: side === 'front' ? t('permit_front_title') : t('permit_back_title'),
  };
}

/** Multipart fields for the documents endpoint (one request per side). */
export function permitUploadFields(side: PermitSide): {
  document_type: string;
  captured_via: typeof PERMIT_CAPTURE_MODE;
} {
  return {
    document_type: side === 'front' ? 'residence_permit_front' : 'residence_permit_back',
    captured_via: PERMIT_CAPTURE_MODE,
  };
}
