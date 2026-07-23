import { describe, expect, it } from 'vitest';
import { DEFAULT_PROMPTS } from '@quiplash/shared';
import { createEmptyRoom, type RoomState } from '../rooms/RoomState';
import { autoFillPrompts, computePromptValidation, getConfiguredPrompts } from '../rooms/promptPool';
import { minPromptsNeeded } from '../pairing/promptRequirements';

function makeRoomWithPlayers(playerCount: number): RoomState {
  const room = createEmptyRoom('room-1', 'ABCD', 'host-token');
  room.phase = 'lobby';
  for (let i = 1; i <= playerCount; i++) {
    const id = `p${i}`;
    room.players.set(id, {
      playerId: id,
      nickname: `Player${i}`,
      socketId: null,
      connected: true,
      rejoinToken: `tok${i}`,
      score: 0,
      joinedAt: Date.now(),
    });
    room.playerOrder.push(id);
  }
  return room;
}

describe('autoFillPrompts', () => {
  it('tops up a short custom-only pool with random unused defaults to hit the minimum', () => {
    const room = makeRoomWithPlayers(8); // pairing mode worst case: needs 13
    room.customPrompts = [
      { id: 'c1', text: 'Custom one', source: 'custom' },
      { id: 'c2', text: 'Custom two', source: 'custom' },
    ];
    expect(getConfiguredPrompts(room)).toHaveLength(2);

    const result = autoFillPrompts(room, 8);

    const needed = minPromptsNeeded(8);
    expect(needed).toBe(13);
    expect(result.sufficient).toBe(true);
    expect(result.added).toBe(needed - 2);
    expect(getConfiguredPrompts(room)).toHaveLength(needed);
    // The original customs are untouched, not replaced.
    expect(room.customPrompts).toHaveLength(2);
  });

  it('is a no-op once the pool already meets the minimum', () => {
    const room = makeRoomWithPlayers(3); // needs 4
    room.selectedDefaultPromptIds = new Set(DEFAULT_PROMPTS.slice(0, 5).map((p) => p.id));
    const before = getConfiguredPrompts(room).length;

    const result = autoFillPrompts(room, 3);

    expect(result).toEqual({ added: 0, sufficient: true });
    expect(getConfiguredPrompts(room)).toHaveLength(before);
  });

  it('never re-adds a default the host already selected', () => {
    const room = makeRoomWithPlayers(8);
    const preselected = DEFAULT_PROMPTS.slice(0, 5).map((p) => p.id);
    room.selectedDefaultPromptIds = new Set(preselected);

    autoFillPrompts(room, 8);

    // Every originally-selected id is still present exactly once.
    const configuredIds = getConfiguredPrompts(room).map((p) => p.id);
    for (const id of preselected) {
      expect(configuredIds.filter((x) => x === id)).toHaveLength(1);
    }
  });
});

describe('computePromptValidation with auto-fill', () => {
  it('stays valid when short, but explains the shortfall will be auto-filled', () => {
    const room = makeRoomWithPlayers(8);
    room.customPrompts = [{ id: 'c1', text: 'Only one', source: 'custom' }];

    const validation = computePromptValidation(room);

    expect(validation.valid).toBe(true);
    expect(validation.promptsAvailable).toBe(1);
    expect(validation.promptsNeeded).toBe(13);
    expect(validation.warnings[0]).toMatch(/auto-filled/i);
  });

  it('has no warnings once enough prompts are configured', () => {
    const room = makeRoomWithPlayers(3); // needs 4
    room.selectedDefaultPromptIds = new Set(DEFAULT_PROMPTS.slice(0, 4).map((p) => p.id));

    const validation = computePromptValidation(room);

    expect(validation.valid).toBe(true);
    expect(validation.warnings).toHaveLength(0);
  });
});
