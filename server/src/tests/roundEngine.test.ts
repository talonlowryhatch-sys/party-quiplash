import { describe, expect, it, beforeEach } from 'vitest';
import { createEmptyRoom, type RoomState } from '../rooms/RoomState';
import { DEFAULT_PROMPTS } from '@quiplash/shared';
import * as engine from '../rooms/roundEngine';
import { GROUP_SLOTS_PER_ROUND, ROUND_POINT_POOL, THRIPLASH_POOL, WRITE_TIME_MS } from '../config';

function makeRoom(playerCount: number, promptCount = 20): RoomState {
  const room = createEmptyRoom('room-1', 'ABCD', 'host-token');
  room.phase = 'lobby';
  for (let i = 1; i <= playerCount; i++) {
    const id = `p${i}`;
    room.players.set(id, {
      playerId: id,
      nickname: `Player${i}`,
      socketId: null,
      connected: true,
      rejoinToken: `tok${i}`,
      score: 0,
      joinedAt: Date.now(),
    });
    room.playerOrder.push(id);
  }
  room.selectedDefaultPromptIds = new Set(DEFAULT_PROMPTS.slice(0, promptCount).map((p) => p.id));
  return room;
}

describe('pairing-mode round, end to end', () => {
  let room: RoomState;

  beforeEach(() => {
    room = makeRoom(4);
    engine.lockGameMode(room, 'pairing');
    engine.startNextRound(room);
  });

  it('writers submit, non-writers/bye vote, points awarded proportionally', () => {
    const round = room.currentRound!;
    expect(round.slots).toHaveLength(2);

    for (const slot of round.slots) {
      const [a, b] = slot.writerIds;
      expect(engine.submitAnswer(room, a, slot.slotId, `answer from ${a}`).ok).toBe(true);
      expect(engine.submitAnswer(room, b, slot.slotId, `answer from ${b}`).ok).toBe(true);
    }
    expect(engine.allAnswersSubmitted(room)).toBe(true);

    engine.closeWriting(room);
    expect(round.slots.every((s) => !s.skipped)).toBe(true);

    const slot = engine.revealNextSlot(room, 20_000)!;
    expect(slot.revealed).toBe(true);
    expect(slot.votingOpen).toBe(true);

    const voters = room.playerOrder.filter((id) => !slot.writerIds.includes(id));
    expect(voters).toHaveLength(2); // N-2 eligible voters for a pair-slot at N=4

    const [firstAnswer] = slot.answers;
    for (const voterId of voters) {
      const result = engine.submitVote(room, voterId, slot.slotId, firstAnswer.answerId);
      expect(result.ok).toBe(true);
    }

    const results = engine.closeVotingForSlot(room, slot);
    const winning = results.find((r) => r.answerId === firstAnswer.answerId)!;
    expect(winning.votesReceived).toBe(2);
    expect(winning.eligibleVoters).toBe(2);
    expect(winning.pointsAwarded).toBe(ROUND_POINT_POOL); // 2/2 votes = full pool
    expect(room.players.get(firstAnswer.authorId)!.score).toBe(ROUND_POINT_POOL);
  });

  it('a writer cannot vote in their own pair-slot', () => {
    const round = room.currentRound!;
    const slot = round.slots[0];
    engine.submitAnswer(room, slot.writerIds[0], slot.slotId, 'a');
    engine.submitAnswer(room, slot.writerIds[1], slot.slotId, 'b');
    engine.closeWriting(room);
    engine.revealNextSlot(room, 20_000);

    const result = engine.submitVote(room, slot.writerIds[0], slot.slotId, slot.answers[1].answerId);
    expect(result.ok).toBe(false);
  });

  it('ghosted partner (only one answer submitted) skips voting, no points awarded', () => {
    const round = room.currentRound!;
    const [ghostedSlot, healthySlot] = round.slots;

    // Only one of the two writers submits for the first slot.
    engine.submitAnswer(room, ghostedSlot.writerIds[0], ghostedSlot.slotId, 'lone answer');
    engine.submitAnswer(room, healthySlot.writerIds[0], healthySlot.slotId, 'a');
    engine.submitAnswer(room, healthySlot.writerIds[1], healthySlot.slotId, 'b');

    engine.closeWriting(room);
    expect(ghostedSlot.skipped).toBe(true);
    expect(healthySlot.skipped).toBe(false);

    // Reveal should skip straight past the ghosted slot to the healthy one.
    const revealed = engine.revealNextSlot(room, 20_000);
    expect(revealed!.slotId).toBe(healthySlot.slotId);
    expect(engine.hasMoreSlotsToReveal(room)).toBe(false);

    const voters = room.playerOrder.filter((id) => !healthySlot.writerIds.includes(id));
    for (const voterId of voters) {
      engine.submitVote(room, voterId, healthySlot.slotId, healthySlot.answers[0].answerId);
    }
    engine.closeVotingForSlot(room, healthySlot);
    expect(engine.isRoundFullyResolved(room)).toBe(true);
    expect(room.players.get(ghostedSlot.writerIds[0])!.score).toBe(0);
  });
});

