import { useEffect, useState } from 'react';
import { GROUP_VOTE_TIME_MS, PAIR_VOTE_TIME_MS } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState } from '../../state/GameContext';
import { TimerBar } from '../../shared-ui/TimerBar';

export function VotingScreen() {
  const state = useGameState();
  const voting = state.myVotingChoices;
  const [votedFor, setVotedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVotedFor(null);
    setError(null);
  }, [voting?.slotId]);

  if (!voting) {
    return (
      <main>
        <h1>Watch the big screen</h1>
        <p className="muted">Answers are being revealed — check back for your next vote.</p>
      </main>
    );
  }

  function vote(answerId: string) {
    if (!voting) return;
    socket.emit('player:submitVote', { slotId: voting.slotId, answerId }, (ack: { ok: boolean; error?: { message: string } }) => {
      if (ack.ok) {
        setVotedFor(answerId);
        setError(null);
      } else {
        setError(ack.error?.message ?? 'Could not submit vote');
      }
    });
  }

  const voteMs = state.gameMeta?.mode === 'pairing' && !state.isThriplash ? PAIR_VOTE_TIME_MS : GROUP_VOTE_TIME_MS;

  return (
    <main>
      <h1>Vote for the funniest</h1>
      <div className="card">
        <TimerBar deadlineTimestamp={voting.deadlineTimestamp} totalMs={voteMs} />
        <div className="list" style={{ marginTop: '1rem' }}>
          {voting.choices.map((c, i) => (
            <button
              key={c.answerId}
              className={`answer-choice ${votedFor === c.answerId ? 'selected' : ''}`}
              onClick={() => vote(c.answerId)}
              disabled={votedFor !== null}
            >
              {String.fromCharCode(65 + i)}. {c.text}
            </button>
          ))}
        </div>
        {votedFor && <p className="muted" style={{ textAlign: 'center' }}>Vote locked in!</p>}
        {error && <p className="warning" style={{ textAlign: 'center' }}>{error}</p>}
      </div>
    </main>
  );
}
