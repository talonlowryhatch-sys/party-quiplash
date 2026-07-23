import type { ErrorCode, GameMode } from '@quiplash/shared';
import { newId } from './ids';
import { activePlayerIds, type RoomState, type RoundState, type RuntimeSlot, type SlotResult } from './RoomState';
import { computePairingRound, initPairingState, pairSlotEligibleVoters } from '../pairing/pairing';
import { computeGroupRound, groupAnswerEligibleVoters } from '../pairing/grouping';
import { computeThriplashRound } from '../pairing/thriplash';
import { computeSlotScores } from '../pairing/scoring';
import { drawPrompts } from './promptPool';
import {
  GROUP_SLOTS_PER_ROUND,
  MAX_ANSWER_LEN,
  REGULAR_ROUNDS,
  ROUND_POINT_POOL,
  THRIPLASH_POOL,
  WRITE_TIME_MS,
} from '../config';

export type EngineResult<T> = { ok: true; data: T } | { ok: false; code: ErrorCode; message: string };

function ok<T>(data: T): EngineResult<T> {
  return { ok: true, data };
}
function fail<T>(code: ErrorCode, message: string): EngineResult<T> {
  return { ok: false, code, message };
}

function makeSlot(slotType: 'pair' | 'group', promptText: string, writerIds: string[]): RuntimeSlot {
  return {
    slotId: newId(),
    slotType,
    promptText,
    writerIds,
    answers: [],
    votes: new Map(),
    revealed: false,
    votingOpen: false,
    votingClosed: false,
    votingDeadline: null,
    skipped: false,
    results: null,
    revealOrder: null,
  };
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Answers in the slot's fixed anonymized reveal order (falls back to insertion order pre-reveal). */
export function orderedAnswers(slot: RuntimeSlot) {
  if (!slot.revealOrder) return slot.answers;
  const byId = new Map(slot.answers.map((a) => [a.answerId, a]));
  return slot.revealOrder.map((id) => byId.get(id)!).filter(Boolean);
}

/** Choices a given voter may vote on for this slot, or null if they're not eligible at all
 * (both writers of a pair-slot). Group-slot voters see everyone's answer except their own. */
export function getVoterChoices(slot: RuntimeSlot, voterId: string) {
  if (slot.slotType === 'pair') {
    if (slot.writerIds.includes(voterId)) return null;
    return orderedAnswers(slot);
  }
  return orderedAnswers(slot).filter((a) => a.authorId !== voterId);
}

/** Locks the game's mode for its entire lifetime, based on roster size right now. */
export function lockGameMode(room: RoomState, mode: GameMode): void {
  room.mode = mode;
  if (mode === 'pairing') {
    room.pairingState = initPairingState(activePlayerIds(room));
  }
}

export function startNextRound(room: RoomState): RoundState {
  const roundNumber = room.completedRoundNumbers.length + 1;
  const isThriplash = roundNumber > REGULAR_ROUNDS;
  const active = activePlayerIds(room);
  let slots: RuntimeSlot[];
  // How many prompts a single writer answers this round — 1 for pairing/Thriplash
  // (each player is only ever in one slot), GROUP_SLOTS_PER_ROUND for a group-mode
  // regular round (every player writes every slot), so the writing window scales
  // with the actual per-player workload rather than the slot count.
  let promptsPerWriter: number;

  if (isThriplash) {
    const [prompt] = drawPrompts(room, 1);
    const group = computeThriplashRound(active);
    slots = [makeSlot('group', prompt.text, group.writerIds)];
    promptsPerWriter = 1;
  } else if (room.mode === 'pairing') {
    const result = computePairingRound(active, room.pairingState!);
    room.pairingState = result.nextState;
    const prompts = drawPrompts(room, result.slots.length);
    slots = result.slots.map((s, i) => makeSlot('pair', prompts[i]?.text ?? '', s.writerIds));
    promptsPerWriter = 1;
  } else {
    // Group mode regular round: several simultaneous full-group prompts, so a big
    // room gets as much per-round content as a pairing-mode room, not just one.
    const prompts = drawPrompts(room, GROUP_SLOTS_PER_ROUND);
    slots = prompts.map((prompt) => {
      const group = computeGroupRound(active);
      return makeSlot('group', prompt.text, group.writerIds);
    });
    promptsPerWriter = GROUP_SLOTS_PER_ROUND;
  }

  const writingWindowMs = WRITE_TIME_MS * promptsPerWriter;
  const round: RoundState = {
    roundNumber,
    isThriplash,
    slots,
    writingDeadline: Date.now() + writingWindowMs,
    writingWindowMs,
    writingClosed: false,
    nextRevealIndex: 0,
    participantIds: active,
  };
  room.currentRound = round;
  room.phase = 'writing';
  return round;
}

export function computeWritingProgress(room: RoomState): { submittedCount: number; totalWriters: number } {
  const round = room.currentRound;
  if (!round) return { submittedCount: 0, totalWriters: 0 };
  let submittedCount = 0;
  let totalWriters = 0;
  for (const slot of round.slots) {
    totalWriters += slot.writerIds.length;
    submittedCount += slot.answers.length;
  }
  return { submittedCount, totalWriters };
}

export function allAnswersSubmitted(room: RoomState): boolean {
  const { submittedCount, totalWriters } = computeWritingProgress(room);
  return totalWriters > 0 && submittedCount >= totalWriters;
}

export function submitAnswer(room: RoomState, playerId: string, slotId: string, text: string): EngineResult<{}> {
  const round = room.currentRound;
  if (!round || round.writingClosed) return fail('FORBIDDEN', 'Writing phase is not open');
  if (Date.now() > round.writingDeadline) return fail('LATE_SUBMISSION', 'The writing deadline has passed');
  const slot = round.slots.find((s) => s.slotId === slotId);
  if (!slot || !slot.writerIds.includes(playerId)) {
    return fail('FORBIDDEN', 'You are not a writer for this prompt');
  }
  const trimmed = text.trim().slice(0, MAX_ANSWER_LEN);
  if (!trimmed) return fail('FORBIDDEN', 'Answer cannot be empty');
  const existing = slot.answers.find((a) => a.authorId === playerId);
  if (existing) existing.text = trimmed;
  else slot.answers.push({ answerId: newId(), authorId: playerId, text: trimmed });
  return ok({});
}

/** Marks writing closed and flags any pair-slot with a ghosted partner (<2 answers) as skipped. */
export function closeWriting(room: RoomState): void {
  const round = room.currentRound;
  if (!round) return;
  round.writingClosed = true;
  room.phase = 'reveal';
  for (const slot of round.slots) {
    if (slot.slotType === 'pair' && slot.answers.length < 2) {
      slot.skipped = true;
    }
  }
}

/** Reveals the next un-revealed, non-skipped slot and opens voting on it. Returns null if none remain. */
export function revealNextSlot(room: RoomState, voteDeadlineMs: number): RuntimeSlot | null {
  const round = room.currentRound;
  if (!round) return null;
  let idx = round.nextRevealIndex;
  while (idx < round.slots.length && round.slots[idx].skipped) idx++;
  round.nextRevealIndex = idx + 1;
  if (idx >= round.slots.length) return null;

  const slot = round.slots[idx];
  slot.revealed = true;
  slot.votingOpen = true;
  slot.votingDeadline = Date.now() + voteDeadlineMs;
  slot.revealOrder = shuffle(slot.answers.map((a) => a.answerId));
  return slot;
}

/** True while some already-revealed slot's voting hasn't closed yet — the host must
 * wait for it (timer or all-voted) before advancing to the next slot. */
export function hasOpenVoting(room: RoomState): boolean {
  const round = room.currentRound;
  if (!round) return false;
  return round.slots.some((s) => s.revealed && s.votingOpen && !s.votingClosed);
}

export function hasMoreSlotsToReveal(room: RoomState): boolean {
  const round = room.currentRound;
  if (!round) return false;
  for (let i = round.nextRevealIndex; i < round.slots.length; i++) {
    if (!round.slots[i].skipped) return true;
  }
  return false;
}

function eligibleVotersFor(room: RoomState, slot: RuntimeSlot): number {
  const n = room.currentRound?.participantIds.length ?? activePlayerIds(room).length;
  return slot.slotType === 'pair' ? pairSlotEligibleVoters(n) : groupAnswerEligibleVoters(n);
}

function voterEligibleForAnswer(slot: RuntimeSlot, voterId: string, answerAuthorId: string): boolean {
  if (slot.slotType === 'pair') return !slot.writerIds.includes(voterId);
  return voterId !== answerAuthorId;
}

export function submitVote(room: RoomState, voterId: string, slotId: string, answerId: string): EngineResult<{}> {
  const round = room.currentRound;
  if (!round) return fail('FORBIDDEN', 'No active round');
  if (!round.participantIds.includes(voterId)) {
    return fail('NOT_ELIGIBLE_TO_VOTE', 'You joined after this round started');
  }
  const slot = round.slots.find((s) => s.slotId === slotId);
  if (!slot || !slot.revealed || !slot.votingOpen) return fail('FORBIDDEN', 'Voting is not open for this prompt');
  if (Date.now() > (slot.votingDeadline ?? 0)) return fail('LATE_SUBMISSION', 'The voting deadline has passed');
  const answer = slot.answers.find((a) => a.answerId === answerId);
  if (!answer) return fail('FORBIDDEN', 'Unknown answer');
  if (answer.authorId === voterId) return fail('SELF_VOTE_BLOCKED', 'You cannot vote for your own answer');
  if (!voterEligibleForAnswer(slot, voterId, answer.authorId)) {
    return fail('NOT_ELIGIBLE_TO_VOTE', 'You are not eligible to vote on this prompt');
  }
  slot.votes.set(voterId, answerId); // overwrite-until-deadline
  return ok({});
}

export function computeVoteProgress(room: RoomState, slot: RuntimeSlot): { votesCast: number; totalEligible: number } {
  return { votesCast: slot.votes.size, totalEligible: eligibleVotersFor(room, slot) };
}

/** Tallies votes, awards points, and closes voting for a slot. Idempotent. */
export function closeVotingForSlot(room: RoomState, slot: RuntimeSlot): SlotResult[] {
  if (slot.votingClosed) return slot.results ?? [];
  slot.votingOpen = false;
  slot.votingClosed = true;

  const eligibleVoters = eligibleVotersFor(room, slot);
  const pool = room.currentRound?.isThriplash ? THRIPLASH_POOL : ROUND_POINT_POOL;
  const tallies = slot.answers.map((a) => ({
    answerId: a.answerId,
    votesReceived: [...slot.votes.values()].filter((v) => v === a.answerId).length,
  }));
  const scored = computeSlotScores(tallies, eligibleVoters, pool);

  const results: SlotResult[] = scored.map((s) => {
    const answer = slot.answers.find((a) => a.answerId === s.answerId)!;
    const player = room.players.get(answer.authorId);
    if (player) player.score += s.pointsAwarded;
    return {
      answerId: s.answerId,
      authorId: answer.authorId,
      votesReceived: s.votesReceived,
      eligibleVoters,
      pointsAwarded: s.pointsAwarded,
    };
  });
  slot.results = results;
  return results;
}

export function isRoundFullyResolved(room: RoomState): boolean {
  const round = room.currentRound;
  if (!round) return true;
  return round.slots.every((s) => s.skipped || s.votingClosed);
}

export function finishRound(room: RoomState): void {
  const round = room.currentRound;
  if (!round) return;
  room.completedRoundNumbers.push(round.roundNumber);
  room.phase = 'scoreboard';
}

export function isGameOver(room: RoomState): boolean {
  return room.currentRound?.isThriplash === true && room.phase === 'scoreboard';
}

export function buildScoreboard(room: RoomState): Array<{ playerId: string; nickname: string; roundDelta: number; totalScore: number }> {
  const round = room.currentRound;
  const deltas = new Map<string, number>();
  if (round) {
    for (const slot of round.slots) {
      for (const r of slot.results ?? []) {
        deltas.set(r.authorId, (deltas.get(r.authorId) ?? 0) + r.pointsAwarded);
      }
    }
  }
  return room.playerOrder
    .map((id) => {
      const p = room.players.get(id)!;
      return { playerId: id, nickname: p.nickname, roundDelta: deltas.get(id) ?? 0, totalScore: p.score };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}