describe('group-mode round, end to end', () => {
  it('N=10: a regular round runs GROUP_SLOTS_PER_ROUND simultaneous full-group prompts', () => {
    const room = makeRoom(10);
    engine.lockGameMode(room, 'group');
    const round = engine.startNextRound(room);

    expect(round.slots).toHaveLength(GROUP_SLOTS_PER_ROUND);
    for (const slot of round.slots) {
      expect(slot.writerIds).toHaveLength(10);
      expect(new Set(slot.writerIds).size).toBe(10); // every active player writes every slot
    }
    // Each slot got a distinct prompt.
    const promptTexts = new Set(round.slots.map((s) => s.promptText));
    expect(promptTexts.size).toBe(GROUP_SLOTS_PER_ROUND);
    // The per-writer writing window scales with how many prompts each player must answer.
    expect(round.writingWindowMs).toBe(WRITE_TIME_MS * GROUP_SLOTS_PER_ROUND);
  });

  it('N=10: self-vote blocked, others can vote for any non-self answer', () => {
    const room = makeRoom(10);
    engine.lockGameMode(room, 'group');
    engine.startNextRound(room);
    const round = room.currentRound!;
    const slot = round.slots[0];

    for (const writerId of slot.writerIds) {
      engine.submitAnswer(room, writerId, slot.slotId, `answer-${writerId}`);
    }
    engine.closeWriting(room);
    expect(slot.skipped).toBe(false);
    engine.revealNextSlot(room, 30_000);

    const targetAnswer = slot.answers[0];
    // The author cannot vote for their own answer...
    expect(engine.submitVote(room, targetAnswer.authorId, slot.slotId, targetAnswer.answerId).ok).toBe(false);
    // ...but every other writer can, since group-mode voting is per-answer self-exclusion only.
    const otherWriters = slot.writerIds.filter((id) => id !== targetAnswer.authorId);
    for (const voterId of otherWriters) {
      expect(engine.submitVote(room, voterId, slot.slotId, targetAnswer.answerId).ok).toBe(true);
    }

    const results = engine.closeVotingForSlot(room, slot);
    const winning = results.find((r) => r.answerId === targetAnswer.answerId)!;
    expect(winning.eligibleVoters).toBe(9); // N-1
    expect(winning.votesReceived).toBe(9);
    expect(winning.pointsAwarded).toBe(ROUND_POINT_POOL);
  });
});

describe('Thriplash', () => {
  it('uses the higher point pool regardless of the game`s regular-round mode', () => {
    const room = makeRoom(3);
    engine.lockGameMode(room, 'pairing');
    room.completedRoundNumbers = [1, 2, 3]; // simulate 3 regular rounds already played
    const round = engine.startNextRound(room);
    expect(round.isThriplash).toBe(true);
    expect(round.slots).toHaveLength(1);
    expect(round.slots[0].writerIds).toHaveLength(3); // Thriplash = everyone, even at N=3

    const slot = round.slots[0];
    for (const writerId of slot.writerIds) engine.submitAnswer(room, writerId, slot.slotId, `t-${writerId}`);
    engine.closeWriting(room);
    engine.revealNextSlot(room, 30_000);

    const target = slot.answers[0];
    const voters = slot.writerIds.filter((id) => id !== target.authorId);
    for (const voterId of voters) engine.submitVote(room, voterId, slot.slotId, target.answerId);

    const results = engine.closeVotingForSlot(room, slot);
    const winning = results.find((r) => r.answerId === target.answerId)!;
    expect(winning.pointsAwarded).toBe(THRIPLASH_POOL); // full pool, at the Thriplash rate
    expect(engine.isGameOver(room)).toBe(false); // isGameOver requires phase==='scoreboard' too
  });
});
