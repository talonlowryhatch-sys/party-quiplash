import { useState } from 'react';
import type { CreateRoomAck } from '@quiplash/shared';
import { socket } from '../../socket';
import { usePatchGameState } from '../../state/GameContext';
import { saveHostSession } from '../../state/persistence';

export function CreateRoomScreen() {
  const patch = usePatchGameState();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function createRoom() {
    setCreating(true);
    setError(null);
    socket.emit('host:createRoom', (ack: { ok: true; data: CreateRoomAck } | { ok: false; error: { message: string } }) => {
      setCreating(false);
      if (!ack.ok) {
        setError(ack.error.message);
        return;
      }
      saveHostSession({ roomCode: ack.data.roomCode, hostRejoinToken: ack.data.hostRejoinToken });
      patch({
        roomCode: ack.data.roomCode,
        roomId: ack.data.roomId,
        hostRejoinToken: ack.data.hostRejoinToken,
        phase: 'setup',
      });
    });
  }

  return (
    <main className="host-main">
      <h1>Party Quiplash</h1>
      <div className="card" style={{ textAlign: 'center' }}>
        <p>Cast this screen on your TV or shared display, then create a room.</p>
        <button onClick={createRoom} disabled={creating}>
          {creating ? 'Creating…' : 'Create Room'}
        </button>
        {error && <p className="warning">{error}</p>}
      </div>
    </main>
  );
}
