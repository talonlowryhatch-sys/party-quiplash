import { useGameState } from '../../state/GameContext';

export function LobbyWaitingScreen() {
  const state = useGameState();
  return (
    <main>
      <h1>You're in, {state.nickname}!</h1>
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="muted">Waiting for the host to start the game…</p>
        <p className="muted">{state.roster.length} player(s) in the room</p>
      </div>
    </main>
  );
}
