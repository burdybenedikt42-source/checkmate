/* =========================================================================
   Analyse-Brett und Partieanalyse (Genauigkeit, Zugklassifizierung)
   ========================================================================= */
const PVAL = [0, 1, 3, 3, 5, 9, 0];

function minAttacker(pos, sq, by) {
  const b = pos.board;
  let min = 99, s;
  const P = Chess.PAWN | by;
  if (by === Chess.WHITE) { for (const o of [15, 17]) { s = sq + o; if (!(s & 0x88) && b[s] === P) return 1; } }
  else { for (const o of [-15, -17]) { s = sq + o; if (!(s & 0x88) && b[s] === P) return 1; } }
  for (const o of Chess.N_OFF) { s = sq + o; if (!(s & 0x88) && b[s] === (Chess.KNIGHT | by)) return 3; }
  const ray = (offs, types) => {
    for (const o of offs) {
      s = sq + o;
      while (!(s & 0x88)) {
        const p = b[s];
        if (p) { if ((p & 8) === by && types.includes(p & 7)) min = Math.min(min, PVAL[p & 7] || 100); break; }
        s += o;
      }
    }
  };
  ray(Chess.B_OFF, [Chess.BISHOP, Chess.QUEEN]);
  ray(Chess.R_OFF, [Chess.ROOK, Chess.QUEEN]);
  for (const o of Chess.K_OFF) { s = sq + o; if (!(s & 0x88) && b[s] === (Chess.KING | by)) min = Math.min(min, 100); }
  return min === 99 ? 0 : min;
}

function isSacrifice(pos, m) {
  const from = Chess.mFrom(m), to = Chess.mTo(m);
  const piece = pos.board[from], t = piece & 7;
  const v = PVAL[t];
  if (v < 3) return false;
  const c = (Chess.mFlags(m) & Chess.F_CAPTURE) ? PVAL[pos.board[to] & 7] || 1 : 0;
  pos.makeMove(m);
  const us = piece & 8, them = us ^ 8;
  const att = minAttacker(pos, to, them);
  const def = pos.attacked(to, us);
  pos.unmakeMove();
  if (!att) return false;
  if (!def) return v > c;
  return att < v && v - c >= 2;
}

/**
 * Einen einzelnen Zug bewerten.
 * pos = Stellung VOR dem Zug, E0/E1 = Engine-Bewertung vor/nach dem Zug ({white, mate, best, legal}),
 * prev = Bewertung des vorherigen Zugs (Gegner), isBook = Theoriezug
 */
function gradeMove(pos, uci, E0, E1, prev, isBook) {
  const mover = pos.turn === Chess.WHITE ? 'w' : 'b';
  const wp0 = winPct(E0.white, E0.mate), wp1 = winPct(E1.white, E1.mate);
  const m0 = mover === 'w' ? wp0 : 100 - wp0, m1 = mover === 'w' ? wp1 : 100 - wp1;
  const loss = Math.max(0, m0 - m1);
  const m = pos.moveFromUci(uci);
  let cls;
  if (isBook) cls = 'book';
  else if (E0.legal === 1) cls = 'forced';
  else if (uci === E0.best) cls = 'best';
  else if (loss <= 2) cls = 'excellent';
  else if (loss <= 5) cls = 'good';
  else if (loss <= 10) cls = 'inaccuracy';
  else if (loss <= 20) cls = 'mistake';
  else cls = 'blunder';
  if ((cls === 'inaccuracy' || cls === 'mistake') && (prev === 'mistake' || prev === 'blunder') && m0 >= 60) cls = 'miss';
  if ((cls === 'best' || cls === 'excellent') && m && m1 >= 50 && m0 < 92 && isSacrifice(pos, m)) cls = 'brilliant';
  else if (cls === 'best' && (prev === 'blunder' || prev === 'mistake') && m1 >= 60) cls = 'great';
  return { cls, loss, m0, m1 };
}

function moveAccuracy(loss) { return clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100); }

