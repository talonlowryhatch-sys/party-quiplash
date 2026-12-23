import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { QUESTIONS } from './questions.js';
import { buildIndex, matchAnswer, clusterAnswers, pointsFor, compact } from './matching.js';
import { judgeAnswers, judgeOne, aiStatus } from './judge.js';
import { shuffle, pickQuestions, markPlayed, cleanPlayed } from './picker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3100;
const MAX_PLAYERS = 50;
const SPEED_BONUS = 500; // max extra points for answering instantly; shrinks to 0 at the buzzer
// Depth bonus by how common the answer is among Americans (tier 1 = obvious, 5 = deep cut).
const DEPTH_BONUS = { 1: 0, 2: 100, 3: 200, 4: 350, 5: 500 };
const AVATARS = ['🎄', '⛄', '🦌', '🎁', '🍪', '🔔', '⭐', '🧦', '🎅', '🤶', '🧝', '❄️', '🍭', '🛷', '🧣', '🕯️', '🥛', '🐧', '🌟', '🎀'];

// Tiers for built-in answers, rated ahead of time by `npm run rate`.
const TIERS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tiers.json');
const TIERS = existsSync(TIERS_FILE) ? JSON.parse(readFileSync(TIERS_FILE, 'utf8')) : {};
for (const q of QUESTIONS) {
  q.index = buildIndex(q.answers, q.not, q.closed);
  q.tiers = TIERS[q.prompt] || {};
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));
app.get('/host', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/api/info', (_req, res) => {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  res.json({ port: PORT, ips });
});

const server = createServer(app);
const io = new Server(server);
const rooms = new Map();

const newId = () => crypto.randomBytes(8).toString('hex');

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  while (rooms.has(code));
  return code;
}

function createRoom(played) {
  const room = {
    code: newCode(),
    hostToken: newId(),
    phase: 'lobby', // lobby | question | reveal | final
    settings: { rounds: 7, seconds: 25 },
    players: new Map(),
    questions: [],
    played: cleanPlayed(QUESTIONS, played), // prompts this group has seen, oldest first; kept across games
    roundIndex: -1,
    current: null,
    history: [],
    deadline: 0,
    timer: null,
    touched: Date.now(),
  };
  rooms.set(room.code, room);
  return room;
}

// ---------- scoring ----------

function scoreRound(round) {
  const entries = Object.entries(round.answers).map(([pid, raw]) => {
    const listed = matchAnswer(round.q.index, raw);
    if (listed) return { pid, raw, canonical: listed, source: 'list', reason: null, tier: round.q.tiers[listed] };
    const v = round.verdicts[compact(raw)];
    if (!v) return { pid, raw, canonical: null, source: 'unchecked', reason: null };
    // AI-approved answers group under a list label when they name the same thing.
    const onList = v.valid ? matchAnswer(round.q.index, v.canonical) : null;
    const canonical = v.valid ? onList || v.canonical || raw.trim() : null;
    // Same answer, same tier: prefer the pre-rated list tier when Claude matched a list answer.
    return { pid, raw, canonical, source: 'ai', reason: v.reason, tier: (onList && round.q.tiers[onList]) || v.tier };
  });
  // Speed bonus: share of the clock still left when the (accepted) answer came in.
  const speedFor = (pid) => {
    const left = 1 - Math.min(1, (round.times[pid] ?? round.ms) / round.ms);
    return Math.round((SPEED_BONUS * left) / 10) * 10;
  };
  const clusters = clusterAnswers(entries).map((cl) => {
    const valid = round.overrides[cl.key] ?? !!cl.canonical;
    return {
      speed: valid ? Object.fromEntries(cl.pids.map((pid) => [pid, speedFor(pid)])) : {},
      tier: valid ? cl.tier || null : null,
      depth: valid ? DEPTH_BONUS[cl.tier] || 0 : 0,
      key: cl.key,
      label: cl.label,
      raws: [...new Set(cl.raws)],
      pids: cl.pids,
      valid,
      source: cl.source,
      reason: cl.reason,
      overridden: cl.key in round.overrides,
      points: valid ? pointsFor(cl.pids.length) : 0,
    };
  });
  clusters.sort((a, b) => b.points + b.depth - (a.points + a.depth) || a.label.localeCompare(b.label));
  round.clusters = clusters;
}

function scores(room) {
  const total = {};
  const last = {};
  room.history.forEach((round, i) => {
    for (const cl of round.clusters || []) {
      for (const pid of cl.pids) {
        const pts = cl.points + (cl.depth || 0) + (cl.speed?.[pid] || 0);
        total[pid] = (total[pid] || 0) + pts;
        if (i === room.history.length - 1) last[pid] = pts;
      }
    }
  });
  return { total, last };
}

