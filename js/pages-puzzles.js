/* =========================================================================
   Rätsel (gewertet), Tagesrätsel und Puzzle Rush
   ========================================================================= */
const PUZZLE_THEMES = ['Matt in 1', 'Matt in 2', 'Matt in 3', 'Gabel', 'Materialgewinn', 'Stiller Zug', 'Schach', 'Umwandlung'];

function dateKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function dailyPuzzle() {
  const key = dateKey();
  let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = PUZZLES.filter(p => p.rating >= 900 && p.rating <= 1900);
  const list = pool.length ? pool : PUZZLES;
  return list[h % list.length];
}
function pickPuzzle(theme, exclude) {
  const r = Rating.get('puzzle');
  const solved = Store.data.puzzles.solved;
  let pool = PUZZLES.filter(p => (!theme || p.themes.includes(theme)) && !solved[p.id] && p.id !== exclude);
  if (!pool.length) pool = PUZZLES.filter(p => (!theme || p.themes.includes(theme)) && p.id !== exclude);
  if (!pool.length) pool = PUZZLES;
  pool = pool.slice().sort((a, b) => Math.abs(a.rating - r) - Math.abs(b.rating - r));
  const top = pool.slice(0, 10);
  return top[Math.floor(Math.random() * top.length)];
}

class PuzzleRunner {
  constructor(board, cb) { this.board = board; this.cb = cb; this.timers = []; }
  load(p) {
    this.clearTimers();
    this.p = p;
    this.pos = new Chess.Position(p.fen);
    this.sol = p.moves.split(' ');
    this.step = 0; this.failed = false; this.done = false; this.hinted = false; this.locked = false;
    this.color = this.pos.turn === Chess.WHITE ? 'w' : 'b';
    this.board.setOrientation(this.color);
    this.lastMove = null;
    this.board.setMarks({});
    this.show(false);
  }
  clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; }
  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); }
  show(animate) {
    const p = this.pos;
    const check = p.inCheck() ? Chess.sqName(p.kings[p.turn >> 3]) : null;
    const can = !this.done && !this.locked && (p.turn === Chess.WHITE ? 'w' : 'b') === this.color;
    this.board.setPosition(p.fen(), { lastMove: this.lastMove, check, animate, legal: can ? p.legalMoves().map(m => uciToObj(p, m)) : [], movable: can ? this.color : null });
  }
  play(uci, animate = true) {
    const legal = this.pos.legalMoves();
    const m = this.pos.moveFromUci(uci);
    const san = this.pos.san(m, legal);
    this.pos.makeMove(m);
    this.lastMove = [uci.slice(0, 2), uci.slice(2, 4)];
    Sound.forMove(san);
    this.show(animate);
    return san;
  }
  handleMove(uci) {
    if (this.done || this.locked) return;
    const expected = this.sol[this.step];
    const m = this.pos.moveFromUci(uci);
    if (!m) return;
    let ok = uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && expected.length === 4);
    if (!ok) {
      this.pos.makeMove(m);
      const st = this.pos.status();
      if (st.over && st.reason === 'Schachmatt') ok = true;
      this.pos.unmakeMove();
    }
    this.board.setMarks({});
    if (ok) {
      this.play(uci, false);
      this.step++;
      const st = this.pos.status();
      if (this.step >= this.sol.length || st.over) { this.finish(); return; }
      this.cb.onStatus && this.cb.onStatus('correct-step');
      this.locked = true; this.show(false);
      this.later(() => {
        this.play(this.sol[this.step]); this.step++; this.locked = false; this.show(false);
        if (this.step >= this.sol.length) this.finish();
      }, 450);
    } else {
      // falscher Zug kurz zeigen, dann zurück
      const before = this.pos.fen();
      this.locked = true;
      this.pos.makeMove(m);
      this.board.setPosition(this.pos.fen(), { lastMove: [uci.slice(0, 2), uci.slice(2, 4)], legal: [], movable: null });
      this.board.setMarks({ [uci.slice(2, 4)]: 'wrong' });
      this.pos.unmakeMove();
      Sound.play('wrong');
      const first = !this.failed;
      this.failed = true;
      this.cb.onWrong && this.cb.onWrong(first);
      this.later(() => { this.board.setMarks({}); this.locked = false; if (!this.done) this.show(false); }, 650);
    }
  }
  finish() {
    this.done = true; this.locked = false;
    Sound.play('correct');
    this.board.setMarks({ [this.lastMove[1]]: 'right' });
    this.show(false);
    this.board.setMarks({ [this.lastMove[1]]: 'right' });
    this.cb.onSolved && this.cb.onSolved(!this.failed && !this.hinted);
  }
  hint() {
    if (this.done) return;
    const u = this.sol[this.step];
    if (!this.hinted) { this.hinted = true; this.board.setMarks({ [u.slice(0, 2)]: 'hint' }); this.cb.onHint && this.cb.onHint(1); }
    else { this.board.setAutoArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'hint' }]); this.cb.onHint && this.cb.onHint(2); }
  }
  async showSolution() {
    if (this.done) return;
    this.hinted = true; this.locked = true;
    this.cb.onHint && this.cb.onHint(3);
    while (this.step < this.sol.length) {
      await sleep(550);
      if (!this.p) return;
      this.board.setAutoArrows([]);
      this.play(this.sol[this.step]); this.step++;
    }
    this.done = true; this.locked = false; this.show(false);
    this.cb.onShown && this.cb.onShown();
  }
  destroy() { this.clearTimers(); this.p = null; }
}

