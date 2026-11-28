/**
 * skillSelection.ts — Primary / Secondary skill, on the LIVE skills API.
 *
 * THE API DOES HAVE A FLAG: ProviderSkillCreateRequest takes `service_id` only
 * (the server defaults skill_type to PRIMARY), and PATCH
 * /providers/me/skills/{id} accepts `skill_type` with the live enum
 * PRIMARY | SECONDARY. So "primary" and "secondary" are written as real server
 * fields — no cosmetic client-side labelling.
 *
 * WHAT THE SERVER DOES NOT DO: it does not keep the flag unique. Adding a third
 * skill gives another PRIMARY row, and nothing rejects two PRIMARY skills. The
 * plan below therefore DEMOTES any other PRIMARY row to SECONDARY when the
 * provider picks a primary, so the account matches what the screen promised.
 * Uniqueness is still a backend gap (docs/backend-handover-all.md §3).
 *
 * RULES
 *  - A primary is required.
 *  - A secondary is optional and must be a different service.
 *  - Re-picking the secondary as the primary clears the old secondary instead
 *    of keeping an impossible pair.
 *  - Saving is idempotent: a service already on the account is PATCHed, a new
 *    one is POSTed then PATCHed with its type.
 */

import type { ProviderSkill } from '@/types';
import { SKILL_TYPES, type SkillType } from '@/lib/providerSkills';

export interface SkillChoice {
  primaryServiceId: number | null;
  secondaryServiceId: number | null;
}

export const EMPTY_SKILL_CHOICE: SkillChoice = {
  primaryServiceId: null,
  secondaryServiceId: null,
};

/** Pick the primary. The same service can no longer be the secondary. */
export function choosePrimary(choice: SkillChoice, serviceId: number | null): SkillChoice {
  const primary = typeof serviceId === 'number' && serviceId > 0 ? serviceId : null;
  const secondary =
    choice.secondaryServiceId !== null && choice.secondaryServiceId === primary
      ? null
      : choice.secondaryServiceId;
  return { primaryServiceId: primary, secondaryServiceId: secondary };
}

/**
 * Pick (or clear) the secondary. Choosing the primary again is refused by
 * returning the choice unchanged — the screen shows the "must differ" hint from
 * `skillChoiceErrorKey`, so the tap is never silently swallowed.
 */
export function chooseSecondary(choice: SkillChoice, serviceId: number | null): SkillChoice {
  const secondary = typeof serviceId === 'number' && serviceId > 0 ? serviceId : null;
  if (secondary !== null && secondary === choice.primaryServiceId) return choice;
  return { ...choice, secondaryServiceId: secondary };
}

export type SkillChoiceErrorKey =
  | 'cp_skills_pick_primary'
  | 'cp_skills_pick_different';

/** What is wrong with the pair, or null when it may be saved. */
export function skillChoiceErrorKey(choice: SkillChoice): SkillChoiceErrorKey | null {
  if (choice.primaryServiceId === null) return 'cp_skills_pick_primary';
  if (
    choice.secondaryServiceId !== null &&
    choice.secondaryServiceId === choice.primaryServiceId
  ) {
    return 'cp_skills_pick_different';
  }
  return null;
}

export function isSkillChoiceValid(choice: SkillChoice): boolean {
  return skillChoiceErrorKey(choice) === null;
}

/** One write the screen must perform, in order. */
export interface SkillWrite {
  serviceId: number;
  /** The existing ProviderSkill row for this service, or null to POST first. */
  existingSkillId: number | null;
  skillType: SkillType;
}

/** Primary first, then the optional secondary. */
export function planSkillWrites(
  choice: SkillChoice,
  existing: readonly ProviderSkill[] | null | undefined
): SkillWrite[] {
  const rows = Array.isArray(existing) ? existing : [];
  const byService = new Map<number, ProviderSkill>();
  for (const row of rows) {
    if (row && typeof row.service_id === 'number') byService.set(row.service_id, row);
  }
  const writes: SkillWrite[] = [];
  const add = (serviceId: number | null, skillType: SkillType) => {
    if (serviceId === null) return;
    const row = byService.get(serviceId);
    writes.push({
      serviceId,
      existingSkillId: row && typeof row.id === 'number' ? row.id : null,
      skillType,
    });
  };
  add(choice.primaryServiceId, 'PRIMARY');
  add(choice.secondaryServiceId, 'SECONDARY');
  return writes;
}

/**
 * PRIMARY rows that must be demoted so exactly one primary remains. The chosen
 * primary is excluded, and so are services without a usable skill id.
 */
export function skillsToDemote(
  choice: SkillChoice,
  existing: readonly ProviderSkill[] | null | undefined
): { skillId: number; serviceId: number }[] {
  if (!Array.isArray(existing) || choice.primaryServiceId === null) return [];
  const out: { skillId: number; serviceId: number }[] = [];
  for (const row of existing) {
    if (!row || typeof row.id !== 'number') continue;
    if (row.skill_type !== 'PRIMARY') continue;
    if (row.service_id === choice.primaryServiceId) continue;
    out.push({ skillId: row.id, serviceId: row.service_id });
  }
  return out;
}

/** The primary's service id as the SERVER currently reports it, or null. */
export function primaryServiceIdOf(
  existing: readonly ProviderSkill[] | null | undefined
): number | null {
  if (!Array.isArray(existing)) return null;
  for (const row of existing) {
    if (row?.skill_type === 'PRIMARY' && typeof row.service_id === 'number') return row.service_id;
  }
  return null;
}

/** The secondary's service id as the SERVER reports it, or null. */
export function secondaryServiceIdOf(
  existing: readonly ProviderSkill[] | null | undefined
): number | null {
  if (!Array.isArray(existing)) return null;
  for (const row of existing) {
    if (row?.skill_type === 'SECONDARY' && typeof row.service_id === 'number') return row.service_id;
  }
  return null;
}

/** The pre-filled pair for a provider who already has skills. */
export function skillChoiceFrom(existing: readonly ProviderSkill[] | null | undefined): SkillChoice {
  return {
    primaryServiceId: primaryServiceIdOf(existing),
    secondaryServiceId: secondaryServiceIdOf(existing),
  };
}

/** Is a service id one of the two chosen (used to disable the picker row)? */
export function isServiceChosen(choice: SkillChoice, serviceId: number): boolean {
  return choice.primaryServiceId === serviceId || choice.secondaryServiceId === serviceId;
}

/** The badge copy for a chosen row: "Primary" / "Secondary". */
export function skillRoleLabel(choice: SkillChoice, serviceId: number): SkillType | null {
  if (choice.primaryServiceId === serviceId) return SKILL_TYPES[0];
  if (choice.secondaryServiceId === serviceId) return SKILL_TYPES[1];
  return null;
}
