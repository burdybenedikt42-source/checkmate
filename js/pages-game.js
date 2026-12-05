/* =========================================================================
   Spielen: Bot-Auswahl, Partie-Logik, Uhren, Wertung, Ergebnis
   ========================================================================= */
let Session = null;
const _i = (d, extra = '') => `<svg class="ico" viewBox="0 0 24 24" ${extra}><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = {
  first: _i('M18 6l-6 6 6 6M11 6l-6 6 6 6'),
  prev: _i('M15 5l-7 7 7 7'),
  next: _i('M9 5l7 7-7 7'),
  last: _i('M6 6l6 6-6 6M13 6l6 6-6 6'),
  flip: _i('M7 4v16M7 4L3.5 7.5M7 4l3.5 3.5M17 20V4M17 20l-3.5-3.5M17 20l3.5-3.5'),
  undo: _i('M9 4L4 9l5 5M4 9h10a6 6 0 0 1 0 12h-3'),
  flag: `<svg class="ico" viewBox="0 0 24 24"><path d="M5 21V4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M5 4h12l-2.5 4.5L17 13H5z" fill="currentColor"/></svg>`,
  bulb: _i('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'),
  x: _i('M6 6l12 12M18 6L6 18'),
  copy: _i('M9 9h11v11H9zM5 15H4V4h11v1'),
  plus: _i('M12 5v14M5 12h14'),
  list: _i('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'),
  pawn: `<svg class="ico" viewBox="0 0 24 24"><path d="M12 3a3.5 3.5 0 0 0-2 6.4C8.6 10.5 8 12 8 13h8c0-1-.6-2.5-2-3.6A3.5 3.5 0 0 0 12 3zM7 21h10l-1-3c-.5-1.6-1.2-3-1.5-4h-5c-.3 1-1 2.4-1.5 4z" fill="currentColor"/></svg>`,
  star: `<svg class="ico" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill="currentColor"/></svg>`,
};
const CLOCK_ICON = '<svg class="clk-ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4v4l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const PRACTICE_BOT = { id: 'trainer', name: 'Trainer', elo: 2600, avatar: '🎓', color: '#56708a', style: 'normal',
  hello: 'Zeig mir, dass du die Technik beherrschst!', win: 'Das musst du noch üben. Versuch es nochmal!', lose: 'Ausgezeichnet! Aufgabe gelöst. ✅', draw: 'Remis – das Ziel wurde nicht erreicht.' };

function uciToObj(pos, m) {
  const u = pos.uci(m);
  return { from: u.slice(0, 2), to: u.slice(2, 4), promo: u[4] || '', uci: u, ep: !!(Chess.mFlags(m) & Chess.F_EP) };
}

class GameSession {
  constructor(cfg) {
    this.cfg = cfg;
    this.id = uid();
    this.mode = cfg.mode;
    if (cfg.mode === 'practice') this.bot = PRACTICE_BOT;
    else if (cfg.mode === 'coach') this.bot = Object.assign({}, COACH, { elo: cfg.coachElo || 1200 });
    else this.bot = cfg.botId ? botById(cfg.botId) : null;
    this.tc = TIME_CONTROLS.find(t => t.id === cfg.tc) || TIME_CONTROLS[TIME_CONTROLS.length - 1];
    this.cat = this.tc.cat;
    this.rated = !!cfg.rated && cfg.mode === 'bot';
    this.color = cfg.color || 'w';
    this.startFen = cfg.startFen || Chess.START_FEN;
    this.pos = new Chess.Position(this.startFen);
    this.moves = [];
    this.clock = this.tc.base ? { w: this.tc.base * 1000, b: this.tc.base * 1000 } : null;
    this.started = false;
    this.status = 'playing';
    this.result = null; this.reason = null;
    this.chat = [];
    this.hints = 0; this.takebacks = 0;
    this.thinking = false; this.token = 0; this.badCount = 0;
    this.paused = false;
    this.lastTick = performance.now();
    this.ratingChange = null;
    this.startTime = Date.now();
    this.listeners = [];
    this.liveEvals = []; this.liveClasses = []; this.livePending = {};
    if (this.bot) this.say(this.bot.hello);
    this.timer = setInterval(() => this.tick(), 100);
  }
  get turn() { return this.pos.turn === Chess.WHITE ? 'w' : 'b'; }
  isPlayerTurn() { return this.mode === 'local' || this.turn === this.color; }
  emit(type) { for (const l of this.listeners) l(type); }
  say(text, who = 'bot') { this.chat.push({ who, text, t: Date.now() }); this.emit('chat'); }
  legalList() { return this.pos.legalMoves().map(m => uciToObj(this.pos, m)); }

  tick() {
    const now = performance.now();
    const dt = now - this.lastTick; this.lastTick = now;
    if (this.status !== 'playing' || !this.clock || !this.started || this.paused) return;
    const t = this.turn;
    const before = this.clock[t];
    this.clock[t] -= dt;
    if (before > 10000 && this.clock[t] <= 10000 && this.isPlayerTurn() && this.mode !== 'local') Sound.play('lowtime');
    if (this.clock[t] <= 0) {
      this.clock[t] = 0;
      const other = t === 'w' ? 'b' : 'w';
      if (!canMate(this.pos, other)) this.finish('1/2-1/2', 'Zeitüberschreitung gegen ungenügendes Material');
      else this.finish(t === 'w' ? '0-1' : '1-0', 'Zeitüberschreitung');
    }
    this.emit('clock');
  }

  applyUci(uci) {
    const legal = this.pos.legalMoves();
    const m = this.pos.moveFromUci(uci);
    if (!m) return null;
    const san = this.pos.san(m, legal);
    const mover = this.turn;
    this.pos.makeMove(m);
    if (this.clock && this.started) this.clock[mover] += this.tc.inc * 1000;
    if (mover === 'w' || this.moves.length >= 1) { if (!this.started && this.moves.length >= 0) this.started = true; }
    const rec = { uci, san, fen: this.pos.fen(), from: uci.slice(0, 2), to: uci.slice(2, 4), clock: this.clock ? { ...this.clock } : null };
    this.moves.push(rec);
    this.lastTick = performance.now();
    return rec;
  }

  makeMove(uci, silent) {
    if (this.status !== 'playing') return null;
    const rec = this.applyUci(uci);
    if (!rec) { Sound.play('illegal'); return null; }
    if (!silent) Sound.forMove(rec.san);
    this.liveGrade();
    const st = this.pos.status();
    if (st.over) this.finish(st.result, st.reason);
    else this.saveCurrent();
    this.emit('move');
    if (this.status === 'playing' && !this.isPlayerTurn()) this.botTurn();
    return rec;
  }

  /* ---------- Live-Zugbewertung (nur Symbol, kein Bestzug) ---------- */
  posAt(ply) {
    const p = new Chess.Position(this.startFen);
    for (let k = 0; k < ply; k++) p.makeMove(p.moveFromUci(this.moves[k].uci));
    return p;
  }
  gradingOn() { return S().liveGrade || this.mode === 'coach'; }
  liveGrade() {
    if (!this.gradingOn()) return;
    const n = this.moves.length;
    if (n >= 1 && !this.liveEvals[n - 1]) this.liveEvalAt(n - 1);
    this.liveEvalAt(n);
  }
  async liveEvalAt(ply) {
    if (this.liveEvals[ply] || this.livePending[ply]) return;
    this.livePending[ply] = true;
    const ucis = this.moves.slice(0, ply).map(m => m.uci);
    if (!liveEngine) liveEngine = new EngineClient();
    const r = await liveEngine.request('search', { fen: this.startFen, moves: ucis, timeMs: 300, minDepth: 5 });
    delete this.livePending[ply];
    // Wurde inzwischen zurückgenommen?
    if (!r || this.moves.length < ply || this.moves.slice(0, ply).map(m => m.uci).join() !== ucis.join()) return;
    this.liveEvals[ply] = { white: r.white, mate: r.mate, best: r.move, pv: r.pv, legal: this.posAt(ply).legalMoves().length };
    this.tryGrade(ply - 1);
    this.tryGrade(ply);
  }
  tryGrade(i) {
    if (i < 0 || this.liveClasses[i] || !this.moves[i] || !this.liveEvals[i] || !this.liveEvals[i + 1]) return;
    const ucis = this.moves.slice(0, i + 1).map(m => m.uci);
    const isBook = this.startFen === Chess.START_FEN && i < Book.depth(ucis);
    const before = this.posAt(i);
    const cls = this.liveClasses[i] = gradeMove(before, this.moves[i].uci, this.liveEvals[i], this.liveEvals[i + 1], this.liveClasses[i - 1], isBook).cls;
    // Coach kommentiert die Züge des Spielers
    if (this.mode === 'coach' && (before.turn === Chess.WHITE ? 'w' : 'b') === this.color) {
      try {
        const exp = explainMove(this.posAt(i), this.moves[i].uci, this.liveEvals[i], this.liveEvals[i + 1], cls, true);
        const bad = ['mistake', 'blunder', 'miss'].includes(cls);
        this.chat.push({ who: 'bot', text: coachComment(cls, exp), cls, ply: i, action: bad ? 'takeback' : null, t: Date.now() });
        this.emit('chat');
      } catch (e) { console.warn(e); }
    }
    this.emit('grade');
    this.tryGrade(i + 1);
  }

  thinkDelay(book) {
    let d;
    if (!this.clock) d = 300 + Math.random() * 900;
    else {
      const left = this.clock[this.turn];
      d = (0.35 + Math.random() * 1.4) * (this.tc.base / 60) * 220 + this.tc.inc * 300;
      d = Math.min(d, left / 30, 5000);
    }
    if (book) d *= 0.5;
    return Math.max(120, d);
  }

  async botTurn() {
    if (this.status !== 'playing' || this.isPlayerTurn() || !this.bot) return;
    const token = ++this.token;
    this.thinking = true; this.emit('thinking');
    const t0 = performance.now();
    const ucis = this.moves.map(m => m.uci);
    let uci = null, botScore = null, fromBook = false;
    const bookPlies = Math.min(18, Math.floor(this.bot.elo / 110));
    if (this.startFen === Chess.START_FEN && ucis.length < bookPlies && Math.random() < 0.92) {
      uci = Book.next(ucis); fromBook = !!uci;
    }
    if (!uci) {
      let budget = null;
      if (this.clock) budget = clamp(this.clock[this.turn] / 30 + this.tc.inc * 600, 60, 6000);
      const res = await engine.request('bot', { fen: this.startFen, moves: ucis, bot: { elo: this.bot.elo, style: this.bot.style }, timeBudget: budget });
      if (!res && token === this.token) { this.thinking = false; return; }
      if (token !== this.token || !res || this.status !== 'playing') return;
      uci = res.move; botScore = res.bestScore;
    }
    const elapsed = performance.now() - t0;
    const want = this.thinkDelay(fromBook);
    if (elapsed < want) await sleep(want - elapsed);
    if (token !== this.token || this.status !== 'playing') return;
    this.thinking = false;
    // Aufgeben, wenn hoffnungslos
    if (botScore !== null && botScore < -800 && this.bot.elo >= 1000 && this.mode === 'bot' && this.moves.length > 20) {
      this.badCount++;
      if (this.badCount >= 3) { this.say('Ich gebe auf. Gut gespielt!'); this.finish(this.color === 'w' ? '1-0' : '0-1', 'Aufgabe'); return; }
    } else this.badCount = 0;
    this.lastBotScore = botScore;
    // gelegentliche Kommentare
    if (Math.random() < 0.06 && this.mode === 'bot') {
      const lines = ['Hmm, interessant…', 'Das hatte ich nicht erwartet.', 'Mal sehen, was du jetzt machst.', 'Spannende Stellung!', 'Gut überlegt?'];
      this.say(lines[Math.floor(Math.random() * lines.length)]);
    }
    this.makeMove(uci);
  }

  takeback() {
    if (this.status !== 'playing' || this.rated || !this.moves.length) return false;
    this.token++; this.thinking = false; engine.cancel();
    let n = 1;
    if (this.mode !== 'local') {
      // bis der Spieler wieder am Zug ist
      if (this.isPlayerTurn()) n = 2;
      if (this.moves.length < n) n = this.moves.length;
    }
    const keep = this.moves.slice(0, this.moves.length - n).map(m => m.uci);
    const clocks = this.moves.length - n > 0 ? this.moves[this.moves.length - n - 1].clock : null;
    this.pos = new Chess.Position(this.startFen);
    this.moves = [];
    const st = this.started;
    for (const u of keep) this.applyUci(u);
    if (this.clock && clocks) this.clock = { ...clocks };
    this.started = st && this.moves.length > 0;
    this.liveEvals.length = Math.min(this.liveEvals.length, this.moves.length + 1);
    this.liveClasses.length = Math.min(this.liveClasses.length, this.moves.length);
    this.livePending = {};
    this.takebacks++;
    this.saveCurrent();
    this.emit('move');
    if (!this.isPlayerTurn()) this.botTurn();
    return true;
  }

  finish(result, reason) {
    if (this.status !== 'playing') return;
    this.status = 'over'; this.result = result; this.reason = reason;
    this.token++; this.thinking = false;
    clearInterval(this.timer);
    let score = null;
    if (this.mode !== 'local' && result !== '*') score = result === '1/2-1/2' ? 0.5 : ((result === '1-0') === (this.color === 'w') ? 1 : 0);
    this.score = score;
    if (this.rated && score !== null) this.ratingChange = Rating.update(this.cat, this.bot.elo, score);
    if (this.mode === 'bot' && score === 1) Store.data.beaten[this.bot.id] = Math.max(Store.data.beaten[this.bot.id] || 0, 1);
    if (this.mode === 'practice' && score === 1) Store.data.practice[this.cfg.practiceId] = true;
    if (this.bot && result !== '*') this.say(score === 1 ? this.bot.lose : score === 0 ? this.bot.win : this.bot.draw);
    Store.data.current = null;
    if (result !== '*') { this.saveRecord(); markActive(); }
    Store.save();
    if (result !== '*') Sound.play(score === 1 ? 'win' : 'end');
    this.emit('over');
  }

  pgn() { return buildPgn(this.record || this.makeRecord()); }

  makeRecord() {
    const opening = this.startFen === Chess.START_FEN ? Book.name(this.moves.map(m => m.uci)) : null;
    return {
      id: this.id, date: this.startTime, mode: this.mode,
      botId: this.bot ? this.bot.id : null, botName: this.bot ? this.bot.name : null, botElo: this.bot ? this.bot.elo : null,
      botAvatar: this.bot && this.mode !== 'bot' ? this.bot.avatar : null, botColor: this.bot ? this.bot.color : null,
      playerName: Store.data.profile.name,
      color: this.color, tc: this.tc.id, cat: this.cat, rated: this.rated,
      result: this.result, reason: this.reason, score: this.score,
      startFen: this.startFen, moves: this.moves.map(m => m.uci), sans: this.moves.map(m => m.san),
      ratingBefore: this.ratingChange ? this.ratingChange.before : (this.mode === 'bot' ? Rating.get(this.cat) : null),
      ratingAfter: this.ratingChange ? this.ratingChange.after : null,
      opening, practiceId: this.cfg.practiceId || null, hints: this.hints, takebacks: this.takebacks, review: null,
      liveClasses: this.liveClasses && this.liveClasses.length ? this.liveClasses.slice() : null,
    };
  }
  saveRecord() {
    this.record = this.makeRecord();
    Store.data.games.unshift(this.record);
    if (Store.data.games.length > 300) Store.data.games.length = 300;
  }
  saveCurrent() {
    if (this.status !== 'playing') return;
    Store.data.current = { cfg: this.cfg, moves: this.moves.map(m => m.uci), clock: this.clock, started: this.started, id: this.id, startTime: this.startTime, hints: this.hints, takebacks: this.takebacks };
    Store.save();
  }
  static restore(c) {
    const s = new GameSession(c.cfg);
    s.chat = [];
    for (const u of c.moves) if (!s.applyUci(u)) break;
    if (c.clock) s.clock = c.clock;
    s.started = c.started;
    s.id = c.id; s.startTime = c.startTime; s.hints = c.hints || 0; s.takebacks = c.takebacks || 0;
    if (s.bot) s.say('Weiter geht\'s!');
    return s;
  }
  destroy() { clearInterval(this.timer); this.token++; }
}

function canMate(pos, color) {
  const b = pos.board, c = color === 'w' ? 0 : 8;
  let minors = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq]; if (!p || (p & 8) !== c) continue;
    const t = p & 7;
    if (t === Chess.PAWN || t === Chess.ROOK || t === Chess.QUEEN) return true;
    if (t === Chess.KNIGHT || t === Chess.BISHOP) minors++;
  }
  return minors >= 2;
}

function buildPgn(g) {
  const d = new Date(g.date);
  const dstr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  const me = g.playerName || Store.data.profile.name;
  const opp = g.mode === 'local' ? 'Spieler 2' : g.botName;
  const white = g.color === 'w' || g.mode === 'local' ? me : opp, black = g.color === 'w' || g.mode === 'local' ? opp : me;
  const tc = TIME_CONTROLS.find(t => t.id === g.tc);
  let h = `[Event "${g.mode === 'local' ? 'Lokale Partie' : g.mode === 'practice' ? 'Übung' : g.mode === 'coach' ? 'Partie gegen den Coach' : (g.rated ? 'Gewertete' : 'Ungewertete') + ' Partie gegen Bot'}"]\n[Site "Check-Mate (offline)"]\n[Date "${dstr}"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${g.result || '*'}"]\n`;
  if (g.mode === 'bot') {
    if (g.color === 'w') h += `[WhiteElo "${g.ratingBefore || ''}"]\n[BlackElo "${g.botElo}"]\n`;
    else h += `[WhiteElo "${g.botElo}"]\n[BlackElo "${g.ratingBefore || ''}"]\n`;
  }
  h += `[TimeControl "${tc && tc.base ? tc.base + '+' + tc.inc : '-'}"]\n`;
  if (g.opening) h += `[Opening "${g.opening}"]\n`;
  if (g.startFen !== Chess.START_FEN) h += `[SetUp "1"]\n[FEN "${g.startFen}"]\n`;
  if (g.reason) h += `[Termination "${g.reason}"]\n`;
  const p = new Chess.Position(g.startFen);
  let body = '', num = p.fullmove;
  g.sans.forEach((s, i) => {
    const whiteMove = (p.turn === Chess.WHITE) === (i % 2 === 0);
    if (whiteMove) body += `${num}. ${s} `;
    else { if (i === 0) body += `${num}... `; body += `${s} `; num++; }
  });
  return h + '\n' + body + (g.result || '*') + '\n';
}

