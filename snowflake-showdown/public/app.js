/* Snowflake Showdown client: host screen (/host) and player phone (/). */
(() => {
  const IS_HOST = location.pathname.startsWith('/host');
  const $app = document.getElementById('app');
  const socket = io();
  const HOST_KEY = 'ss-host';
  const PLAYED_KEY = 'ss-played'; // questions this host has already shown, so a new room skips them too
  const PLAYER_KEY = 'ss-player';

  let state = null;
  let me = null; // player: { code, playerId, name }
  let viewKey = '';
  let deadline = 0;
  let tick = null;
  let editing = false; // player chose "change answer"
  let joinUrl = location.origin;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const save = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
  const toast = (msg) => {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
  };
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const fmt = (n) => Number(n || 0).toLocaleString();
  const playerById = (id) => state?.players.find((p) => p.id === id);
  // How common the answer is among Americans (rated by Claude), with its bonus.
  const TIERS = { 1: '🎄 Classic', 2: '⭐ Popular', 3: '✨ Clever', 4: '💎 Deep cut', 5: '❄️ One in a Snowstorm' };
  const tierBadge = (c) => c.valid && c.tier ? `<div class="tier t${c.tier}">${TIERS[c.tier]}${c.depth ? ` +${fmt(c.depth)}` : ''}</div>` : '';
  const names = (ids) => ids.map((id) => { const p = playerById(id); return p ? `${p.avatar} ${esc(p.name)}` : ''; }).join(', ');

  function startTimer(endsIn, total) {
    deadline = Date.now() + endsIn;
    clearInterval(tick);
    const update = () => {
      const left = Math.max(0, deadline - Date.now());
      document.querySelectorAll('[data-timer-num]').forEach((el) => (el.textContent = Math.ceil(left / 1000)));
      document.querySelectorAll('[data-timer-bar]').forEach((el) => (el.style.transform = `scaleX(${left / (total * 1000)})`));
      if (left <= 0) clearInterval(tick);
    };
    update();
    tick = setInterval(update, 250);
  }

  // ---------- snow ----------
  (function snow() {
    const c = document.getElementById('snow');
    const ctx = c.getContext('2d');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let flakes = [];
    const resize = () => {
      c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
      const n = Math.min(160, Math.floor(innerWidth / 9));
      flakes = Array.from({ length: n }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: (Math.random() * 2.4 + 0.8) * devicePixelRatio, s: Math.random() * 0.6 + 0.3, w: Math.random() * Math.PI * 2 }));
    };
    resize(); addEventListener('resize', resize);
    (function frame() {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (const f of flakes) {
        f.y += f.s * devicePixelRatio; f.w += 0.01; f.x += Math.sin(f.w) * 0.4 * devicePixelRatio;
        if (f.y > c.height) { f.y = -5; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(frame);
    })();
  })();

  // ---------- socket ----------
  socket.on('state', (s) => {
    if (IS_HOST && s.played?.length) save(PLAYED_KEY, s.played);
    state = s;
    render();
  });
  socket.on('kicked', () => {
    save(PLAYER_KEY, null); me = null; state = null; toast('You were removed from the game.'); render();
  });
  socket.on('connect', () => {
    if (IS_HOST) {
      const h = load(HOST_KEY);
      if (h) socket.emit('host:rejoin', h, (res) => { if (res?.error) { save(HOST_KEY, null); render(); } });
      else render();
    } else {
      const p = load(PLAYER_KEY);
      if (p) socket.emit('player:join', p, (res) => {
        if (res?.ok) { me = { code: res.code, playerId: res.playerId, name: res.name }; }
        else { save(PLAYER_KEY, null); me = null; render(); }
      });
      else render();
    }
  });
  socket.on('disconnect', () => toast('Reconnecting…'));

  if (IS_HOST) {
    fetch('/api/info').then((r) => r.json()).then((info) => {
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      if (local && info.ips?.length) joinUrl = `http://${info.ips[0]}:${location.port || info.port}`;
      if (state?.phase === 'lobby') { viewKey = ''; render(); }
    }).catch(() => {});
  }

  // ---------- render ----------
  function render() {
    const key = computeKey();
    if (key === viewKey && state?.phase === 'question' && !IS_HOST) return updateLive();
    viewKey = key;
    // Only play entrance animations when the screen itself changes.
    const base = state ? `${state.phase}|${state.roundIndex}` : 'none';
    $app.classList.toggle('fresh', base !== render.base);
    render.base = base;
    $app.innerHTML = IS_HOST ? hostView() : playerView();
    after();
  }

  function computeKey() {
    if (!state) return 'none:' + !!me;
    const mine = !IS_HOST && me && state.players.find((p) => p.id === me.playerId);
    return [state.phase, state.roundIndex, mine?.submitted ? 's' : '', editing ? 'e' : '', IS_HOST ? JSON.stringify(state) : ''].join('|');
  }

  function updateLive() {
    const el = document.querySelector('[data-answered]');
    if (el) el.textContent = `${state.question.answeredCount} of ${state.players.length} answered`;
  }

  function after() {
    // QR code in host lobby
    const qr = document.getElementById('qr');
    if (qr && window.QRCode) {
      qr.innerHTML = '';
      new QRCode(qr, { text: `${joinUrl}/?code=${state.code}`, width: 170, height: 170, colorDark: '#0b2e22', colorLight: '#ffffff' });
    }
    if (state?.phase === 'question') startTimer(state.question.endsIn, state.question.seconds);
    else clearInterval(tick);
    const ai = document.getElementById('answer');
    if (ai) ai.focus();
  }

  // ---------- host views ----------
  function hostView() {
    document.body.classList.add('host');
    if (!state) return hostLanding();
    switch (state.phase) {
      case 'lobby': return hostLobby();
      case 'question': return hostQuestion();
      case 'judging': return hostJudging();
      case 'reveal': return hostReveal();
      case 'final': return hostFinal();
    }
  }

  function hostLanding() {
    return `<div class="wrap center">
      <h1 class="logo">Snowflake <span class="flake">❄</span> Showdown</h1>
      <p class="tagline">No two snowflakes are alike, so neither should your answers be.</p>
      <button class="btn big gold" data-act="create">Host a game</button>
      <div class="steps">
        <div class="card"><div class="num">📱</div><h2>Join</h2>Everyone joins on their phone with the room code. No app or account needed.</div>
        <div class="card"><div class="num">🎄</div><h2>Answer</h2>Each round asks something like <i>“Name a Christmas movie.”</i> Type any correct answer. Wrong? You'll see why and can try again while the clock runs.</div>
        <div class="card"><div class="num">❄️</div><h2>Be rare</h2>A correct answer nobody else gave scores <b>1,000</b>. Answers that match someone else's split the points. Deep cuts most Americans wouldn't think of earn up to <b>500</b> more, and answering fast adds up to <b>500</b> ⚡</div>
      </div>
    </div>`;
  }

  function hostLobby() {
    const s = state.settings;
    const opt = (vals, cur, suffix) => vals.map((v) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v}${suffix}</option>`).join('');
    return `<div class="wrap">
      <div class="row"><h1 class="logo" style="font-size:56px">Snowflake <span class="flake">❄</span> Showdown</h1></div>
      <div class="lobby">
        <div class="card join-card">
          <div class="muted" style="color:var(--muted);font-weight:800">Join on your phone at</div>
          <div class="url">${esc(joinUrl.replace(/^https?:\/\//, ''))}</div>
          <div class="muted" style="color:var(--muted);font-weight:800;margin-top:10px">with code</div>
          <div class="code">${esc(state.code)}</div>
          <div id="qr"></div>
          <div class="settings">
            <label>Rounds <select data-set="rounds">${opt([5, 7, 10, 12], s.rounds, '')}</select></label>
            <label>Time per question <select data-set="seconds">${opt([20, 25, 30, 45, 60], s.seconds, 's')}</select></label>
          </div>
          ${state.played.length ? `<div class="fresh-note ${s.rounds > state.freshLeft ? 'low' : ''}">${s.rounds > state.freshLeft
            ? `⚠️ Only ${state.freshLeft} new question${state.freshLeft === 1 ? '' : 's'} left, so ${s.rounds - state.freshLeft} of ${s.rounds} will be repeats (oldest first)`
            : `✨ No repeats: ${state.freshLeft} new questions left`}</div>` : ''}
          <div class="ai-badge ${state.ai.enabled ? 'on' : 'off'}">${state.ai.enabled ? '🤖 AI answer checking is on' : `⚠️ AI answer checking is off: ${esc(state.ai.reason)}. Only answers on the built-in list will count automatically.`}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:18px">
          <div class="row">
            <h2 style="margin:0;font-size:40px">${state.players.length ? `${state.players.length} player${state.players.length === 1 ? '' : 's'} in` : 'Waiting for players…'}</h2>
            <div class="spacer"></div>
            <button class="btn big gold" data-act="start" ${state.players.length ? '' : 'disabled'}>Start game ▸</button>
          </div>
          <div class="players">${state.players.map((p) => `<span class="chip ${p.connected ? '' : 'off'}"><span class="av">${p.avatar}</span>${esc(p.name)}<button class="x" title="Remove ${esc(p.name)}" data-kick="${p.id}">✕</button></span>`).join('')}</div>
        </div>
      </div>
    </div>`;
  }

  function roundPill() {
    return `<span class="pill">Round ${state.roundIndex + 1} of ${state.totalRounds}</span><span class="pill">Room ${esc(state.code)}</span>`;
  }

  function hostQuestion() {
    const q = state.question;
    return `<div class="wrap">
      <div class="topbar">${roundPill()}<div class="spacer"></div><button class="btn ghost" data-act="endEarly">End round now</button></div>
      <div class="row" style="align-items:flex-end;margin-top:10px">
        <div style="flex:1;min-width:260px">
          <div class="prompt">${esc(q.prompt)}</div>
          <div class="prompt-sub">Think of a right answer that nobody else will pick.</div>
        </div>
        <div class="timer-num" data-timer-num></div>
      </div>
      <div class="timer"><div data-timer-bar></div></div>
      <div class="row" style="margin-bottom:12px"><b>${q.answeredCount} of ${state.players.length} answered</b></div>
      <div class="players">${state.players.map((p) => `<span class="chip ${p.submitted ? 'done' : ''} ${p.connected ? '' : 'off'}"><span class="av">${p.submitted ? '✅' : p.avatar}</span>${esc(p.name)}</span>`).join('')}</div>
    </div>`;
  }

  function answerCards(clusters, host) {
    if (!clusters.length) return `<div class="card">No one answered this round. 🥶</div>`;
    return clusters.map((c, i) => {
      const snow = c.valid && c.pids.length === 1;
      const alts = c.raws.filter((r) => r.toLowerCase() !== c.label.toLowerCase());
      const ptsLabel = c.valid ? `+${fmt(c.points + (c.depth || 0))}` : '✗';
      return `<${host ? 'button' : 'div'} class="ans ${snow ? 'snowflake' : ''} ${c.valid ? '' : 'invalid'}" style="animation-delay:${i * 60}ms" ${host ? `data-toggle="${esc(c.key)}" title="Click to ${c.valid ? 'reject' : 'accept'} this answer"` : ''}>
        <div class="pts">${ptsLabel}</div>
        <div class="label">${esc(c.label)}</div>
        ${alts.length ? `<div class="alt">typed: ${alts.map(esc).join(', ')}</div>` : ''}
        <div class="who">${c.pids.map((id) => names([id]) + (c.valid && c.speed?.[id] ? ` <span class="spd">⚡+${fmt(c.speed[id])}</span>` : '')).join(', ')}${c.pids.length > 1 ? ` · ${c.pids.length} matched` : ''}</div>
        ${snow ? '<div class="tag">❄ Snowflake! Nobody else had it</div>' : ''}
        ${tierBadge(c)}
        ${c.overridden ? `<div class="ovr">Host ${c.valid ? 'accepted' : 'rejected'}</div>`
          : c.source === 'ai' ? `<div class="ai-note ${c.valid ? 'yes' : 'no'}">🤖 ${c.valid ? 'AI verified' : 'AI rejected'}${c.reason ? `: ${esc(c.reason)}` : ''}</div>`
          : !c.valid ? '<div class="ovr">Not on our list (unchecked)</div>' : ''}
      </${host ? 'button' : 'div'}>`;
    }).join('');
  }

  // Tied scores share a place: 2,500 / 2,500 / 0 ranks as 1, 1, 3.
  const rankOf = (p) => 1 + state.players.filter((x) => x.score > p.score).length;
  const tiedWith = (p) => state.players.filter((x) => x.score === p.score).length > 1;

  function leaderboard(showDelta) {
    return `<div class="card board"><h2>Leaderboard</h2><ol>${state.players.map((p) => `
      <li><span class="rank">${rankOf(p)}</span><span>${p.avatar}</span><span class="nm">${esc(p.name)}</span>
      ${showDelta && p.delta ? `<span class="dl">+${fmt(p.delta)}</span>` : '<span class="dl"></span>'}
      <span class="sc">${fmt(p.score)}</span></li>`).join('')}</ol></div>`;
  }

  function hostReveal() {
    const q = state.question;
    const r = state.reveal;
    const last = state.roundIndex + 1 >= state.totalRounds;
    return `<div class="wrap">
      <div class="topbar">${roundPill()}<div class="spacer"></div>
        <span class="muted">Click an answer to accept or reject it</span>
        <button class="btn gold" data-act="next">${last ? 'Final results 🏆' : 'Next question ▸'}</button></div>
      <div class="prompt" style="font-size:clamp(26px,3.6vw,44px);margin:18px 0 0">${esc(q.prompt)}</div>
      <div class="reveal">
        <div>
          <div class="answers">${answerCards(r.clusters, true)}</div>
          ${r.missed?.length ? `<div class="missed">Nobody said: ${r.missed.map((m) => `<b>${esc(m)}</b>`).join(' · ')}</div>` : ''}
        </div>
        ${leaderboard(true)}
      </div>
    </div>`;
  }

  function hostJudging() {
    return `<div class="wrap center">
      <div class="topbar" style="width:100%">${roundPill()}</div>
      <div style="font-size:90px;margin-top:40px" class="checking">🧝</div>
      <h1 class="logo" style="font-size:clamp(40px,6vw,72px)">Checking answers…</h1>
      <p class="tagline">The elves (and an AI) are making sure every answer is legit.</p>
      <div class="prompt" style="font-size:clamp(22px,3vw,36px)">${esc(state.question.prompt)}</div>
    </div>`;
  }

  function playerJudging() {
    return `<div class="center" style="display:flex;flex-direction:column;margin-top:50px">
      <div style="font-size:80px" class="checking">🧝</div>
      <h2 style="font-size:38px;margin:10px 0">Checking answers…</h2>
      <p class="tagline" style="margin:0">Making sure every answer is legit.</p>
    </div>`;
  }

  function podium() {
    const [a, b, c] = state.players;
    const step = (p, cls) => p ? `<div class="step ${cls}"><span class="av">${p.avatar}</span><div class="who">${esc(p.name)}<br><span style="color:var(--gold)">${fmt(p.score)}</span></div><div class="block">${rankOf(p)}</div></div>` : '';
    return `<div class="podium">${step(b, 'p2')}${step(a, 'p1')}${step(c, 'p3')}</div>`;
  }

  function hostFinal() {
    const top = state.players[0];
    const winners = top && top.score > 0 ? state.players.filter((p) => p.score === top.score) : [];
    const names = winners.map((p) => esc(p.name));
    const title = !winners.length ? 'Game over!'
      : winners.length === 1 ? `${names[0]} wins!`
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} tie!`;
    return `<div class="wrap center">
      <h1 class="logo" style="font-size:clamp(44px,7vw,84px)">${title}</h1>
      <p class="tagline">${winners.length > 1 ? 'The most original elves in the workshop 🎄' : 'The most original elf in the workshop 🎄'}</p>
      ${podium()}
      <div style="width:100%;max-width:520px;text-align:left">${leaderboard(false)}</div>
      <div class="row" style="justify-content:center;margin-top:24px">
        <button class="btn big gold" data-act="restart">Play again (same players)</button>
        <button class="btn ghost" data-act="newgame">New room</button>
      </div>
    </div>`;
  }

  // ---------- player views ----------
  function playerView() {
    if (!state || !me) return playerJoin();
    const p = state.players.find((x) => x.id === me.playerId);
    if (!p) return playerJoin();
    const header = `<div class="row" style="justify-content:space-between;margin-bottom:8px"><span class="me">${p.avatar} ${esc(p.name)}</span><span class="pill">${fmt(p.score)} pts</span></div>`;
    let body = '';
    switch (state.phase) {
      case 'lobby': body = playerLobby(); break;
      case 'question': body = playerQuestion(p); break;
      case 'judging': body = playerJudging(); break;
      case 'reveal': body = playerReveal(p); break;
      case 'final': body = playerFinal(p); break;
    }
    return `<div class="wrap phone" style="margin:0 auto">${header}${body}</div>`;
  }

  function playerJoin() {
    const code = new URLSearchParams(location.search).get('code') || '';
    const last = load('ss-lastname') || '';
    return `<div class="wrap phone center" style="margin:0 auto">
      <h1 class="logo">Snowflake <span class="flake">❄</span><br>Showdown</h1>
      <p class="tagline">Give the answer nobody else thinks of.</p>
      <form class="card" id="joinForm" style="width:100%" autocomplete="off">
        <div class="field"><label for="code">Room code</label><input id="code" class="codein" maxlength="4" value="${esc(code.toUpperCase())}" placeholder="ABCD" required /></div>
        <div class="field"><label for="name">Your name</label><input id="name" maxlength="16" value="${esc(last)}" placeholder="Buddy the Elf" required /></div>
        <div class="err" id="err"></div>
        <button class="btn block big" type="submit">Join game 🎁</button>
      </form>
      <p class="muted" style="margin-top:18px">Hosting? Open <b>/host</b> on the big screen.</p>
    </div>`;
  }

  function playerLobby() {
    return `<div class="center" style="display:flex;flex-direction:column;margin-top:40px">
      <div style="font-size:80px">🎄</div>
      <h2 style="font-size:40px;margin:10px 0">You're in!</h2>
      <p class="tagline" style="margin:0">Watch the big screen. The game starts soon.</p>
      <p class="muted">${state.players.length} player${state.players.length === 1 ? '' : 's'} so far</p>
    </div>`;
  }

  function playerQuestion(p) {
    const q = state.question;
    const timer = `<div class="row" style="justify-content:space-between"><span class="pill">Round ${state.roundIndex + 1}/${state.totalRounds}</span><span class="mini-timer"><span data-timer-num></span>s</span></div><div class="timer"><div data-timer-bar></div></div>`;
    const myAnswer = load('ss-answer');
    if (p.submitted && !editing) {
      return `${timer}<div class="prompt">${esc(q.prompt)}</div>
        <div class="card center" style="display:flex;flex-direction:column">
          <div class="muted" style="color:var(--muted);font-weight:800">Locked in ❄</div>
          <div class="locked">${esc(myAnswer?.round === state.roundIndex ? myAnswer.text : 'Your answer')}</div>
          <div class="muted" style="color:var(--muted)" data-answered>${q.answeredCount} of ${state.players.length} answered</div>
          <button class="btn ghost" style="color:var(--ink);background:#eee4d4;margin-top:12px" data-act="edit">Change answer</button>
        </div>`;
    }
    const prev = myAnswer?.round === state.roundIndex ? myAnswer.text : '';
    return `${timer}<div class="prompt">${esc(q.prompt)}</div>
      <p class="prompt-sub" style="margin-top:0">Pick a right answer nobody else will think of.</p>
      <form id="answerForm" class="card" autocomplete="off">
        <div class="field"><input id="answer" maxlength="60" value="${esc(prev)}" placeholder="Your answer…" enterkeyhint="send" /></div>
        <div class="err" id="err"></div>
        <button class="btn block big" type="submit">Lock it in</button>
      </form>
      <p class="muted center" data-answered style="text-align:center">${q.answeredCount} of ${state.players.length} answered</p>`;
  }

  function playerReveal(p) {
    const r = state.reveal;
    const mine = r.clusters.find((c) => c.pids.includes(p.id));
    const rank = rankOf(p);
    let headline, big, note;
    if (!mine) { headline = 'No answer counted this round'; big = '0'; note = 'Out of time! 🐌'; }
    else if (!mine.valid) { headline = `“${esc(mine.raws[0])}”`; big = '0'; note = mine.reason && mine.source === 'ai' && !mine.overridden ? `Didn’t count ❌ ${esc(mine.reason)}` : 'That one didn’t count ❌'; }
    else {
      const speed = mine.speed?.[p.id] || 0;
      headline = `“${esc(mine.label)}”`;
      const depth = mine.depth || 0;
      big = `+${fmt(mine.points + depth + speed)}`;
      note = (mine.pids.length === 1 ? '❄ Snowflake! Nobody else said it'
        : `Matched with ${mine.pids.length - 1} other${mine.pids.length > 2 ? 's' : ''}: ${names(mine.pids.filter((id) => id !== p.id))}`)
        + (mine.tier ? `<div class="tier t${mine.tier}" style="margin-top:8px">${TIERS[mine.tier]}</div>` : '')
        + `<div class="split">${fmt(mine.points)} rarity${depth ? ` + ${fmt(depth)} depth` : ''} + ${fmt(speed)} speed ⚡</div>`;
    }
    return `<div class="card center" style="display:flex;flex-direction:column;margin-top:20px">
        <div class="result-label">${headline}</div>
        <div class="result-big">${big}</div>
        <div style="font-weight:800">${note}</div>
      </div>
      <p class="tagline center" style="text-align:center;margin-top:20px">You're in <b>${ordinal(rank)}</b> place with ${fmt(p.score)} pts</p>
      <p class="muted" style="text-align:center">Next question coming up on the big screen…</p>`;
  }

  function playerFinal(p) {
    const rank = rankOf(p);
    const emoji = rank === 1 ? '🏆' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '🎄';
    return `<div class="center" style="display:flex;flex-direction:column;margin-top:30px">
      <div style="font-size:90px">${emoji}</div>
      <h2 style="font-size:46px;margin:6px 0">${tiedWith(p) ? `Tied for ${ordinal(rank)}!` : `${ordinal(rank)} place!`}</h2>
      <div class="result-big">${fmt(p.score)}</div>
      <p class="tagline">${rank === 1 ? 'Merry Christmas, champ!' : 'Happy holidays! Thanks for playing.'}</p>
    </div>`;
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-toggle],[data-kick]');
    if (!t) return;
    if (t.dataset.toggle) return socket.emit('host:toggle', { key: t.dataset.toggle });
    if (t.dataset.kick) {
      const p = playerById(t.dataset.kick);
      if (p && confirm(`Remove ${p.name} from the game?`)) socket.emit('host:kick', { playerId: p.id });
      return;
    }
    switch (t.dataset.act) {
      case 'create':
        socket.emit('host:create', { played: load(PLAYED_KEY) || [] }, (res) => save(HOST_KEY, res));
        break;
      case 'newgame':
        save(HOST_KEY, null); state = null;
        socket.emit('host:create', { played: load(PLAYED_KEY) || [] }, (res) => save(HOST_KEY, res));
        break;
      case 'start': case 'next': case 'endEarly': case 'restart':
        socket.emit('host:' + t.dataset.act);
        break;
      case 'edit':
        editing = true; render();
        break;
    }
  });

  document.addEventListener('change', (e) => {
    const s = e.target.closest('[data-set]');
    if (s) socket.emit('host:settings', { [s.dataset.set]: Number(s.value) });
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    if (e.target.id === 'joinForm') {
      const code = document.getElementById('code').value.trim().toUpperCase();
      const name = document.getElementById('name').value.trim();
      socket.emit('player:join', { code, name }, (res) => {
        if (res?.error) { err.textContent = res.error; return; }
        me = { code: res.code, playerId: res.playerId, name: res.name };
        save(PLAYER_KEY, me); save('ss-lastname', res.name);
        history.replaceState(null, '', '/');
        viewKey = ''; render();
      });
    }
    if (e.target.id === 'answerForm') {
      const input = document.getElementById('answer');
      const btn = e.target.querySelector('button[type=submit]');
      const text = input.value.trim();
      if (!text) { err.textContent = 'Type an answer first.'; return; }
      if (btn.disabled) return;
      const round = state.roundIndex;
      btn.disabled = true; btn.textContent = 'Checking… 🤖'; err.textContent = '';
      socket.emit('player:answer', { text }, (res) => {
        btn.disabled = false; btn.textContent = 'Lock it in';
        if (res?.error) {
          // Wrong answer: show why and let them try again while the clock runs.
          err.textContent = `❌ ${res.error}`;
          if (res.retry) { input.focus(); input.select(); }
          return;
        }
        save('ss-answer', { round, text });
        editing = false; viewKey = ''; render();
      });
    }
  });

  // Reset "editing" whenever a new round starts.
  socket.on('state', () => { if (state.phase !== 'question') editing = false; });
})();
