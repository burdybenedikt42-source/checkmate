/* =========================================================================
   Schach-Regelwerk (0x88-Brett)
   Vollständige Zuggenerierung inkl. Rochade, en passant, Umwandlung,
   FEN, SAN, UCI, PGN, Remis-Erkennung (Patt, 50 Züge, 3-fache Wdh., Material)
   Wird als Funktion definiert, damit sie auch im Web-Worker laufen kann.
   ========================================================================= */
function ChessModule(root) {
  'use strict';
  const WHITE = 0, BLACK = 8;
  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  const F_CAPTURE = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8, F_PROMO = 16;
  const N_OFF = [-33, -31, -18, -14, 14, 18, 31, 33];
  const B_OFF = [-17, -15, 15, 17];
  const R_OFF = [-16, -1, 1, 16];
  const K_OFF = [-17, -16, -15, -1, 1, 15, 16, 17];
  const PIECE_CHARS = ' pnbrqk';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // ---------- Zobrist ----------
  let seed = 0x9e3779b9;
  function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
  const ZP_LO = [], ZP_HI = [];
  for (let p = 0; p < 16; p++) {
    ZP_LO.push(new Int32Array(128)); ZP_HI.push(new Int32Array(128));
    for (let s = 0; s < 128; s++) { ZP_LO[p][s] = rnd(); ZP_HI[p][s] = rnd(); }
  }
  const ZC_LO = new Int32Array(16), ZC_HI = new Int32Array(16);
  for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
  const ZE_LO = new Int32Array(8), ZE_HI = new Int32Array(8);
  for (let i = 0; i < 8; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
  const ZT_LO = rnd(), ZT_HI = rnd();

  // Rochaderechte: 1=K (weiß kurz) 2=Q 4=k 8=q
  const CMASK = new Int32Array(128).fill(15);
  CMASK[116] = 15 & ~3; CMASK[119] = 15 & ~1; CMASK[112] = 15 & ~2;
  CMASK[4] = 15 & ~12; CMASK[7] = 15 & ~4; CMASK[0] = 15 & ~8;

  function sqName(sq) { return 'abcdefgh'[sq & 7] + (8 - (sq >> 4)); }
  function sqFromName(n) {
    const f = n.charCodeAt(0) - 97, r = n.charCodeAt(1) - 49;
    if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
    return (7 - r) * 16 + f;
  }
  function mk(from, to, promo, flags) { return from | (to << 7) | (promo << 14) | (flags << 17); }
  const mFrom = m => m & 127, mTo = m => (m >> 7) & 127, mPromo = m => (m >> 14) & 7, mFlags = m => m >> 17;

  class Position {
    constructor(fen) {
      this.board = new Int8Array(128);
      this.load(fen || START_FEN);
    }

    load(fen) {
      const parts = fen.trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Ungültige FEN');
      const b = this.board; b.fill(0);
      this.kings = [-1, -1];
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('Ungültige FEN (Reihen)');
      for (let r = 0; r < 8; r++) {
        let f = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') { f += +ch; continue; }
          const lower = ch.toLowerCase();
          const t = PIECE_CHARS.indexOf(lower);
          if (t <= 0 || f > 7) throw new Error('Ungültige FEN (Figur)');
          const color = ch === lower ? BLACK : WHITE;
          const sq = r * 16 + f;
          b[sq] = t | color;
          if (t === KING) this.kings[color >> 3] = sq;
          f++;
        }
        if (f !== 8) throw new Error('Ungültige FEN (Spalten)');
      }
      if (this.kings[0] < 0 || this.kings[1] < 0) throw new Error('Ungültige FEN (König fehlt)');
      this.turn = parts[1] === 'b' ? BLACK : WHITE;
      this.castling = 0;
      if (parts[2] !== '-') {
        if (parts[2].includes('K') && b[116] === (KING | WHITE) && b[119] === (ROOK | WHITE)) this.castling |= 1;
        if (parts[2].includes('Q') && b[116] === (KING | WHITE) && b[112] === (ROOK | WHITE)) this.castling |= 2;
        if (parts[2].includes('k') && b[4] === (KING | BLACK) && b[7] === (ROOK | BLACK)) this.castling |= 4;
        if (parts[2].includes('q') && b[4] === (KING | BLACK) && b[0] === (ROOK | BLACK)) this.castling |= 8;
      }
      this.ep = parts[3] === '-' ? -1 : sqFromName(parts[3]);
      this.halfmove = parseInt(parts[4] || '0', 10) || 0;
      this.fullmove = parseInt(parts[5] || '1', 10) || 1;
      this.stack = [];
      this.computeHash();
      this.hashHist = [this.hashLo];
      // Gegner darf nicht im Schach stehen
      if (this.attacked(this.kings[(this.turn ^ 8) >> 3], this.turn)) throw new Error('Ungültige FEN (Seite nicht am Zug steht im Schach)');
    }

    computeHash() {
      let lo = 0, hi = 0;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = this.board[sq];
        if (p) { lo ^= ZP_LO[p][sq]; hi ^= ZP_HI[p][sq]; }
      }
      lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
      if (this.ep !== -1) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
      if (this.turn === BLACK) { lo ^= ZT_LO; hi ^= ZT_HI; }
      this.hashLo = lo; this.hashHi = hi;
    }

    fen() {
      const b = this.board; let s = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let f = 0; f < 8; f++) {
          const p = b[r * 16 + f];
          if (!p) { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          const c = PIECE_CHARS[p & 7];
          s += (p & 8) ? c : c.toUpperCase();
        }
        if (empty) s += empty;
        if (r < 7) s += '/';
      }
      let c = '';
      if (this.castling & 1) c += 'K'; if (this.castling & 2) c += 'Q';
      if (this.castling & 4) c += 'k'; if (this.castling & 8) c += 'q';
      return `${s} ${this.turn === WHITE ? 'w' : 'b'} ${c || '-'} ${this.ep === -1 ? '-' : sqName(this.ep)} ${this.halfmove} ${this.fullmove}`;
    }

    attacked(sq, by) {
      const b = this.board;
      let s;
      if (by === WHITE) {
        s = sq + 15; if (!(s & 0x88) && b[s] === PAWN) return true;
        s = sq + 17; if (!(s & 0x88) && b[s] === PAWN) return true;
      } else {
        s = sq - 15; if (!(s & 0x88) && b[s] === (PAWN | BLACK)) return true;
        s = sq - 17; if (!(s & 0x88) && b[s] === (PAWN | BLACK)) return true;
      }
      const kn = KNIGHT | by, kg = KING | by, bi = BISHOP | by, ro = ROOK | by, qu = QUEEN | by;
      for (let i = 0; i < 8; i++) {
        s = sq + N_OFF[i]; if (!(s & 0x88) && b[s] === kn) return true;
        s = sq + K_OFF[i]; if (!(s & 0x88) && b[s] === kg) return true;
      }
      for (let i = 0; i < 4; i++) {
        let d = B_OFF[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === bi || p === qu) return true; break; } s += d; }
        d = R_OFF[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === ro || p === qu) return true; break; } s += d; }
      }
      return false;
    }

    inCheck() { return this.attacked(this.kings[this.turn >> 3], this.turn ^ 8); }

    genMoves(capsOnly) {
      const moves = [];
      const b = this.board, us = this.turn, them = us ^ 8;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq];
        if (!p || (p & 8) !== us) continue;
        const t = p & 7;
        if (t === PAWN) {
          const dir = us === WHITE ? -16 : 16;
          const startRow = us === WHITE ? 6 : 1, promoRow = us === WHITE ? 0 : 7;
          let to = sq + dir;
          if (!(to & 0x88) && !b[to]) {
            if ((to >> 4) === promoRow) {
              moves.push(mk(sq, to, QUEEN, F_PROMO));
              if (!capsOnly) { moves.push(mk(sq, to, KNIGHT, F_PROMO)); moves.push(mk(sq, to, ROOK, F_PROMO)); moves.push(mk(sq, to, BISHOP, F_PROMO)); }
            } else if (!capsOnly) {
              moves.push(mk(sq, to, 0, 0));
              if ((sq >> 4) === startRow && !b[to + dir]) moves.push(mk(sq, to + dir, 0, F_DOUBLE));
            }
          }
          for (let k = -1; k <= 1; k += 2) {
            to = sq + dir + k;
            if (to & 0x88) continue;
            const q = b[to];
            if (q && (q & 8) === them) {
              if ((to >> 4) === promoRow) {
                moves.push(mk(sq, to, QUEEN, F_PROMO | F_CAPTURE));
                if (!capsOnly) { moves.push(mk(sq, to, KNIGHT, F_PROMO | F_CAPTURE)); moves.push(mk(sq, to, ROOK, F_PROMO | F_CAPTURE)); moves.push(mk(sq, to, BISHOP, F_PROMO | F_CAPTURE)); }
              } else moves.push(mk(sq, to, 0, F_CAPTURE));
            } else if (to === this.ep) moves.push(mk(sq, to, 0, F_CAPTURE | F_EP));
          }
        } else if (t === KNIGHT || t === KING) {
          const offs = t === KNIGHT ? N_OFF : K_OFF;
          for (let i = 0; i < 8; i++) {
            const to = sq + offs[i];
            if (to & 0x88) continue;
            const q = b[to];
            if (!q) { if (!capsOnly) moves.push(mk(sq, to, 0, 0)); }
            else if ((q & 8) === them) moves.push(mk(sq, to, 0, F_CAPTURE));
          }
          if (t === KING && !capsOnly && this.castling) {
            if (us === WHITE && sq === 116) {
              if ((this.castling & 1) && !b[117] && !b[118] && b[119] === ROOK &&
                !this.attacked(116, them) && !this.attacked(117, them) && !this.attacked(118, them)) moves.push(mk(116, 118, 0, F_CASTLE));
              if ((this.castling & 2) && !b[115] && !b[114] && !b[113] && b[112] === ROOK &&
                !this.attacked(116, them) && !this.attacked(115, them) && !this.attacked(114, them)) moves.push(mk(116, 114, 0, F_CASTLE));
            } else if (us === BLACK && sq === 4) {
              if ((this.castling & 4) && !b[5] && !b[6] && b[7] === (ROOK | BLACK) &&
                !this.attacked(4, them) && !this.attacked(5, them) && !this.attacked(6, them)) moves.push(mk(4, 6, 0, F_CASTLE));
              if ((this.castling & 8) && !b[3] && !b[2] && !b[1] && b[0] === (ROOK | BLACK) &&
                !this.attacked(4, them) && !this.attacked(3, them) && !this.attacked(2, them)) moves.push(mk(4, 2, 0, F_CASTLE));
            }
          }
        } else {
          const offs = t === BISHOP ? B_OFF : t === ROOK ? R_OFF : K_OFF;
          for (let i = 0; i < offs.length; i++) {
            const d = offs[i]; let to = sq + d;
            while (!(to & 0x88)) {
              const q = b[to];
              if (!q) { if (!capsOnly) moves.push(mk(sq, to, 0, 0)); }
              else { if ((q & 8) === them) moves.push(mk(sq, to, 0, F_CAPTURE)); break; }
              to += d;
            }
          }
        }
      }
      return moves;
    }

    makeMove(m) {
      const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = m >> 17;
      const b = this.board, us = this.turn, them = us ^ 8;
      const piece = b[from];
      let capSq = to;
      if (flags & F_EP) capSq = us === WHITE ? to + 16 : to - 16;
      const captured = b[capSq];
      this.stack.push({ m, captured, castling: this.castling, ep: this.ep, half: this.halfmove, lo: this.hashLo, hi: this.hashHi });
      let lo = this.hashLo, hi = this.hashHi;
      if (this.ep !== -1) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
      lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
      if (captured) { b[capSq] = 0; lo ^= ZP_LO[captured][capSq]; hi ^= ZP_HI[captured][capSq]; }
      b[from] = 0; lo ^= ZP_LO[piece][from]; hi ^= ZP_HI[piece][from];
      const placed = promo ? (promo | us) : piece;
      b[to] = placed; lo ^= ZP_LO[placed][to]; hi ^= ZP_HI[placed][to];
      if (flags & F_CASTLE) {
        let rf, rt;
        if (to === 118) { rf = 119; rt = 117; } else if (to === 114) { rf = 112; rt = 115; }
        else if (to === 6) { rf = 7; rt = 5; } else { rf = 0; rt = 3; }
        const rook = b[rf]; b[rf] = 0; b[rt] = rook;
        lo ^= ZP_LO[rook][rf] ^ ZP_LO[rook][rt]; hi ^= ZP_HI[rook][rf] ^ ZP_HI[rook][rt];
      }
      if ((piece & 7) === KING) this.kings[us >> 3] = to;
      this.castling &= CMASK[from] & CMASK[to];
      lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
      this.ep = -1;
      if (flags & F_DOUBLE) {
        const ep = them | PAWN;
        if ((!((to - 1) & 0x88) && b[to - 1] === ep) || (!((to + 1) & 0x88) && b[to + 1] === ep)) {
          this.ep = (from + to) >> 1; lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7];
        }
      }
      if ((piece & 7) === PAWN || captured) this.halfmove = 0; else this.halfmove++;
      if (us === BLACK) this.fullmove++;
      this.turn = them; lo ^= ZT_LO; hi ^= ZT_HI;
      this.hashLo = lo; this.hashHi = hi;
      this.hashHist.push(lo);
      if (this.attacked(this.kings[us >> 3], them)) { this.unmakeMove(); return false; }
      return true;
    }

    unmakeMove() {
      const u = this.stack.pop();
      this.hashHist.pop();
      this.turn ^= 8;
      const us = this.turn;
      if (u.m === 0) { // Nullzug
        this.ep = u.ep; this.hashLo = u.lo; this.hashHi = u.hi; this.halfmove = u.half;
        return;
      }
      const m = u.m, from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = m >> 17;
      const b = this.board;
      const piece = promo ? (PAWN | us) : b[to];
      b[from] = piece; b[to] = 0;
      if (flags & F_EP) b[us === WHITE ? to + 16 : to - 16] = u.captured;
      else b[to] = u.captured;
      if (flags & F_CASTLE) {
        let rf, rt;
        if (to === 118) { rf = 119; rt = 117; } else if (to === 114) { rf = 112; rt = 115; }
        else if (to === 6) { rf = 7; rt = 5; } else { rf = 0; rt = 3; }
        b[rf] = b[rt]; b[rt] = 0;
      }
      if ((piece & 7) === KING) this.kings[us >> 3] = from;
      this.castling = u.castling; this.ep = u.ep; this.halfmove = u.half;
      this.hashLo = u.lo; this.hashHi = u.hi;
      if (us === BLACK) this.fullmove--;
    }

    makeNull() {
      this.stack.push({ m: 0, captured: 0, castling: this.castling, ep: this.ep, half: this.halfmove, lo: this.hashLo, hi: this.hashHi });
      let lo = this.hashLo, hi = this.hashHi;
      if (this.ep !== -1) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; this.ep = -1; }
      lo ^= ZT_LO; hi ^= ZT_HI;
      this.turn ^= 8; this.halfmove++;
      this.hashLo = lo; this.hashHi = hi;
      this.hashHist.push(lo);
    }
    unmakeNull() { this.unmakeMove(); }

    legalMoves() {
      const res = [];
      const ms = this.genMoves(false);
      for (let i = 0; i < ms.length; i++) {
        if (this.makeMove(ms[i])) { this.unmakeMove(); res.push(ms[i]); }
      }
      return res;
    }

    repetitionCount() {
      const h = this.hashHist, n = h.length - 1, cur = h[n];
      let c = 1;
      const limit = Math.max(0, n - this.halfmove);
      for (let i = n - 2; i >= limit; i -= 2) if (h[i] === cur) c++;
      return c;
    }

    insufficientMaterial() {
      const b = this.board; let minors = [], other = 0;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (!p) continue;
        const t = p & 7;
        if (t === KING) continue;
        if (t === KNIGHT || t === BISHOP) minors.push({ t, c: p & 8, sq }); else other++;
      }
      if (other) return false;
      if (minors.length <= 1) return true;
      // Nur Läufer auf gleicher Feldfarbe
      if (minors.every(m => m.t === BISHOP)) {
        const col = m => ((m.sq >> 4) + (m.sq & 7)) & 1;
        const c0 = col(minors[0]);
        return minors.every(m => col(m) === c0);
      }
      return false;
    }

    // Status der Partie
    status() {
      const legal = this.legalMoves();
      if (legal.length === 0) {
        if (this.inCheck()) return { over: true, result: this.turn === WHITE ? '0-1' : '1-0', reason: 'Schachmatt' };
        return { over: true, result: '1/2-1/2', reason: 'Patt' };
      }
      if (this.insufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'Ungenügendes Material' };
      if (this.halfmove >= 100) return { over: true, result: '1/2-1/2', reason: '50-Züge-Regel' };
      if (this.repetitionCount() >= 3) return { over: true, result: '1/2-1/2', reason: 'Dreifache Stellungswiederholung' };
      return { over: false, legal };
    }

    uci(m) {
      const p = mPromo(m);
      return sqName(mFrom(m)) + sqName(mTo(m)) + (p ? PIECE_CHARS[p] : '');
    }

    san(m, legal) {
      legal = legal || this.legalMoves();
      const from = mFrom(m), to = mTo(m), promo = mPromo(m), flags = mFlags(m);
      const piece = this.board[from] & 7;
      let s;
      if (flags & F_CASTLE) s = (to & 7) === 6 ? 'O-O' : 'O-O-O';
      else if (piece === PAWN) {
        s = (flags & F_CAPTURE ? 'abcdefgh'[from & 7] + 'x' : '') + sqName(to) + (promo ? '=' + PIECE_CHARS[promo].toUpperCase() : '');
      } else {
        let dis = '';
        const others = legal.filter(o => mTo(o) === to && mFrom(o) !== from && (this.board[mFrom(o)] & 7) === piece);
        if (others.length) {
          const sameFile = others.some(o => (mFrom(o) & 7) === (from & 7));
          const sameRank = others.some(o => (mFrom(o) >> 4) === (from >> 4));
          if (!sameFile) dis = 'abcdefgh'[from & 7];
          else if (!sameRank) dis = String(8 - (from >> 4));
          else dis = sqName(from);
        }
        s = PIECE_CHARS[piece].toUpperCase() + dis + (flags & F_CAPTURE ? 'x' : '') + sqName(to);
      }
      this.makeMove(m);
      if (this.inCheck()) s += this.legalMoves().length === 0 ? '#' : '+';
      this.unmakeMove();
      return s;
    }

    moveFromSan(str) {
      const clean = x => x.replace(/[+#!?]/g, '').replace(/=/g, '').replace(/0/g, 'O').replace(/^([a-h])x?([a-h][1-8])e\.?p\.?$/, '$1x$2');
      const target = clean(str.trim());
      const legal = this.legalMoves();
      for (const m of legal) if (clean(this.san(m, legal)) === target) return m;
      // tolerant: Bauernschlag ohne x, Umwandlung ohne Buchstaben -> Dame
      for (const m of legal) {
        const s = clean(this.san(m, legal));
        if (s.replace('x', '') === target.replace('x', '')) return m;
        if (mPromo(m) === QUEEN && s.slice(0, -1) === target) return m;
      }
      return 0;
    }

    moveFromUci(u) {
      if (!u || u.length < 4) return 0;
      const from = sqFromName(u.slice(0, 2)), to = sqFromName(u.slice(2, 4));
      const pc = u[4] ? PIECE_CHARS.indexOf(u[4].toLowerCase()) : 0;
      const legal = this.legalMoves();
      for (const m of legal) {
        if (mFrom(m) === from && mTo(m) === to) {
          const p = mPromo(m);
          if (!p || p === (pc || QUEEN)) return m;
        }
      }
      return 0;
    }

    pieceAt(sq) { return this.board[sq]; }
  }

  // ---------- PGN ----------
  function parsePgn(text) {
    const headers = {};
    text = text.replace(/\r/g, '');
    text.replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k, v) => { headers[k] = v; return ''; });
    let body = text.replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    // Varianten entfernen
    let prev;
    do { prev = body; body = body.replace(/\([^()]*\)/g, ' '); } while (body !== prev);
    body = body.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, ' ');
    const tokens = body.split(/\s+/).filter(Boolean);
    const startFen = headers.FEN || START_FEN;
    const pos = new Position(startFen);
    const moves = [];
    for (const t of tokens) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) break;
      const m = pos.moveFromSan(t);
      if (!m) throw new Error('Ungültiger Zug im PGN: ' + t);
      moves.push(pos.uci(m));
      pos.makeMove(m);
    }
    return { headers, startFen, moves };
  }

  root.Chess = {
    Position, START_FEN, WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
    F_CAPTURE, F_EP, F_CASTLE, F_DOUBLE, F_PROMO, N_OFF, B_OFF, R_OFF, K_OFF,
    sqName, sqFromName, mFrom, mTo, mPromo, mFlags, PIECE_CHARS, parsePgn
  };
}
if (typeof module !== 'undefined' && module.exports) { const o = {}; ChessModule(o); module.exports = o.Chess; }
else ChessModule(self);
