import type { GameMode, PromptTemplate } from '@quiplash/shared';
import type { PairingState } from '../pairing/pairing';

export type RoomPhase = 'setup' | 'lobby' | 'writing' | 'reveal' | 'scoreboard' | 'finished';

export interface PlayerState {
  playerId: string;
  nickname: string;
  socketId: string | null;
  connected: boolean;
  rejoinToken: string;
  score: number;
  joinedAt: number;
}

export interface RuntimeAnswer {
  answerId: string;
  authorId: string;
  text: string;
}

export interface SlotResult {
  answerId: string;
  authorId: string;
  votesReceived: number;
  eligibleVoters: number;
  pointsAwarded: number;
}

export interface RuntimeSlot {
  slotId: string;
  slotType: 'pair' | 'group';
  promptText: string;
  writerIds: string[];
  answers: RuntimeAnswer[];
  votes: Map<string, string>; // voterId -> answerId
  revealed: boolean;
  votingOpen: boolean;
  votingClosed: boolean;
  votingDeadline: number | null;
  /** A pair-slot with a ghosted partner (<2 submitted answers) — no voting, no points. */
  skipped: boolean;
  results: SlotResult[] | null;
  /** Anonymized display order, fixed once at reveal time and reused for every recipient. */
  revealOrder: string[] | null;
}

export interface RoundState {
  roundNumber: number; // 1..REGULAR_ROUNDS are regular, REGULAR_ROUNDS+1 is Thriplash
  isThriplash: boolean;
  slots: RuntimeSlot[];
  writingDeadline: number;
  /** Full writing-window length (ms) — longer when a round has multiple prompts per writer. */
  writingWindowMs: number;
  writingClosed: boolean;
  /** Index into `slots` of the next slot host:advanceReveal will reveal. */
  nextRevealIndex: number;
  /** Roster snapshot at round start — the fixed basis for eligible-voter math and
   * assignment targeting all round, so a mid-round late joiner can't retroactively
   * change the eligible-voter denominator for ballots already sent out. */
  participantIds: string[];
}

export interface RoomState {
  roomId: string;
  roomCode: string;
  phase: RoomPhase;
  hostSocketId: string | null;
  hostRejoinToken: string;
  hostConnected: boolean;
  hostDisconnectedAt: number | null;
  players: Map<string, PlayerState>;
  /** Stable join order — the basis for bye rotation and pairing history. */
  playerOrder: string[];
  selectedDefaultPromptIds: Set<string>;
  customPrompts: PromptTemplate[];
  /** Prompt ids already drawn this game, so rounds never repeat a prompt. */
  usedPromptIds: Set<string>;
  mode: GameMode | null;
  pairingState: PairingState | null;
  currentRound: RoundState | null;
  completedRoundNumbers: number[];
  /** Active timers for this room, tracked so they can be cleared on room deletion. */
  timers: Set<NodeJS.Timeout>;
  lastActivityAt: number;
  createdAt: number;
}

export function createEmptyRoom(roomId: string, roomCode: string, hostRejoinToken: string): RoomState {
  const now = Date.now();
  return {
    roomId,
    roomCode,
    phase: 'setup',
    hostSocketId: null,
    hostRejoinToken,
    hostConnected: true,
    hostDisconnectedAt: null,
    players: new Map(),
    playerOrder: [],
    selectedDefaultPromptIds: new Set(),
    customPrompts: [],
    usedPromptIds: new Set(),
    mode: null,
    pairingState: null,
    currentRound: null,
    completedRoundNumbers: [],
    timers: new Set(),
    lastActivityAt: now,
    createdAt: now,
  };
}

export function activePlayerIds(room: RoomState): string[] {
  return room.playerOrder.filter((id) => room.players.get(id)?.connected);
}

export function touch(room: RoomState): void {
  room.lastActivityAt = Date.now();
}
