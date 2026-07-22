import { computeGroupRound, groupAnswerEligibleVoters, type GroupSlot } from './grouping';

/**
 * Thriplash is structurally identical to a group-mode round (one shared
 * prompt, everyone writes, per-answer self-exclusion voting) regardless of
 * whether the game ran in pairing or group mode — only the point pool differs.
 */
export function computeThriplashRound(activePlayerIds: string[]): GroupSlot {
  return computeGroupRound(activePlayerIds);
}

export const thriplashAnswerEligibleVoters = groupAnswerEligibleVoters;
