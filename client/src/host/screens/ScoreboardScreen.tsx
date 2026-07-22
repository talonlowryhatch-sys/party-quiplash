import { socket } from '../../socket';
import { useGameState } from '../../state/GameContext';

export function ScoreboardScreen() {
  const state = useGameState();
  const scores = state.scoreboard ?? [];

  return (
    <main className="host-main">
      <h1>Scoreboard</h1>
      <div className="card">
        {scores.map((s, i) => (
          <div key={s.playerId} className="scoreboard-row">
            <span className="rank">#{i + 1}</span>
            <span style={{ flex: 1 }}>{s.nickname}</span>
            {s.roundDelta > 0 && <span className="pill connected">+{s.roundDelta}</span>}
            <span style={{ fontWeight: 700, marginLeft: '0.75rem' }}>{s.totalScore}</span>
          </div>
        ))}
      </div>
      <button onClick={() => socket.emit('host:advanceReveal')}>Continue</button>
    </main>
  );
}
