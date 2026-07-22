import type { RoomRepository } from './RoomRepository';
import type { RoomState } from './RoomState';

/** v1 store. Structured behind the `RoomRepository` interface so a DB-backed
 * implementation could be swapped in later without touching call sites. */
export class InMemoryRoomRepository implements RoomRepository {
  private byId = new Map<string, RoomState>();
  private byCode = new Map<string, string>();

  create(room: RoomState): void {
    this.byId.set(room.roomId, room);
    this.byCode.set(room.roomCode, room.roomId);
  }

  getByCode(code: string): RoomState | undefined {
    const id = this.byCode.get(code.toUpperCase());
    return id ? this.byId.get(id) : undefined;
  }

  getById(id: string): RoomState | undefined {
    return this.byId.get(id);
  }

  delete(id: string): void {
    const room = this.byId.get(id);
    if (room) {
      for (const timer of room.timers) clearTimeout(timer);
      this.byCode.delete(room.roomCode);
    }
    this.byId.delete(id);
  }

  all(): RoomState[] {
    return [...this.byId.values()];
  }

  existingCodes(): Set<string> {
    return new Set(this.byCode.keys());
  }
}
