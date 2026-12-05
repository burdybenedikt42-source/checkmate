/* =========================================================================
   Extras: Erfolge, Tages-Serie, Konfetti, Koordinaten-Training
   ========================================================================= */

/* ---------------------------- Tages-Serie ------------------------------- */
function markActive() {
  const d = Store.data;
  d.activity = d.activity || {};
  d.activity[dateKey()] = true;
}
function dayStreak() {
  const act = Store.data.activity || {};
  let n = 0;
  const day = new Date();
  if (!act[dateKey(day)]) day.setDate(day.getDate() - 1); // heute noch nicht gespielt: Serie bis gestern zählt
  while (act[dateKey(day)]) { n++; day.setDate(day.getDate() - 1); }
  return n;
}

/* ---------------------------- Erfolge ----------------------------------- */
function playerPlies(g) {
  // Indizes der Halbzüge, die der Spieler gemacht hat
  const whiteFirst = new Chess.Position(g.startFen).turn === Chess.WHITE;
  const res = [];
  for (let i = 0; i < g.moves.length; i++) {
    const col = (whiteFirst === (i % 2 === 0)) ? 'w' : 'b';
    if (g.mode === 'local' || col === g.color) res.push(i);
  }
  return res;
}
const botGames = d => d.games.filter(g => g.mode === 'bot');
const wins = d => botGames(d).filter(g => g.score === 1);
const maxRating = d => Math.max(...['bullet', 'blitz', 'rapid', 'classical'].map(c => d.ratings[c].best || d.ratings[c].r));

const ACHIEVEMENTS = [
  { id: 'first_game', icon: '♟️', name: 'Erste Partie', desc: 'Beende deine erste Partie gegen einen Bot.', test: d => botGames(d).length >= 1 },
  { id: 'first_win', icon: '🏆', name: 'Erster Sieg', desc: 'Gewinne eine Partie gegen einen Bot.', test: d => wins(d).length >= 1 },
  { id: 'games_25', icon: '📚', name: 'Fleißig', desc: 'Spiele 25 Partien gegen Bots.', test: d => botGames(d).length >= 25 },
  { id: 'games_100', icon: '🏛️', name: 'Schachsüchtig', desc: 'Spiele 100 Partien gegen Bots.', test: d => botGames(d).length >= 100 },
  { id: 'beat_5', icon: '🎯', name: 'Bot-Jäger', desc: 'Besiege 5 verschiedene Bots.', test: d => Object.keys(d.beaten).length >= 5 },
  { id: 'beat_all', icon: '👑', name: 'Bezwinger', desc: 'Besiege alle Bots.', test: d => BOTS.every(b => d.beaten[b.id]) },
  { id: 'beat_master', icon: '🎩', name: 'Meisterhaft', desc: 'Besiege einen Bot mit 1800 oder mehr.', test: d => wins(d).some(g => g.botElo >= 1800) },
  { id: 'beat_omega', icon: '🧠', name: 'Mensch vs. Maschine', desc: 'Besiege Omega.', test: d => !!d.beaten.omega },
  { id: 'giant', icon: '🗡️', name: 'Riesentöter', desc: 'Gewinne gewertet gegen einen Bot mit 200+ Punkten mehr als du.', test: d => wins(d).some(g => g.rated && g.ratingBefore && g.botElo >= g.ratingBefore + 200) },
  { id: 'black_win', icon: '♚', name: 'Schwarze Magie', desc: 'Gewinne mit Schwarz gegen einen Bot mit 1200+.', test: d => wins(d).some(g => g.color === 'b' && g.botElo >= 1200) },
  { id: 'quick_mate', icon: '⚡', name: 'Blitzangriff', desc: 'Setze einen Bot in höchstens 20 Zügen matt.', test: d => wins(d).some(g => g.reason === 'Schachmatt' && Math.ceil(g.moves.length / 2) <= 20) },
  { id: 'brilliant', icon: '💎', name: 'Brillant!', desc: 'Spiele einen brillanten Zug (!!).', test: d => botGames(d).some(g => { const cl = (g.review && g.review.classes) || g.liveClasses || []; return playerPlies(g).some(i => cl[i] === 'brilliant'); }) },
  { id: 'acc_90', icon: '🎯', name: 'Präzise', desc: 'Erreiche 90 % Genauigkeit in einer Partie (ab 20 Zügen).', test: d => botGames(d).some(g => g.review && g.review.acc[g.color] >= 90 && g.moves.length >= 40) },
  { id: 'rating_1000', icon: '🥉', name: 'Vierstellig', desc: 'Erreiche eine Wertung von 1000.', test: d => maxRating(d) >= 1000 },
  { id: 'rating_1500', icon: '🥈', name: 'Vereinsspieler', desc: 'Erreiche eine Wertung von 1500.', test: d => maxRating(d) >= 1500 },
  { id: 'rating_2000', icon: '🥇', name: 'Experte', desc: 'Erreiche eine Wertung von 2000.', test: d => maxRating(d) >= 2000 },
  { id: 'puzzles_10', icon: '🧩', name: 'Rätselfreund', desc: 'Löse 10 Rätsel.', test: d => Object.keys(d.puzzles.solved).length >= 10 },
  { id: 'puzzles_100', icon: '🧠', name: 'Taktik-Genie', desc: 'Löse 100 Rätsel.', test: d => Object.keys(d.puzzles.solved).length >= 100 },
  { id: 'pstreak_10', icon: '🔗', name: 'Kettenreaktion', desc: 'Löse 10 Rätsel in Folge ohne Fehler.', test: d => d.puzzles.bestStreak >= 10 },
  { id: 'puzzle_1500', icon: '🔍', name: 'Scharfer Blick', desc: 'Erreiche eine Rätsel-Wertung von 1500.', test: d => (d.ratings.puzzle.best || 0) >= 1500 },
  { id: 'rush_15', icon: '🚀', name: 'Rusher', desc: 'Löse 15 Rätsel in einem Puzzle Rush.', test: d => Math.max(d.puzzles.rush['3'] || 0, d.puzzles.rush['5'] || 0, d.puzzles.rush.survival || 0) >= 15 },
  { id: 'practice_3', icon: '🎓', name: 'Endspiel-Schüler', desc: 'Schaffe 3 Endspiel-Übungen.', test: d => Object.keys(d.practice).length >= 3 },
  { id: 'practice_all', icon: '🏅', name: 'Endspiel-Meister', desc: 'Schaffe alle Endspiel-Übungen.', test: d => PRACTICE.every(p => d.practice[p.id]) },
  { id: 'coords_20', icon: '🗺️', name: 'Orientierung', desc: 'Finde 20 Felder im Koordinaten-Training.', test: d => Math.max((d.coords || {}).w || 0, (d.coords || {}).b || 0) >= 20 },
  { id: 'streak_3', icon: '🔥', name: 'Dranbleiben', desc: 'Übe 3 Tage hintereinander.', test: () => dayStreak() >= 3 },
  { id: 'streak_7', icon: '📅', name: 'Wochenserie', desc: 'Übe 7 Tage hintereinander.', test: () => dayStreak() >= 7 },
];