function classifyGame(g, evals) {
  const pos = new Chess.Position(g.startFen);
  const bookLen = g.startFen === Chess.START_FEN ? Book.depth(g.moves) : 0;
  const classes = [], accs = { w: [], b: [] }, losses = [];
  for (let i = 0; i < g.moves.length; i++) {
    const mover = pos.turn === Chess.WHITE ? 'w' : 'b';
    const E0 = evals[i], E1 = evals[i + 1];
    if (!E0 || !E1) break;
    const m = pos.moveFromUci(g.moves[i]);
    const { cls, loss, m0 } = gradeMove(pos, g.moves[i], E0, E1, classes[i - 1], i < bookLen);
    classes.push(cls);
    losses.push(loss);
    const acc = (cls === 'book' || cls === 'forced') ? 100 : moveAccuracy(loss);
    // Entschiedene Stellungen (und Buch/erzwungene Züge) zählen weniger
    let w = clamp(Math.sqrt(Math.min(m0, 100 - m0)) / 6, 0.12, 1);
    if (cls === 'book' || cls === 'forced') w *= 0.5;
    accs[mover].push({ acc, w });
    if (m) pos.makeMove(m);
  }
  const agg = arr => {
    if (!arr.length) return null;
    const W = arr.reduce((a, x) => a + x.w, 0);
    const mean = arr.reduce((a, x) => a + x.acc * x.w, 0) / W;
    const harm = W / arr.reduce((a, x) => a + x.w / Math.max(x.acc, 1), 0);
    return Math.round(((mean + harm) / 2) * 10) / 10;
  };
  const counts = { w: {}, b: {} };
  classes.forEach((c, i) => {
    const col = ((new Chess.Position(g.startFen).turn === Chess.WHITE) === (i % 2 === 0)) ? 'w' : 'b';
    counts[col][c] = (counts[col][c] || 0) + 1;
  });
  return { classes, losses, acc: { w: agg(accs.w), b: agg(accs.b) }, counts };
}

function perfRating(acc) {
  if (acc === null) return null;
  if (acc <= 40) return 200;
  return Math.round(clamp(100 + 2700 * Math.pow((acc - 40) / 60, 2.2), 100, 3000) / 25) * 25;
}

function evalGraphSVG(evals, current) {
  const W = 300, H = 80, n = evals.length;
  if (n < 2) return '';
  const x = i => i / (n - 1) * W;
  const y = e => H - winPct(e.white, e.mate) / 100 * H;
  let d = `M0,${H}`;
  evals.forEach((e, i) => d += ` L${x(i).toFixed(1)},${y(e).toFixed(1)}`);
  d += ` L${W},${H} Z`;
  const cx = current >= 0 && current < n ? x(current) : null;
  let rects = '';
  for (let i = 0; i < n; i++) rects += `<rect x="${(x(i) - W / (n - 1) / 2).toFixed(1)}" y="0" width="${(W / (n - 1)).toFixed(1)}" height="${H}" fill="transparent" data-ply="${i - 1}"/>`;
  return `<svg class="eval-graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect x="0" y="0" width="${W}" height="${H}" class="eg-bg"/><path d="${d}" class="eg-white"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="eg-mid"/>${cx !== null ? `<line x1="${cx}" x2="${cx}" y1="0" y2="${H}" class="eg-cur"/>` : ''}${rects}</svg>`;
}

function pvToSan(fen, moves, pv, max = 8) {
  const p = new Chess.Position(fen);
  for (const u of moves) { const m = p.moveFromUci(u); if (!m) break; p.makeMove(m); }
  const out = [];
  let num = p.fullmove, first = true;
  for (const u of pv.slice(0, max)) {
    const m = p.moveFromUci(u); if (!m) break;
    const san = p.san(m);
    const col = p.turn === Chess.WHITE ? 'w' : 'b';
    if (col === 'w') out.push(`<span class="mnum">${num}.</span>${figurine(san, 'w')}`);
    else out.push((first ? `<span class="mnum">${num}…</span>` : '') + figurine(san, 'b'));
    if (col === 'b') num++;
    first = false;
    p.makeMove(m);
  }
  return out.join(' ');
}

