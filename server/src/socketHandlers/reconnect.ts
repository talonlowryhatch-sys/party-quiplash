import type { RoomRepository } from '../rooms/RoomRepository';
import type { RoomState } from '../rooms/RoomState';

export function findRoomForHostToken(
  repo: RoomRepository,
  roomCode: string,
  hostRejoinToken: string,
): RoomState | null {
  const room = repo.getByCode(roomCode);
  if (!room || room.hostRejoinToken !== hostRejoinToken) return null;
  return room;
}

export function findRoomForPlayerToken(
  repo: RoomRepository,
  roomCode: string,
  playerRejoinToken: string,
): { room: RoomState; playerId: string } | null {
  const room = repo.getByCode(roomCode);
  if (!room) return null;
  for (const player of room.players.values()) {
    if (player.rejoinToken === playerRejoinToken) return { room, playerId: player.playerId };
  }
  return null;
}