/* ---------------------------- Rätsel-Seite ------------------------------ */
function renderPuzzles(app, args) {
  let theme = null;
  let mode = args[0] === 'daily' ? 'daily' : 'normal';
  let rated = false; // ob für aktuelles Rätsel schon gewertet
  app.innerHTML = `
    <div class="game-layout">
      <div class="board-col"><div class="puzzle-top"></div><div class="board-row"><div class="board-container"></div></div></div>
      <div class="side-panel puzzle-panel">
        <div class="pz-head"><h2>🧩 Rätsel</h2><div class="pz-rating"></div></div>
        <div class="pz-status"></div>
        <div class="pz-info"></div>
        <div class="pz-buttons"></div>
        <div class="pz-filter"><label>Thema</label><select class="select theme-sel"><option value="">Alle Themen (gemischt)</option>${PUZZLE_THEMES.map(t => `<option>${t}</option>`).join('')}</select></div>
        <div class="pz-stats"></div>
        <a href="#rush" class="rush-link"><span>⚡</span><div><b>Puzzle Rush</b><small>Löse so viele Rätsel wie möglich gegen die Uhr</small></div></a>
      </div>
    </div>`;
  const board = new ChessBoard($('.board-container', app), { coords: S().coords, showLegal: S().legal, autoQueen: false, animMs: S().anim ? 160 : 0, onMove: uci => runner.handleMove(uci) });
  const runner = new PuzzleRunner(board, {
    onStatus: () => status('good', 'Richtig! Weiter so…'),
    onWrong: (first) => {
      if (first) rate(0);
      status('bad', 'Das ist nicht der richtige Zug. Versuch es nochmal!');
      renderButtons();
    },
    onSolved: (clean) => {
      if (clean) rate(1);
      Store.data.puzzles.solved[runner.p.id] = true;
      if (mode === 'daily') Store.data.puzzles.daily[dateKey()] = true;
      Store.save();
      status('good', clean ? '🎉 Gelöst! Hervorragend.' : runner.hinted ? '✓ Gelöst – mit Hilfe.' : '✓ Gelöst – im zweiten Anlauf.');
      renderButtons(); renderInfo(true); renderStats();
    },
    onHint: (lvl) => { if (!rated) rate(0); if (lvl === 3) status('info', 'Lösung wird gezeigt…'); else status('info', lvl === 1 ? 'Diese Figur solltest du ziehen.' : 'So geht es!'); },
    onShown: () => { status('info', 'Das war die Lösung.'); renderButtons(); renderInfo(true); },
  });

  function rate(score) {
    if (rated) return;
    rated = true;
    const P = Store.data.puzzles;
    P.attempts++;
    if (score) { P.correct++; P.streak++; P.bestStreak = Math.max(P.bestStreak, P.streak); }
    else { P.streak = 0; P.failed[runner.p.id] = true; }
    const rc = Rating.update('puzzle', runner.p.rating, score);
    markActive();
    Store.save();
    lastChange = rc;
    renderRating();
  }
  let lastChange = null;

  function renderRating() {
    const r = Rating.get('puzzle');
    $('.pz-rating', app).innerHTML = `<span class="muted">Deine Wertung</span> <b>${r}</b>${lastChange ? ` <span class="${lastChange.delta >= 0 ? 'pos' : 'neg'}">${lastChange.delta >= 0 ? '+' : ''}${lastChange.delta}</span>` : ''}`;
  }
  function status(kind, text) { $('.pz-status', app).innerHTML = `<div class="pz-msg ${kind}">${text}</div>`; }
  function renderInfo(revealed) {
    const p = runner.p;
    const side = runner.color === 'w' ? 'Weiß' : 'Schwarz';
    $('.puzzle-top', app).innerHTML = `<div class="pz-turn ${runner.color}"><span class="piece ${runner.color}">♚</span> ${side} am Zug${mode === 'daily' ? ' · <b>Tagesrätsel</b> 📅' : ''}</div>`;
    $('.pz-info', app).innerHTML = `<div class="pz-meta"><span>Rätsel #${p.id}</span><span>Wertung: ${revealed || runner.done ? `<b>${p.rating}</b>` : '<b class="blur">????</b>'}</span></div>
      <div class="pz-themes">${revealed || runner.done ? p.themes.map(t => `<span class="tag">${t}</span>`).join('') : '<span class="tag muted">Themen nach dem Lösen sichtbar</span>'}</div>`;
  }
  function renderButtons() {
    const b = $('.pz-buttons', app);
    if (runner.done) {
      b.innerHTML = `<button class="btn big" data-a="next">Nächstes Rätsel ➜</button><div class="btn-row"><button class="btn secondary" data-a="retry">↻ Nochmal</button><button class="btn secondary" data-a="analyze">🔍 Analyse</button></div>`;
    } else {
      b.innerHTML = `<div class="btn-row"><button class="btn secondary" data-a="hint">💡 Tipp</button><button class="btn secondary" data-a="solution">👁 Lösung</button></div><button class="btn ghost" data-a="skip">Überspringen ➜</button>`;
    }
    $$('[data-a]', b).forEach(x => x.onclick = () => act(x.dataset.a));
  }
  function act(a) {
    if (a === 'next' || a === 'skip') { if (a === 'skip' && !runner.done && !rated) rate(0); mode = 'normal'; loadNext(); }
    if (a === 'retry') { const p = runner.p; rated = true; runner.load(p); status('info', 'Versuch es nochmal (ungewertet).'); renderButtons(); renderInfo(true); }
    if (a === 'hint') runner.hint();
    if (a === 'solution') runner.showSolution();
    if (a === 'analyze') Router.go('analysis/fen/' + encodeURIComponent(runner.p.fen));
  }
  function loadPuzzle(p) {
    rated = false; lastChange = null;
    board.setAutoArrows([]);
    runner.load(p);
    if (mode === 'daily' && Store.data.puzzles.daily[dateKey()]) rated = true;
    status('info', `Finde den besten Zug für ${runner.color === 'w' ? 'Weiß' : 'Schwarz'}.`);
    renderRating(); renderInfo(false); renderButtons(); renderStats();
  }
  function loadNext() { loadPuzzle(pickPuzzle(theme, runner.p && runner.p.id)); }
  function renderStats() {
    const P = Store.data.puzzles;
    const solvedCount = Object.keys(P.solved).length;
    $('.pz-stats', app).innerHTML = `<div class="stat-grid">
      <div><b>${solvedCount}</b><span>gelöst</span></div>
      <div><b>${P.attempts ? Math.round(P.correct / P.attempts * 100) : 0}%</b><span>Erfolgsquote</span></div>
      <div><b>${P.streak}</b><span>Serie</span></div>
      <div><b>${Store.data.ratings.puzzle.best}</b><span>Höchstwert</span></div></div>`;
  }
  if (args[0] === 'theme' && args[1]) { theme = args[1]; $('.theme-sel', app).value = theme; }
  $('.theme-sel', app).onchange = e => { theme = e.target.value || null; mode = 'normal'; loadNext(); };
  const onKey = e => { if (e.key === 'Enter' && runner.done) loadNext(); };
  document.addEventListener('keydown', onKey);

  if (mode === 'daily') loadPuzzle(dailyPuzzle());
  else if (args[0] && /^\d+$/.test(args[0])) loadPuzzle(PUZZLES.find(p => p.id === +args[0]) || pickPuzzle());
  else loadNext();
  return { destroy() { runner.destroy(); board.destroy(); document.removeEventListener('keydown', onKey); } };
}