/* ---------------------------- Analyse-Brett ----------------------------- */
function renderAnalysis(app, args) {
  let startFen = Chess.START_FEN, line = [], cur = -1, title = '';
  if (args[0] === 'fen' && args[1]) { try { startFen = new Chess.Position(args.slice(1).join('/')).fen(); } catch (e) { toast('Ungültige FEN'); } }
  if (args[0] === 'game' && args[1]) {
    const g = Store.data.games.find(x => x.id === args[1]);
    if (g) { startFen = g.startFen; title = g.botName ? 'Partie gegen ' + g.botName : 'Partie'; loadMoves(g.moves); cur = args[2] !== undefined ? Math.min(+args[2], line.length - 1) : line.length - 1; }
  }
  let engineOn = true, orientation = 'w', lastInfo = null;
  function loadMoves(ucis) {
    const p = new Chess.Position(startFen); line = [];
    for (const u of ucis) { const m = p.moveFromUci(u); if (!m) break; const san = p.san(m); p.makeMove(m); line.push({ uci: u, san, fen: p.fen() }); }
  }
  app.innerHTML = `
    <div class="game-layout">
      <div class="board-col"><div class="an-title">${title ? esc(title) : '🔍 Analyse-Brett'}</div><div class="board-row">${evalBarHTML()}<div class="board-container"></div></div></div>
      <div class="side-panel analysis-panel">
        <div class="engine-box">
          <div class="engine-head"><label class="toggle-inline"><input type="checkbox" class="switch" id="eng" checked> Engine</label><span class="eng-eval">–</span><span class="eng-depth muted"></span></div>
          <div class="eng-line"></div>
        </div>
        <div class="movelist"></div>
        <div class="nav-btns"><button data-nav="first">⏮</button><button data-nav="prev">◀</button><button data-nav="next">▶</button><button data-nav="last">⏭</button></div>
        <div class="tool-btns">
          <button class="btn ghost" data-a="flip">⇅ Drehen</button>
          <button class="btn ghost" data-a="undo">↶ Zug löschen</button>
          <button class="btn ghost" data-a="reset">⟲ Neu</button>
          <button class="btn ghost" data-a="play">🤖 Gegen Bot weiterspielen</button>
        </div>
        <details class="io-box"><summary>FEN / PGN laden & kopieren</summary>
          <label>FEN</label><div class="input-row"><input class="input fen-in" spellcheck="false"><button class="btn secondary" data-a="loadfen">Laden</button></div>
          <label>PGN</label><textarea class="input pgn-in" rows="5" placeholder="PGN hier einfügen…"></textarea>
          <div class="btn-row"><button class="btn secondary" data-a="loadpgn">PGN importieren</button><button class="btn ghost" data-a="copypgn">PGN kopieren</button><button class="btn ghost" data-a="copyfen">FEN kopieren</button></div>
        </details>
      </div>
    </div>`;
  const board = new ChessBoard($('.board-container', app), {
    coords: S().coords, showLegal: S().legal, autoQueen: S().autoQueen, animMs: S().anim ? 140 : 0,
    onMove: uci => {
      if (line[cur + 1] && line[cur + 1].uci === uci) { cur++; }
      else {
        const p = posAt(cur); const m = p.moveFromUci(uci); const san = p.san(m); p.makeMove(m);
        line = line.slice(0, cur + 1); line.push({ uci, san, fen: p.fen() }); cur++;
      }
      Sound.forMove(line[cur].san);
      update(true);
    }
  });
  const evalEl = $('.eval-bar', app);
  function posAt(i) {
    const p = new Chess.Position(startFen);
    for (let k = 0; k <= i; k++) p.makeMove(p.moveFromUci(line[k].uci));
    return p;
  }
  function update(animate) {
    const p = posAt(cur);
    const fen = p.fen();
    const check = p.inCheck() ? Chess.sqName(p.kings[p.turn >> 3]) : null;
    board.setPosition(fen, { lastMove: cur >= 0 ? [line[cur].uci.slice(0, 2), line[cur].uci.slice(2, 4)] : null, check, animate, legal: p.legalMoves().map(m => uciToObj(p, m)), movable: 'both' });
    const st0 = new Chess.Position(startFen);
    const ml = $('.movelist', app);
    ml.innerHTML = line.length ? moveListHTML(line, cur, st0.turn === Chess.WHITE ? 'w' : 'b', st0.fullmove) : '<div class="muted pad">Ziehe Figuren, um eine Variante zu analysieren.</div>';
    $$('.mv[data-ply]', ml).forEach(el => el.onclick = () => { cur = +el.dataset.ply; update(false); });
    const c = $('.mv.cur', ml); if (c) c.scrollIntoView({ block: 'nearest' });
    $('.fen-in', app).value = fen;
    const name = startFen === Chess.START_FEN ? Book.name(line.slice(0, cur + 1).map(l => l.uci)) : null;
    $('.an-title', app).innerHTML = (title ? esc(title) : '🔍 Analyse-Brett') + (name ? ` <span class="muted">· ${name}</span>` : '');
    runEngine(p);
  }
  let engTok = 0;
  async function runEngine(p) {
    const tok = ++engTok;
    board.setAutoArrows([]);
    if (!engineOn) { $('.eng-eval', app).textContent = '–'; $('.eng-depth', app).textContent = ''; $('.eng-line', app).innerHTML = '<span class="muted">Engine ist aus</span>'; return; }
    const st = p.status();
    if (st.over) {
      $('.eng-eval', app).textContent = st.reason === 'Schachmatt' ? (st.result === '1-0' ? '1-0' : '0-1') : '½-½';
      $('.eng-line', app).innerHTML = `<b>${st.reason}</b>`; $('.eng-depth', app).textContent = '';
      updateEvalBar(evalEl, st.result === '1-0' ? 30000 : st.result === '0-1' ? -30000 : 0, st.reason === 'Schachmatt' ? 0 : null, orientation);
      return;
    }
    engine.cancel();
    $('.eng-line', app).innerHTML = '<span class="muted">Rechne…</span>';
    const ucis = line.slice(0, cur + 1).map(l => l.uci);
    const show = (r) => {
      if (tok !== engTok || !r) return;
      lastInfo = r;
      $('.eng-eval', app).textContent = fmtEval(r.white, r.mate);
      $('.eng-eval', app).className = 'eng-eval ' + ((r.mate !== null ? r.mate > 0 : r.white >= 0) ? 'w' : 'b');
      $('.eng-depth', app).textContent = `Tiefe ${r.depth}`;
      $('.eng-line', app).innerHTML = pvToSan(startFen, ucis, r.pv, 10);
      updateEvalBar(evalEl, r.white, r.mate, orientation);
      if (r.move) board.setAutoArrows([{ from: r.move.slice(0, 2), to: r.move.slice(2, 4), color: 'best' }]);
    };
    const r = await engine.request('search', { fen: startFen, moves: ucis, timeMs: 4000, stream: true }, show);
    show(r);
  }
  function nav(d) {
    if (d === 'first') cur = -1;
    if (d === 'prev') cur = Math.max(-1, cur - 1);
    if (d === 'next') { if (cur < line.length - 1) { cur++; Sound.forMove(line[cur].san); } }
    if (d === 'last') cur = line.length - 1;
    update(d === 'next');
  }
  $$('[data-nav]', app).forEach(b => b.onclick = () => nav(b.dataset.nav));
  $$('[data-a]', app).forEach(b => b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'flip') { orientation = orientation === 'w' ? 'b' : 'w'; board.setOrientation(orientation); update(false); }
    if (a === 'undo') { if (line.length) { line.pop(); cur = Math.min(cur, line.length - 1); update(false); } }
    if (a === 'reset') { startFen = Chess.START_FEN; line = []; cur = -1; title = ''; update(false); }
    if (a === 'play') Router.go('play/fen/' + encodeURIComponent(posAt(cur).fen()));
    if (a === 'copyfen') copyText(posAt(cur).fen());
    if (a === 'copypgn') {
      copyText(buildPgn({ date: Date.now(), mode: 'analysis', botName: 'Analyse', color: 'w', tc: 'none', startFen, sans: line.map(l => l.san), result: '*', playerName: 'Analyse' }));
    }
    if (a === 'loadfen') {
      try { const f = new Chess.Position($('.fen-in', app).value.trim()).fen(); startFen = f; line = []; cur = -1; title = ''; update(false); toast('Stellung geladen'); }
      catch (e) { toast('Ungültige FEN: ' + e.message); }
    }
    if (a === 'loadpgn') {
      try {
        const r = Chess.parsePgn($('.pgn-in', app).value);
        startFen = r.startFen; loadMoves(r.moves); cur = line.length - 1;
        title = r.headers.White && r.headers.Black ? `${r.headers.White} – ${r.headers.Black}` : 'Importierte Partie';
        update(false); toast(`${line.length} Halbzüge importiert`);
      } catch (e) { toast(e.message); }
    }
  });
  $('#eng', app).onchange = e => { engineOn = e.target.checked; update(false); };
  const onKey = e => {
    if (e.target.matches('input,textarea')) return;
    const k = { ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'first', ArrowDown: 'last' }[e.key];
    if (k) { nav(k); e.preventDefault(); }
    if (e.key === 'f') { orientation = orientation === 'w' ? 'b' : 'w'; board.setOrientation(orientation); update(false); }
  };
  document.addEventListener('keydown', onKey);
  update(false);
  return { destroy() { engTok++; engine.cancel(); board.destroy(); document.removeEventListener('keydown', onKey); } };
}

