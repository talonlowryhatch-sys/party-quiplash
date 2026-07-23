// Shared between client (timers/input limits in the UI) and server (authoritative enforcement).

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 14;
export const PAIRING_MODE_MAX_PLAYERS = 8;

export const REGULAR_ROUNDS = 3;

/** Group-mode (9-14 players) regular rounds run this many simultaneous full-group
 * prompts instead of one, so big-group rounds have as much content as pairing rounds. */
export const GROUP_SLOTS_PER_ROUND = 4;

export const WRITE_TIME_MS = 75_000;
export const PAIR_VOTE_TIME_MS = 20_000;
export const GROUP_VOTE_TIME_MS = 30_000;

export const MAX_NICKNAME_LEN = 20;
export const MAX_ANSWER_LEN = 140;
export const MAX_CUSTOM_PROMPT_LEN = 200;
