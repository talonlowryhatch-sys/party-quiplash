import type {
  AnswerSummary,
  ErrorCode,
  GameMode,
  PlayerSummary,
  RevealedAnswer,
  ScoreEntry,
} from './domain';

// ---- Client -> Server payloads ----

export interface HostConfigurePromptsPayload {
  selectedDefaultIds: string[];
  customPrompts: Array<{ id?: string; text: string }>;
}

export interface HostAddCustomPromptPayload {
  text: string;
}

export interface HostEditCustomPromptPayload {
  promptId: string;
  text: string;
}

export interface HostDeleteCustomPromptPayload {
  promptId: string;
}

export interface HostRejoinPayload {
  roomCode: string;
  hostRejoinToken: string;
}

export interface PlayerJoinRoomPayload {
  roomCode: string;
  nickname: string;
}

export interface PlayerRejoinPayload {
  roomCode: string;
  playerRejoinToken: string;
}

export interface PlayerSubmitAnswerPayload {
  slotId: string;
  text: string;
}

export interface PlayerSubmitVotePayload {
  slotId: string;
  answerId: string;
}

// ---- Server -> Client payloads ----

export interface RoomRosterPayload {
  players: PlayerSummary[];
}

export interface PromptsValidationPayload {
  valid: boolean;
  promptsAvailable: number;
  promptsNeeded: number;
  warnings: string[];
}

export interface GameStartedPayload {
  totalRounds: number;
  mode: GameMode;
  thriplashPoolMultiplier: number;
}

export interface RoundStartedPayload {
  roundNumber: number;
  phase: 'writing';
  deadlineTimestamp: number;
  /** Full writing-window length (ms) for this round's TimerBar — longer when a
   * round has multiple prompts to write, so the countdown reflects the real workload. */
  totalWritingMs: number;
}

export interface AssignmentSummary {
  slotId: string;
  promptText: string;
}

export interface RoundYourAssignmentPayload {
  /** One entry per prompt this player must write this round. Empty = sitting out (bye). */
  assignments: AssignmentSummary[];
}

export interface RoundWritingProgressPayload {
  submittedCount: number;
  totalWriters: number;
}

export interface RevealSlotPayload {
  slotId: string;
  promptText: string;
  answers: AnswerSummary[];
  /** Timing only (no content), so the host's shared screen can render its own countdown. */
  votingDeadline: number;
}

export interface RevealVotingOpenPayload {
  slotId: string;
  choices: AnswerSummary[];
  deadlineTimestamp: number;
}

export interface VoteProgressPayload {
  slotId: string;
  votesCast: number;
  totalEligible: number;
}

export interface RevealResultsPayload {
  slotId: string;
  results: RevealedAnswer[];
}

export interface ScoreboardUpdatePayload {
  scores: ScoreEntry[];
}

export interface ThriplashStartedPayload {
  deadlineTimestamp: number;
  pointMultiplier: number;
  totalWritingMs: number;
}

export interface GameFinishedPayload {
  finalScores: ScoreEntry[];
  winnerIds: string[];
}

export interface RoomClosedPayload {
  reason: 'host_left' | 'idle_timeout';
}

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
}
