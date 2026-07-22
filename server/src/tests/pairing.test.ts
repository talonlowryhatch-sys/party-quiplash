import { describe, expect, it } from 'vitest';
import { computePairingRound, initPairingState, pairSlotEligibleVoters } from '../pairing/pairing';
import { computeGroupRound, groupAnswerEligibleVoters } from '../pairing/grouping';
import { computeThriplashRound, thriplashAnswerEligibleVoters } from '../pairing/thriplash';

function makePlayers(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `p${i + 1}`);
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|');
}

function nChooseTwo(n: number): number {
  return (n * (n - 1)) / 2;
}

describe('pairing mode (N=3..8)', () => {
  for (const n of [3, 4, 5, 6, 7, 8]) {
    it(`N=${n}: correct slot count, bye parity, and voter count over 3 rounds`, () => {
      const players = makePlayers(n);
      let state = initPairingState(players);
      const expectedSlots = Math.floor(n / 2);
      const isOdd = n % 2 === 1;
      const seenPairs = new Set<string>();
      const byeCounts = new Map<string, number>();

      for (let round = 0; round < 3; round++) {
        const result = computePairingRound(players, state);
        state = result.nextState;

        expect(result.slots).toHaveLength(expectedSlots);

        if (isOdd) {
          expect(result.byePlayerId).not.toBeNull();
          byeCounts.set(result.byePlayerId!, (byeCounts.get(result.byePlayerId!) ?? 0) + 1);
        } else {
          expect(result.byePlayerId).toBeNull();
        }

        const writersThisRound = new Set<string>();
        for (const slot of result.slots) {
          const [a, b] = slot.writerIds;
          expect(a).not.toBe(b);
          expect(writersThisRound.has(a)).toBe(false);
          expect(writersThisRound.has(b)).toBe(false);
          writersThisRound.add(a);
          writersThisRound.add(b);
          seenPairs.add(pairKey(a, b));
        }

        // Every non-writer this round (including any bye player) is eligible to vote,
        // and the per-slot eligible-voter count matches the structural N-2 formula.
        const eligibleVoters = pairSlotEligibleVoters(n);
        expect(eligibleVoters).toBe(n - 2);
        expect(eligibleVoters).toBeGreaterThanOrEqual(1);
      }

      // No single bye repeats before the queue would have cycled back to them.
      for (const count of byeCounts.values()) {
        expect(count).toBeLessThanOrEqual(1);
      }

      if (n === 3 || n === 4) {
        // Plan claims perfect, zero-repeat coverage of all possible pairs for N=3 and N=4.
        expect(seenPairs.size).toBe(nChooseTwo(n));
      }
    });
  }

  it('N=5 and N=7: only 3 of the players get a bye across 3 rounds (acknowledged asymmetry)', () => {
    for (const n of [5, 7]) {
      const players = makePlayers(n);
      let state = initPairingState(players);
      const byedPlayers = new Set<string>();

      for (let round = 0; round < 3; round++) {
        const result = computePairingRound(players, state);
        state = result.nextState;
        if (result.byePlayerId) byedPlayers.add(result.byePlayerId);
      }

      expect(byedPlayers.size).toBe(3);
    }
  });

  it('late joiner is appended to the bye rotation with neutral history', () => {
    const players = makePlayers(4);
    let state = initPairingState(players);
    const withLateJoin = [...players, 'p5'];

    const result = computePairingRound(withLateJoin, state);
    expect(result.slots).toHaveLength(2);
    expect(result.byePlayerId).not.toBeNull();
    expect(result.nextState.byeQueue).toContain('p5');
  });
});

describe('group mode (N=9..14)', () => {
  for (const n of [9, 10, 11, 12, 13, 14]) {
    it(`N=${n}: single shared slot with all writers, N-1 voters per answer`, () => {
      const players = makePlayers(n);
      const slot = computeGroupRound(players);

      expect(slot.writerIds).toHaveLength(n);
      expect(new Set(slot.writerIds).size).toBe(n);

      const voters = groupAnswerEligibleVoters(n);
      expect(voters).toBe(n - 1);
      expect(voters).toBeGreaterThanOrEqual(2);
    });
  }
});

describe('thriplash (any N=3..14)', () => {
  for (const n of [3, 4, 5, 8, 9, 14]) {
    it(`N=${n}: identical shape to a group round`, () => {
      const players = makePlayers(n);
      const slot = computeThriplashRound(players);
      expect(slot.writerIds).toHaveLength(n);
      expect(thriplashAnswerEligibleVoters(n)).toBe(n - 1);
    });
  }
});
