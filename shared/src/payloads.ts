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
}

export interface RoundYourAssignmentPayload {
  slotId: string;
  promptText: string;
  deadlineTimestamp: number;
  isBye: boolean;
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
