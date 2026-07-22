import { useGameState } from '../../state/GameContext';
import { clearHostSession } from '../../state/persistence';

export function WinnerScreen() {
  const state = useGameState();
  const result = state.finalResult;
  if (!result) return null;

  const winners = result.finalScores.filter((s) => result.winnerIds.includes(s.playerId));

  return (
    <main className="host-main">
      <div className="confetti">🎉 🎊 🎉 🎊 🎉</div>
      <h1 className="winner-banner">{winners.map((w) => w.nickname).join(' & ')} win{winners.length === 1 ? 's' : ''}!</h1>
      <div className="card">
        {result.finalScores.map((s, i) => (
          <div key={s.playerId} className="scoreboard-row">
            <span className="rank">#{i + 1}</span>
            <span style={{ flex: 1 }}>{s.nickname}</span>
            <span style={{ fontWeight: 700 }}>{s.totalScore}</span>
          </div>
        ))}
      </div>
      <button onClick={() => { clearHostSession(); window.location.reload(); }}>New Game</button>
    </main>
  );
}