let achQueue = [], achShowing = false;
function checkAchievements(silent) {
  const d = Store.data;
  if (!d.profile.onboarded) return;
  d.achievements = d.achievements || {};
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (d.achievements[a.id]) continue;
    let ok = false;
    try { ok = a.test(d); } catch (e) { ok = false; }
    if (ok) { d.achievements[a.id] = Date.now(); fresh.push(a); }
  }
  if (fresh.length) {
    Store.saveRaw();
    if (!silent) { achQueue.push(...fresh); showNextAchievement(); }
  }
}
function showNextAchievement() {
  if (achShowing || !achQueue.length) return;
  achShowing = true;
  const a = achQueue.shift();
  const el = document.createElement('div');
  el.className = 'ach-pop';
  el.innerHTML = `<div class="ach-ico">${a.icon}</div><div><div class="ach-t">Erfolg freigeschaltet!</div><b>${a.name}</b><div class="ach-d">${a.desc}</div></div>`;
  el.onclick = () => Router.go('profile');
  document.body.appendChild(el);
  Sound.play('correct');
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => { el.remove(); achShowing = false; showNextAchievement(); }, 350); }, 3800);
}
function achievementsHTML() {
  const d = Store.data, got = d.achievements || {};
  return `<div class="ach-grid">${ACHIEVEMENTS.map(a => `<div class="ach ${got[a.id] ? 'got' : ''}" title="${esc(a.desc)}"><div class="ach-ico">${a.icon}</div><b>${a.name}</b><small>${got[a.id] ? '✓ ' + fmtDate(got[a.id]) : esc(a.desc)}</small></div>`).join('')}</div>`;
}

/* ---------------------------- Konfetti ---------------------------------- */
function confetti() {
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  cv.width = innerWidth; cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const colors = ['#81b64c', '#ffaa00', '#f2503a', '#48c1f9', '#ffffff', '#b56fd8', '#f0c22b'];
  const parts = Array.from({ length: 180 }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35,
    vx: (Math.random() - .5) * 18, vy: -Math.random() * 16 - 4,
    w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - .5) * .4,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now();
  (function frame(t) {
    const el = t - t0;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of parts) {
      p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.globalAlpha = Math.max(0, 1 - el / 3200);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r)));
      ctx.restore();
    }
    if (el < 3200) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

