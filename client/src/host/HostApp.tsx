import { useEffect, useState } from 'react';
import type { StateSnapshotAck } from '@quiplash/shared';
import { socket } from '../socket';
import { useGameState, usePatchGameState } from '../state/GameContext';
import { clearHostSession, loadHostSession } from '../state/persistence';
import { CreateRoomScreen } from './screens/CreateRoomScreen';
import { PromptSetupScreen } from './screens/PromptSetupScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { RoundScreen } from './screens/RoundScreen';
import { ScoreboardScreen } from './screens/ScoreboardScreen';
import { WinnerScreen } from './screens/WinnerScreen';

export function HostApp() {
  const state = useGameState();
  const patch = usePatchGameState();
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    socket.connect();
    const stored = loadHostSession();
    if (!stored) {
      setConnecting(false);
      return;
    }
    socket.emit(
      'host:rejoin',
      { roomCode: stored.roomCode, hostRejoinToken: stored.hostRejoinToken },
      (ack: { ok: true; data: StateSnapshotAck } | { ok: false; error: { message: string } }) => {
        if (ack.ok) {
          const snap = ack.data as any;
          patch({
            roomCode: stored.roomCode,
            hostRejoinToken: stored.hostRejoinToken,
            phase: snap.phase,
            roster: snap.roster ?? [],
            promptValidation: snap.promptValidation ?? null,
            scoreboard: snap.scoreboard ?? null,
          });
        } else {
          clearHostSession();
        }
        setConnecting(false);
      },
    );
    return () => {
      socket.disconnect();
    };
  }, []);

  if (connecting) {
    return (
      <main className="host-main">
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  if (!state.roomCode) return <CreateRoomScreen />;
  if (state.phase === 'setup') return <PromptSetupScreen />;
  if (state.phase === 'lobby') return <LobbyScreen />;
  if (state.phase === 'writing' || state.phase === 'reveal') return <RoundScreen />;
  if (state.phase === 'scoreboard') return <ScoreboardScreen />;
  if (state.phase === 'finished') return <WinnerScreen />;

  return (
    <main className="host-main">
      <p className="warning">{state.lastError?.message ?? 'Disconnected.'}</p>
    </main>
  );
}