/* ---------------------------- Bot-Auswahl ------------------------------- */
function renderPlay(app, args) {
  const setup = Object.assign({}, Store.data.lastSetup);
  if (args[0] === 'bot' && args[1]) setup.bot = args[1];
  let fenOverride = args[0] === 'fen' ? args.slice(1).join('/') : null;
  let tab = args[0] === 'local' ? 'local' : args[0] === 'coach' ? 'coach' : 'bot';
  const TAB_TITLES = { bot: 'Gegen Bots spielen', local: 'Zwei Spieler', coach: 'Gegen den Coach spielen' };
  setup.coachElo = setup.coachElo || Math.max(400, Math.min(2000, Math.round(Rating.get('classical') / 400) * 400)) || 800;
  app.innerHTML = `
    <div class="play-layout">
      <div class="play-board-col">
        <div class="player-bar top play-top"></div>
        <div class="play-preview">${miniBoardHTML(fenOverride || Chess.START_FEN, setup.color === 'b' ? 'b' : 'w')}</div>
        <div class="player-bar bottom"><div class="pb-left">${playerAvatar()}<div class="pb-info"><div class="pb-name">${esc(Store.data.profile.name)}</div></div></div></div>
      </div>
      <div class="side-panel play-panel">
        <div class="play-title">${ICONS.pawn} <span>${TAB_TITLES[tab]}</span></div>
        <div class="tabs"><button class="tab ${tab === 'bot' ? 'active' : ''}" data-tab="bot">🤖 Bots</button><button class="tab ${tab === 'coach' ? 'active' : ''}" data-tab="coach">🎓 Coach</button><button class="tab ${tab === 'local' ? 'active' : ''}" data-tab="local">👥 2 Spieler</button></div>
        <div class="bot-hero"></div>
        <div class="play-content"></div>
      </div>
    </div>`;
  const content = $('.play-content', app);
  const hero = $('.bot-hero', app);

  function renderHero() {
    const top = $('.play-top', app);
    if (tab === 'local') {
      hero.innerHTML = `<div class="gp-bot"><span class="avatar xl" style="background:#4d6b3a">👥</span><div class="gp-bot-info"><div class="gp-bot-name">Zwei Spieler</div><div class="bubble">Spielt abwechselnd an einem Gerät.</div></div></div>`;
      top.innerHTML = `<div class="pb-left">${avatarHTML('👤', '#555')}<div class="pb-info"><div class="pb-name">Spieler 2</div></div></div>`;
      return;
    }
    if (tab === 'coach') {
      hero.innerHTML = `<div class="gp-bot">${avatarHTML(COACH.avatar, COACH.color, 'xl')}<div class="gp-bot-info"><div class="gp-bot-name">${COACH.name} <span class="muted">(${setup.coachElo})</span></div><div class="bubble">Spiel gegen mich! Nach jedem deiner Züge sage ich dir, wie gut er war – und warum.</div></div></div>`;
      top.innerHTML = `<div class="pb-left">${avatarHTML(COACH.avatar, COACH.color)}<div class="pb-info"><div class="pb-name">${COACH.name} <span class="pb-rating">(${setup.coachElo})</span><span class="pb-flag bot-tag">COACH</span></div></div></div>`;
      return;
    }
    const b = botById(setup.bot);
    const beaten = Store.data.beaten[b.id];
    hero.innerHTML = `<div class="gp-bot">${avatarHTML(b.avatar, b.color, 'xl')}<div class="gp-bot-info"><div class="gp-bot-name">${b.name} <span class="muted">(${b.elo})</span> ${beaten ? '<span class="trophy" title="Besiegt">🏆</span>' : ''}</div><div class="bubble">${esc(b.hello)}</div><div class="bot-bio small muted">${esc(b.bio)}</div></div></div>`;
    top.innerHTML = `<div class="pb-left">${avatarHTML(b.avatar, b.color)}<div class="pb-info"><div class="pb-name">${b.name} <span class="pb-rating">(${b.elo})</span><span class="pb-flag bot-tag">BOT</span></div></div></div>`;
  }

  function renderBotTab() {
    let html = '';
    for (const g of BOT_GROUPS) {
      const bots = BOTS.filter(b => b.group === g.id);
      html += `<div class="bot-group"><div class="bot-group-title">${g.name} <span>${g.desc}</span></div><div class="bot-grid">`;
      for (const b of bots) html += `<button class="bot-tile ${b.id === setup.bot ? 'sel' : ''}" data-bot="${b.id}" title="${b.name} (${b.elo})">${avatarHTML(b.avatar, b.color, 'lg')}${Store.data.beaten[b.id] ? '<span class="tile-trophy">🏆</span>' : ''}<span class="tile-name">${b.name}</span><span class="tile-elo">${b.elo}</span></button>`;
      html += '</div></div>';
    }
    const tcHtml = TIME_CONTROLS.map(t => `<button class="chip ${t.id === setup.tc ? 'sel' : ''}" data-tc="${t.id}">${CATEGORIES[t.cat].icon} ${t.label}</button>`).join('');
    const tc = TIME_CONTROLS.find(t => t.id === setup.tc);
    content.innerHTML = `
      <div class="bot-list">${html}<div class="bot-note">ℹ️ ${esc(BOT_NOTE)}</div></div>
      <div class="play-options">
        <div class="opt-label">Farbe</div>
        <div class="seg color-seg">
          <button data-color="w" class="${setup.color === 'w' ? 'sel' : ''}"><span class="piece w">♚</span> Weiß</button>
          <button data-color="random" class="${setup.color === 'random' ? 'sel' : ''}">🎲 Zufall</button>
          <button data-color="b" class="${setup.color === 'b' ? 'sel' : ''}"><span class="piece b">♚</span> Schwarz</button>
        </div>
        <div class="opt-label">Bedenkzeit</div>
        <div class="chips">${tcHtml}</div>
        <label class="toggle-row"><span><b>Gewertet</b><small>${setup.rated ? `Deine ${CATEGORIES[tc.cat].name}-Wertung: <b>${Rating.get(tc.cat)}</b>${Rating.provisional(tc.cat) ? '?' : ''} · keine Tipps/Zurücknahmen` : 'Tipps & Zurücknehmen erlaubt'}</small></span><input type="checkbox" class="switch" id="rated" ${setup.rated ? 'checked' : ''}></label>
        <label class="toggle-row"><span><b>Zugbewertung live</b><small>Symbol nach jedem Zug (★ Bester Zug, ?? Patzer …), ohne den besseren Zug zu zeigen</small></span><input type="checkbox" class="switch" id="liveg" ${S().liveGrade ? 'checked' : ''}></label>
        ${fenOverride ? `<div class="note">Startstellung aus der Analyse wird verwendet (ungewertet). <a href="#play" class="link">Normale Startstellung</a></div>` : ''}
        <button class="btn big play-btn">Spielen</button>
      </div>`;
    if (fenOverride) { $('#rated', content).checked = false; $('#rated', content).disabled = true; }
    $$('.bot-tile', content).forEach(el => el.onclick = () => { setup.bot = el.dataset.bot; $$('.bot-tile', content).forEach(x => x.classList.toggle('sel', x === el)); renderHero(); });
    $$('[data-color]', content).forEach(el => el.onclick = () => { setup.color = el.dataset.color; renderBotTab(); updatePreview(); });
    $$('[data-tc]', content).forEach(el => el.onclick = () => { setup.tc = el.dataset.tc; renderBotTab(); });
    $('#rated', content).onchange = e => { setup.rated = e.target.checked; renderBotTab(); };
    $('#liveg', content).onchange = e => { S().liveGrade = e.target.checked; Store.save(); };
    $('.play-btn', content).onclick = () => start();
    const sel = $('.bot-tile.sel', content); if (sel) sel.scrollIntoView({ block: 'nearest' });
  }

  function renderLocalTab() {
    const tcHtml = TIME_CONTROLS.map(t => `<button class="chip ${t.id === setup.tc ? 'sel' : ''}" data-tc="${t.id}">${CATEGORIES[t.cat].icon} ${t.label}</button>`).join('');
    content.innerHTML = `<div class="play-options">
      <p class="muted">Zwei Personen spielen abwechselnd am selben Gerät. Diese Partien sind nicht gewertet.</p>
      <div class="opt-label">Bedenkzeit</div><div class="chips">${tcHtml}</div>
      <label class="toggle-row"><span><b>Brett automatisch drehen</b><small>Die Seite am Zug ist immer unten</small></span><input type="checkbox" class="switch" id="autoflip" ${setup.autoFlip ? 'checked' : ''}></label>
      <button class="btn big play-btn">Spielen</button></div>`;
    $$('[data-tc]', content).forEach(el => el.onclick = () => { setup.tc = el.dataset.tc; renderLocalTab(); });
    $('#autoflip', content).onchange = e => setup.autoFlip = e.target.checked;
    $('.play-btn', content).onclick = () => start();
  }
  function renderCoachTab() {
    content.innerHTML = `<div class="play-options coach-options">
      <p class="muted">Coach Max spielt gegen dich und kommentiert jeden deiner Züge: ob er gut war, warum – und bei Fehlern darfst du ihn zurücknehmen. Tipps sind jederzeit erlaubt. Ungewertet.</p>
      <div class="opt-label">Stärke des Coachs</div>
      <div class="chips">${COACH_LEVELS.map(l => `<button class="chip ${l.elo === setup.coachElo ? 'sel' : ''}" data-ce="${l.elo}">${l.name} <span class="muted">${l.elo}</span></button>`).join('')}</div>
      <div class="opt-label">Farbe</div>
      <div class="seg color-seg">
        <button data-color="w" class="${setup.color === 'w' ? 'sel' : ''}"><span class="piece w">♚</span> Weiß</button>
        <button data-color="random" class="${setup.color === 'random' ? 'sel' : ''}">🎲 Zufall</button>
        <button data-color="b" class="${setup.color === 'b' ? 'sel' : ''}"><span class="piece b">♚</span> Schwarz</button>
      </div>
      <div class="coach-feats">
        <div>${clsIconHTML('best')} Bewertung jedes Zugs</div>
        <div>${clsIconHTML('great')} Erklärung, warum</div>
        <div>${clsIconHTML('mistake')} Fehler zurücknehmen</div>
        <div>${clsIconHTML('book')} Tipps jederzeit</div>
      </div>
      <button class="btn big play-btn">Mit Coach spielen</button></div>`;
    $$('[data-ce]', content).forEach(el => el.onclick = () => { setup.coachElo = +el.dataset.ce; renderCoachTab(); renderHero(); });
    $$('[data-color]', content).forEach(el => el.onclick = () => { setup.color = el.dataset.color; renderCoachTab(); updatePreview(); });
    $('.play-btn', content).onclick = () => start();
  }
  function renderTab() { tab === 'bot' ? renderBotTab() : tab === 'coach' ? renderCoachTab() : renderLocalTab(); }
  function updatePreview() { $('.play-preview', app).innerHTML = miniBoardHTML(fenOverride || Chess.START_FEN, setup.color === 'b' ? 'b' : 'w'); }

  async function start() {
    if (!(await ensureNoRunningGame())) return;
    Store.data.lastSetup = { ...setup };
    Store.save();
    const color = tab === 'local' ? 'w' : setup.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color;
    let startFen = fenOverride || null;
    if (startFen) { try { new Chess.Position(startFen); } catch (e) { toast('Ungültige Stellung'); return; } }
    if (tab === 'coach') { startNewGame({ mode: 'coach', coachElo: setup.coachElo, color, tc: 'none', rated: false, startFen }); return; }
    startNewGame({ mode: tab === 'local' ? 'local' : 'bot', botId: setup.bot, color, tc: setup.tc, rated: tab === 'bot' && setup.rated && !startFen, startFen, autoFlip: setup.autoFlip });
  }

  $$('.tab', app).forEach(t => t.onclick = () => { tab = t.dataset.tab; $('.play-title span', app).textContent = TAB_TITLES[tab]; $$('.tab', app).forEach(x => x.classList.toggle('active', x === t)); renderHero(); renderTab(); });
  renderHero();
  renderTab();
}

