import type { ErrorCode } from './domain';
import type {
  GameFinishedPayload,
  GameStartedPayload,
  HostAddCustomPromptPayload,
  HostConfigurePromptsPayload,
  HostDeleteCustomPromptPayload,
  HostEditCustomPromptPayload,
  HostRejoinPayload,
  PlayerJoinRoomPayload,
  PlayerRejoinPayload,
  PlayerSubmitAnswerPayload,
  PlayerSubmitVotePayload,
  PromptsValidationPayload,
  RevealResultsPayload,
  RevealSlotPayload,
  RevealVotingOpenPayload,
  RoomClosedPayload,
  RoomRosterPayload,
  RoundStartedPayload,
  RoundWritingProgressPayload,
  RoundYourAssignmentPayload,
  ScoreboardUpdatePayload,
  ThriplashStartedPayload,
  VoteProgressPayload,
  ErrorPayload,
} from './payloads';

/** Every ack either succeeds with `data` or fails with an `error` — never both. */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };

export interface CreateRoomAck {
  roomCode: string;
  roomId: string;
  hostRejoinToken: string;
}

export interface JoinRoomAck {
  playerId: string;
  playerRejoinToken: string;
  /** Lets a late joiner (room already mid-game) render a "spectating this round" state immediately. */
  phase: string;
}

export interface AddCustomPromptAck {
  promptId: string;
}

export interface StartGameAck {
  mode: 'pairing' | 'group';
  totalRounds: number;
}

export interface StateSnapshotAck {
  // Full current-phase snapshot returned to a rejoining host or player.
  // Shape mirrors whichever broadcast/individual events that role would have
  // already received, replayed as of the moment of rejoin.
  phase: string;
  roomCode: string;
  [key: string]: unknown;
}

export interface ClientToServerEvents {
  'host:createRoom': (callback: (ack: Ack<CreateRoomAck>) => void) => void;
  'host:configurePrompts': (payload: HostConfigurePromptsPayload) => void;
  'host:addCustomPrompt': (
    payload: HostAddCustomPromptPayload,
    callback: (ack: Ack<AddCustomPromptAck>) => void,
  ) => void;
  'host:editCustomPrompt': (payload: HostEditCustomPromptPayload) => void;
  'host:deleteCustomPrompt': (payload: HostDeleteCustomPromptPayload) => void;
  'host:openRoomToPlayers': () => void;
  'host:startGame': (callback: (ack: Ack<StartGameAck>) => void) => void;
  'host:advanceReveal': () => void;
  'host:rejoin': (payload: HostRejoinPayload, callback: (ack: Ack<StateSnapshotAck>) => void) => void;
  'player:joinRoom': (payload: PlayerJoinRoomPayload, callback: (ack: Ack<JoinRoomAck>) => void) => void;
  'player:rejoin': (payload: PlayerRejoinPayload, callback: (ack: Ack<StateSnapshotAck>) => void) => void;
  'player:submitAnswer': (payload: PlayerSubmitAnswerPayload, callback: (ack: Ack<{}>) => void) => void;
  'player:submitVote': (payload: PlayerSubmitVotePayload, callback: (ack: Ack<{}>) => void) => void;
}

export interface ServerToClientEvents {
  'room:roster': (payload: RoomRosterPayload) => void;
  'prompts:validation': (payload: PromptsValidationPayload) => void;
  'game:started': (payload: GameStartedPayload) => void;
  'round:started': (payload: RoundStartedPayload) => void;
  'round:yourAssignment': (payload: RoundYourAssignmentPayload) => void;
  'round:writingProgress': (payload: RoundWritingProgressPayload) => void;
  'round:writingClosed': () => void;
  'reveal:slot': (payload: RevealSlotPayload) => void;
  'reveal:votingOpen': (payload: RevealVotingOpenPayload) => void;
  'vote:progress': (payload: VoteProgressPayload) => void;
  'reveal:results': (payload: RevealResultsPayload) => void;
  'scoreboard:update': (payload: ScoreboardUpdatePayload) => void;
  'thriplash:started': (payload: ThriplashStartedPayload) => void;
  'game:finished': (payload: GameFinishedPayload) => void;
  'room:closed': (payload: RoomClosedPayload) => void;
  error: (payload: ErrorPayload) => void;
}

/** No inter-server events in v1 (single-process). */
export interface InterServerEvents {}

export interface SocketData {
  roomId?: string;
  playerId?: string;
  role?: 'host' | 'player';
}
