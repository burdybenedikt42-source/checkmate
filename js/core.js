/* =========================================================================
   Kern: Hilfsfunktionen, Speicher, Wertungen, Sound, Engine-Worker,
   Eröffnungsbuch, Router, Modals und gemeinsame UI-Bausteine
   ========================================================================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fmtClock(ms) {
  if (ms <= 0) return '0:00';
  const s = ms / 1000;
  if (s < 10) return `0:0${Math.floor(s)}.${Math.floor((ms % 1000) / 100)}`;
  if (s < 20) return `0:${Math.floor(s)}.${Math.floor((ms % 1000) / 100)}`;
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  return `${m}:${String(ss).padStart(2, '0')}`;
}
function fmtDate(t) {
  const d = new Date(t);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function fmtDateTime(t) {
  const d = new Date(t);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
function figurine(san, color) {
  const map = color === 'b' ? { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' } : { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  return san.replace(/^[KQRBN]/, c => `<span class="fig">${map[c]}</span>`).replace(/=([QRBN])/, (_, c) => `=<span class="fig">${map[c]}</span>`);
}

/* ---------------------------- Speicher ---------------------------------- */
const CAT_KEYS = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle'];
function defaultData() {
  const ratings = {};
  for (const c of CAT_KEYS) ratings[c] = { r: 800, games: 0, best: 800, history: [] };
  return {
    version: 1,
    profile: { name: 'Spieler', avatar: '♟️', created: Date.now(), onboarded: false },
    ratings,
    games: [],
    puzzles: { solved: {}, failed: {}, attempts: 0, correct: 0, streak: 0, bestStreak: 0, rush: { '3': 0, '5': 0, survival: 0 }, daily: {} },
    settings: { boardTheme: 'green', pieceTheme: 'cburnett', liveGrade: false, sound: true, coords: true, legal: true, anim: true, autoQueen: false, evalBar: false, confirmResign: true, pieceSize: 'normal' },
    beaten: {},
    practice: {},
    achievements: {},
    activity: {},
    coords: { w: 0, b: 0 },
    current: null,
    lastSetup: { bot: 'lena', color: 'random', tc: '10+0', rated: true },
  };
}
const Store = {
  KEY: 'schacharena-v1',
  data: null,
  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      const d = raw ? JSON.parse(raw) : null;
      this.data = Object.assign(defaultData(), d || {});
      const def = defaultData();
      for (const k of ['settings', 'puzzles', 'profile', 'lastSetup']) this.data[k] = Object.assign(def[k], this.data[k] || {});
      for (const c of CAT_KEYS) if (!this.data.ratings[c]) this.data.ratings[c] = def.ratings[c];
    } catch (e) { console.warn(e); this.data = defaultData(); }
  },
  save() {
    this.saveRaw();
    // Nach jeder Speicherung (kurz verzögert) auf neue Erfolge prüfen
    if (typeof checkAchievements === 'function') { clearTimeout(this._ach); this._ach = setTimeout(() => checkAchievements(), 700); }
  },
  saveRaw() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); }
    catch (e) {
      // Speicher voll: älteste Analysen entfernen
      for (const g of this.data.games.slice(100)) g.review = null;
      try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e2) { toast('Speicher voll – bitte alte Partien löschen.'); }
    }
  }
};
const S = () => Store.data.settings;

/* ---------------------------- Wertung ----------------------------------- */
const Rating = {
  expected(a, b) { return 1 / (1 + Math.pow(10, (b - a) / 400)); },
  k(cat) { const g = Store.data.ratings[cat].games; return g < 10 ? 40 : g < 30 ? 32 : 20; },
  /** Wertung aktualisieren. score: 1/0.5/0 */
  update(cat, oppRating, score) {
    const R = Store.data.ratings[cat];
    const before = R.r;
    let delta = Math.round(this.k(cat) * (score - this.expected(before, oppRating)));
    if (score === 1 && delta < 1) delta = 1;
    if (score === 0 && delta > -1) delta = -1;
    R.r = Math.max(100, before + delta);
    R.games++;
    R.best = Math.max(R.best || 0, R.r);
    R.history.push({ t: Date.now(), r: R.r });
    if (R.history.length > 500) R.history.shift();
    return { before, after: R.r, delta: R.r - before };
  },
  get(cat) { return Store.data.ratings[cat].r; },
  provisional(cat) { return Store.data.ratings[cat].games < 10; }
};

