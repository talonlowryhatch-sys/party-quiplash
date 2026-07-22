import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@quiplash/shared';
import { InMemoryRoomRepository } from './rooms/InMemoryRoomRepository';
import { registerHostHandlers } from './socketHandlers/hostHandlers';
import { registerPlayerHandlers } from './socketHandlers/playerHandlers';
import { ROOM_HOST_DISCONNECT_TTL_MS, ROOM_IDLE_TTL_MS, ROOM_SWEEP_INTERVAL_MS } from './config';

const PORT = Number(process.env.PORT ?? 3001);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// In production this server also serves the client's built static assets
// (single deployment, single URL — no separate static host or CORS to manage).
const CLIENT_DIST = path.join(__dirname, '../../client/dist');

const app = express();
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use(express.static(CLIENT_DIST));
// SPA fallback so refreshing /host or /play (client-side routes) doesn't 404.
app.get('*', (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(
  httpServer,
  { cors: { origin: true } },
);

const rooms = new InMemoryRoomRepository();

io.on('connection', (socket) => {
  registerHostHandlers(io, socket, rooms);
  registerPlayerHandlers(io, socket, rooms);
});

// Reap abandoned rooms: host gone too long, or nothing has happened in a while.
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) {
    const hostGone = !room.hostConnected && room.hostDisconnectedAt && now - room.hostDisconnectedAt > ROOM_HOST_DISCONNECT_TTL_MS;
    const idle = now - room.lastActivityAt > ROOM_IDLE_TTL_MS;
    if (hostGone || idle) {
      io.to(`room:${room.roomId}`).emit('room:closed', { reason: hostGone ? 'host_left' : 'idle_timeout' });
      rooms.delete(room.roomId);
    }
  }
}, ROOM_SWEEP_INTERVAL_MS);

httpServer.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
});