async function ensureNoRunningGame() {
  if (Session && Session.status === 'playing' && Session.moves.length >= 1) {
    const rated = Session.rated && Session.moves.length >= 2;
    const ok = await confirmDialog(rated ? 'Es läuft noch eine gewertete Partie. Aufgeben und neue Partie starten?' : 'Es läuft noch eine Partie. Abbrechen und neue Partie starten?', rated ? 'Aufgeben' : 'Neue Partie');
    if (!ok) return false;
    if (rated) Session.finish(Session.color === 'w' ? '0-1' : '1-0', 'Aufgabe');
    else { Session.destroy(); Store.data.current = null; Store.save(); }
  } else if (Session) Session.destroy();
  Session = null;
  return true;
}

function startNewGame(cfg) {
  engine.cancel();
  if (Session) Session.destroy();
  Session = new GameSession(cfg);
  Session.saveCurrent();
  Sound.play('start');
  Router.go('game');
}

/* ---------------------------- Partie-Seite ------------------------------ */
function renderGame(app) {
  if (!Session && Store.data.current) {
    try { Session = GameSession.restore(Store.data.current); } catch (e) { console.error(e); Store.data.current = null; }
  }
  const s = Session;
  if (!s) { Router.go('play'); return; }
  s.paused = false; s.lastTick = performance.now();
  let viewPly = null; // null = live
  let orientation = s.mode === 'local' ? (s.cfg.autoFlip ? s.turn : 'w') : s.color;
  let hintArrow = null;

  app.innerHTML = `
    <div class="game-layout">
      <div class="board-col">
        <div class="player-bar top"></div>
        <div class="board-row">${S().evalBar && !s.rated ? evalBarHTML() : ''}<div class="board-container"></div></div>
        <div class="player-bar bottom"></div>
      </div>
      <div class="side-panel game-panel">
        <div class="gp-tabs">
          <span class="gp-tab active">${ICONS.pawn}<span>Spielen</span></span>
          <a class="gp-tab" href="#play">${ICONS.plus}<span>Neue Partie</span></a>
          <a class="gp-tab" href="#archive">${ICONS.list}<span>Partien</span></a>
        </div>
        <div class="gp-bot"></div>
        <div class="gp-head"></div>
        <div class="opening-name"></div>
        <div class="movelist"></div>
        <div class="gp-over"></div>
        <div class="gp-toolbar">
          <div class="tb-left"></div>
          <div class="tb-right">
            <button class="tb-btn" data-nav="first" title="Anfang (↑)">${ICONS.first}</button>
            <button class="tb-btn" data-nav="prev" title="Zurück (←)">${ICONS.prev}</button>
            <button class="tb-btn" data-nav="next" title="Vor (→)">${ICONS.next}</button>
            <button class="tb-btn" data-nav="last" title="Aktuell (↓)">${ICONS.last}</button>
          </div>
        </div>
      </div>
    </div>`;
  const board = new ChessBoard($('.board-container', app), {
    orientation, coords: S().coords, showLegal: S().legal, autoQueen: S().autoQueen, animMs: S().anim ? 160 : 0,
    onMove: (uci) => {
      hintArrow = null;
      if (s.status === 'playing' && s.mode !== 'local' && !s.isPlayerTurn()) {
        premove = uci; Sound.play('move'); refreshBoard(false); return;
      }
      const rec = s.makeMove(uci);
      if (!rec) refresh(false);
    },
    onClickEmpty: () => { if (premove) { premove = null; refreshBoard(false); } },
  });
  let premove = null;
  /** Mögliche Vorauszüge: Züge, als wäre der Spieler am Zug (ohne Schachprüfung) */
  function premoveList() {
    try {
      const parts = s.pos.fen().split(' ');
      parts[1] = s.color; parts[3] = '-';
      const p = new Chess.Position(parts.join(' '));
      return p.genMoves(false).map(m => uciToObj(p, m));
    } catch (e) { return []; }
  }
  function tryPremove() {
    if (!premove || s.status !== 'playing' || !s.isPlayerTurn()) return;
    const u = premove; premove = null;
    if (s.pos.moveFromUci(u)) setTimeout(() => { if (s.status === 'playing' && s.isPlayerTurn()) s.makeMove(u); }, 60);
    else refreshBoard(false);
  }
  const evalEl = $('.eval-bar', app);

  function playerBarHTML(color) {
    const mat = materialInfo(viewPly === null ? s.pos.fen() : s.moves[viewPly] ? s.moves[viewPly].fen : s.startFen, s.startFen);
    const isPlayer = s.mode === 'local' || color === s.color;
    let name, rating, av;
    if (s.mode === 'local') { name = color === 'w' ? 'Weiß' : 'Schwarz'; rating = ''; av = avatarHTML(color === 'w' ? '♔' : '♚', color === 'w' ? '#ddd' : '#333'); }
    else if (isPlayer) {
      name = esc(Store.data.profile.name); av = playerAvatar();
      const r = s.ratingChange ? s.ratingChange.after : Rating.get(s.cat);
      rating = s.rated || s.mode === 'bot' ? `(${r}${Rating.provisional(s.cat) && !s.ratingChange ? '?' : ''})` : '';
      if (s.ratingChange) rating += ` <span class="${s.ratingChange.delta >= 0 ? 'pos' : 'neg'}">${s.ratingChange.delta >= 0 ? '+' : ''}${s.ratingChange.delta}</span>`;
    } else { name = s.bot.name; av = avatarHTML(s.bot.avatar, s.bot.color); rating = `(${s.bot.elo})`; }
    const capt = capturedHTML(mat.captured[color], color === 'w' ? 'b' : 'w', color === 'w' ? mat.diff : -mat.diff);
    const thinking = !isPlayer && s.thinking ? '<span class="thinking">denkt nach<span>.</span><span>.</span><span>.</span></span>' : '';
    const clock = s.clock ? `<div class="clock ${color} ${s.turn === color && s.status === 'playing' && s.started ? 'active' : ''}" data-clock="${color}">${CLOCK_ICON}<span class="clk-t">${fmtClock(s.clock[color])}</span></div>` : '';
    const flag = !isPlayer && s.bot ? '<span class="pb-flag bot-tag">BOT</span>' : '';
    return `<div class="pb-left">${av}<div class="pb-info"><div class="pb-name">${name} <span class="pb-rating">${rating}</span>${flag}${thinking}</div>${capt}</div></div>${clock}`;
  }

  function refreshBars() {
    const top = orientation === 'w' ? 'b' : 'w';
    $('.player-bar.top', app).innerHTML = playerBarHTML(top);
    $('.player-bar.bottom', app).innerHTML = playerBarHTML(top === 'w' ? 'b' : 'w');
  }
  function refreshClocks() {
    if (!s.clock) return;
    $$('[data-clock]', app).forEach(el => {
      const c = el.dataset.clock;
      el.querySelector('.clk-t').textContent = fmtClock(s.clock[c]);
      el.classList.toggle('active', s.turn === c && s.status === 'playing' && s.started);
      el.classList.toggle('low', s.clock[c] < 20000);
    });
  }

  function refreshBoard(animate) {
    const live = viewPly === null;
    const idx = live ? s.moves.length - 1 : viewPly;
    const fen = idx >= 0 ? s.moves[idx].fen : s.startFen;
    const last = idx >= 0 ? [s.moves[idx].from, s.moves[idx].to] : null;
    const p = live ? s.pos : new Chess.Position(fen);
    const check = p.inCheck() ? Chess.sqName(p.kings[p.turn >> 3]) : null;
    const canMove = live && s.status === 'playing' && s.isPlayerTurn();
    const canPre = live && s.status === 'playing' && !s.isPlayerTurn() && s.mode !== 'local';
    if (s.mode === 'local' && s.cfg.autoFlip && live && s.status === 'playing') { orientation = s.turn; board.setOrientation(orientation); }
    board.setPosition(fen, { lastMove: last, check, animate, legal: canMove ? s.legalList() : canPre ? premoveList() : [], movable: canMove ? (s.mode === 'local' ? s.turn : s.color) : canPre ? s.color : null });
    board.setMarks(premove && live ? { [premove.slice(0, 2)]: 'premove', [premove.slice(2, 4)]: 'premove' } : {});
    updateBadge();
    board.setAutoArrows(hintArrow && live ? [hintArrow] : []);
    if (evalEl) updateGameEval(fen);
  }
  /** Bewertungssymbol des gerade angezeigten Zugs auf dem Zielfeld */
  function updateBadge() {
    const idx = viewPly === null ? s.moves.length - 1 : viewPly;
    const cls = s.gradingOn() && idx >= 0 ? s.liveClasses[idx] : null;
    if (cls && CLASSIF[cls]) board.setBadge(s.moves[idx].to, clsIconSVG(cls), 'cls-badge');
    else board.setBadge(null);
  }
  let evalTok = 0;
  async function updateGameEval(fen) {
    const t = ++evalTok;
    const r = await quickEval(fen);
    if (t === evalTok && r) updateEvalBar(evalEl, r.white, r.mate, orientation);
  }

  function refreshMoves() {
    const cur = viewPly === null ? s.moves.length - 1 : viewPly;
    const p = new Chess.Position(s.startFen);
    const ml = $('.movelist', app);
    ml.innerHTML = moveListHTML(s.moves, cur, p.turn === Chess.WHITE ? 'w' : 'b', p.fullmove, s.gradingOn() ? s.liveClasses : null);
    const c = $('.mv.cur', ml); if (c) c.scrollIntoView({ block: 'nearest' }); else ml.scrollTop = ml.scrollHeight;
    $$('.mv[data-ply]', ml).forEach(el => el.onclick = () => { setView(+el.dataset.ply); });
    const name = s.startFen === Chess.START_FEN ? Book.name(s.moves.map(m => m.uci)) : null;
    $('.opening-name', app).textContent = name ? '📖 ' + name : '';
  }

  function refreshHead() {
    const head = $('.gp-head', app);
    let txt;
    if (s.status === 'over') {
      const res = s.score === 1 ? '🏆 Gewonnen' : s.score === 0 ? 'Verloren' : s.score === 0.5 ? '½ Remis' : (s.result === '1-0' ? 'Weiß gewinnt' : s.result === '0-1' ? 'Schwarz gewinnt' : 'Remis');
      txt = `<div class="status over">${res} <small>· ${esc(s.reason)}</small></div>`;
    } else {
      const who = s.mode === 'local' ? (s.turn === 'w' ? 'Weiß' : 'Schwarz') + ' ist am Zug' : s.isPlayerTurn() ? 'Du bist am Zug' : `${s.bot.name} ist am Zug`;
      txt = `<div class="status">${who}</div>`;
    }
    const mode = s.mode === 'practice' ? `🎓 Übung: ${esc((PRACTICE.find(p => p.id === s.cfg.practiceId) || {}).name || '')}` : s.mode === 'local' ? '👥 Lokale Partie' : s.mode === 'coach' ? `🎓 Coach-Partie · Stufe ${s.bot.elo} · Ungewertet` : `${CATEGORIES[s.cat].icon} ${s.tc.label} · ${s.rated ? 'Gewertet' : 'Ungewertet'}`;
    head.innerHTML = `${txt}<div class="gp-mode">${mode}</div>`;
  }

  function refreshChat() {
    const el = $('.gp-bot', app);
    if (!s.bot) { el.style.display = 'none'; return; }
    const last = s.chat.filter(c => c.who === 'bot').slice(-1)[0];
    const canUndo = last && last.action === 'takeback' && s.status === 'playing' && s.moves.length - 1 - last.ply <= 1 && s.moves.length > last.ply;
    el.classList.toggle('coach-mode', s.mode === 'coach');
    el.innerHTML = `${avatarHTML(s.bot.avatar, s.bot.color, 'xl')}<div class="gp-bot-info"><div class="gp-bot-name">${esc(s.bot.name)} <span class="muted">(${s.bot.elo})</span></div>${last ? `<div class="bubble" key="${last.t}">${last.cls ? clsIconHTML(last.cls) + ' ' : ''}${esc(last.text)}${canUndo ? `<button class="bubble-btn" data-undo>↶ Zug zurücknehmen</button>` : ''}</div>` : ''}</div>`;
    const ub = $('[data-undo]', el);
    if (ub) ub.onclick = () => action('takeback');
  }

  function refreshActions() {
    const tb = $('.tb-left', app), over = $('.gp-over', app);
    if (s.status === 'over') {
      tb.innerHTML = `<button class="tb-btn" data-act="flip" title="Brett drehen (F)">${ICONS.flip}</button><button class="tb-btn" data-act="pgn" title="PGN kopieren">${ICONS.copy}</button>`;
      over.innerHTML = `<button class="btn big" data-act="review">${ICONS.star} Partie-Review</button>
        <div class="btn-row"><button class="btn secondary" data-act="rematch">${s.mode === 'local' ? 'Neue Partie' : s.mode === 'practice' ? 'Nochmal' : 'Revanche'}</button><button class="btn secondary" data-act="new">Neuer Bot</button></div>`;
    } else {
      over.innerHTML = '';
      const canAbort = s.moves.length < 2 && s.mode === 'bot';
      const helps = s.mode === 'local' || !s.rated;
      tb.innerHTML = `
        <button class="tb-btn" data-act="draw" title="Remis anbieten">½</button>
        ${canAbort ? `<button class="tb-btn" data-act="abort" title="Partie abbrechen">${ICONS.x}</button>` : `<button class="tb-btn" data-act="resign" title="Aufgeben">${ICONS.flag}</button>`}
        ${helps ? `<button class="tb-btn" data-act="takeback" title="Zug zurücknehmen">${ICONS.undo}</button>` : ''}
        ${helps && s.mode !== 'local' ? `<button class="tb-btn" data-act="hint" title="Tipp">${ICONS.bulb}</button>` : ''}
        <button class="tb-btn ${S().liveGrade ? 'on' : ''}" data-act="livegrade" title="Zugbewertung live an/aus">${ICONS.star}</button>
        <button class="tb-btn" data-act="flip" title="Brett drehen (F)">${ICONS.flip}</button>`;
    }
    $$('[data-act]', tb).forEach(b => b.onclick = () => action(b.dataset.act));
    $$('[data-act]', over).forEach(b => b.onclick = () => action(b.dataset.act));
  }

  async function action(act) {
    if (act === 'flip') { orientation = orientation === 'w' ? 'b' : 'w'; board.setOrientation(orientation); refreshBars(); refreshClocks(); if (evalEl) refreshBoard(false); return; }
    if (act === 'livegrade') {
      S().liveGrade = !S().liveGrade; Store.save();
      toast(S().liveGrade ? 'Zugbewertung live: an' : 'Zugbewertung live: aus');
      if (S().liveGrade) s.liveGrade();
      refreshMoves(); updateBadge(); refreshActions();
      return;
    }
    if (act === 'review') { Router.go('review/' + s.record.id); return; }
    if (act === 'pgn') { copyText(s.pgn()); return; }
    if (act === 'new') { Router.go('play'); return; }
    if (act === 'rematch') {
      const cfg = { ...s.cfg };
      if (s.mode === 'bot' && Store.data.lastSetup.color === 'random') cfg.color = s.color === 'w' ? 'b' : 'w';
      startNewGame(cfg); return;
    }
    if (s.status !== 'playing') return;
    if (act === 'resign') {
      if (S().confirmResign && !(await confirmDialog('Willst du wirklich aufgeben?', 'Aufgeben'))) return;
      if (s.status !== 'playing') return;
      if (s.mode === 'local') s.finish(s.turn === 'w' ? '0-1' : '1-0', (s.turn === 'w' ? 'Weiß' : 'Schwarz') + ' gibt auf');
      else s.finish(s.color === 'w' ? '0-1' : '1-0', 'Aufgabe');
    }
    if (act === 'abort') { s.finish('*', 'Abgebrochen'); Session = null; toast('Partie abgebrochen'); Router.go('play'); return; }
    if (act === 'takeback') { viewPly = null; hintArrow = null; premove = null; if (!s.takeback()) toast('Zurücknehmen nicht möglich'); return; }
    if (act === 'hint') {
      if (!s.isPlayerTurn()) { toast('Warte, bis du am Zug bist.'); return; }
      toast('Suche besten Zug…', 1200);
      const r = await engine.request('search', { fen: s.startFen, moves: s.moves.map(m => m.uci), timeMs: 1200 });
      if (!r || !r.move || s.status !== 'playing') return;
      s.hints++;
      hintArrow = { from: r.move.slice(0, 2), to: r.move.slice(2, 4), color: 'hint' };
      viewPly = null; refreshBoard(false);
      return;
    }
    if (act === 'draw') {
      if (s.mode === 'local') {
        if (await confirmDialog('Remis vereinbaren?', 'Remis')) s.finish('1/2-1/2', 'Remis vereinbart');
        return;
      }
      if (s.moves.length < 10) { s.say('Wir haben doch gerade erst angefangen!'); return; }
      const r = await engine.request('search', { fen: s.startFen, moves: s.moves.map(m => m.uci), timeMs: 500 });
      if (!r || s.status !== 'playing') return;
      const botEval = (s.color === 'w' ? -r.white : r.white); // aus Sicht des Bots
      const accept = botEval < -60 || (Math.abs(botEval) < 40 && s.moves.length > 50) || (r.mate !== null && ((s.color === 'w') === (r.mate > 0)));
      if (accept) { s.say('Einverstanden, Remis.'); s.finish('1/2-1/2', 'Remis vereinbart'); }
      else s.say(['Nein danke, ich spiele weiter.', 'Remis? Nicht in dieser Stellung!', 'Ich lehne ab.'][Math.floor(Math.random() * 3)]);
    }
  }

  function setView(ply) {
    if (ply >= s.moves.length - 1) viewPly = null;
    else viewPly = Math.max(-1, ply);
    refreshBoard(false); refreshMoves(); refreshBars(); refreshClocks();
  }

  $$('[data-nav]', app).forEach(b => b.onclick = () => nav(b.dataset.nav));
  function nav(d) {
    const cur = viewPly === null ? s.moves.length - 1 : viewPly;
    if (d === 'flip') { action('flip'); return; }
    if (d === 'first') setView(-1);
    if (d === 'prev') setView(cur - 1);
    if (d === 'next') { if (viewPly !== null) setView(cur + 1); }
    if (d === 'last') setView(s.moves.length);
    if (viewPly !== null) { const mv = s.moves[viewPly + 1]; if (mv && d !== 'first') Sound.forMove(mv.san); }
  }
  const onKey = e => {
    if (e.target.matches('input,textarea')) return;
    if (e.key === 'ArrowLeft') { nav('prev'); e.preventDefault(); }
    if (e.key === 'ArrowRight') { nav('next'); e.preventDefault(); }
    if (e.key === 'ArrowUp') { nav('first'); e.preventDefault(); }
    if (e.key === 'ArrowDown') { nav('last'); e.preventDefault(); }
    if (e.key === 'f' || e.key === 'F') action('flip');
  };
  document.addEventListener('keydown', onKey);

  function refresh(animate) { refreshHead(); refreshBars(); refreshClocks(); refreshBoard(animate); refreshMoves(); refreshChat(); refreshActions(); }

  const listener = (type) => {
    if (type === 'clock') { refreshClocks(); return; }
    if (type === 'chat') { refreshChat(); return; }
    if (type === 'grade') { refreshMoves(); updateBadge(); return; }
    if (type === 'thinking') { refreshBars(); refreshClocks(); return; }
    if (type === 'move') { viewPly = null; refresh(true); tryPremove(); return; }
    if (type === 'over') { refresh(false); setTimeout(() => showResultModal(s), 450); return; }
  };
  s.listeners = [listener];
  refresh(false);
  if (s.status === 'playing' && !s.isPlayerTurn() && !s.thinking) s.botTurn();

  return {
    destroy() {
      board.destroy();
      document.removeEventListener('keydown', onKey);
      s.listeners = [];
      s.paused = true;
    }
  };
}

