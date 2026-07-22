import { useState } from 'react';
import { MAX_NICKNAME_LEN, type JoinRoomAck } from '@quiplash/shared';
import { socket } from '../../socket';
import { usePatchGameState } from '../../state/GameContext';
import { savePlayerSession } from '../../state/persistence';

export function JoinRoomScreen() {
  const patch = usePatchGameState();
  const [roomCode, setRoomCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function join() {
    if (!roomCode.trim() || !nickname.trim()) return;
    setJoining(true);
    setError(null);
    socket.connect();
    socket.emit(
      'player:joinRoom',
      { roomCode: roomCode.trim().toUpperCase(), nickname: nickname.trim() },
      (ack: { ok: true; data: JoinRoomAck } | { ok: false; error: { message: string } }) => {
        setJoining(false);
        if (!ack.ok) {
          setError(ack.error.message);
          return;
        }
        savePlayerSession({
          roomCode: roomCode.trim().toUpperCase(),
          playerRejoinToken: ack.data.playerRejoinToken,
          nickname: nickname.trim(),
        });
        patch({
          roomCode: roomCode.trim().toUpperCase(),
          playerId: ack.data.playerId,
          playerRejoinToken: ack.data.playerRejoinToken,
          nickname: nickname.trim(),
          phase: ack.data.phase as any,
        });
      },
    );
  }

  return (
    <main>
      <h1>Join the Game</h1>
      <div className="card">
        <div className="list">
          <input
            placeholder="Room code"
            value={roomCode}
            maxLength={4}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            style={{ textAlign: 'center', fontSize: '1.5rem', letterSpacing: '0.3em' }}
          />
          <input
            placeholder="Your nickname"
            value={nickname}
            maxLength={MAX_NICKNAME_LEN}
            onChange={(e) => setNickname(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && join()}
          />
          <button onClick={join} disabled={joining || !roomCode.trim() || !nickname.trim()}>
            {joining ? 'Joining…' : 'Join'}
          </button>
          {error && <p className="warning">{error}</p>}
        </div>
      </div>
    </main>
  );
}