/* ---------------------------- Sound ------------------------------------- */
const Sound = {
  ctx: null,
  init() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } },
  noise(t0, dur, freq, gain, q = 1.2) {
    const c = this.ctx, len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(c.destination); src.start(t0);
  },
  tone(t0, dur, freq, gain, type = 'sine') {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  play(type) {
    if (!S().sound) return;
    this.init(); if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime + 0.01;
    switch (type) {
      case 'move': this.noise(t, 0.07, 1400, 2.2); this.tone(t, 0.05, 240, 0.12, 'triangle'); break;
      case 'capture': this.noise(t, 0.09, 900, 3.5, 0.8); this.noise(t + 0.03, 0.08, 2200, 1.6); this.tone(t, 0.06, 180, 0.15, 'triangle'); break;
      case 'castle': this.noise(t, 0.06, 1400, 2); this.noise(t + 0.11, 0.06, 1200, 2); break;
      case 'check': this.noise(t, 0.07, 1400, 2); this.tone(t + 0.02, 0.18, 880, 0.12, 'square'); this.tone(t + 0.02, 0.18, 660, 0.06, 'sine'); break;
      case 'promote': this.noise(t, 0.07, 1400, 2); this.tone(t, 0.12, 660, 0.12); this.tone(t + 0.09, 0.18, 990, 0.12); break;
      case 'start': this.tone(t, 0.25, 523, 0.12); this.tone(t + 0.12, 0.3, 784, 0.12); break;
      case 'end': this.tone(t, 0.3, 784, 0.12); this.tone(t + 0.15, 0.3, 659, 0.12); this.tone(t + 0.3, 0.5, 523, 0.14); break;
      case 'win': this.tone(t, 0.2, 523, 0.12); this.tone(t + 0.12, 0.2, 659, 0.12); this.tone(t + 0.24, 0.45, 1046, 0.14); break;
      case 'correct': this.tone(t, 0.15, 660, 0.12); this.tone(t + 0.1, 0.25, 990, 0.12); break;
      case 'wrong': this.tone(t, 0.25, 200, 0.14, 'sawtooth'); this.tone(t + 0.12, 0.3, 150, 0.12, 'sawtooth'); break;
      case 'lowtime': this.tone(t, 0.12, 1200, 0.08, 'square'); break;
      case 'illegal': this.tone(t, 0.12, 140, 0.12, 'square'); break;
    }
  },
  forMove(san) {
    if (san.includes('=')) this.play('promote');
    else if (san.includes('+') || san.includes('#')) this.play('check');
    else if (san.startsWith('O-O')) this.play('castle');
    else if (san.includes('x')) this.play('capture');
    else this.play('move');
  }
};

/* ---------------------------- Engine-Worker ----------------------------- */
// Diese Funktion läuft im Worker (oder als Ersatz im Hauptthread)
function engineWorkerHandler(msg, post) {
  const { id, type, data } = msg;
  if (type === 'ping') { post({ id, done: true, result: 'pong' }); return; }
  const pos = new Chess.Position(data.fen);
  if (data.moves && type !== 'review') for (const u of data.moves) { const m = pos.moveFromUci(u); if (!m) break; pos.makeMove(m); }
  const MB = Engine.MATE_BOUND, MATE = Engine.MATE;
  const fmt = (r, p) => {
    const sign = p.turn === Chess.WHITE ? 1 : -1;
    let mate = null;
    if (Math.abs(r.score) > MB) mate = Math.sign(r.score) * Math.ceil((MATE - Math.abs(r.score)) / 2) * sign;
    return { move: r.move ? p.uci(r.move) : null, score: r.score, white: r.score * sign, mate, depth: r.depth, pv: (r.pv || []).map(m => p.uci(m)), nodes: r.nodes };
  };
  if (type === 'bot') {
    const r = Engine.botMove(pos, data.bot, data.timeBudget);
    post({ id, done: true, result: { move: r.move ? pos.uci(r.move) : null, score: r.score, bestScore: r.bestScore, depth: r.depth } });
  } else if (type === 'search') {
    const r = Engine.search(pos, { timeMs: data.timeMs || 1000, depth: data.depth, minDepth: data.minDepth, onInfo: data.stream ? (i => post({ id, info: fmt(i, pos) })) : null });
    post({ id, done: true, result: fmt(r, pos) });
  } else if (type === 'review') {
    const out = [];
    const n = data.moves.length;
    for (let i = 0; i <= n; i++) {
      const st = pos.status();
      let entry;
      if (st.over) {
        let white = 0, mate = null;
        if (st.reason === 'Schachmatt') { white = pos.turn === Chess.WHITE ? -MATE : MATE; mate = 0; }
        entry = { white, mate, best: null, over: true, legal: 0 };
      } else {
        const r = Engine.search(pos, { timeMs: data.timeMs || 400, minDepth: 4 });
        const f = fmt(r, pos);
        entry = { white: f.white, mate: f.mate, best: f.move, pv: f.pv.slice(0, 6), depth: f.depth, legal: st.legal.length };
      }
      out.push(entry);
      post({ id, info: { progress: (i + 1) / (n + 1) } });
      if (i < n) { const m = pos.moveFromUci(data.moves[i]); if (!m) break; pos.makeMove(m); }
    }
    post({ id, done: true, result: out });
  }
}

