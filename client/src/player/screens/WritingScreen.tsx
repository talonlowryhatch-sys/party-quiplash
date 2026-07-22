import { useEffect, useState } from 'react';
import { MAX_ANSWER_LEN, WRITE_TIME_MS } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState } from '../../state/GameContext';
import { TimerBar } from '../../shared-ui/TimerBar';

export function WritingScreen() {
  const state = useGameState();
  const assignment = state.myAssignment;
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText('');
    setSubmitted(false);
    setError(null);
  }, [assignment?.slotId]);

  if (!assignment) {
    return (
      <main>
        <h1>Get ready…</h1>
        <p className="muted">Waiting for your prompt.</p>
      </main>
    );
  }

  if (assignment.isBye) {
    return (
      <main>
        <h1>Sitting out this round</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">You'll vote on everyone else's answers this round instead — hang tight!</p>
          <TimerBar deadlineTimestamp={assignment.deadlineTimestamp} totalMs={WRITE_TIME_MS} />
        </div>
      </main>
    );
  }

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || !assignment) return;
    socket.emit('player:submitAnswer', { slotId: assignment.slotId, text: trimmed }, (ack: { ok: boolean; error?: { message: string } }) => {
      if (ack.ok) setSubmitted(true);
      else setError(ack.error?.message ?? 'Could not submit');
    });
  }

  return (
    <main>
      <h1>Your prompt</h1>
      <div className="card">
        <p className="prompt-text">{assignment.promptText}</p>
        <TimerBar deadlineTimestamp={assignment.deadlineTimestamp} totalMs={WRITE_TIME_MS} />
        {submitted ? (
          <p className="muted" style={{ textAlign: 'center', marginTop: '1rem' }}>
            Answer locked in — waiting for everyone else…
          </p>
        ) : (
          <>
            <textarea
              rows={3}
              maxLength={MAX_ANSWER_LEN}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your funniest answer…"
              style={{ marginTop: '1rem' }}
            />
            <button onClick={submit} disabled={!text.trim()} style={{ marginTop: '0.75rem', width: '100%' }}>
              Submit
            </button>
            {error && <p className="warning">{error}</p>}
          </>
        )}
      </div>
    </main>
  );
}
