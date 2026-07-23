import { useEffect, useState } from 'react';
import { MAX_ANSWER_LEN } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState } from '../../state/GameContext';
import { TimerBar } from '../../shared-ui/TimerBar';

export function WritingScreen() {
  const state = useGameState();
  const assignments = state.myAssignments;
  const [index, setIndex] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  // A new round replaces `state.round` wholesale, so resetting on that reference
  // (rather than on the assignments array) covers both a fresh assignment list
  // and the brief instant before it arrives.
  useEffect(() => {
    setIndex(0);
    setText('');
    setError(null);
  }, [state.round]);

  const deadlineTimestamp = state.round?.deadlineTimestamp ?? null;
  const totalWritingMs = state.round?.totalWritingMs ?? 0;

  if (assignments.length === 0) {
    return (
      <main>
        <h1>Sitting out this round</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">You'll vote on everyone else's answers this round instead — hang tight!</p>
          <TimerBar deadlineTimestamp={deadlineTimestamp} totalMs={totalWritingMs} />
        </div>
      </main>
    );
  }

  if (index >= assignments.length) {
    return (
      <main>
        <h1>All done!</h1>
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">Answers locked in — waiting for everyone else…</p>
          <TimerBar deadlineTimestamp={deadlineTimestamp} totalMs={totalWritingMs} />
        </div>
      </main>
    );
  }

  const current = assignments[index];

  function submit() {
    const trimmed = text.trim();
    if (!trimmed) return;
    socket.emit(
      'player:submitAnswer',
      { slotId: current.slotId, text: trimmed },
      (ack: { ok: boolean; error?: { message: string } }) => {
        if (ack.ok) {
          setText('');
          setError(null);
          setIndex((i) => i + 1);
        } else {
          setError(ack.error?.message ?? 'Could not submit');
        }
      },
    );
  }

  return (
    <main>
      <h1>Your prompt{assignments.length > 1 ? ` (${index + 1} of ${assignments.length})` : ''}</h1>
      <div className="card">
        <p className="prompt-text">{current.promptText}</p>
        <TimerBar deadlineTimestamp={deadlineTimestamp} totalMs={totalWritingMs} />
        <textarea
          rows={3}
          maxLength={MAX_ANSWER_LEN}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your funniest answer…"
          style={{ marginTop: '1rem' }}
        />
        <button onClick={submit} disabled={!text.trim()} style={{ marginTop: '0.75rem', width: '100%' }}>
          {index === assignments.length - 1 ? 'Submit' : 'Submit & Next'}
        </button>
        {error && <p className="warning">{error}</p>}
      </div>
    </main>
  );
}