/* ---------------------------- Koordinaten-Training ---------------------- */
function renderCoords(app) {
  const d = Store.data;
  d.coords = d.coords || { w: 0, b: 0 };
  let side = 'w', state = null;
  app.innerHTML = `
    <div class="game-layout">
      <div class="board-col">
        <div class="an-title">🗺️ Koordinaten-Training</div>
        <div class="board-row"><div class="board-container coords-board"></div><div class="coord-target hidden"></div></div>
      </div>
      <div class="side-panel coords-panel">
        <div class="play-title">🗺️ <span>Koordinaten</span></div>
        <div class="coords-body">
          <p class="muted">Klicke so schnell wie möglich auf das angezeigte Feld. Du hast 30 Sekunden – die Beschriftung ist ausgeblendet!</p>
          <div class="opt-label">Brett-Ansicht</div>
          <div class="seg coords-side"><button data-s="w" class="sel">♔ Weiß</button><button data-s="b">♚ Schwarz</button><button data-s="r">🎲 Zufall</button></div>
          <div class="coords-stats">
            <div><span class="muted small">Zeit</span><b class="c-time">0:30</b></div>
            <div><span class="muted small">Punkte</span><b class="c-score">0</b></div>
            <div><span class="muted small">Rekord</span><b class="c-best">${d.coords.w}</b></div>
          </div>
          <div class="c-big">–</div>
          <button class="btn big c-start">Start</button>
        </div>
      </div>
    </div>`;
  const board = new ChessBoard($('.board-container', app), {
    coords: false, animMs: 0,
    onClickEmpty: sq => hit(sq),
  });
  board.setPosition(Chess.START_FEN, { legal: [], movable: null });
  const target = $('.coord-target', app);
  const best = () => side === 'b' ? d.coords.b : d.coords.w;
  $$('.coords-side button', app).forEach(b => b.onclick = () => {
    if (state && state.running) return;
    $$('.coords-side button', app).forEach(x => x.classList.toggle('sel', x === b));
    side = b.dataset.s === 'r' ? (Math.random() < .5 ? 'w' : 'b') : b.dataset.s;
    board.setOrientation(side);
    $('.c-best', app).textContent = best();
  });
  const rndSq = () => 'abcdefgh'[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8));
  function next() {
    let s; do { s = rndSq(); } while (state.sq === s);
    state.sq = s;
    target.textContent = s;
    $('.c-big', app).textContent = s;
  }
  function flash(sq, kind) {
    board.setMarks({ [sq]: kind });
    clearTimeout(state.ft); state.ft = setTimeout(() => board.setMarks({}), 220);
  }
  function hit(sq) {
    if (!state || !state.running || !sq) return;
    if (sq === state.sq) { state.score++; $('.c-score', app).textContent = state.score; flash(sq, 'right'); Sound.play('move'); next(); }
    else { state.miss++; flash(sq, 'wrong'); Sound.play('illegal'); }
  }
  function tick() {
    const left = Math.max(0, state.end - Date.now());
    $('.c-time', app).textContent = fmtClock(left);
    if (left <= 0) finish();
  }
  function start() {
    board.setPosition('8/8/8/8/8/8/8/8 w - - 0 1', { legal: [], movable: null });
    state = { running: true, score: 0, miss: 0, end: Date.now() + 30000, sq: null };
    $('.c-score', app).textContent = '0';
    $('.c-start', app).textContent = 'Läuft…';
    $('.c-start', app).disabled = true;
    target.classList.remove('hidden');
    next();
    state.timer = setInterval(tick, 100);
  }
  function finish() {
    state.running = false; clearInterval(state.timer);
    target.classList.add('hidden');
    board.setPosition(Chess.START_FEN, { legal: [], movable: null });
    const rec = state.score > best();
    if (rec) { d.coords[side] = state.score; }
    markActive(); Store.save();
    $('.c-best', app).textContent = best();
    $('.c-big', app).innerHTML = `${state.score} <small>Felder${state.miss ? ` · ${state.miss} daneben` : ''}</small>${rec ? '<div class="pos small">Neuer Rekord! 🎉</div>' : ''}`;
    $('.c-start', app).textContent = 'Nochmal';
    $('.c-start', app).disabled = false;
    Sound.play(rec ? 'win' : 'end');
    if (rec && state.score >= 10) confetti();
  }
  $('.c-start', app).onclick = start;
  return { destroy() { if (state) clearInterval(state.timer); board.destroy(); } };
}
