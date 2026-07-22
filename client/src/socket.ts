import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@quiplash/shared';

// autoConnect: false — each screen connects once it actually needs the socket
// (e.g. after the host/player picks a role), rather than on module load.
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  autoConnect: false,
});
