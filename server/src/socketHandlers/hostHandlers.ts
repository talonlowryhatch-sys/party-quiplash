import type { Socket } from 'socket.io';
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from '@quiplash/shared';
import type { RoomRepository } from '../rooms/RoomRepository';
import { touch } from '../rooms/RoomState';
import * as lifecycle from '../rooms/roomLifecycle';
import { lockGameMode } from '../rooms/roundEngine';
import { buildHostSnapshot } from '../rooms/stateSnapshot';
import { ROUND_POINT_POOL, THRIPLASH_POOL } from '../config';
import { findRoomForHostToken } from './reconnect';
import {
  beginRound,
  broadcastRoster,
  emitPromptValidation,
  handleAdvanceReveal,
  hostChannel,
  roomChannel,
  type IO,
} from './gameOrchestrator';

type S = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

function getHostRoom(socket: S, repo: RoomRepository) {
  if (socket.data.role !== 'host' || !socket.data.roomId) return undefined;
  return repo.getById(socket.data.roomId);
}

function attachAsHost(socket: S, roomId: string): void {
  socket.data.role = 'host';
  socket.data.roomId = roomId;
  socket.join(hostChannel(roomId));
  socket.join(roomChannel(roomId));
}

export function registerHostHandlers(io: IO, socket: S, repo: RoomRepository): void {
  socket.on('host:createRoom', (callback) => {
    const room = lifecycle.createRoom(repo);
    room.hostSocketId = socket.id;
    attachAsHost(socket, room.roomId);
    callback({ ok: true, data: { roomCode: room.roomCode, roomId: room.roomId, hostRejoinToken: room.hostRejoinToken } });
  });

  socket.on('host:configurePrompts', (payload) => {
    const room = getHostRoom(socket, repo);
    if (!room) return;
    room.selectedDefaultPromptIds = new Set(payload.selectedDefaultIds);
    for (const cp of payload.customPrompts) {
      if (!cp.id) lifecycle.addCustomPrompt(room, cp.text);
    }
    touch(room);
    emitPromptValidation(io, room);
  });

  socket.on('host:addCustomPrompt', (payload, callback) => {
    const room = getHostRoom(socket, repo);
    if (!room) return callback({ ok: false, error: { code: 'FORBIDDEN', message: 'No active room' } });
    const prompt = lifecycle.addCustomPrompt(room, payload.text);
    emitPromptValidation(io, room);
    callback({ ok: true, data: { promptId: prompt.id } });
  });

  socket.on('host:editCustomPrompt', (payload) => {
    const room = getHostRoom(socket, repo);
    if (!room || room.phase !== 'setup') return;
    lifecycle.editCustomPrompt(room, payload.promptId, payload.text);
    emitPromptValidation(io, room);
  });

  socket.on('host:deleteCustomPrompt', (payload) => {
    const room = getHostRoom(socket, repo);
    if (!room || room.phase !== 'setup') return;
    lifecycle.deleteCustomPrompt(room, payload.promptId);
    emitPromptValidation(io, room);
  });

  socket.on('host:openRoomToPlayers', () => {
    const room = getHostRoom(socket, repo);
    if (!room || room.phase !== 'setup') return;
    room.phase = 'lobby';
    touch(room);
    broadcastRoster(io, room);
  });

  socket.on('host:startGame', (callback) => {
    const room = getHostRoom(socket, repo);
    if (!room) return callback({ ok: false, error: { code: 'FORBIDDEN', message: 'No active room' } });
    if (room.phase !== 'lobby') {
      return callback({ ok: false, error: { code: 'ALREADY_STARTED', message: 'The game has already started' } });
    }
    const result = lifecycle.validateCanStartGame(room);
    if (!result.ok) return callback({ ok: false, error: { code: result.code, message: result.message } });

    lockGameMode(room, result.mode);
    io.to(roomChannel(room.roomId)).emit('game:started', {
      totalRounds: result.totalRounds,
      mode: result.mode,
      thriplashPoolMultiplier: THRIPLASH_POOL / ROUND_POINT_POOL,
    });
    beginRound(io, room);
    callback({ ok: true, data: { mode: result.mode, totalRounds: result.totalRounds } });
  });

  socket.on('host:advanceReveal', () => {
    const room = getHostRoom(socket, repo);
    if (!room) return;
    handleAdvanceReveal(io, room);
  });

  socket.on('host:rejoin', (payload, callback) => {
    const room = findRoomForHostToken(repo, payload.roomCode, payload.hostRejoinToken);
    if (!room) {
      return callback({ ok: false, error: { code: 'INVALID_TOKEN', message: 'Could not reconnect to that room' } });
    }
    room.hostSocketId = socket.id;
    room.hostConnected = true;
    room.hostDisconnectedAt = null;
    attachAsHost(socket, room.roomId);
    callback({ ok: true, data: buildHostSnapshot(room) as any });
  });

  socket.on('disconnect', () => {
    if (socket.data.role !== 'host' || !socket.data.roomId) return;
    const room = repo.getById(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id) return;
    room.hostConnected = false;
    room.hostDisconnectedAt = Date.now();
  });
}
