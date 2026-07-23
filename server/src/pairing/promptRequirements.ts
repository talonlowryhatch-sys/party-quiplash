import { GROUP_SLOTS_PER_ROUND, MAX_PLAYERS, MIN_PLAYERS, PAIRING_MODE_MAX_PLAYERS, REGULAR_ROUNDS } from '../config';

export function assertValidPlayerCount(n: number): void {
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) {
    throw new Error(`Player count ${n} outside supported range ${MIN_PLAYERS}-${MAX_PLAYERS}`);
  }
}

export function gameModeForPlayerCount(n: number): 'pairing' | 'group' {
  assertValidPlayerCount(n);
  return n <= PAIRING_MODE_MAX_PLAYERS ? 'pairing' : 'group';
}

export function slotsPerRound(n: number): number {
  assertValidPlayerCount(n);
  return gameModeForPlayerCount(n) === 'pairing' ? Math.floor(n / 2) : GROUP_SLOTS_PER_ROUND;
}

/** 3 regular rounds' worth of distinct prompts, plus 1 more for the Thriplash finale. */
export function minPromptsNeeded(n: number): number {
  return REGULAR_ROUNDS * slotsPerRound(n) + 1;
}
