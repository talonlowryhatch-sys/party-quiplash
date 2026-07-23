import { useState } from 'react';
import type { StartGameAck } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState, usePatchGameState } from '../../state/GameContext';

export function LobbyScreen() {
  const state = useGameState();
  const patch = usePatchGameState();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const canStart = state.roster.length >= 3;

  function startGame() {
    setStarting(true);
    setError(null);
    socket.emit('host:startGame', (ack: { ok: true; data: StartGameAck } | { ok: false; error: { message: string } }) => {
      setStarting(false);
      if (!ack.ok) setError(ack.error.message);
    });
  }

  return (
    <main className="host-main">
      <h1>Join at your table</h1>
      <div className="room-code">{state.roomCode}</div>

      <div className="card">
        <h2>Players ({state.roster.length})</h2>
        <div className="list">
          {state.roster.map((p) => (
            <div key={p.playerId} className="list-item">
              <span>{p.nickname}</span>
              <span className={`pill ${p.connected ? 'connected' : 'disconnected'}`}>
                {p.connected ? 'connected' : 'offline'}
              </span>
            </div>
          ))}
          {state.roster.length === 0 && <p className="muted">Waiting for players to join…</p>}
        </div>
      </div>

      <div className="card" style={{ textAlign: 'center' }}>
        {state.promptValidation?.warnings[0] && (
          <p className={state.promptValidation.valid ? 'muted' : 'warning'}>{state.promptValidation.warnings[0]}</p>
        )}
        {error && <p className="warning">{error}</p>}
        <button onClick={startGame} disabled={!canStart || starting}>
          {canStart ? 'Start Game' : 'Need at least 3 players'}
        </button>
      </div>
    </main>
  );
}
