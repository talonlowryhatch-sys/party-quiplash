import type { RoomState } from './RoomState';

export interface RoomRepository {
  create(room: RoomState): void;
  getByCode(code: string): RoomState | undefined;
  getById(id: string): RoomState | undefined;
  delete(id: string): void;
  all(): RoomState[];
  existingCodes(): Set<string>;
}
