import type { Server } from 'socket.io';
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from '@quiplash/shared';
import type { RoomState, RuntimeSlot } from '../rooms/RoomState';
import { computePromptValidation } from '../rooms/promptPool';
import * as engine from '../rooms/roundEngine';
import { GROUP_VOTE_TIME_MS, PAIR_VOTE_TIME_MS, ROUND_POINT_POOL, THRIPLASH_POOL } from '../config';

export type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}
export function hostChannel(roomId: string): string {
  return `host:${roomId}`;
}
export function playerChannel(playerId: string): string {
  return `player:${playerId}`;
}

export function broadcastRoster(io: IO, room: RoomState): void {
  io.to(roomChannel(room.roomId)).emit('room:roster', {
    players: room.playerOrder.map((id) => {
      const p = room.players.get(id)!;
      return { playerId: id, nickname: p.nickname, connected: p.connected };
    }),
  });
}

export function emitPromptValidation(io: IO, room: RoomState): void {
  io.to(hostChannel(room.roomId)).emit('prompts:validation', computePromptValidation(room));
}

function emitWritingProgress(io: IO, room: RoomState): void {
  io.to(hostChannel(room.roomId)).emit('round:writingProgress', engine.computeWritingProgress(room));
}

function voteTimeForRound(room: RoomState): number {
  const round = room.currentRound;
  if (!round || round.isThriplash) return GROUP_VOTE_TIME_MS;
  return room.mode === 'pairing' ? PAIR_VOTE_TIME_MS : GROUP_VOTE_TIME_MS;
}

export function beginRound(io: IO, room: RoomState): void {
  const round = engine.startNextRound(room);

  if (round.isThriplash) {
    io.to(roomChannel(room.roomId)).emit('thriplash:started', {
      deadlineTimestamp: round.writingDeadline,
      pointMultiplier: THRIPLASH_POOL / ROUND_POINT_POOL,
      totalWritingMs: round.writingWindowMs,
    });
  } else {
    io.to(roomChannel(room.roomId)).emit('round:started', {
      roundNumber: round.roundNumber,
      phase: 'writing',
      deadlineTimestamp: round.writingDeadline,
      totalWritingMs: round.writingWindowMs,
    });
  }

  for (const playerId of round.participantIds) {
    const assignments = round.slots
      .filter((s) => s.writerIds.includes(playerId))
      .map((s) => ({ slotId: s.slotId, promptText: s.promptText }));
    io.to(playerChannel(playerId)).emit('round:yourAssignment', { assignments });
  }
  emitWritingProgress(io, room);

  const timer = setTimeout(
    () => forceCloseWriting(io, room),
    Math.max(0, round.writingDeadline - Date.now()),
  );
  room.timers.add(timer);
}

export function onAnswerSubmitted(io: IO, room: RoomState): void {
  emitWritingProgress(io, room);
  if (engine.allAnswersSubmitted(room)) forceCloseWriting(io, room);
}

function forceCloseWriting(io: IO, room: RoomState): void {
  if (!room.currentRound || room.currentRound.writingClosed) return;
  engine.closeWriting(room);
  io.to(roomChannel(room.roomId)).emit('round:writingClosed');
}

function revealAndOpenVoting(io: IO, room: RoomState): RuntimeSlot | null {
  const voteMs = voteTimeForRound(room);
  const slot = engine.revealNextSlot(room, voteMs);
  if (!slot) return null;

  const ordered = engine.orderedAnswers(slot).map((a) => ({ answerId: a.answerId, text: a.text }));
  io.to(roomChannel(room.roomId)).emit('reveal:slot', {
    slotId: slot.slotId,
    promptText: slot.promptText,
    answers: ordered,
    votingDeadline: slot.votingDeadline!,
  });

  for (const voterId of room.currentRound!.participantIds) {
    const choices = engine.getVoterChoices(slot, voterId);
    if (choices) {
      io.to(playerChannel(voterId)).emit('reveal:votingOpen', {
        slotId: slot.slotId,
        choices: choices.map((a) => ({ answerId: a.answerId, text: a.text })),
        deadlineTimestamp: slot.votingDeadline!,
      });
    }
  }
  emitVoteProgress(io, room, slot);

  const timer = setTimeout(() => forceCloseVoting(io, room, slot), voteMs);
  room.timers.add(timer);
  return slot;
}

function emitVoteProgress(io: IO, room: RoomState, slot: RuntimeSlot): void {
  io.to(hostChannel(room.roomId)).emit('vote:progress', {
    slotId: slot.slotId,
    ...engine.computeVoteProgress(room, slot),
  });
}

export function onVoteSubmitted(io: IO, room: RoomState, slot: RuntimeSlot): void {
  emitVoteProgress(io, room, slot);
  const { votesCast, totalEligible } = engine.computeVoteProgress(room, slot);
  if (votesCast >= totalEligible) forceCloseVoting(io, room, slot);
}

function forceCloseVoting(io: IO, room: RoomState, slot: RuntimeSlot): void {
  if (slot.votingClosed) return;
  const results = engine.closeVotingForSlot(room, slot);
  const withText = results.map((r) => ({
    ...r,
    text: slot.answers.find((a) => a.answerId === r.answerId)?.text ?? '',
  }));
  io.to(roomChannel(room.roomId)).emit('reveal:results', { slotId: slot.slotId, results: withText });
}

function finishGame(io: IO, room: RoomState): void {
  const finalScores = engine.buildScoreboard(room);
  const topScore = finalScores[0]?.totalScore ?? 0;
  const winnerIds = finalScores.filter((s) => s.totalScore === topScore).map((s) => s.playerId);
  room.phase = 'finished';
  io.to(roomChannel(room.roomId)).emit('game:finished', { finalScores, winnerIds });
}

/** Host-paced "advance" click: reveal the next slot, or move past a resolved round/scoreboard. */
export function handleAdvanceReveal(io: IO, room: RoomState): void {
  if (room.phase === 'reveal') {
    if (engine.hasOpenVoting(room)) return; // wait for the in-flight slot to resolve first
    if (engine.hasMoreSlotsToReveal(room)) {
      revealAndOpenVoting(io, room);
      return;
    }
    if (engine.isRoundFullyResolved(room)) {
      engine.finishRound(room);
      io.to(roomChannel(room.roomId)).emit('scoreboard:update', { scores: engine.buildScoreboard(room) });
    }
    // else: still waiting on an in-flight voting timer for the last slot; no-op.
    return;
  }
  if (room.phase === 'scoreboard') {
    if (engine.isGameOver(room)) finishGame(io, room);
    else beginRound(io, room);
  }
}