// ---------- state ----------

function snapshot(room) {
  const { total, last } = scores(room);
  const showReveal = room.phase === 'reveal' || room.phase === 'final';
  const players = [...room.players.values()]
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      score: total[p.id] || 0,
      delta: showReveal ? last[p.id] ?? null : null,
      submitted: room.phase === 'question' && !!room.current && p.id in room.current.answers,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const c = room.current;
  return {
    code: room.code,
    phase: room.phase,
    settings: room.settings,
    ai: aiStatus(),
    played: room.played,
    freshLeft: QUESTIONS.length - room.played.length,
    roundIndex: room.roundIndex,
    totalRounds: room.questions.length || room.settings.rounds,
    players,
    question: c
      ? {
          prompt: c.q.prompt,
          endsIn: room.phase === 'question' ? Math.max(0, room.deadline - Date.now()) : 0,
          seconds: room.settings.seconds,
          answeredCount: Object.keys(c.answers).length,
        }
      : null,
    reveal: showReveal && c ? { clusters: c.clusters, missed: c.missed } : null,
  };
}

function broadcast(room) {
  room.touched = Date.now();
  io.to(room.code).emit('state', snapshot(room));
}

// ---------- flow ----------

function startQuestion(room) {
  room.roundIndex += 1;
  const ms = room.settings.seconds * 1000;
  room.current = {
    q: room.questions[room.roundIndex], answers: {}, overrides: {}, verdicts: {}, clusters: [], missed: [],
    startedAt: Date.now(), ms, times: {}, // ms after the start that each accepted answer arrived
    pending: new Set(), // answer checks still waiting on Claude
  };
  room.played = markPlayed(room.played, room.current.q.prompt);
  room.phase = 'question';
  room.deadline = Date.now() + ms;
  clearTimeout(room.timer);
  room.timer = setTimeout(() => endQuestion(room), ms + 400);
  broadcast(room);
}

async function endQuestion(room) {
  if (room.phase !== 'question') return;
  clearTimeout(room.timer);
  const round = room.current;
  // Let answers submitted before the buzzer finish their check first.
  if (round.pending.size) {
    room.phase = 'judging';
    broadcast(room);
    await Promise.allSettled([...round.pending]);
    if (room.current !== round || room.phase !== 'judging') return; // host restarted meanwhile
  }
  // Anything still unchecked (e.g. a check that timed out) gets one more try.
  const unknown = Object.values(round.answers).filter((raw) => !matchAnswer(round.q.index, raw) && !round.verdicts[compact(raw)]);
  if (unknown.length && aiStatus().enabled) {
    room.phase = 'judging';
    broadcast(room);
    const verdicts = await judgeAnswers(round.q, unknown);
    for (const [k, v] of verdicts) round.verdicts[k] = v;
    if (room.current !== round || room.phase !== 'judging') return; // host restarted meanwhile
  }
  scoreRound(round);
  const used = new Set(round.clusters.map((c) => c.label));
  round.missed = shuffle(round.q.index.labels.filter((l) => !used.has(l))).slice(0, 5);
  room.history.push(round);
  room.phase = 'reveal';
  broadcast(room);
}

function maybeEndEarly(room) {
  if (room.phase !== 'question') return;
  const active = [...room.players.values()].filter((p) => p.connected);
  if (active.length && active.every((p) => p.id in room.current.answers)) endQuestion(room);
}

// ---------- sockets ----------

