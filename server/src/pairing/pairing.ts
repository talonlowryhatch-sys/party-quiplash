export interface PairSlot {
  slotType: 'pair';
  writerIds: [string, string];
}

export interface PairingState {
  /** FIFO of player ids in bye rotation order. */
  byeQueue: string[];
  /** Count of how many times each unordered pair has written together, keyed by "a|b" (sorted). */
  pairHistory: Record<string, number>;
}

export interface PairingRoundResult {
  slots: PairSlot[];
  byePlayerId: string | null;
  nextState: PairingState;
}

export function initPairingState(playerIds: string[]): PairingState {
  return { byeQueue: [...playerIds], pairHistory: {} };
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|');
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Computes one round's pair-slots for the currently active roster.
 *
 * If the active count is odd, the front of `byeQueue` sits out (votes only,
 * no writing slot) and is pushed to the back. Late joins not yet present in
 * `byeQueue` are appended so they enter the rotation with a neutral history.
 * Remaining writers are matched greedily, each player preferring whichever
 * still-unmatched partner they've been paired with least often so far.
 */
export function computePairingRound(activePlayerIds: string[], state: PairingState): PairingRoundResult {
  const active = new Set(activePlayerIds);
  let byeQueue = state.byeQueue.filter((id) => active.has(id));
  for (const id of activePlayerIds) {
    if (!byeQueue.includes(id)) byeQueue.push(id);
  }

  let writers = [...activePlayerIds];
  let byePlayerId: string | null = null;

  if (writers.length % 2 === 1) {
    byePlayerId = byeQueue[0];
    byeQueue = [...byeQueue.slice(1), byePlayerId];
    writers = writers.filter((id) => id !== byePlayerId);
  }

  const pairHistory = { ...state.pairHistory };
  const remaining = shuffle(writers);
  const slots: PairSlot[] = [];

  while (remaining.length > 0) {
    const a = remaining.shift()!;
    let bestIdx = 0;
    let bestCount = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const count = pairHistory[pairKey(a, remaining[i])] ?? 0;
      if (count < bestCount) {
        bestCount = count;
        bestIdx = i;
      }
    }
    const b = remaining.splice(bestIdx, 1)[0];
    const key = pairKey(a, b);
    pairHistory[key] = (pairHistory[key] ?? 0) + 1;
    slots.push({ slotType: 'pair', writerIds: [a, b] });
  }

  return { slots, byePlayerId, nextState: { byeQueue, pairHistory } };
}

/** Voters eligible for a pair-slot: everyone active except that slot's two writers. */
export function pairSlotEligibleVoters(totalActivePlayers: number): number {
  return totalActivePlayers - 2;
}