/* ---------------------------- Puzzle Rush ------------------------------- */
function renderRush(app) {
  let state = null;
  function startScreen() {
    const best = Store.data.puzzles.rush;
    app.innerHTML = `
      <div class="rush-start">
        <div class="rush-hero">⚡</div>
        <h1>Puzzle Rush</h1>
        <p class="muted">Die Rätsel werden immer schwerer. Nach 3 Fehlern ist Schluss!</p>
        <div class="rush-modes">
          <button class="rush-mode" data-m="3"><span class="rm-icon">⏱️</span><b>3 Minuten</b><small>Rekord: ${best['3'] || 0}</small></button>
          <button class="rush-mode" data-m="5"><span class="rm-icon">⌛</span><b>5 Minuten</b><small>Rekord: ${best['5'] || 0}</small></button>
          <button class="rush-mode" data-m="survival"><span class="rm-icon">♾️</span><b>Überleben</b><small>Rekord: ${best.survival || 0}</small></button>
        </div>
      </div>`;
    $$('.rush-mode', app).forEach(b => b.onclick = () => start(b.dataset.m));
  }
  function nextPuzzleFor(k, used) {
    const target = 400 + k * 70;
    const pool = PUZZLES.filter(p => !used.has(p.id)).sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 6);
    return pool[Math.floor(Math.random() * pool.length)] || PUZZLES[0];
  }
  function start(m) {
    state = { mode: m, score: 0, strikes: 0, k: 0, used: new Set(), log: [], end: m === 'survival' ? null : Date.now() + (m === '3' ? 180 : 300) * 1000, over: false };
    app.innerHTML = `
      <div class="game-layout">
        <div class="board-col"><div class="puzzle-top"></div><div class="board-row"><div class="board-container"></div></div></div>
        <div class="side-panel rush-panel">
          <div class="rush-timer"></div>
          <div class="rush-score"><span class="big-num">0</span><span class="muted">gelöst</span></div>
          <div class="rush-strikes"></div>
          <div class="rush-log"></div>
          <button class="btn ghost danger" data-a="quit">Beenden</button>
        </div>
      </div>`;
    state.board = new ChessBoard($('.board-container', app), { coords: S().coords, showLegal: S().legal, animMs: S().anim ? 120 : 0, onMove: uci => state.runner.handleMove(uci) });
    state.runner = new PuzzleRunner(state.board, {
      onWrong: () => { record(false); },
      onSolved: () => { record(true); },
    });
    $('[data-a=quit]', app).onclick = () => finish();
    next();
    state.timer = setInterval(tick, 200);
    tick();
  }
  function record(ok) {
    if (state.over) return;
    const p = state.runner.p;
    state.log.push({ id: p.id, rating: p.rating, ok });
    if (ok) state.score++; else state.strikes++;
    renderSide();
    if (state.strikes >= 3) { setTimeout(finish, 500); return; }
    state.runner.locked = true;
    setTimeout(() => { if (!state.over) next(); }, ok ? 350 : 700);
  }
  function next() {
    const p = nextPuzzleFor(state.k++, state.used);
    state.used.add(p.id);
    state.runner.load(p);
    $('.puzzle-top', app).innerHTML = `<div class="pz-turn ${state.runner.color}"><span class="piece ${state.runner.color}">♚</span> ${state.runner.color === 'w' ? 'Weiß' : 'Schwarz'} am Zug</div>`;
    renderSide();
  }
  function renderSide() {
    $('.rush-score .big-num', app).textContent = state.score;
    $('.rush-strikes', app).innerHTML = [0, 1, 2].map(i => `<span class="strike ${i < state.strikes ? 'on' : ''}">✕</span>`).join('');
    $('.rush-log', app).innerHTML = state.log.map(l => `<span class="log-item ${l.ok ? 'ok' : 'bad'}" title="${l.rating}">${l.ok ? '✓' : '✕'}</span>`).join('');
  }
  function tick() {
    if (!state || state.over) return;
    const el = $('.rush-timer', app);
    if (!el) return;
    if (state.end) {
      const left = state.end - Date.now();
      el.textContent = fmtClock(Math.max(0, left));
      el.classList.toggle('low', left < 20000);
      if (left <= 0) finish();
    } else el.textContent = '♾️ Überleben';
  }
  function finish() {
    if (!state || state.over) return;
    state.over = true;
    clearInterval(state.timer);
    state.runner.destroy(); state.board.destroy();
    const best = Store.data.puzzles.rush;
    const isRecord = state.score > (best[state.mode] || 0);
    markActive();
    if (isRecord) best[state.mode] = state.score;
    Store.save();
    if (isRecord && state.score >= 5) confetti();
    Sound.play(isRecord ? 'win' : 'end');
    const hardest = state.log.filter(l => l.ok).reduce((a, l) => Math.max(a, l.rating), 0);
    app.innerHTML = `
      <div class="rush-start">
        <div class="rush-hero">${isRecord ? '🏆' : '⚡'}</div>
        <h1>${state.score} gelöst</h1>
        <p>${isRecord ? '<b class="pos">Neuer Rekord!</b>' : `Rekord: ${best[state.mode]}`}</p>
        <p class="muted">Schwerstes gelöstes Rätsel: ${hardest || '–'}</p>
        <div class="rush-log big">${state.log.map(l => `<a href="#puzzles/${l.id}" class="log-item ${l.ok ? 'ok' : 'bad'}" title="Rätsel #${l.id} (${l.rating})">${l.ok ? '✓' : '✕'}<small>${l.rating}</small></a>`).join('')}</div>
        <div class="btn-row center"><button class="btn big" data-a="again">Nochmal spielen</button><a class="btn secondary big" href="#puzzles">Zu den Rätseln</a></div>
      </div>`;
    $('[data-a=again]', app).onclick = () => startScreen();
  }
  startScreen();
  return { destroy() { if (state && !state.over) { state.over = true; clearInterval(state.timer); state.runner.destroy(); state.board.destroy(); } } };
}
