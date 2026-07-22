import { useGameState } from '../../state/GameContext';

export function PlayerScoreboardScreen() {
  const state = useGameState();
  const scores = state.scoreboard ?? [];
  const myRank = scores.findIndex((s) => s.playerId === state.playerId) + 1;

  return (
    <main>
      <h1>Scoreboard</h1>
      {myRank > 0 && <p className="muted">You're #{myRank}</p>}
      <div className="card">
        {scores.map((s, i) => (
          <div key={s.playerId} className="scoreboard-row" style={{ fontWeight: s.playerId === state.playerId ? 700 : 400 }}>
            <span className="rank">#{i + 1}</span>
            <span style={{ flex: 1 }}>{s.nickname}</span>
            <span>{s.totalScore}</span>
          </div>
        ))}
      </div>
      <p className="muted">Look at the big screen for the next round…</p>
    </main>
  );
}
