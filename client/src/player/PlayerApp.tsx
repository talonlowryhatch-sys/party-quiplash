import { useEffect, useState } from 'react';
import type { StateSnapshotAck } from '@quiplash/shared';
import { socket } from '../socket';
import { useGameState, usePatchGameState } from '../state/GameContext';
import { clearPlayerSession, loadPlayerSession } from '../state/persistence';
import { JoinRoomScreen } from './screens/JoinRoomScreen';
import { LobbyWaitingScreen } from './screens/LobbyWaitingScreen';
import { WritingScreen } from './screens/WritingScreen';
import { VotingScreen } from './screens/VotingScreen';
import { PlayerScoreboardScreen } from './screens/PlayerScoreboardScreen';
import { PlayerWinnerScreen } from './screens/PlayerWinnerScreen';

export function PlayerApp() {
  const state = useGameState();
  const patch = usePatchGameState();
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    const stored = loadPlayerSession();
    if (!stored) {
      setConnecting(false);
      return;
    }
    socket.connect();
    socket.emit(
      'player:rejoin',
      { roomCode: stored.roomCode, playerRejoinToken: stored.playerRejoinToken },
      (ack: { ok: true; data: StateSnapshotAck } | { ok: false; error: { message: string } }) => {
        if (ack.ok) {
          const snap = ack.data as any;
          patch({
            roomCode: stored.roomCode,
            playerRejoinToken: stored.playerRejoinToken,
            playerId: snap.playerId ?? null,
            nickname: snap.nickname ?? stored.nickname,
            phase: snap.phase,
            myAssignments: snap.assignments ?? [],
            round: snap.writingDeadline
              ? ({ roundNumber: 0, phase: 'writing', deadlineTimestamp: snap.writingDeadline, totalWritingMs: snap.writingTotalMs } as any)
              : null,
            myVotingChoices: snap.voting ?? null,
            scoreboard: snap.scoreboard ?? null,
          });
        } else {
          clearPlayerSession();
        }
        setConnecting(false);
      },
    );
  }, []);

  if (connecting) {
    return (
      <main>
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  if (!state.roomCode) return <JoinRoomScreen />;
  if (state.phase === 'lobby') return <LobbyWaitingScreen />;
  if (state.phase === 'writing') return <WritingScreen />;
  if (state.phase === 'reveal') return <VotingScreen />;
  if (state.phase === 'scoreboard') return <PlayerScoreboardScreen />;
  if (state.phase === 'finished') return <PlayerWinnerScreen />;

  return (
    <main>
      <p className="warning">{state.lastError?.message ?? 'Disconnected.'}</p>
    </main>
  );
}
