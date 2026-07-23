import { DEFAULT_PROMPTS, type PromptTemplate, type PromptsValidationPayload } from '@quiplash/shared';
import { MIN_PLAYERS } from '../config';
import { minPromptsNeeded } from '../pairing/promptRequirements';
import type { RoomState } from './RoomState';

export function getConfiguredPrompts(room: RoomState): PromptTemplate[] {
  const defaults = DEFAULT_PROMPTS.filter((p) => room.selectedDefaultPromptIds.has(p.id));
  return [...defaults, ...room.customPrompts];
}

function getAvailablePrompts(room: RoomState): PromptTemplate[] {
  return getConfiguredPrompts(room).filter((p) => !room.usedPromptIds.has(p.id));
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Draws `count` unused prompts at random and marks them used for the rest of the game. */
export function drawPrompts(room: RoomState, count: number): PromptTemplate[] {
  const available = shuffle(getAvailablePrompts(room));
  const picked = available.slice(0, count);
  for (const p of picked) room.usedPromptIds.add(p.id);
  return picked;
}

/** The most prompts this room could ever have configured — every default plus every custom. */
function maxAchievablePromptCount(room: RoomState): number {
  return DEFAULT_PROMPTS.length + room.customPrompts.length;
}

/**
 * Tops up the room's default-prompt selection with random unused defaults so the
 * configured count reaches `needed`, without touching prompts the host already
 * picked. Mutates `room.selectedDefaultPromptIds`. Returns how many were added and
 * whether the pool is now sufficient (it always will be unless `needed` somehow
 * exceeds the entire default bank plus customs combined).
 */
export function autoFillPrompts(room: RoomState, playerCount: number): { added: number; sufficient: boolean } {
  const needed = playerCount >= MIN_PLAYERS ? minPromptsNeeded(playerCount) : 0;
  const configuredBefore = getConfiguredPrompts(room).length;
  if (configuredBefore >= needed) return { added: 0, sufficient: true };

  const gap = needed - configuredBefore;
  const unusedDefaults = shuffle(DEFAULT_PROMPTS.filter((p) => !room.selectedDefaultPromptIds.has(p.id)));
  const toAdd = unusedDefaults.slice(0, gap);
  for (const p of toAdd) room.selectedDefaultPromptIds.add(p.id);

  return { added: toAdd.length, sufficient: getConfiguredPrompts(room).length >= needed };
}

/** Live validation shown on the host's prompt-setup screen, keyed off the current roster size. */
export function computePromptValidation(room: RoomState): PromptsValidationPayload {
  const configured = getConfiguredPrompts(room).length;
  const playerCount = room.playerOrder.length;
  const needed = playerCount >= MIN_PLAYERS ? minPromptsNeeded(playerCount) : 0;
  // Starting the game auto-fills any shortfall from the default bank, so "valid" only
  // turns false in the (practically unreachable) case where even that can't cover it.
  const valid = needed === 0 || maxAchievablePromptCount(room) >= needed;
  const warnings: string[] = [];
  if (configured < needed && valid) {
    warnings.push(
      `${configured} of ${needed} needed prompts configured — the rest will be auto-filled from the default bank when you start.`,
    );
  } else if (!valid) {
    warnings.push(`Need at least ${needed} prompts for ${playerCount} players, only ${maxAchievablePromptCount(room)} exist even with every default and custom prompt available.`);
  }
  return { valid, promptsAvailable: configured, promptsNeeded: needed, warnings };
}
