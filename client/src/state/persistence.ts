const HOST_KEY = 'quiplash:host-session';
const PLAYER_KEY = 'quiplash:player-session';

export interface StoredHostSession {
  roomCode: string;
  hostRejoinToken: string;
}

export interface StoredPlayerSession {
  roomCode: string;
  playerRejoinToken: string;
  nickname: string;
}

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const saveHostSession = (s: StoredHostSession) => localStorage.setItem(HOST_KEY, JSON.stringify(s));
export const loadHostSession = () => load<StoredHostSession>(HOST_KEY);
export const clearHostSession = () => localStorage.removeItem(HOST_KEY);

export const savePlayerSession = (s: StoredPlayerSession) => localStorage.setItem(PLAYER_KEY, JSON.stringify(s));
export const loadPlayerSession = () => load<StoredPlayerSession>(PLAYER_KEY);
export const clearPlayerSession = () => localStorage.removeItem(PLAYER_KEY);
