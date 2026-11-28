/**
 * sos.ts — the emergency flow rules.
 *
 * The app NEVER places a call silently: tapping SOS asks for confirmation and
 * only the confirmed action opens the phone dialer (`tel:`), which the user
 * still has to start. One constant holds the number.
 */

export const EMERGENCY_NUMBER = '112';

export function emergencyDialUrl(number: string = EMERGENCY_NUMBER): string {
  return `tel:${number}`;
}

export function emergencyConfirmMessage(
  t: (key: any, opts?: any) => string,
  number: string = EMERGENCY_NUMBER
): { title: string; message: string; confirmLabel: string; cancelLabel: string } {
  return {
    title: t('sos_confirm_title'),
    message: t('sos_confirm_message', { number }),
    confirmLabel: t('sos_call', { number }),
    cancelLabel: t('sos_cancel'),
  };
}

/** Only a confirmed press may dial. */
export function canDial(confirmed: boolean): boolean {
  return confirmed === true;
}

/** Dialer failures are friendly, never a crash. */
export function dialFailureMessage(t: (key: any) => string): string {
  return t('sos_failed');
}