class EngineClient {
  constructor() { this.pending = new Map(); this.nextId = 1; this.fallback = false; this.create(); }
  create() {
    this.worker = null;
    if (this.fallback) return;
    try {
      const src = `${ChessModule.toString()}\nChessModule(self);\n${EngineModule.toString()}\nEngineModule(self);\n${engineWorkerHandler.toString()}\nself.onmessage=e=>engineWorkerHandler(e.data,m=>self.postMessage(m));`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.worker = new Worker(url);
      this.worker.onmessage = e => this.onMsg(e.data);
      this.worker.onerror = (e) => { console.warn('Worker-Fehler, nutze Hauptthread', e.message); this.useFallback(); };
    } catch (e) { console.warn('Worker nicht verfügbar, nutze Hauptthread', e); this.useFallback(); }
  }
  useFallback() {
    if (this.worker) { try { this.worker.terminate(); } catch (e) { } }
    this.worker = null; this.fallback = true;
    for (const [id, p] of this.pending) if (!p.sent || p.viaWorker) this.dispatch(p.msg);
  }
  dispatch(msg) {
    const p = this.pending.get(msg.id);
    if (this.worker) { p.viaWorker = true; this.worker.postMessage(msg); }
    else { p.viaWorker = false; setTimeout(() => { if (this.pending.has(msg.id)) engineWorkerHandler(msg, m => this.onMsg(m)); }, 30); }
    p.sent = true;
  }
  onMsg(m) {
    const p = this.pending.get(m.id);
    if (!p) return;
    if (m.info && p.onInfo) p.onInfo(m.info);
    if (m.done) { this.pending.delete(m.id); p.resolve(m.result); }
  }
  request(type, data, onInfo) {
    const id = this.nextId++;
    const msg = { id, type, data };
    return new Promise(resolve => {
      this.pending.set(id, { resolve, onInfo, msg });
      this.dispatch(msg);
    });
  }
  /** Alle laufenden Berechnungen abbrechen */
  cancel() {
    for (const [, p] of this.pending) p.resolve(null);
    this.pending.clear();
    if (this.worker) { this.worker.terminate(); this.create(); }
  }
}
let engine;
let liveEngine = null; // zweiter Worker nur für die Live-Zugbewertung

/* ---------------------------- Eröffnungsbuch ---------------------------- */
const Book = {
  lines: [],
  init() {
    for (const [name, san] of OPENINGS) {
      const p = new Chess.Position();
      const ucis = [];
      for (const s of san.split(' ')) { const m = p.moveFromSan(s); if (!m) break; ucis.push(p.uci(m)); p.makeMove(m); }
      this.lines.push({ name, moves: ucis });
    }
  },
  name(moves) {
    let best = null;
    for (const l of this.lines) {
      if (l.moves.length <= moves.length && l.moves.every((u, i) => moves[i] === u)) {
        if (!best || l.moves.length > best.moves.length) best = l;
      }
    }
    return best ? best.name : null;
  },
  /** Länge des Buchteils einer Zugfolge */
  depth(moves) {
    let d = 0;
    for (const l of this.lines) {
      let i = 0;
      while (i < l.moves.length && i < moves.length && l.moves[i] === moves[i]) i++;
      if (i > d) d = i;
    }
    return d;
  },
  next(moves) {
    const c = [];
    for (const l of this.lines) {
      if (l.moves.length > moves.length && moves.every((u, i) => l.moves[i] === u)) c.push(l.moves[moves.length]);
    }
    return c.length ? c[Math.floor(Math.random() * c.length)] : null;
  }
};

