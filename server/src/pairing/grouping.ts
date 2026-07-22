export interface GroupSlot {
  slotType: 'group';
  writerIds: string[];
}

/** Group mode has no bye/pairing concerns: every active player writes the one shared prompt. */
export function computeGroupRound(activePlayerIds: string[]): GroupSlot {
  return { slotType: 'group', writerIds: [...activePlayerIds] };
}

/** Voters eligible for a specific answer in a group slot: everyone except that answer's author. */
export function groupAnswerEligibleVoters(totalActivePlayers: number): number {
  return totalActivePlayers - 1;
}
