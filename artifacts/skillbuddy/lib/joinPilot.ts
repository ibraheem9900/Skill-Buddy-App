/**
 * joinPilot.ts — when the client Home shows "Join as SkillBuddy Pilot", and
 * the step order of the pilot application.
 *
 * ANY pilot profile (pending, approved, rejected…) means the user already
 * applied, so the card disappears — a rejected pilot finds the re-upload path
 * in the status chip instead of a second application.
 */

export interface JoinPilotInput {
  activeRole: 'CLIENT' | 'PROVIDER';
  providerProfileStatus: 'unknown' | 'idle' | 'loading' | 'ready' | 'none' | 'error';
  hasProviderProfile: boolean;
}

export function shouldShowJoinPilot(input: JoinPilotInput): boolean {
  if (input.activeRole !== 'CLIENT') return false;
  if (input.providerProfileStatus === 'loading' || input.providerProfileStatus === 'unknown') return false;
  if (input.providerProfileStatus === 'error') return false; // never guess: hide on failure
  return !input.hasProviderProfile;
}

export type PilotStep = 'personal' | 'skills' | 'certification' | 'permit' | 'face' | 'review';

export const PILOT_APPLICATION_STEPS: readonly PilotStep[] = [
  'personal',
  'skills',
  'certification',
  'permit',
  'face',
  'review',
];

export function stepIndex(step: PilotStep): number {
  const index = PILOT_APPLICATION_STEPS.indexOf(step);
  return index < 0 ? 0 : index;
}

export function nextStep(step: PilotStep): PilotStep | null {
  const index = stepIndex(step);
  return index >= PILOT_APPLICATION_STEPS.length - 1 ? null : PILOT_APPLICATION_STEPS[index + 1];
}

export function previousStep(step: PilotStep): PilotStep | null {
  const index = stepIndex(step);
  return index <= 0 ? null : PILOT_APPLICATION_STEPS[index - 1];
}

/** Personal info is prefilled from the account, so it is always valid. */
export function canLeaveStep(
  step: PilotStep,
  state: { personalComplete: boolean; primarySkillId: number | null; permitSubmitted: boolean; faceSubmitted: boolean }
): boolean {
  switch (step) {
    case 'personal':
      return state.personalComplete;
    case 'skills':
      return typeof state.primarySkillId === 'number' && state.primarySkillId > 0;
    case 'certification':
      return true; // optional
    case 'permit':
      return state.permitSubmitted;
    case 'face':
      return state.faceSubmitted;
    case 'review':
      return state.personalComplete && state.primarySkillId !== null;
    default:
      return false;
  }
}