/* ---------------------------- UI-Helfer --------------------------------- */
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
function modal(html, opts = {}) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${opts.cls || ''}">${opts.noClose ? '' : '<button class="modal-x" aria-label="Schließen">✕</button>'}${html}</div>`;
  root.appendChild(wrap);
  const close = () => { wrap.remove(); opts.onClose && opts.onClose(); };
  if (!opts.noClose) {
    wrap.querySelector('.modal-x').onclick = close;
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  }
  return { el: wrap.querySelector('.modal'), close };
}
function confirmDialog(text, yes = 'Ja', no = 'Abbrechen') {
  return new Promise(res => {
    const m = modal(`<h3>${text}</h3><div class="btn-row"><button class="btn secondary" data-a="no">${no}</button><button class="btn" data-a="yes">${yes}</button></div>`, { onClose: () => res(false) });
    m.el.querySelector('[data-a=yes]').onclick = () => { res(true); m.el.parentNode.remove(); };
    m.el.querySelector('[data-a=no]').onclick = () => { res(false); m.el.parentNode.remove(); };
  });
}

function avatarHTML(av, color, size = '') {
  return `<span class="avatar ${size}" style="background:${color || '#555'}">${av}</span>`;
}
function playerAvatar(size = '') { return avatarHTML(Store.data.profile.avatar, '#4d6b3a', size); }

function botById(id) { return BOTS.find(b => b.id === id); }

/** Bewertung formatieren */
function fmtEval(white, mate) {
  if (mate !== null && mate !== undefined) return mate === 0 ? '#' : (mate > 0 ? 'M' + mate : '-M' + Math.abs(mate));
  const v = white / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}
function evalBarHTML() {
  return `<div class="eval-bar"><div class="eval-fill"></div><span class="eval-text"></span></div>`;
}
function updateEvalBar(el, white, mate, orientation) {
  if (!el) return;
  let pct;
  if (mate !== null && mate !== undefined) pct = mate > 0 || (mate === 0 && white > 0) ? 100 : 0;
  else pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * white)) - 1);
  pct = clamp(pct, 2, 98);
  if (mate === 0) pct = white > 0 ? 100 : 0;
  const fill = el.querySelector('.eval-fill'), txt = el.querySelector('.eval-text');
  el.classList.toggle('flipped', orientation === 'b');
  fill.style.height = pct + '%';
  const s = fmtEval(white, mate).replace('+', '');
  txt.textContent = s;
  const whiteAhead = mate !== null && mate !== undefined ? (mate > 0 || (mate === 0 && white > 0)) : white >= 0;
  txt.className = 'eval-text ' + (whiteAhead ? 'w' : 'b');
}

/** Gewinnwahrscheinlichkeit aus Sicht von Weiß (0..100) */
function winPct(white, mate) {
  if (mate !== null && mate !== undefined) return (mate > 0 || (mate === 0 && white > 0)) ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * white)) - 1);
}

/** Zugliste rendern. moves: [{san, cls?}], current: Index des aktuellen Halbzugs (-1 = Start) */
function moveListHTML(moves, current, startColor = 'w', startNum = 1, classes) {
  let html = '<div class="moves">';
  let num = startNum, i = 0;
  if (startColor === 'b' && moves.length) {
    html += `<div class="mrow"><span class="mnum">${num}.</span><span class="mv empty">…</span>${mvCell(moves[0], 0, current, 'b', classes)}</div>`;
    i = 1; num++;
  }
  for (; i < moves.length; i += 2) {
    html += `<div class="mrow"><span class="mnum">${num}.</span>${mvCell(moves[i], i, current, 'w', classes)}${moves[i + 1] ? mvCell(moves[i + 1], i + 1, current, 'b', classes) : '<span class="mv empty"></span>'}</div>`;
    num++;
  }
  return html + '</div>';
}
function mvCell(m, idx, current, col, classes) {
  const icon = classes && classes[idx] ? clsIconHTML(classes[idx]) : '';
  return `<span class="mv ${idx === current ? 'cur' : ''}" data-ply="${idx}">${icon}${figurine(m.san, col)}</span>`;
}

