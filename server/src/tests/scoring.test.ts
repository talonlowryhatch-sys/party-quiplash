import { describe, expect, it } from 'vitest';
import { computeSlotScores } from '../pairing/scoring';
import { minPromptsNeeded, gameModeForPlayerCount, slotsPerRound } from '../pairing/promptRequirements';
import { ROUND_POINT_POOL, THRIPLASH_POOL } from '../config';

describe('computeSlotScores', () => {
  it('awards points proportional to vote share', () => {
    const results = computeSlotScores(
      [
        { answerId: 'a', votesReceived: 3 },
        { answerId: 'b', votesReceived: 1 },
      ],
      4,
      ROUND_POINT_POOL,
    );
    expect(results.find((r) => r.answerId === 'a')!.pointsAwarded).toBe(750);
    expect(results.find((r) => r.answerId === 'b')!.pointsAwarded).toBe(250);
  });

  it('ties split evenly automatically, with no separate tie-break logic', () => {
    const results = computeSlotScores(
      [
        { answerId: 'a', votesReceived: 2 },
        { answerId: 'b', votesReceived: 2 },
      ],
      4,
      ROUND_POINT_POOL,
    );
    expect(results.find((r) => r.answerId === 'a')!.pointsAwarded).toBe(
      results.find((r) => r.answerId === 'b')!.pointsAwarded,
    );
  });

  it('zero eligible voters (ghosted slot) awards zero points instead of dividing by zero', () => {
    const results = computeSlotScores([{ answerId: 'a', votesReceived: 0 }], 0, ROUND_POINT_POOL);
    expect(results[0].pointsAwarded).toBe(0);
  });

  it('thriplash pool is higher than the regular round pool', () => {
    expect(THRIPLASH_POOL).toBeGreaterThan(ROUND_POINT_POOL);
  });
});

describe('gameModeForPlayerCount / slotsPerRound', () => {
  it('locks pairing mode for 3-8 and group mode for 9-14', () => {
    for (let n = 3; n <= 8; n++) expect(gameModeForPlayerCount(n)).toBe('pairing');
    for (let n = 9; n <= 14; n++) expect(gameModeForPlayerCount(n)).toBe('group');
  });

  it('rejects out-of-range player counts', () => {
    expect(() => gameModeForPlayerCount(2)).toThrow();
    expect(() => gameModeForPlayerCount(15)).toThrow();
  });
});

describe('minPromptsNeeded', () => {
  // Exact table from the plan: N -> (slotsPerRound, minPromptsNeeded)
  const table: Array<[number, number, number]> = [
    [3, 1, 4],
    [4, 2, 7],
    [5, 2, 7],
    [6, 3, 10],
    [7, 3, 10],
    [8, 4, 13],
    [9, 1, 4],
    [10, 1, 4],
    [11, 1, 4],
    [12, 1, 4],
    [13, 1, 4],
    [14, 1, 4],
  ];

  for (const [n, expectedSlots, expectedPrompts] of table) {
    it(`N=${n}: ${expectedSlots} slot(s)/round, ${expectedPrompts} prompts needed`, () => {
      expect(slotsPerRound(n)).toBe(expectedSlots);
      expect(minPromptsNeeded(n)).toBe(expectedPrompts);
    });
  }

  it('the worst case (N=8, 13 prompts) fits comfortably within a >=40 prompt bank', () => {
    expect(minPromptsNeeded(8)).toBeLessThan(40);
  });
});
