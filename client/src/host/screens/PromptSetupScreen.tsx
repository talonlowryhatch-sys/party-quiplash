import { useState } from 'react';
import { DEFAULT_PROMPTS, type AddCustomPromptAck } from '@quiplash/shared';
import { socket } from '../../socket';
import { useGameState, usePatchGameState } from '../../state/GameContext';

interface CustomPromptRow {
  id: string;
  text: string;
}

// Comfortably covers the worst case (N=8 pairing needs 13 prompts for 3 rounds + Thriplash)
// while still leaving out enough of the bank that "auto-pick" feels like a real selection.
const AUTO_PICK_COUNT = 20;

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function PromptSetupScreen() {
  const state = useGameState();
  const patch = usePatchGameState();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [customPrompts, setCustomPrompts] = useState<CustomPromptRow[]>([]);
  const [draft, setDraft] = useState('');

  function sendSelection(next: Set<string>) {
    socket.emit('host:configurePrompts', { selectedDefaultIds: [...next], customPrompts: [] });
  }

  function toggleDefault(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
    sendSelection(next);
  }

  function autoPickPrompts() {
    const picked = shuffle(DEFAULT_PROMPTS).slice(0, AUTO_PICK_COUNT);
    const next = new Set(picked.map((p) => p.id));
    setSelectedIds(next);
    sendSelection(next);
  }

  function addCustomPrompt() {
    const text = draft.trim();
    if (!text) return;
    socket.emit('host:addCustomPrompt', { text }, (ack: { ok: true; data: AddCustomPromptAck } | { ok: false; error: { message: string } }) => {
      if (ack.ok) {
        setCustomPrompts((rows) => [...rows, { id: ack.data.promptId, text }]);
        setDraft('');
      }
    });
  }

  function deleteCustomPrompt(id: string) {
    socket.emit('host:deleteCustomPrompt', { promptId: id });
    setCustomPrompts((rows) => rows.filter((r) => r.id !== id));
  }

  function editCustomPrompt(id: string, text: string) {
    socket.emit('host:editCustomPrompt', { promptId: id, text });
    setCustomPrompts((rows) => rows.map((r) => (r.id === id ? { ...r, text } : r)));
  }

  function openRoom() {
    socket.emit('host:openRoomToPlayers');
    patch({ phase: 'lobby' });
  }

  const validation = state.promptValidation;

  return (
    <main className="host-main">
      <h1>Set Up Prompts</h1>
      <div className="row" style={{ width: '100%', maxWidth: 900, alignItems: 'flex-start' }}>
        <div className="card" style={{ flex: 1, minWidth: 320 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Default prompts</h2>
            <button className="secondary" onClick={autoPickPrompts}>
              🎲 Auto-Pick for Me
            </button>
          </div>
          <div className="list" style={{ maxHeight: 360, overflowY: 'auto' }}>
            {DEFAULT_PROMPTS.map((p) => (
              <label key={p.id} className="list-item" style={{ cursor: 'pointer' }}>
                <span>{p.text}</span>
                <input type="checkbox" checked={selectedIds.has(p.id)} onChange={() => toggleDefault(p.id)} />
              </label>
            ))}
          </div>
        </div>

        <div className="card" style={{ flex: 1, minWidth: 320 }}>
          <h2>Custom prompts</h2>
          <div className="row">
            <input
              placeholder="Write your own prompt…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCustomPrompt()}
            />
            <button onClick={addCustomPrompt}>Add</button>
          </div>
          <div className="list" style={{ marginTop: '1rem' }}>
            {customPrompts.map((p) => (
              <div key={p.id} className="list-item">
                <input
                  value={p.text}
                  onChange={(e) => editCustomPrompt(p.id, e.target.value)}
                  style={{ background: 'transparent', border: 'none' }}
                />
                <button className="danger" onClick={() => deleteCustomPrompt(p.id)}>
                  Delete
                </button>
              </div>
            ))}
            {customPrompts.length === 0 && <p className="muted">No custom prompts yet.</p>}
          </div>
        </div>
      </div>

      <div className="card" style={{ textAlign: 'center' }}>
        {validation && (
          <p className={validation.valid ? 'muted' : 'warning'}>
            {validation.promptsAvailable} prompt(s) configured
            {validation.promptsNeeded > 0 ? ` — ${validation.promptsNeeded} needed once players join` : ''}
            {!validation.valid && validation.warnings[0] ? `. ${validation.warnings[0]}` : ''}
          </p>
        )}
        <button onClick={openRoom}>Open Room to Players</button>
      </div>
    </main>
  );
}
