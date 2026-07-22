import { useGameState } from '../../state/GameContext';
import { clearPlayerSession } from '../../state/persistence';

export function PlayerWinnerScreen() {
  const state = useGameState();
  const result = state.finalResult;
  if (!result) return null;

  const won = result.winnerIds.includes(state.playerId ?? '');

  return (
    <main>
      <div className="confetti">{won ? '🏆' : '🎉'}</div>
      <h1 className="winner-banner" style={{ fontSize: '2rem' }}>
        {won ? 'You won!' : 'Game over!'}
      </h1>
      <div className="card">
        {result.finalScores.map((s, i) => (
          <div key={s.playerId} className="scoreboard-row" style={{ fontWeight: s.playerId === state.playerId ? 700 : 400 }}>
            <span className="rank">#{i + 1}</span>
            <span style={{ flex: 1 }}>{s.nickname}</span>
            <span>{s.totalScore}</span>
          </div>
        ))}
      </div>
      <button
        onClick={() => {
          clearPlayerSession();
          window.location.reload();
        }}
      >
        Done
      </button>
    </main>
  );
}