const CLASSIF = {
  brilliant: { name: 'Brillant', sym: '!!', color: '#26c2a3', shade: '#1a8a74' },
  great: { name: 'Großartig', sym: '!', color: '#749bbf', shade: '#4f7393' },
  best: { name: 'Bester Zug', sym: '★', color: '#81b64c', shade: '#5a8a2e' },
  excellent: { name: 'Exzellent', sym: '👍', color: '#96bc4b', shade: '#6d9130' },
  good: { name: 'Gut', sym: '✓', color: '#96af8b', shade: '#6e8763' },
  book: { name: 'Theorie', sym: '📖', color: '#a88865', shade: '#7d6145' },
  forced: { name: 'Erzwungen', sym: '→', color: '#97928c', shade: '#6d6964' },
  inaccuracy: { name: 'Ungenauigkeit', sym: '?!', color: '#f7c045', shade: '#c4911c' },
  mistake: { name: 'Fehler', sym: '?', color: '#ffa459', shade: '#cf7426' },
  miss: { name: 'Chance verpasst', sym: '✗', color: '#ff7769', shade: '#c9483b' },
  blunder: { name: 'Patzer', sym: '??', color: '#fa412d', shade: '#b8200f' },
};

/** Eigene Bewertungs-Plaketten (SVG): farbiger Kreis mit dunklerer Unterkante und weißem Zeichen */
const CLS_GLYPH = {
  brilliant: '<text x="6.6" y="12.9" font-size="10.5">!</text><text x="11.4" y="12.9" font-size="10.5">!</text>',
  great: '<text x="9" y="13" font-size="11.5">!</text>',
  inaccuracy: '<text x="7" y="12.7" font-size="9.5">?</text><text x="12" y="12.7" font-size="9.5">!</text>',
  mistake: '<text x="9" y="13" font-size="11.5">?</text>',
  blunder: '<text x="6.3" y="12.7" font-size="9.5">?</text><text x="11.7" y="12.7" font-size="9.5">?</text>',
  best: '<path d="M9 3.6l1.62 3.4 3.72.48-2.73 2.57.7 3.69L9 11.95l-3.31 1.79.7-3.69L3.66 7.48l3.72-.48z" fill="#fff"/>',
  excellent: '<path d="M4.3 8.2h2.1v5.6H4.3z" fill="#fff"/><path d="M7.2 8.2l2.4-3.9c.4-.6 1.4-.4 1.4.4v2.6h2.5c.8 0 1.4.7 1.2 1.5l-.9 3.8c-.1.6-.7 1-1.3 1H7.2z" fill="#fff"/>',
  good: '<path d="M5 9.3l2.7 2.6 5.3-5.4" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '<path d="M3.9 5.7c1.8-.7 3.5-.6 5.1.4 1.6-1 3.3-1.1 5.1-.4v7.4c-1.8-.7-3.5-.6-5.1.4-1.6-1-3.3-1.1-5.1-.4z" fill="#fff"/><path d="M9 6.2v7.3" stroke="CLR" stroke-width="1"/>',
  miss: '<path d="M5.8 5.8l6.4 6.4M12.2 5.8l-6.4 6.4" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
  forced: '<path d="M4.5 9h7.5M9.3 5.8L12.6 9l-3.3 3.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
};
function clsIconSVG(cls) {
  const c = CLASSIF[cls];
  if (!c) return '';
  const g = (CLS_GLYPH[cls] || '').replace('CLR', c.color);
  return `<svg class="cls-svg" viewBox="0 0 18 18"><circle cx="9" cy="9.8" r="8.2" fill="${c.shade}"/><circle cx="9" cy="9" r="8.2" fill="${c.color}"/><g font-family="Arial Black, Arial, sans-serif" font-weight="900" fill="#fff" text-anchor="middle">${g}</g></svg>`;
}
function clsIconHTML(cls) {
  const c = CLASSIF[cls];
  return c ? `<span class="cls-ico" title="${c.name}">${clsIconSVG(cls)}</span>` : '';
}

