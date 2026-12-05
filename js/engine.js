/* =========================================================================
   Schach-KI: Bewertung + Alpha-Beta-Suche (Iterative Vertiefung, PVS,
   Transpositionstabelle, Nullzug, LMR, Killer-/History-Heuristik, Ruhesuche)
   Dazu die Stärke-Simulation der Bots (Suchtiefe, Rauschen, Patzer).
   ========================================================================= */
function EngineModule(root) {
  'use strict';
  const C = root.Chess;
  const { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, BLACK } = C;
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  const MATE = 30000, INF = 32000, MATE_BOUND = MATE - 1000;

  const P_MG = [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0];
  const P_EG = [
    0, 0, 0, 0, 0, 0, 0, 0,
    90, 90, 90, 90, 90, 90, 90, 90,
    55, 55, 55, 55, 55, 55, 55, 55,
    32, 32, 32, 32, 32, 32, 32, 32,
    18, 18, 18, 18, 18, 18, 18, 18,
    8, 8, 8, 8, 8, 8, 8, 8,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0];
  const N_T = [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50];
  const B_T = [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20];
  const R_T = [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0];
  const Q_T = [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20];
  const K_MG = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20];
  const K_EG = [
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50];
  const T_MG = [null, P_MG, N_T, B_T, R_T, Q_T, K_MG];
  const T_EG = [null, P_EG, N_T, B_T, R_T, Q_T, K_EG];
  const PASS_MG = [0, 5, 10, 20, 35, 60, 0, 0];
  const PASS_EG = [0, 10, 20, 40, 70, 120, 0, 0];

  const wFiles = new Int8Array(8), bFiles = new Int8Array(8), wMax = new Int8Array(8), bMin = new Int8Array(8);
  const CENTER_DIST = sq => { const r = sq >> 4, f = sq & 7; return Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4); };

  function evaluate(pos) {
    const b = pos.board;
    wFiles.fill(0); bFiles.fill(0); wMax.fill(-1); bMin.fill(8);
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (p === PAWN) { const f = sq & 7, r = sq >> 4; wFiles[f]++; if (r > wMax[f]) wMax[f] = r; }
      else if (p === (PAWN | BLACK)) { const f = sq & 7, r = sq >> 4; bFiles[f]++; if (r < bMin[f]) bMin[f] = r; }
    }
    let mg = 0, eg = 0, phase = 0, wB = 0, bB = 0, wMat = 0, bMat = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq]; if (!p) continue;
      const t = p & 7, white = !(p & 8), r = sq >> 4, f = sq & 7;
      const idx = white ? r * 8 + f : (7 - r) * 8 + f;
      let m = VAL[t] + T_MG[t][idx], e = VAL[t] + T_EG[t][idx];
      phase += PHASE[t];
      if (t === PAWN) {
        if (white) {
          if (wFiles[f] > 1) { m -= 10; e -= 15; }
          if ((f === 0 || !wFiles[f - 1]) && (f === 7 || !wFiles[f + 1])) { m -= 12; e -= 10; }
          let passed = bMin[f] >= r && (f === 0 || bMin[f - 1] >= r) && (f === 7 || bMin[f + 1] >= r);
          if (passed) { const adv = 6 - r; m += PASS_MG[adv]; e += PASS_EG[adv]; }
        } else {
          if (bFiles[f] > 1) { m -= 10; e -= 15; }
          if ((f === 0 || !bFiles[f - 1]) && (f === 7 || !bFiles[f + 1])) { m -= 12; e -= 10; }
          let passed = wMax[f] <= r && (f === 0 || wMax[f - 1] <= r) && (f === 7 || wMax[f + 1] <= r);
          if (passed) { const adv = r - 1; m += PASS_MG[adv]; e += PASS_EG[adv]; }
        }
      } else if (t === ROOK) {
        if (!wFiles[f] && !bFiles[f]) { m += 20; e += 10; }
        else if (white ? !wFiles[f] : !bFiles[f]) { m += 10; e += 5; }
      } else if (t === BISHOP) { if (white) wB++; else bB++; }
      else if (t === KING) {
        // Bauernschild
        const dir = white ? -16 : 16, own = white ? PAWN : (PAWN | BLACK);
        let shield = 0;
        for (let k = -1; k <= 1; k++) {
          const s1 = sq + dir + k;
          if (!(s1 & 0x88) && b[s1] === own) shield += 12;
          else { const s2 = s1 + dir; if (!(s2 & 0x88) && !(s1 & 0x88) && b[s2] === own) shield += 6; }
        }
        m += shield;
      }
      if (t !== KING && t !== PAWN) { if (white) wMat += VAL[t]; else bMat += VAL[t]; }
      if (white) { mg += m; eg += e; } else { mg -= m; eg -= e; }
    }
    if (wB >= 2) { mg += 30; eg += 45; }
    if (bB >= 2) { mg -= 30; eg -= 45; }
    if (phase > 24) phase = 24;
    let score = ((mg * phase) + (eg * (24 - phase))) / 24;
    // Mop-up: im Endspiel den gegnerischen König an den Rand treiben
    if (phase <= 8) {
      const wk = pos.kings[0], bk = pos.kings[1];
      const kd = Math.abs((wk >> 4) - (bk >> 4)) + Math.abs((wk & 7) - (bk & 7));
      const diff = (wMat - bMat);
      if (diff >= 300 && bMat <= 500) score += CENTER_DIST(bk) * 12 + (14 - kd) * 5;
      else if (diff <= -300 && wMat <= 500) score -= CENTER_DIST(wk) * 12 + (14 - kd) * 5;
    }
    // Remis-Tendenz bei zu wenig Material ohne Bauern
    let wp = 0, bp = 0; for (let f = 0; f < 8; f++) { wp += wFiles[f]; bp += bFiles[f]; }
    if (score > 0 && wp === 0 && wMat <= 330) score = Math.min(score, 0) + score / 16;
    if (score < 0 && bp === 0 && bMat <= 330) score = Math.max(score, 0) + score / 16;
    score = Math.round(score);
    return (pos.turn === WHITE ? score : -score) + 10;
  }

  // ---------- Transpositionstabelle ----------
  const TT_SIZE = 1 << 19, TT_MASK = TT_SIZE - 1;
  const ttKey = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE), ttScore = new Int32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE), ttFlag = new Uint8Array(TT_SIZE);
  const EXACT = 1, LOWER = 2, UPPER = 3;
  function clearTT() { ttKey.fill(0); ttMove.fill(0); ttDepth.fill(0); ttFlag.fill(0); }

  const history = new Int32Array(128 * 128);
  const killers = [];
  for (let i = 0; i < 128; i++) killers.push([0, 0]);

  let nodes = 0, deadline = 0, stopped = false, nodeLimit = Infinity;

  function scoreMove(pos, m, ttm, ply) {
    if (m === ttm) return 10000000;
    const flags = m >> 17, b = pos.board;
    if (flags & C.F_CAPTURE) {
      const victim = (flags & C.F_EP) ? PAWN : (b[(m >> 7) & 127] & 7);
      const attacker = b[m & 127] & 7;
      return 1000000 + VAL[victim] * 10 - VAL[attacker] / 10 + ((flags & C.F_PROMO) ? 9000 : 0);
    }
    if (flags & C.F_PROMO) return ((m >> 14) & 7) === QUEEN ? 950000 : 0;
    if (killers[ply][0] === m) return 900000;
    if (killers[ply][1] === m) return 800000;
    return history[((m & 127) << 7) | ((m >> 7) & 127)];
  }

  function pickNext(moves, scores, i) {
    let best = i;
    for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[best]) best = j;
    if (best !== i) {
      let t = moves[i]; moves[i] = moves[best]; moves[best] = t;
      t = scores[i]; scores[i] = scores[best]; scores[best] = t;
    }
    return moves[i];
  }

  function checkTime() {
    if ((++nodes & 1023) === 0) {
      if (Date.now() > deadline || nodes > nodeLimit) stopped = true;
    }
  }

  function quiesce(pos, alpha, beta, ply) {
    checkTime();
    if (stopped) return 0;
    const stand = evaluate(pos);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply > 60) return stand;
    const moves = pos.genMoves(true);
    const scores = moves.map(m => scoreMove(pos, m, 0, Math.min(ply, 127)));
    for (let i = 0; i < moves.length; i++) {
      const m = pickNext(moves, scores, i);
      // Delta-Pruning
      const flags = m >> 17;
      if (!(flags & C.F_PROMO)) {
        const victim = (flags & C.F_EP) ? PAWN : (pos.board[(m >> 7) & 127] & 7);
        if (stand + VAL[victim] + 200 < alpha) continue;
      }
      if (!pos.makeMove(m)) continue;
      const sc = -quiesce(pos, -beta, -alpha, ply + 1);
      pos.unmakeMove();
      if (stopped) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function hasNonPawn(pos) {
    const b = pos.board, us = pos.turn;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (p && (p & 8) === us) { const t = p & 7; if (t !== PAWN && t !== KING) return true; }
    }
    return false;
  }

  function negamax(pos, depth, alpha, beta, ply, allowNull) {
    checkTime();
    if (stopped) return 0;
    if (ply > 0) {
      if (pos.halfmove >= 100 || pos.insufficientMaterial()) return 0;
      // Wiederholung
      const h = pos.hashHist, n = h.length - 1, cur = h[n];
      const lim = Math.max(0, n - pos.halfmove);
      for (let i = n - 4; i >= lim; i -= 2) if (h[i] === cur) return 0;
      // Matt-Distanz
      alpha = Math.max(alpha, -MATE + ply); beta = Math.min(beta, MATE - ply);
      if (alpha >= beta) return alpha;
    }
    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return quiesce(pos, alpha, beta, ply);
    if (ply >= 100) return evaluate(pos);

    const idx = pos.hashLo & TT_MASK;
    let ttm = 0;
    if (ttFlag[idx] && ttKey[idx] === pos.hashHi) {
      ttm = ttMove[idx];
      if (ply > 0 && ttDepth[idx] >= depth) {
        let s = ttScore[idx];
        if (s > MATE_BOUND) s -= ply; else if (s < -MATE_BOUND) s += ply;
        const fl = ttFlag[idx];
        if (fl === EXACT) return s;
        if (fl === LOWER && s >= beta) return s;
        if (fl === UPPER && s <= alpha) return s;
      }
    }
    const pvNode = beta - alpha > 1;
    // Nullzug
    if (allowNull && !inCheck && !pvNode && depth >= 3 && hasNonPawn(pos) && evaluate(pos) >= beta) {
      pos.makeNull();
      const R = depth > 6 ? 3 : 2;
      const s = -negamax(pos, depth - 1 - R, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNull();
      if (stopped) return 0;
      if (s >= beta) return s >= MATE_BOUND ? beta : s;
    }
    // Reverse futility
    if (!pvNode && !inCheck && depth <= 2) {
      const ev = evaluate(pos);
      if (ev - 120 * depth >= beta && Math.abs(beta) < MATE_BOUND) return ev;
    }

    const moves = pos.genMoves(false);
    const kp = Math.min(ply, 127);
    const scores = moves.map(m => scoreMove(pos, m, ttm, kp));
    let best = -INF, bestMove = 0, legal = 0;
    const origAlpha = alpha;
    for (let i = 0; i < moves.length; i++) {
      const m = pickNext(moves, scores, i);
      if (!pos.makeMove(m)) continue;
      legal++;
      const flags = m >> 17;
      const quiet = !(flags & (C.F_CAPTURE | C.F_PROMO));
      let sc;
      if (legal === 1) sc = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let red = 0;
        if (depth >= 3 && legal > 3 && quiet && !inCheck && m !== killers[kp][0] && m !== killers[kp][1] && !pos.inCheck()) {
          red = 1 + (legal > 8 ? 1 : 0) + (depth > 6 ? 1 : 0);
        }
        sc = -negamax(pos, depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (sc > alpha && red) sc = -negamax(pos, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (sc > alpha && sc < beta) sc = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmakeMove();
      if (stopped) return 0;
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (quiet) {
          if (killers[kp][0] !== m) { killers[kp][1] = killers[kp][0]; killers[kp][0] = m; }
          const hi = ((m & 127) << 7) | ((m >> 7) & 127);
          history[hi] += depth * depth;
          if (history[hi] > 700000) for (let k = 0; k < history.length; k++) history[k] >>= 1;
        }
        break;
      }
    }
    if (legal === 0) return inCheck ? -MATE + ply : 0;
    // speichern
    let s = best;
    if (s > MATE_BOUND) s += ply; else if (s < -MATE_BOUND) s -= ply;
    ttKey[idx] = pos.hashHi; ttMove[idx] = bestMove; ttScore[idx] = s; ttDepth[idx] = depth;
    ttFlag[idx] = best >= beta ? LOWER : best > origAlpha ? EXACT : UPPER;
    return best;
  }

  function extractPV(pos, first, maxLen) {
    const pv = [first];
    let made = 0;
    if (!pos.makeMove(first)) return pv;
    made++;
    const seen = new Set([pos.hashLo]);
    while (pv.length < maxLen) {
      const idx = pos.hashLo & TT_MASK;
      if (!ttFlag[idx] || ttKey[idx] !== pos.hashHi || !ttMove[idx]) break;
      const m = ttMove[idx];
      const legal = pos.legalMoves();
      if (!legal.includes(m)) break;
      pos.makeMove(m); made++;
      if (seen.has(pos.hashLo)) { pv.push(m); break; }
      seen.add(pos.hashLo);
      pv.push(m);
    }
    while (made--) pos.unmakeMove();
    return pv;
  }

  /**
   * Suche. opts: {depth, timeMs, nodes, multi (alle Wurzelzüge exakt bewerten), onInfo}
   * Liefert {move, score, depth, pv, scores:[{move,score}], nodes}
   */
  function search(pos, opts) {
    opts = opts || {};
    const maxDepth = opts.depth || 64;
    deadline = Date.now() + (opts.timeMs || 2000);
    nodeLimit = opts.nodes || Infinity;
    stopped = false; nodes = 0;
    for (const k of killers) { k[0] = 0; k[1] = 0; }
    history.fill(0);
    const rootMoves = pos.legalMoves();
    if (rootMoves.length === 0) return { move: 0, score: pos.inCheck() ? -MATE : 0, depth: 0, pv: [], scores: [], nodes: 0 };
    let order = rootMoves.map(m => ({ move: m, score: -INF, prev: scoreMove(pos, m, 0, 0) }));
    order.sort((a, b) => b.prev - a.prev);
    let result = null;
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -INF, beta = INF, best = -INF, bestMove = 0;
      const iter = [];
      for (let i = 0; i < order.length; i++) {
        const m = order[i].move;
        pos.makeMove(m);
        let sc;
        if (opts.multi || i === 0) sc = -negamax(pos, d - 1, -beta, opts.multi ? INF : -alpha, 1, true);
        else {
          sc = -negamax(pos, d - 1, -alpha - 1, -alpha, 1, true);
          if (sc > alpha && !stopped) sc = -negamax(pos, d - 1, -beta, -alpha, 1, true);
        }
        pos.unmakeMove();
        if (stopped) break;
        iter.push({ move: m, score: opts.multi || sc > alpha || i === 0 ? sc : Math.min(sc, alpha) });
        if (sc > best) { best = sc; bestMove = m; }
        if (!opts.multi && sc > alpha) alpha = sc;
      }
      if (stopped && iter.length < order.length) {
        // unvollständige Iteration: nur übernehmen, wenn ein besserer Zug sicher gefunden wurde
        if (result && iter.length && best > result.score && bestMove !== result.move && !opts.multi) {
          result.move = bestMove; result.score = best;
          result.pv = extractPV(pos, bestMove, 12);
        }
        break;
      }
      // Reihenfolge aktualisieren
      const map = new Map(iter.map(x => [x.move, x.score]));
      order = order.map(o => ({ move: o.move, score: map.has(o.move) ? map.get(o.move) : -INF }));
      order.sort((a, b) => b.score - a.score);
      // Bestzug in TT für PV
      const idx = pos.hashLo & TT_MASK;
      ttKey[idx] = pos.hashHi; ttMove[idx] = bestMove; ttScore[idx] = best; ttDepth[idx] = d; ttFlag[idx] = EXACT;
      result = { move: bestMove, score: best, depth: d, pv: extractPV(pos, bestMove, 12), scores: order.map(o => ({ move: o.move, score: o.score })), nodes };
      if (opts.onInfo) opts.onInfo(result);
      if (Math.abs(best) > MATE_BOUND && d >= 2 && MATE - Math.abs(best) <= d) break; // Matt gefunden
      if (rootMoves.length === 1 && d >= 2 && !opts.multi) break;
      if (Date.now() > deadline - (opts.timeMs || 2000) * 0.45 && d >= (opts.minDepth || 1)) {
        // nächste Iteration würde vermutlich nicht fertig
        if (!opts.depth || d >= Math.min(opts.depth, 4)) break;
      }
    }
    if (!result) { // nicht einmal Tiefe 1 fertig
      result = { move: order[0].move, score: 0, depth: 0, pv: [order[0].move], scores: order.map(o => ({ move: o.move, score: 0 })), nodes };
    }
    result.nodes = nodes;
    return result;
  }

  function gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Bot-Stärkeparameter aus der Elo-Zahl ableiten */
  function botParams(elo) {
    const table = [
      // elo, depth, time, noise, blunderChance, blunderMargin
      [100, 1, 300, 500, 0.45, 2000],
      [250, 1, 300, 400, 0.35, 900],
      [400, 2, 400, 260, 0.25, 600],
      [600, 2, 400, 180, 0.17, 450],
      [800, 2, 500, 120, 0.11, 350],
      [1000, 3, 600, 80, 0.07, 260],
      [1200, 3, 700, 55, 0.045, 200],
      [1400, 4, 800, 38, 0.03, 160],
      [1600, 4, 900, 24, 0.018, 130],
      [1800, 5, 1000, 14, 0.008, 100],
      [2000, 6, 1300, 7, 0.003, 70],
      [2200, 8, 1800, 3, 0, 0],
      [2500, 12, 2500, 0, 0, 0],
      [2800, 64, 4000, 0, 0, 0],
    ];
    let lo = table[0], hi = table[table.length - 1];
    for (let i = 0; i < table.length - 1; i++) {
      if (elo >= table[i][0] && elo <= table[i + 1][0]) { lo = table[i]; hi = table[i + 1]; break; }
    }
    if (elo >= hi[0]) lo = hi;
    const t = hi[0] === lo[0] ? 0 : (elo - lo[0]) / (hi[0] - lo[0]);
    const L = (i) => lo[i] + (hi[i] - lo[i]) * t;
    return {
      depth: Math.round(L(1)), timeMs: Math.round(L(2)), noise: L(3),
      blunder: L(4), blunderMargin: L(5)
    };
  }

  /** Zug eines Bots wählen. bot: {elo, style} */
  function botMove(pos, bot, timeBudget) {
    const p = botParams(bot.elo);
    let timeMs = p.timeMs;
    if (timeBudget) timeMs = Math.min(timeMs, timeBudget);
    const multi = p.noise > 0;
    const res = search(pos, { depth: p.depth, timeMs, multi });
    if (!res.move) return res;
    let cands = res.scores.map(s => ({ move: s.move, score: s.score }));
    // Stil: aggressiv bevorzugt Schläge und Schachs, vorsichtig bevorzugt ruhige Züge
    if (bot.style && bot.style !== 'normal') {
      for (const c of cands) {
        const fl = c.move >> 17;
        let gives = false;
        if (pos.makeMove(c.move)) { gives = pos.inCheck(); pos.unmakeMove(); }
        if (bot.style === 'aggressive') c.score += ((fl & C.F_CAPTURE) ? 15 : 0) + (gives ? 20 : 0);
        if (bot.style === 'defensive') c.score += ((fl & C.F_CAPTURE) ? -5 : 8) - (gives ? 5 : 0);
        if (bot.style === 'pawns' && (pos.board[c.move & 127] & 7) === PAWN) c.score += 18;
      }
    }
    const bestScore = Math.max(...cands.map(c => c.score));
    let chosen;
    if (multi && Math.random() < p.blunder && cands.length > 1) {
      // Patzer: zufälliger Zug innerhalb der Patzer-Grenze, aber kein Matt-in-1 verpassen
      const pool = cands.filter(c => c.score >= bestScore - p.blunderMargin && c.score > -MATE_BOUND);
      const arr = pool.length ? pool : cands;
      chosen = arr[Math.floor(Math.random() * arr.length)];
    } else if (multi) {
      let bestNoisy = -Infinity;
      for (const c of cands) {
        // Matt wird (fast) immer gesehen, wenn kurz
        const mateBonus = c.score > MATE_BOUND && bot.elo >= 600 ? 5000 : 0;
        const ns = c.score + gauss() * p.noise + mateBonus;
        if (ns > bestNoisy) { bestNoisy = ns; chosen = c; }
      }
    } else chosen = cands.reduce((a, b) => (b.score > a.score ? b : a));
    return { move: chosen.move, score: chosen.score, bestScore: res.score, bestMove: res.move, depth: res.depth, pv: res.pv };
  }

  root.Engine = { evaluate, search, botMove, botParams, clearTT, MATE, MATE_BOUND };
}
if (typeof module !== 'undefined' && module.exports) { module.exports = EngineModule; }
else EngineModule(self);
