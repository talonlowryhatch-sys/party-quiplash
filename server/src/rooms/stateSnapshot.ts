import type { RoomState } from './RoomState';
import { computeWritingProgress, getVoterChoices, orderedAnswers, buildScoreboard, computeVoteProgress } from './roundEngine';
import { computePromptValidation } from './promptPool';

/** Rebuilds enough state for a host's browser to resume after a refresh mid-game. */
export function buildHostSnapshot(room: RoomState) {
  const round = room.currentRound;
  return {
    phase: room.phase,
    roomCode: room.roomCode,
    mode: room.mode,
    roster: room.playerOrder.map((id) => {
      const p = room.players.get(id)!;
      return { playerId: id, nickname: p.nickname, connected: p.connected };
    }),
    promptValidation: room.phase === 'setup' || room.phase === 'lobby' ? computePromptValidation(room) : null,
    round: round
      ? {
          roundNumber: round.roundNumber,
          isThriplash: round.isThriplash,
          writingProgress: room.phase === 'writing' ? computeWritingProgress(room) : null,
          revealedSlots: round.slots
            .filter((s) => s.revealed)
            .map((s) => ({
              slotId: s.slotId,
              promptText: s.promptText,
              answers: orderedAnswers(s).map((a) => ({ answerId: a.answerId, text: a.text })),
              voteProgress: s.votingClosed ? null : computeVoteProgress(room, s),
              results: s.results,
            })),
        }
      : null,
    scoreboard: room.phase === 'scoreboard' || room.phase === 'finished' ? buildScoreboard(room) : null,
  };
}

/** Rebuilds enough state for a player's browser to resume after a refresh mid-game. */
export function buildPlayerSnapshot(room: RoomState, playerId: string) {
  const player = room.players.get(playerId);
  const round = room.currentRound;
  let assignment: { slotId: string; promptText: string; deadlineTimestamp: number; isBye: boolean } | null = null;
  let voting: { slotId: string; choices: Array<{ answerId: string; text: string }>; deadlineTimestamp: number } | null = null;

  if (round && room.phase === 'writing') {
    const slot = round.slots.find((s) => s.writerIds.includes(playerId));
    assignment = {
      slotId: slot?.slotId ?? '',
      promptText: slot?.promptText ?? '',
      deadlineTimestamp: round.writingDeadline,
      isBye: !slot,
    };
  }

  if (round && room.phase === 'reveal') {
    const openSlot = round.slots.find((s) => s.revealed && s.votingOpen && !s.votingClosed);
    if (openSlot) {
      const choices = getVoterChoices(openSlot, playerId);
      if (choices) {
        voting = {
          slotId: openSlot.slotId,
          choices: choices.map((a) => ({ answerId: a.answerId, text: a.text })),
          deadlineTimestamp: openSlot.votingDeadline!,
        };
      }
    }
  }

  return {
    phase: room.phase,
    roomCode: room.roomCode,
    playerId,
    nickname: player?.nickname ?? '',
    score: player?.score ?? 0,
    assignment,
    voting,
    scoreboard: room.phase === 'scoreboard' || room.phase === 'finished' ? buildScoreboard(room) : null,
  };
}
