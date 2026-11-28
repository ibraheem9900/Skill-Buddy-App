/**
 * faceCapture.ts — the 3-second recording rules for the face video.
 *
 * Pure timing so the screen and the tests agree: a 3-2-1 countdown, recording
 * that starts at zero and stops itself at RECORDING_MS, with no way to exceed
 * the cap. Nothing here records or uploads anything.
 */

export const FACE_COUNTDOWN_SECONDS = 3;
export const FACE_RECORDING_MS = 3000;
export const FACE_MAX_DURATION_SECONDS = 3;
export const FACE_VIDEO_MAX_BYTES = 12 * 1024 * 1024;

export type FaceCapturePhase = 'consent' | 'permission' | 'countdown' | 'recording' | 'preview' | 'uploading' | 'done';

/** Countdown label: 3, 2, 1 then `null` when recording must start. */
export function countdownLabel(elapsedMs: number): string | null {
  if (elapsedMs < 0) return String(FACE_COUNTDOWN_SECONDS);
  const remaining = FACE_COUNTDOWN_SECONDS - Math.floor(elapsedMs / 1000);
  if (remaining <= 0) return null;
  return String(remaining);
}

/** Recording stops by itself at 3 s; the caller must not wait for a tap. */
export function shouldStopRecording(elapsedMs: number): boolean {
  return elapsedMs >= FACE_RECORDING_MS;
}

/** Remaining recording time for the progress ring, 0 when done. */
export function recordingRemainingMs(elapsedMs: number): number {
  return Math.max(0, FACE_RECORDING_MS - Math.max(0, elapsedMs));
}

/** Consent is required BEFORE the camera opens. */
export function canStartCapture(consented: boolean, hasPermission: boolean): boolean {
  return consented === true && hasPermission === true;
}

/** Video only, short clip, low bitrate — 480p is enough for a liveness review. */
export const FACE_VIDEO_OPTIONS = {
  maxDurationSeconds: FACE_MAX_DURATION_SECONDS,
  mute: true,
  quality: 480,
} as const;

export function faceGuideInstruction(t: (key: any) => string): string {
  return t('face_instruction');
}
