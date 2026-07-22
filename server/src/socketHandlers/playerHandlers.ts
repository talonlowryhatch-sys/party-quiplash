import type { Socket } from 'socket.io';
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from '@quiplash/shared';
import type { RoomRepository } from '../rooms/RoomRepository';
import { touch } from '../rooms/RoomState';
import * as lifecycle from '../rooms/roomLifecycle';
import * as engine from '../rooms/roundEngine';
import { buildPlayerSnapshot } from '../rooms/stateSnapshot';
import { findRoomForPlayerToken } from './reconnect';
import {
  broadcastRoster,
  emitPromptValidation,
  onAnswerSubmitted,
  onVoteSubmitted,
  playerChannel,
  roomChannel,
  type IO,
} from './gameOrchestrator';

type S = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

function getPlayerRoom(socket: S, repo: RoomRepository) {
  if (socket.data.role !== 'player' || !socket.data.roomId) return undefined;
  return repo.getById(socket.data.roomId);
}

function attachAsPlayer(socket: S, roomId: string, playerId: string): void {
  socket.data.role = 'player';
  socket.data.roomId = roomId;
  socket.data.playerId = playerId;
  socket.join(roomChannel(roomId));
  socket.join(playerChannel(playerId));
}

export function registerPlayerHandlers(io: IO, socket: S, repo: RoomRepository): void {
  socket.on('player:joinRoom', (payload, callback) => {
    const room = repo.getByCode(payload.roomCode);
    if (!room) {
      return callback({ ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'No room with that code' } });
    }
    const result = lifecycle.joinRoom(room, payload.nickname);
    if (!result.ok) return callback({ ok: false, error: { code: result.code, message: result.message } });

    const player = room.players.get(result.playerId)!;
    player.socketId = socket.id;
    attachAsPlayer(socket, room.roomId, result.playerId);
    broadcastRoster(io, room);
    emitPromptValidation(io, room); // roster size changed — host's prompt-count requirement may have too
    callback({ ok: true, data: { playerId: result.playerId, playerRejoinToken: result.rejoinToken, phase: room.phase } });
  });

  socket.on('player:rejoin', (payload, callback) => {
    const found = findRoomForPlayerToken(repo, payload.roomCode, payload.playerRejoinToken);
    if (!found) {
      return callback({ ok: false, error: { code: 'INVALID_TOKEN', message: 'Could not reconnect to that room' } });
    }
    const { room, playerId } = found;
    const player = room.players.get(playerId)!;
    player.socketId = socket.id;
    player.connected = true;
    attachAsPlayer(socket, room.roomId, playerId);
    broadcastRoster(io, room);
    callback({ ok: true, data: buildPlayerSnapshot(room, playerId) as any });
  });

  socket.on('player:submitAnswer', (payload, callback) => {
    const room = getPlayerRoom(socket, repo);
    const playerId = socket.data.playerId;
    if (!room || !playerId) return callback({ ok: false, error: { code: 'FORBIDDEN', message: 'Not in a room' } });
    const result = engine.submitAnswer(room, playerId, payload.slotId, payload.text);
    if (!result.ok) return callback({ ok: false, error: { code: result.code, message: result.message } });
    touch(room);
    onAnswerSubmitted(io, room);
    callback({ ok: true, data: {} });
  });

  socket.on('player:submitVote', (payload, callback) => {
    const room = getPlayerRoom(socket, repo);
    const playerId = socket.data.playerId;
    if (!room || !playerId) return callback({ ok: false, error: { code: 'FORBIDDEN', message: 'Not in a room' } });
    const result = engine.submitVote(room, playerId, payload.slotId, payload.answerId);
    if (!result.ok) return callback({ ok: false, error: { code: result.code, message: result.message } });
    touch(room);
    const slot = room.currentRound?.slots.find((s) => s.slotId === payload.slotId);
    if (slot) onVoteSubmitted(io, room, slot);
    callback({ ok: true, data: {} });
  });

  socket.on('disconnect', () => {
    if (socket.data.role !== 'player' || !socket.data.roomId || !socket.data.playerId) return;
    const room = repo.getById(socket.data.roomId);
    if (!room) return;
    const player = room.players.get(socket.data.playerId);
    if (!player || player.socketId !== socket.id) return;
    player.connected = false;
    broadcastRoster(io, room);
  });
}