const evalCache = new Map();
async function quickEval(fen) {
  if (evalCache.has(fen)) return evalCache.get(fen);
  const r = await engine.request('search', { fen, timeMs: 350 });
  if (r) evalCache.set(fen, r);
  return r;
}

function showResultModal(s) {
  if (Router.current !== 'game' || Session !== s) return;
  if (s.reason === 'Abgebrochen') { toast('Partie abgebrochen'); return; }
  let title, cls;
  if (s.mode === 'local') { title = s.result === '1-0' ? 'Weiß gewinnt!' : s.result === '0-1' ? 'Schwarz gewinnt!' : 'Remis'; cls = 'draw'; }
  else if (s.mode === 'practice') { title = s.score === 1 ? 'Übung geschafft! 🎉' : 'Nicht geschafft'; cls = s.score === 1 ? 'win' : 'loss'; }
  else { title = s.score === 1 ? 'Du hast gewonnen!' : s.score === 0 ? (s.bot.name + ' hat gewonnen') : 'Remis'; cls = s.score === 1 ? 'win' : s.score === 0 ? 'loss' : 'draw'; }
  const rc = s.ratingChange;
  const ratingHtml = rc ? `<div class="rating-change"><span class="rc-cat">${CATEGORIES[s.cat].icon} ${CATEGORIES[s.cat].name}</span><span class="rc-val">${rc.after}</span><span class="${rc.delta >= 0 ? 'pos' : 'neg'}">${rc.delta >= 0 ? '▲ +' : '▼ '}${rc.delta}</span></div>` : (s.mode === 'bot' ? '<div class="muted small">Ungewertete Partie</div>' : '');
  const me = s.mode === 'local' ? avatarHTML('♔', '#ddd', 'lg') : playerAvatar('lg');
  const opp = s.bot ? avatarHTML(s.bot.avatar, s.bot.color, 'lg') : avatarHTML('♚', '#333', 'lg');
  if (s.score === 1) confetti();
  const m = modal(`
    <div class="result-modal ${cls}">
      <div class="result-head"><h2>${title}</h2><div class="muted">durch ${esc(s.reason)}</div></div>
      <div class="result-players"><div>${me}<div>${s.mode === 'local' ? 'Weiß' : esc(Store.data.profile.name)}</div></div><div class="result-score">${s.result === '1/2-1/2' ? '½ – ½' : s.result.replace('-', ' – ')}</div><div>${opp}<div>${s.bot ? s.bot.name : 'Schwarz'}</div></div></div>
      ${ratingHtml}
      ${s.bot ? `<div class="speech">${esc(s.chat[s.chat.length - 1].text)}</div>` : ''}
      <div class="btn-col">
        <button class="btn big" data-a="review">${ICONS.star} Partie-Review</button>
        <div class="btn-row"><button class="btn secondary" data-a="rematch">↻ ${s.mode === 'practice' ? 'Nochmal' : 'Revanche'}</button><button class="btn secondary" data-a="new">${s.mode === 'practice' ? 'Alle Übungen' : 'Neuer Bot'}</button></div>
      </div>
    </div>`);
  m.el.querySelector('[data-a=review]').onclick = () => { m.close(); Router.go('review/' + s.record.id); };
  m.el.querySelector('[data-a=rematch]').onclick = () => {
    m.close();
    const cfg = { ...s.cfg };
    if (s.mode === 'bot' && Store.data.lastSetup.color === 'random') cfg.color = s.color === 'w' ? 'b' : 'w';
    startNewGame(cfg);
  };
  m.el.querySelector('[data-a=new]').onclick = () => { m.close(); Router.go(s.mode === 'practice' ? 'learn' : 'play'); };
}

function copyText(t) {
  const done = () => toast('In die Zwischenablage kopiert');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t));
  else fallbackCopy(t);
  function fallbackCopy(x) {
    const ta = document.createElement('textarea'); ta.value = x; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Kopieren fehlgeschlagen'); }
    ta.remove();
  }
}