/* ---------------------------- Partieanalyse ----------------------------- */
function renderReview(app, args) {
  const g = Store.data.games.find(x => x.id === args[0]);
  if (!g) { app.innerHTML = '<div class="page-pad"><h2>Partie nicht gefunden</h2><a href="#archive" class="btn">Zum Archiv</a></div>'; return; }
  let cur = g.moves.length - 1;
  let orientation = g.mode === 'local' ? 'w' : g.color;
  const st0 = new Chess.Position(g.startFen);
  const startColor = st0.turn === Chess.WHITE ? 'w' : 'b';
  const fens = [g.startFen];
  { const p = new Chess.Position(g.startFen); for (const u of g.moves) { p.makeMove(p.moveFromUci(u)); fens.push(p.fen()); } }
  const me = esc(g.playerName || Store.data.profile.name);
  const opp = g.mode === 'local' ? 'Spieler 2' : esc(g.botName || 'Gegner');
  const names = g.color === 'w' || g.mode === 'local' ? { w: me, b: opp } : { w: opp, b: me };
  const avs = {};
  const meAv = g.mode === 'local' ? avatarHTML('♔', '#ddd') : playerAvatar();
  const curBot = g.botId ? botById(g.botId) : null;
  const oppAv = curBot ? avatarHTML(curBot.avatar, curBot.color) : g.botAvatar ? avatarHTML(g.botAvatar, g.botColor) : avatarHTML('♚', '#333');
  if (g.color === 'w' || g.mode === 'local') { avs.w = meAv; avs.b = oppAv; } else { avs.w = oppAv; avs.b = meAv; }

  app.innerHTML = `
    <div class="game-layout">
      <div class="board-col">
        <div class="player-bar top"></div>
        <div class="board-row">${evalBarHTML()}<div class="board-container"></div></div>
        <div class="player-bar bottom"></div>
      </div>
      <div class="side-panel review-panel">
        <div class="rv-head"><h2>📊 Partieanalyse</h2><div class="muted small">${fmtDateTime(g.date)} · ${g.result} · ${esc(g.reason || '')}${g.opening ? ' · ' + esc(g.opening) : ''}</div></div>
        <div class="rv-body"></div>
      </div>
    </div>`;
  const board = new ChessBoard($('.board-container', app), { orientation, coords: S().coords, animMs: S().anim ? 140 : 0 });
  const evalEl = $('.eval-bar', app);
  let rv = g.review;

  function bars() {
    const top = orientation === 'w' ? 'b' : 'w';
    const bar = c => {
      const mat = materialInfo(fens[cur + 1], g.startFen);
      const acc = rv && rv.acc[c] !== null ? `<span class="acc-pill">${rv.acc[c].toFixed(1)}%</span>` : '';
      return `<div class="pb-left">${avs[c]}<div class="pb-info"><div class="pb-name">${names[c]} ${acc}</div>${capturedHTML(mat.captured[c], c === 'w' ? 'b' : 'w', c === 'w' ? mat.diff : -mat.diff)}</div></div>`;
    };
    $('.player-bar.top', app).innerHTML = bar(top);
    $('.player-bar.bottom', app).innerHTML = bar(top === 'w' ? 'b' : 'w');
  }

  function show(animate) {
    const fen = fens[cur + 1];
    const p = new Chess.Position(fen);
    const check = p.inCheck() ? Chess.sqName(p.kings[p.turn >> 3]) : null;
    board.setPosition(fen, { lastMove: cur >= 0 ? [g.moves[cur].slice(0, 2), g.moves[cur].slice(2, 4)] : null, check, animate, legal: [], movable: null });
    bars();
    if (rv) {
      const e = rv.evals[cur + 1];
      updateEvalBar(evalEl, e.white, e.mate, orientation);
      if (cur >= 0) {
        const cls = rv.classes[cur];
        const c = CLASSIF[cls];
        if (c) board.setBadge(g.moves[cur].slice(2, 4), clsIconSVG(cls), 'cls-badge');
        const best = rv.evals[cur].best;
        if (best && best !== g.moves[cur] && !['book', 'forced'].includes(cls)) board.setAutoArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), color: 'green' }]);
        else board.setAutoArrows([]);
      } else { board.setBadge(null); board.setAutoArrows([]); }
      renderPanel();
    }
  }

  function commentHTML() {
    if (cur < 0) return `<div class="comment"><div class="comment-main"><b>Startstellung.</b> Nutze die Pfeile unten oder die Pfeiltasten, um durch die Partie zu gehen.</div></div>`;
    const cls = rv.classes[cur], c = CLASSIF[cls];
    const san = g.sans[cur];
    const col = ((startColor === 'w') === (cur % 2 === 0)) ? 'w' : 'b';
    const E0 = rv.evals[cur], E1 = rv.evals[cur + 1];
    let txt = `${clsIconHTML(cls)} <b>${figurine(san, col)}</b> ist ${{ brilliant: 'brillant!', great: 'ein großartiger Zug!', best: 'der beste Zug.', excellent: 'exzellent.', good: 'gut.', book: 'ein Theoriezug.', forced: 'erzwungen.', inaccuracy: 'eine Ungenauigkeit.', mistake: 'ein Fehler.', miss: 'eine verpasste Chance.', blunder: 'ein Patzer.' }[cls]}`;
    let more = '';
    if (E0.best && E0.best !== g.moves[cur] && !['book', 'forced', 'best'].includes(cls)) {
      const pv = pvToSan(g.startFen, g.moves.slice(0, cur), E0.pv && E0.pv.length ? E0.pv : [E0.best], 5);
      more = `<div class="best-line">Bester Zug war: ${pv} <span class="muted">(${fmtEval(E0.white, E0.mate)})</span></div>`;
    }
    return `<div class="comment cls-${cls}"><div class="comment-main">${txt}<span class="comment-eval">${fmtEval(E1.white, E1.mate)}</span></div>${more}</div>`;
  }

  // Feste Struktur: wird nur einmal aufgebaut, danach nur Inhalte aktualisiert
  let built = false;
  function renderPanel() {
    const body = $('.rv-body', app);
    if (!built) {
      built = true;
      const order = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
      const playerCol = g.mode === 'local' ? 'w' : g.color;
      const pr = perfRating(rv.acc[playerCol]);
      body.innerHTML = `
        <div class="rv-comment"></div>
        <div class="acc-summary">
          <div class="acc-col">${avs.w}<div class="acc-name">${names.w}</div><div class="acc-val">${rv.acc.w !== null ? rv.acc.w.toFixed(1) : '–'}</div></div>
          <div class="acc-mid"></div>
          <div class="acc-col">${avs.b}<div class="acc-name">${names.b}</div><div class="acc-val">${rv.acc.b !== null ? rv.acc.b.toFixed(1) : '–'}</div></div>
        </div>
        ${g.mode !== 'local' && pr ? `<div class="perf">Geschätzte Spielstärke: <b>${pr}</b></div>` : ''}
        <div class="cls-grid">${order.map(k => `<div class="cg-row"><span class="ct-n">${rv.counts.w[k] || 0}</span>${clsIconHTML(k)}<span class="cg-name">${CLASSIF[k].name}</span><span class="ct-n">${rv.counts.b[k] || 0}</span></div>`).join('')}</div>
        <div class="movelist">${moveListHTML(g.sans.map(s => ({ san: s })), cur, startColor, st0.fullmove, rv.classes)}</div>
        <div class="gp-toolbar rv-toolbar">
          <div class="tb-left">
            <button class="tb-btn" data-a="flip" title="Brett drehen (F)">${ICONS.flip}</button>
            <button class="tb-btn" data-a="analysis" title="Im Analyse-Brett öffnen">🔍</button>
            <button class="tb-btn" data-a="deep" title="Gründlicher analysieren">🔬</button>
            <button class="tb-btn" data-a="pgn" title="PGN kopieren">${ICONS.copy}</button>
            ${g.mode === 'bot' ? `<button class="tb-btn" data-a="rematch" title="Nochmal gegen ${esc(g.botName)}">↻</button>` : ''}
          </div>
          <div class="tb-right">
            <button class="tb-btn" data-nav="first" title="Anfang (↑)">${ICONS.first}</button>
            <button class="tb-btn" data-nav="prev" title="Zurück (←)">${ICONS.prev}</button>
            <button class="tb-btn" data-nav="next" title="Vor (→)">${ICONS.next}</button>
            <button class="tb-btn" data-nav="last" title="Ende (↓)">${ICONS.last}</button>
          </div>
        </div>`;
      wire(body);
    }
    $('.rv-comment', body).innerHTML = commentHTML();
    $('.acc-mid', body).innerHTML = evalGraphSVG(rv.evals, cur + 1);
    $$('.eval-graph rect[data-ply]', body).forEach(el => el.onclick = () => { cur = clamp(+el.dataset.ply, -1, g.moves.length - 1); show(false); });
    const ml = $('.movelist', body);
    $$('.mv.cur', ml).forEach(x => x.classList.remove('cur'));
    const c = $(`.mv[data-ply="${cur}"]`, ml);
    if (c) {
      c.classList.add('cur');
      const top = c.offsetTop - ml.offsetTop, h = ml.clientHeight;
      if (top < ml.scrollTop || top > ml.scrollTop + h - 30) ml.scrollTop = top - h / 2;
    } else if (cur < 0) ml.scrollTop = 0;
  }

  function wire(body) {
    $$('.mv[data-ply]', body).forEach(el => el.onclick = () => { cur = +el.dataset.ply; show(false); });
    $$('[data-nav]', body).forEach(b => b.onclick = () => nav(b.dataset.nav));
    $$('[data-a]', body).forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'flip') { orientation = orientation === 'w' ? 'b' : 'w'; board.setOrientation(orientation); show(false); }
      if (a === 'analysis') Router.go(`analysis/game/${g.id}/${cur}`);
      if (a === 'pgn') copyText(buildPgn(g));
      if (a === 'deep') analyze(1200);
      if (a === 'rematch') startNewGame({ mode: 'bot', botId: g.botId, color: g.color, tc: g.tc, rated: g.rated });
    });
  }

  function nav(d) {
    if (d === 'first') cur = -1;
    if (d === 'prev') cur = Math.max(-1, cur - 1);
    if (d === 'next') { if (cur < g.moves.length - 1) { cur++; Sound.forMove(g.sans[cur]); } }
    if (d === 'last') cur = g.moves.length - 1;
    show(d === 'next');
  }
  const onKey = e => {
    if (e.target.matches('input,textarea')) return;
    const k = { ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'first', ArrowDown: 'last' }[e.key];
    if (k && rv) { nav(k); e.preventDefault(); }
  };
  document.addEventListener('keydown', onKey);

  let alive = true;
  async function analyze(timeMs) {
    const body = $('.rv-body', app);
    built = false;
    body.innerHTML = `<div class="analyzing"><div class="spinner"></div><h3>Partie wird analysiert…</h3><div class="progress"><div class="progress-fill"></div></div><p class="muted small">${g.moves.length} Halbzüge · die Engine prüft jeden Zug</p></div>`;
    engine.cancel();
    const evals = await engine.request('review', { fen: g.startFen, moves: g.moves, timeMs }, info => {
      if (info.progress !== undefined && alive) { const f = $('.progress-fill', app); if (f) f.style.width = Math.round(info.progress * 100) + '%'; }
    });
    if (!alive || !evals) return;
    const cl = classifyGame(g, evals);
    rv = { evals, classes: cl.classes, acc: cl.acc, counts: cl.counts, time: timeMs };
    g.review = rv;
    built = false;
    Store.save();
    show(false);
  }

  show(false);
  if (rv) renderPanel();
  else analyze(g.moves.length > 120 ? 220 : 380);
  return { destroy() { alive = false; engine.cancel(); board.destroy(); document.removeEventListener('keydown', onKey); } };
}