/** Material & geschlagene Figuren */
function countPieces(fen) {
  const pcs = parsePlacement(fen);
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const sq in pcs) { const p = pcs[sq]; if (p.type !== 'k') cnt[p.color][p.type]++; }
  return cnt;
}
function materialInfo(fen, baseFen) {
  const cnt = countPieces(fen);
  const init = countPieces(baseFen || Chess.START_FEN), val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const captured = { w: [], b: [] }; // von Weiß geschlagene (schwarze) Figuren usw.
  let mw = 0, mb = 0;
  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    mw += cnt.w[t] * val[t]; mb += cnt.b[t] * val[t];
    for (let i = 0; i < Math.max(0, init.b[t] - cnt.b[t]); i++) captured.w.push(t);
    for (let i = 0; i < Math.max(0, init.w[t] - cnt.w[t]); i++) captured.b.push(t);
  }
  return { captured, diff: mw - mb };
}
function capturedHTML(list, color, plus) {
  // list = Typen der geschlagenen Figuren der Farbe 'color'
  const order = ['p', 'n', 'b', 'r', 'q'];
  const sorted = list.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return `<span class="captured">${sorted.map(t => `<span class="cp piece-mini ${color}">${pieceInner(color, t)}</span>`).join('')}${plus > 0 ? `<span class="mat-plus">+${plus}</span>` : ''}</span>`;
}

/** Liniendiagramm als SVG */
function lineChartSVG(points, opts = {}) {
  const W = opts.w || 600, H = opts.h || 180, pad = 28;
  if (!points.length) return `<div class="empty-chart">Noch keine Daten</div>`;
  const ys = points.map(p => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (max - min < 40) { min -= 20; max += 20; }
  const x = i => pad + (points.length === 1 ? (W - 2 * pad) / 2 : i * (W - 2 * pad) / (points.length - 1));
  const y = v => H - pad + 6 - (v - min) / (max - min) * (H - 2 * pad);
  let d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  let area = d + ` L${x(points.length - 1)},${H - pad + 6} L${x(0)},${H - pad + 6} Z`;
  let grid = '';
  for (let k = 0; k <= 3; k++) {
    const v = min + (max - min) * k / 3, yy = y(v);
    grid += `<line x1="${pad}" x2="${W - pad}" y1="${yy}" y2="${yy}" class="grid"/><text x="${pad - 4}" y="${yy + 4}" text-anchor="end" class="axis">${Math.round(v)}</text>`;
  }
  return `<svg class="line-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}<path d="${area}" class="area"/><path d="${d}" class="line"/>${points.length < 40 ? points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="2.5" class="dot"><title>${p.label || ''} ${p.y}</title></circle>`).join('') : ''}</svg>`;
}

/* ---------------------------- Router ------------------------------------ */
const Router = {
  routes: {},
  current: null,
  page: null,
  register(name, fn) { this.routes[name] = fn; },
  go(hash) { if (location.hash === '#' + hash) this.render(); else location.hash = hash; },
  render() {
    const h = location.hash.replace(/^#/, '') || 'home';
    const [name, ...args] = h.split('/');
    const fn = this.routes[name] || this.routes.home;
    if (this.page && this.page.destroy) { try { this.page.destroy(); } catch (e) { console.error(e); } }
    this.page = null;
    this.current = name;
    $$('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.route === (name === 'review' ? 'archive' : name === 'rush' ? 'puzzles' : name)));
    const app = $('#app');
    app.innerHTML = '';
    app.className = 'page-' + name;
    window.scrollTo(0, 0);
    this.page = fn(app, args.map(decodeURIComponent)) || null;
    document.body.classList.remove('nav-open');
  }
};

function applyTheme() {
  document.body.dataset.board = S().boardTheme;
  document.body.dataset.psize = S().pieceSize;
  document.body.dataset.pieces = S().pieceTheme || 'classic';
}