io.on('connection', (socket) => {
  const hostRoom = () => {
    const room = rooms.get(socket.data.code);
    return room && socket.data.host ? room : null;
  };

  socket.on('host:create', ({ played } = {}, ack) => {
    const room = createRoom(played);
    socket.join(room.code);
    socket.data = { code: room.code, host: true };
    ack?.({ code: room.code, hostToken: room.hostToken });
    broadcast(room);
  });

  socket.on('host:rejoin', ({ code, hostToken } = {}, ack) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.hostToken !== hostToken) return ack?.({ error: 'Game not found' });
    socket.join(room.code);
    socket.data = { code: room.code, host: true };
    ack?.({ code: room.code });
    socket.emit('state', snapshot(room));
  });

  socket.on('host:settings', ({ rounds, seconds } = {}) => {
    const room = hostRoom();
    if (!room || room.phase !== 'lobby') return;
    if ([5, 7, 10, 12].includes(rounds)) room.settings.rounds = rounds;
    if ([20, 25, 30, 45, 60].includes(seconds)) room.settings.seconds = seconds;
    broadcast(room);
  });

  socket.on('host:start', () => {
    const room = hostRoom();
    if (!room || room.phase !== 'lobby' || room.players.size === 0) return;
    room.questions = pickQuestions(QUESTIONS, room.played, room.settings.rounds);
    room.roundIndex = -1;
    room.history = [];
    startQuestion(room);
  });

  socket.on('host:endEarly', () => {
    const room = hostRoom();
    if (room) endQuestion(room);
  });

  socket.on('host:toggle', ({ key } = {}) => {
    const room = hostRoom();
    if (!room || room.phase !== 'reveal') return;
    const round = room.current;
    const cl = round.clusters.find((c) => c.key === key);
    if (!cl) return;
    round.overrides[key] = !cl.valid;
    scoreRound(round);
    broadcast(room);
  });

  socket.on('host:next', () => {
    const room = hostRoom();
    if (!room || room.phase !== 'reveal') return;
    if (room.roundIndex + 1 < room.questions.length) startQuestion(room);
    else {
      room.phase = 'final';
      broadcast(room);
    }
  });

  socket.on('host:restart', () => {
    const room = hostRoom();
    if (!room) return;
    clearTimeout(room.timer);
    Object.assign(room, { phase: 'lobby', questions: [], roundIndex: -1, current: null, history: [] });
    broadcast(room);
  });

  socket.on('host:kick', ({ playerId } = {}) => {
    const room = hostRoom();
    const p = room?.players.get(playerId);
    if (!p) return;
    room.players.delete(playerId);
    if (p.socketId) io.to(p.socketId).emit('kicked');
    broadcast(room);
    maybeEndEarly(room);
  });

  socket.on('player:join', ({ code, name, playerId } = {}, ack) => {
    const room = rooms.get(String(code || '').toUpperCase().trim());
    if (!room) return ack?.({ error: 'No game with that code. Check the big screen!' });
    let p = playerId ? room.players.get(playerId) : null;
    if (!p) {
      name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
      if (!name) return ack?.({ error: 'Pick a name first.' });
      if ([...room.players.values()].some((x) => x.name.toLowerCase() === name.toLowerCase()))
        return ack?.({ error: 'Someone already has that name.' });
      if (room.players.size >= MAX_PLAYERS) return ack?.({ error: 'This game is full.' });
      p = { id: newId(), name, avatar: AVATARS[room.players.size % AVATARS.length], connected: true };
      room.players.set(p.id, p);
    }
    p.socketId = socket.id;
    p.connected = true;
    socket.join(room.code);
    socket.data = { code: room.code, playerId: p.id };
    ack?.({ ok: true, playerId: p.id, name: p.name, code: room.code });
    broadcast(room);
  });

  socket.on('player:answer', ({ text } = {}, ack) => {
    const room = rooms.get(socket.data.code);
    const pid = socket.data.playerId;
    if (!room || !pid || room.phase !== 'question' || !room.players.has(pid)) return ack?.({ error: 'Too late!' });
    const clean = String(text || '').trim().slice(0, 60);
    if (!clean) return ack?.({ error: 'Type an answer first.' });
    const round = room.current;
    const elapsed = Date.now() - round.startedAt; // speed counts from when it arrived, not when the check finished
    const accept = () => {
      round.answers[pid] = clean;
      round.times[pid] = elapsed;
      ack?.({ ok: true });
      broadcast(room);
      maybeEndEarly(room);
    };
    if (matchAnswer(round.q.index, clean) || !aiStatus().enabled) return accept();
    // Not on the list: ask Claude now, so a wrong answer can be retried while time is left.
    const check = (async () => {
      const v = await judgeOne(round.q, clean);
      if (room.current !== round || !['question', 'judging'].includes(room.phase)) return ack?.({ error: 'Too late!' });
      if (v) round.verdicts[compact(clean)] = v;
      if (v && !v.valid) {
        const open = room.phase === 'question';
        const why = (v.reason || "That one doesn't count").replace(/[.!?\s]*$/, '.');
        return ack?.({ error: `${why}${open ? ' Try again!' : ''}`, retry: open });
      }
      accept(); // valid, or Claude couldn't decide in time (the host decides those)
    })();
    round.pending.add(check);
    check.finally(() => round.pending.delete(check));
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data?.code);
    const p = room?.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.connected = false;
      broadcast(room);
      maybeEndEarly(room);
    }
  });
});

// Drop rooms idle for 4 hours.
setInterval(() => {
  const cutoff = Date.now() - 4 * 60 * 60 * 1000;
  for (const [code, room] of rooms) {
    if (room.touched < cutoff) {
      clearTimeout(room.timer);
      rooms.delete(code);
    }
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => console.log(`Snowflake Showdown on http://localhost:${PORT}  (host screen: /host)`));
