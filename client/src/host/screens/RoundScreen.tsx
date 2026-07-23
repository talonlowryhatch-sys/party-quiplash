import { GROUP_VOTE_TIME_MS, PAIR_VOTE_TIME_MS } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState } from '../../state/GameContext';
import { TimerBar } from '../../shared-ui/TimerBar';

export function RoundScreen() {
  const state = useGameState();
  const round = state.round;
  if (!round) return null;

  const roundLabel = state.isThriplash ? 'Thriplash!' : `Round ${'roundNumber' in round ? round.roundNumber : ''}`;

  if (state.phase === 'writing') {
    const progress = state.writingProgress;
    return (
      <main className="host-main">
        <h1>{roundLabel}</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">Players are writing their answers…</p>
          <TimerBar deadlineTimestamp={round.deadlineTimestamp} totalMs={round.totalWritingMs} />
          {progress && (
            <p className="muted" style={{ marginTop: '1rem' }}>
              {progress.submittedCount} / {progress.totalWriters} submitted
            </p>
          )}
        </div>
      </main>
    );
  }

  // phase === 'reveal'
  const slot = state.revealedSlot;
  const results = state.lastResults;
  // Thriplash and regular group-mode rounds both use group-type slots and the
  // longer vote window; only a pairing-mode round's binary slots use the shorter one.
  const voteMs = state.gameMeta?.mode === 'pairing' && !state.isThriplash ? PAIR_VOTE_TIME_MS : GROUP_VOTE_TIME_MS;

  return (
    <main className="host-main">
      <h1>{roundLabel}</h1>
      {!slot && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">Writing's done — reveal the first prompt when you're ready.</p>
          <button onClick={() => socket.emit('host:advanceReveal')}>Reveal</button>
        </div>
      )}

      {slot && (
        <div className="card">
          <p className="prompt-text">{slot.promptText}</p>
          <div className="list" style={{ marginTop: '1.5rem' }}>
            {slot.answers.map((a, i) => {
              const result = results?.results.find((r) => r.answerId === a.answerId);
              return (
                <div key={a.answerId} className="list-item" style={{ fontSize: '1.2rem' }}>
                  <span>
                    {String.fromCharCode(65 + i)}. {a.text}
                  </span>
                  {result && (
                    <span className="pill">
                      {result.votesReceived} vote{result.votesReceived === 1 ? '' : 's'} · +{result.pointsAwarded}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!results && (
            <>
              <TimerBar deadlineTimestamp={slot.votingDeadline} totalMs={voteMs} />
              {state.voteProgress && (
                <p className="muted" style={{ textAlign: 'center', marginTop: '0.75rem' }}>
                  {state.voteProgress.votesCast} / {state.voteProgress.totalEligible} votes in
                </p>
              )}
            </>
          )}
          {results && (
            <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
              <button onClick={() => socket.emit('host:advanceReveal')}>Next</button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
