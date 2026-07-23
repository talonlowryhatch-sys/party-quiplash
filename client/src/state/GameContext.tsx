import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react';
import type {
  AssignmentSummary,
  ErrorPayload,
  GameFinishedPayload,
  GameStartedPayload,
  PromptsValidationPayload,
  RevealResultsPayload,
  RevealSlotPayload,
  RevealVotingOpenPayload,
  RoomRosterPayload,
  RoundStartedPayload,
  RoundWritingProgressPayload,
  ScoreboardUpdatePayload,
  ThriplashStartedPayload,
  VoteProgressPayload,
} from '@quiplash/shared';
import { socket } from '../socket';

export interface GameState {
  roomCode: string | null;
  roomId: string | null;
  hostRejoinToken: string | null;
  playerId: string | null;
  playerRejoinToken: string | null;
  nickname: string | null;
  phase:
    | 'disconnected'
    | 'setup'
    | 'lobby'
    | 'writing'
    | 'reveal'
    | 'scoreboard'
    | 'finished';
  roster: RoomRosterPayload['players'];
  promptValidation: PromptsValidationPayload | null;
  gameMeta: GameStartedPayload | null;
  round: RoundStartedPayload | ThriplashStartedPayload | null;
  isThriplash: boolean;
  myAssignments: AssignmentSummary[];
  writingProgress: RoundWritingProgressPayload | null;
  revealedSlot: RevealSlotPayload | null;
  myVotingChoices: RevealVotingOpenPayload | null;
  voteProgress: VoteProgressPayload | null;
  lastResults: RevealResultsPayload | null;
  scoreboard: ScoreboardUpdatePayload['scores'] | null;
  finalResult: GameFinishedPayload | null;
  lastError: ErrorPayload | null;
}

const initialState: GameState = {
  roomCode: null,
  roomId: null,
  hostRejoinToken: null,
  playerId: null,
  playerRejoinToken: null,
  nickname: null,
  phase: 'disconnected',
  roster: [],
  promptValidation: null,
  gameMeta: null,
  round: null,
  isThriplash: false,
  myAssignments: [],
  writingProgress: null,
  revealedSlot: null,
  myVotingChoices: null,
  voteProgress: null,
  lastResults: null,
  scoreboard: null,
  finalResult: null,
  lastError: null,
};

type Action = { type: 'patch'; patch: Partial<GameState> };

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'patch':
      return { ...state, ...action.patch };
    default:
      return state;
  }
}

const GameStateContext = createContext<GameState>(initialState);
const GameDispatchContext = createContext<(patch: Partial<GameState>) => void>(() => {});

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const patch = (p: Partial<GameState>) => dispatch({ type: 'patch', patch: p });

  useEffect(() => {
    socket.on('room:roster', (players) => patch({ roster: players.players }));
    socket.on('prompts:validation', (payload) => patch({ promptValidation: payload }));
    socket.on('game:started', (payload) => patch({ gameMeta: payload }));
    socket.on('round:started', (payload) =>
      patch({
        phase: 'writing',
        round: payload,
        isThriplash: false,
        myAssignments: [],
        revealedSlot: null,
        myVotingChoices: null,
        lastResults: null,
        scoreboard: null,
      }),
    );
    socket.on('round:yourAssignment', (payload) => patch({ myAssignments: payload.assignments }));
    socket.on('round:writingProgress', (payload) => patch({ writingProgress: payload }));
    socket.on('round:writingClosed', () => patch({ phase: 'reveal' }));
    socket.on('reveal:slot', (payload) =>
      patch({ phase: 'reveal', revealedSlot: payload, myVotingChoices: null, lastResults: null }),
    );
    socket.on('reveal:votingOpen', (payload) => patch({ myVotingChoices: payload }));
    socket.on('vote:progress', (payload) => patch({ voteProgress: payload }));
    socket.on('reveal:results', (payload) => patch({ lastResults: payload, myVotingChoices: null }));
    socket.on('scoreboard:update', (payload) => patch({ phase: 'scoreboard', scoreboard: payload.scores }));
    socket.on('thriplash:started', (payload) =>
      patch({
        phase: 'writing',
        round: payload,
        isThriplash: true,
        myAssignments: [],
        revealedSlot: null,
        myVotingChoices: null,
        lastResults: null,
        scoreboard: null,
      }),
    );
    socket.on('game:finished', (payload) => patch({ phase: 'finished', finalResult: payload }));
    socket.on('room:closed', () =>
      patch({
        phase: 'disconnected',
        roomCode: null,
        lastError: { code: 'ROOM_NOT_FOUND', message: 'The room was closed' },
      }),
    );
    socket.on('error', (payload) => patch({ lastError: payload }));

    return () => {
      socket.off('room:roster');
      socket.off('prompts:validation');
      socket.off('game:started');
      socket.off('round:started');
      socket.off('round:yourAssignment');
      socket.off('round:writingProgress');
      socket.off('round:writingClosed');
      socket.off('reveal:slot');
      socket.off('reveal:votingOpen');
      socket.off('vote:progress');
      socket.off('reveal:results');
      socket.off('scoreboard:update');
      socket.off('thriplash:started');
      socket.off('game:finished');
      socket.off('room:closed');
      socket.off('error');
    };
  }, []);

  return (
    <GameStateContext.Provider value={state}>
      <GameDispatchContext.Provider value={patch}>{children}</GameDispatchContext.Provider>
    </GameStateContext.Provider>
  );
}

export function useGameState(): GameState {
  return useContext(GameStateContext);
}

export function usePatchGameState(): (patch: Partial<GameState>) => void {
  return useContext(GameDispatchContext);
}
