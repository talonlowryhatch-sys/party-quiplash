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

/** Live validation shown on the host's prompt-setup screen, keyed off the current roster size. */
export function computePromptValidation(room: RoomState): PromptsValidationPayload {
  const configured = getConfiguredPrompts(room).length;
  const playerCount = room.playerOrder.length;
  const needed = playerCount >= MIN_PLAYERS ? minPromptsNeeded(playerCount) : 0;
  const valid = needed === 0 || configured >= needed;
  const warnings: string[] = [];
  if (!valid) {
    warnings.push(
      `Need at least ${needed} prompts for ${playerCount} players (3 rounds + Thriplash), only ${configured} configured.`,
    );
  }
  return { valid, promptsAvailable: configured, promptsNeeded: needed, warnings };
}
