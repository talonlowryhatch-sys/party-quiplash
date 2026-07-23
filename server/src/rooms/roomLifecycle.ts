import type { ErrorCode, PromptTemplate } from '@quiplash/shared';
import { newId } from './ids';
import { createEmptyRoom, touch, type RoomState, activePlayerIds } from './RoomState';
import { generateUniqueRoomCode } from './roomCodeGenerator';
import { MAX_CUSTOM_PROMPT_LEN, MAX_NICKNAME_LEN, MAX_PLAYERS, MIN_PLAYERS } from '../config';
import { autoFillPrompts, computePromptValidation } from './promptPool';
import { gameModeForPlayerCount } from '../pairing/promptRequirements';
import type { RoomRepository } from './RoomRepository';

export function createRoom(repo: RoomRepository): RoomState {
  const roomId = newId();
  const roomCode = generateUniqueRoomCode(repo.existingCodes());
  const room = createEmptyRoom(roomId, roomCode, newId());
  repo.create(room);
  return room;
}

export function addCustomPrompt(room: RoomState, text: string): PromptTemplate {
  const prompt: PromptTemplate = { id: newId(), text: text.trim().slice(0, MAX_CUSTOM_PROMPT_LEN), source: 'custom' };
  room.customPrompts.push(prompt);
  touch(room);
  return prompt;
}

export function editCustomPrompt(room: RoomState, promptId: string, text: string): boolean {
  const prompt = room.customPrompts.find((p) => p.id === promptId);
  if (!prompt) return false;
  prompt.text = text.trim().slice(0, MAX_CUSTOM_PROMPT_LEN);
  touch(room);
  return true;
}

export function deleteCustomPrompt(room: RoomState, promptId: string): void {
  room.customPrompts = room.customPrompts.filter((p) => p.id !== promptId);
  touch(room);
}

export type JoinRoomResult =
  | { ok: true; playerId: string; rejoinToken: string }
  | { ok: false; code: ErrorCode; message: string };

/** Games in progress still accept joins — the joiner spectates the in-flight round,
 * then becomes a full writer/voter starting next round (see round-engine participant snapshot). */
export function joinRoom(room: RoomState, nickname: string): JoinRoomResult {
  if (room.phase === 'setup' || room.phase === 'finished') {
    return { ok: false, code: 'ALREADY_STARTED', message: 'This room is not accepting players right now' };
  }
  if (room.playerOrder.length >= MAX_PLAYERS) {
    return { ok: false, code: 'ROOM_FULL', message: `Room is full (max ${MAX_PLAYERS} players)` };
  }
  const trimmed = nickname.trim().slice(0, MAX_NICKNAME_LEN);
  if (!trimmed) return { ok: false, code: 'FORBIDDEN', message: 'Nickname cannot be empty' };
  const taken = [...room.players.values()].some((p) => p.nickname.toLowerCase() === trimmed.toLowerCase());
  if (taken) return { ok: false, code: 'NICKNAME_TAKEN', message: 'That nickname is already taken' };

  const playerId = newId();
  const rejoinToken = newId();
  room.players.set(playerId, {
    playerId,
    nickname: trimmed,
    socketId: null,
    connected: true,
    rejoinToken,
    score: 0,
    joinedAt: Date.now(),
  });
  room.playerOrder.push(playerId);
  touch(room);
  return { ok: true, playerId, rejoinToken };
}

export type StartGameResult =
  | { ok: true; mode: 'pairing' | 'group'; totalRounds: number }
  | { ok: false; code: ErrorCode; message: string };

export function validateCanStartGame(room: RoomState): StartGameResult {
  const n = activePlayerIds(room).length;
  if (n < MIN_PLAYERS) {
    return { ok: false, code: 'NOT_ENOUGH_PLAYERS', message: `Need at least ${MIN_PLAYERS} players to start` };
  }
  // Top up any shortfall with random unused defaults before validating, so hosts
  // who only added a few custom prompts aren't blocked from starting.
  autoFillPrompts(room, room.playerOrder.length);
  const validation = computePromptValidation(room);
  if (!validation.valid) {
    return { ok: false, code: 'NOT_ENOUGH_PROMPTS', message: validation.warnings[0] ?? 'Not enough prompts configured' };
  }
  return { ok: true, mode: gameModeForPlayerCount(n), totalRounds: 4 };
}
