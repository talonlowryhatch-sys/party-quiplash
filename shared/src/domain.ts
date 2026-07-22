export type GameMode = 'pairing' | 'group';

export type RoundPhase =
  | 'setup'
  | 'lobby'
  | 'writing'
  | 'reveal'
  | 'voting'
  | 'scoreboard'
  | 'thriplash'
  | 'finished';

export interface PlayerSummary {
  playerId: string;
  nickname: string;
  connected: boolean;
  isBye?: boolean;
}

export interface PromptTemplate {
  id: string;
  text: string;
  source: 'default' | 'custom';
}

export interface AnswerSummary {
  answerId: string;
  text: string;
}

export interface RevealedAnswer extends AnswerSummary {
  authorId: string;
  votesReceived: number;
  eligibleVoters: number;
  pointsAwarded: number;
}

export interface ScoreEntry {
  playerId: string;
  nickname: string;
  roundDelta: number;
  totalScore: number;
}

export type ErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'NICKNAME_TAKEN'
  | 'ROOM_FULL'
  | 'ALREADY_STARTED'
  | 'NOT_ENOUGH_PROMPTS'
  | 'NOT_ENOUGH_PLAYERS'
  | 'LATE_SUBMISSION'
  | 'SELF_VOTE_BLOCKED'
  | 'NOT_ELIGIBLE_TO_VOTE'
  | 'INVALID_TOKEN'
  | 'FORBIDDEN';
