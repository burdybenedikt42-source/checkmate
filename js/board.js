/* =========================================================================
   Brett-Komponente: Darstellung, Drag & Drop, Klick-Züge, Pfeile,
   Markierungen, Umwandlungsauswahl, Animationen
   ========================================================================= */
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
const FILES = 'abcdefgh';

function parsePlacement(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      map[FILES[f] + (8 - r)] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() };
      f++;
    }
  }
  return map;
}

/* ---------- Figuren-Designs ---------- */
const PIECE_THEMES = {
  cburnett: 'Turnier',
  classic: 'Klassisch',
  flat: 'Modern',
  print: 'Druck',
  wood: 'Holz',
  gold: 'Gold & Silber',
  neon: 'Neon',
  letters: 'Buchstaben',
};
const LETTERS = { k: 'K', q: 'D', r: 'T', b: 'L', n: 'S', p: 'B' };
// Eigener, flacher Figurensatz (viewBox 0 0 45 45)
const FLAT_SVG = {
  p: `<path class="f" d="M15,39 h15 a2,2 0 0 0 2,-2 v-1 q0,-2 -2,-2 h-1 q-1,-7 -3,-11 a6.5,6.5 0 1 0 -7,0 q-2,4 -3,11 h-1 q-2,0 -2,2 v1 a2,2 0 0 0 2,2 z"/>`,
  r: `<path class="f" d="M10,39 h25 v-5 h-3 l-2,-15 h3 v-9 h-5 v3 h-3 v-3 h-5 v3 h-3 v-3 h-5 v9 h3 l-2,15 h-3 z"/><path class="d" d="M14,19 h17 M13,34 h19"/>`,
  b: `<path class="f" d="M11,39 h23 v-4 h-6 q5,-5 3,-12 q-2,-7 -8.5,-12 q-6.5,5 -8.5,12 q-2,7 3,12 h-6 z"/><circle class="f" cx="22.5" cy="8" r="3"/><path class="d" d="M25.5,15 l-5,6 M16,35 h13"/>`,
  n: `<path class="f" d="M12,39 h22 v-4 h-2 q1,-9 -2,-16 q-3,-8 -9,-11 l-1,-4 l-3,4 q-5,2 -8,9 q-2,4 -1,6 q2,2 4,0 l3,-2 q2,0 4,-2 q-2,6 -6,10 q-2,3 -2,6 h-1 q-1,0 -1,1 z"/><circle class="e" cx="18" cy="15.5" r="1.4"/><path class="d" d="M14,35 h18"/>`,
  q: `<path class="f" d="M12,39 h21 v-4 l2,-1 l2,-18 l-6,9 l-2,-13 l-4.5,12 l-2,-14 l-2,14 l-4.5,-12 l-2,13 l-6,-9 l2,18 l2,1 z"/><circle class="f" cx="8" cy="15" r="2.4"/><circle class="f" cx="15" cy="11" r="2.4"/><circle class="f" cx="22.5" cy="8.5" r="2.4"/><circle class="f" cx="30" cy="11" r="2.4"/><circle class="f" cx="37" cy="15" r="2.4"/><path class="d" d="M12,34 h21"/>`,
  k: `<path class="f" d="M11,39 h23 v-4 q5,-6 4,-12 q-1,-5 -6,-5 q-5,0 -9.5,6 q-4.5,-6 -9.5,-6 q-5,0 -6,5 q-1,6 4,12 z"/><path class="f" d="M22.5,23 q-4,-4 -4,-8 q0,-3 4,-4 q4,1 4,4 q0,4 -4,8 z"/><path class="f" d="M21.2,3 h2.6 v3 h3 v2.6 h-3 v3 h-2.6 v-3 h-3 v-2.6 h3 z"/><path class="d" d="M11,35 h23"/>`,
};

function currentPieceTheme() {
  return (typeof Store !== 'undefined' && Store.data && Store.data.settings.pieceTheme) || 'classic';
}
/** Inhalt einer Figur im gewählten Design */
function pieceInner(color, type, theme) {
  theme = theme || currentPieceTheme();
  // Freier Figurensatz „cburnett“ von Colin M. L. Burnett (Lizenz: GPLv2+ / CC BY-SA 3.0)
  if (theme === 'cburnett') return `<img class="pimg" src="pieces/cburnett/${color}${type.toUpperCase()}.svg" alt="" draggable="false">`;
  if (theme === 'flat') return `<svg class="psvg" viewBox="0 0 45 45">${FLAT_SVG[type]}</svg>`;
  if (theme === 'letters') return `<span class="tok">${LETTERS[type]}</span>`;
  return GLYPH[type];
}

function pieceHTML(color, type, cls = '') {
  return `<span class="piece ${color} ${cls}" data-type="${type}">${pieceInner(color, type)}</span>`;
}

class ChessBoard {
  constructor(container, opts = {}) {
    this.opts = Object.assign({ orientation: 'w', onMove: null, coords: true, showLegal: true, autoQueen: false, animMs: 160, onUserShapes: null }, opts);
    this.container = container;
    this.pieces = {};
    this.legal = [];         // [{from,to,promo,uci}]
    this.movable = null;     // 'w' | 'b' | 'both' | null
    this.selected = null;
    this.lastMove = null;
    this.checkSq = null;
    this.userArrows = []; this.userCircles = [];
    this.autoArrows = [];
    this.marks = {};         // sq -> class
    this.premove = null;
    this.build();
  }

  build() {
    this.container.innerHTML = `
      <div class="board">
        <div class="squares"></div>
        <svg class="arrows" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>
        <div class="pieces-layer"></div>
        <div class="promo-layer hidden"></div>
      </div>`;
    this.el = this.container.querySelector('.board');
    this.sqLayer = this.el.querySelector('.squares');
    this.pcLayer = this.el.querySelector('.pieces-layer');
    this.svg = this.el.querySelector('.arrows');
    this.promoLayer = this.el.querySelector('.promo-layer');
    this.drawSquares();
    this.el.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', this._mv = e => this.onMoveEvt(e));
    window.addEventListener('pointerup', this._up = e => this.onUp(e));
    this.el.addEventListener('contextmenu', e => e.preventDefault());
  }

  destroy() {
    window.removeEventListener('pointermove', this._mv);
    window.removeEventListener('pointerup', this._up);
  }

  // Bildschirm-Index (0..63 von oben links) <-> Feldname
  sqAt(i) { const r = i >> 3, f = i & 7; return this.opts.orientation === 'w' ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1); }
  posOf(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    return this.opts.orientation === 'w' ? { x: f, y: 8 - r } : { x: 7 - f, y: r - 1 };
  }

  drawSquares() {
    let html = '';
    for (let i = 0; i < 64; i++) {
      const sq = this.sqAt(i);
      const f = FILES.indexOf(sq[0]), r = +sq[1];
      const light = (f + r) % 2 === 1;
      let coord = '';
      if (this.opts.coords) {
        const p = this.posOf(sq);
        if (p.x === 0) coord += `<span class="coord rank">${sq[1]}</span>`;
        if (p.y === 7) coord += `<span class="coord file">${sq[0]}</span>`;
      }
      html += `<div class="sq ${light ? 'light' : 'dark'}" data-sq="${sq}">${coord}</div>`;
    }
    this.sqLayer.innerHTML = html;
    this.sqEls = {};
    this.sqLayer.querySelectorAll('.sq').forEach(el => this.sqEls[el.dataset.sq] = el);
  }

  setOrientation(o) {
    if (o === this.opts.orientation) return;
    this.opts.orientation = o;
    this.drawSquares();
    this.render(null);
    this.updateHighlights();
    this.drawArrows();
  }
  flip() { this.setOrientation(this.opts.orientation === 'w' ? 'b' : 'w'); }

  /** Stellung setzen. opts: {lastMove:[from,to], check:sq, animate:bool, legal:[], movable} */
  setPosition(fen, o = {}) {
    this.fen = fen;
    const prev = this.pieces;
    this.pieces = parsePlacement(fen);
    this.lastMove = o.lastMove || null;
    this.checkSq = o.check || null;
    this.legal = o.legal || [];
    this.movable = o.movable === undefined ? this.movable : o.movable;
    this.selected = null;
    this.hidePromo();
    this.render(o.animate ? { prev, move: this.lastMove } : null);
    this.updateHighlights();
    if (!o.keepArrows) { this.userArrows = []; this.userCircles = []; }
    this.drawArrows();
  }

  setLegal(legal, movable) { this.legal = legal; this.movable = movable; this.selected = null; this.updateHighlights(); }

  render(anim) {
    let html = '';
    for (const sq in this.pieces) {
      const p = this.pieces[sq];
      const { x, y } = this.posOf(sq);
      html += `<span class="piece ${p.color}" data-sq="${sq}" style="left:${x * 12.5}%;top:${y * 12.5}%">${pieceInner(p.color, p.type)}</span>`;
    }
    this.pcLayer.innerHTML = html;
    this.pcEls = {};
    this.pcLayer.querySelectorAll('.piece').forEach(el => this.pcEls[el.dataset.sq] = el);
    if (anim && anim.move && this.opts.animMs > 0) {
      const [from, to] = anim.move;
      const el = this.pcEls[to];
      if (el && anim.prev[from]) {
        const a = this.posOf(from), b = this.posOf(to);
        el.style.transition = 'none';
        el.style.transform = `translate(${(a.x - b.x) * 100}%, ${(a.y - b.y) * 100}%)`;
        el.style.zIndex = 5;
        void el.offsetWidth;
        el.style.transition = `transform ${this.opts.animMs}ms ease`;
        el.style.transform = '';
        setTimeout(() => { el.style.zIndex = ''; el.style.transition = ''; }, this.opts.animMs + 20);
      }
      // Rochade: Turm animieren
      const mp = this.pieces[to];
      if (mp && mp.type === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
        const rank = to[1];
        const short = to[0] === 'g';
        const rf = (short ? 'h' : 'a') + rank, rt = (short ? 'f' : 'd') + rank;
        const rel = this.pcEls[rt];
        if (rel) {
          const a = this.posOf(rf), b = this.posOf(rt);
          rel.style.transition = 'none';
          rel.style.transform = `translate(${(a.x - b.x) * 100}%, ${(a.y - b.y) * 100}%)`;
          void rel.offsetWidth;
          rel.style.transition = `transform ${this.opts.animMs}ms ease`;
          rel.style.transform = '';
        }
      }
    }
  }

  updateHighlights() {
    for (const sq in this.sqEls) this.sqEls[sq].className = this.sqEls[sq].className.replace(/\s(last|check|selected|target|capture-target|hint|mark-\w+)/g, '');
    if (this.lastMove) for (const s of this.lastMove) this.sqEls[s] && this.sqEls[s].classList.add('last');
    if (this.checkSq && this.sqEls[this.checkSq]) this.sqEls[this.checkSq].classList.add('check');
    for (const s in this.marks) this.sqEls[s] && this.sqEls[s].classList.add('mark-' + this.marks[s]);
    if (this.selected) {
      this.sqEls[this.selected].classList.add('selected');
      if (this.opts.showLegal) {
        for (const m of this.legal) if (m.from === this.selected) {
          this.sqEls[m.to].classList.add(this.pieces[m.to] || m.ep ? 'capture-target' : 'target');
        }
      }
    }
  }

  setMarks(marks) { this.marks = marks || {}; this.updateHighlights(); }

  canMoveFrom(sq) {
    const p = this.pieces[sq];
    if (!p || !this.movable) return false;
    if (this.movable !== 'both' && p.color !== this.movable) return false;
    return this.legal.some(m => m.from === sq);
  }

  squareFromEvent(e) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.sqAt(y * 8 + x);
  }

  onDown(e) {
    if (e.button === 2) { this.rightStart = this.squareFromEvent(e); return; }
    if (e.button !== 0) return;
    if (!this.promoLayer.classList.contains('hidden')) return;
    const sq = this.squareFromEvent(e);
    if (!sq) return;
    if (this.userArrows.length || this.userCircles.length) { this.userArrows = []; this.userCircles = []; this.drawArrows(); }
    if (this.selected && sq !== this.selected && this.legal.some(m => m.from === this.selected && m.to === sq)) {
      this.tryMove(this.selected, sq);
      return;
    }
    if (this.canMoveFrom(sq)) {
      e.preventDefault();
      this.wasSelected = this.selected === sq;
      this.selected = sq;
      this.updateHighlights();
      this.drag = { sq, el: this.pcEls[sq], startX: e.clientX, startY: e.clientY, active: false };
    } else {
      this.selected = null; this.updateHighlights();
      if (this.opts.onClickEmpty) this.opts.onClickEmpty(sq);
    }
  }

  onMoveEvt(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.active && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) {
      d.active = true; d.el.classList.add('dragging');
    }
    if (d.active) {
      const r = this.el.getBoundingClientRect();
      const sz = r.width / 8;
      const p = this.posOf(d.sq);
      const x = e.clientX - r.left - (p.x + 0.5) * sz, y = e.clientY - r.top - (p.y + 0.5) * sz;
      d.el.style.transform = `translate(${x}px, ${y}px) scale(1.12)`;
      const over = this.squareFromEvent(e);
      if (this.hoverSq !== over) {
        if (this.hoverSq && this.sqEls[this.hoverSq]) this.sqEls[this.hoverSq].classList.remove('hover');
        this.hoverSq = over;
        if (over) this.sqEls[over].classList.add('hover');
      }
    }
  }

  onUp(e) {
    if (e.button === 2 && this.rightStart !== undefined) {
      const end = this.squareFromEvent(e), start = this.rightStart;
      this.rightStart = undefined;
      if (!start || !end) return;
      const color = e.shiftKey ? 'green' : e.altKey ? 'blue' : e.ctrlKey ? 'red' : 'orange';
      if (start === end) {
        const i = this.userCircles.findIndex(c => c.sq === start);
        if (i >= 0) this.userCircles.splice(i, 1); else this.userCircles.push({ sq: start, color });
      } else {
        const i = this.userArrows.findIndex(a => a.from === start && a.to === end);
        if (i >= 0) this.userArrows.splice(i, 1); else this.userArrows.push({ from: start, to: end, color });
      }
      this.drawArrows();
      return;
    }
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (this.hoverSq && this.sqEls[this.hoverSq]) this.sqEls[this.hoverSq].classList.remove('hover');
    this.hoverSq = null;
    if (d.active) {
      const to = this.squareFromEvent(e);
      d.el.classList.remove('dragging');
      if (to && to !== d.sq && this.legal.some(m => m.from === d.sq && m.to === to)) {
        this.tryMove(d.sq, to, true);
      } else {
        d.el.style.transform = '';
        if (to === d.sq) { /* bleibt ausgewählt */ }
        else { this.selected = null; this.updateHighlights(); }
      }
    } else if (this.wasSelected) {
      this.selected = null; this.updateHighlights();
    }
  }

  tryMove(from, to, dropped) {
    const cands = this.legal.filter(m => m.from === from && m.to === to);
    if (!cands.length) return;
    const finish = (promo) => {
      const m = cands.find(c => (c.promo || '') === (promo || '')) || cands[0];
      this.selected = null;
      // optimistisch darstellen
      const p = this.pieces[from];
      delete this.pieces[from];
      if (m.ep) delete this.pieces[to[0] + from[1]];
      this.pieces[to] = promo ? { color: p.color, type: promo } : p;
      if (p.type === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
        const short = to[0] === 'g', rank = to[1];
        const rf = (short ? 'h' : 'a') + rank, rt = (short ? 'f' : 'd') + rank;
        this.pieces[rt] = this.pieces[rf]; delete this.pieces[rf];
      }
      this.lastMove = [from, to];
      this.render(dropped ? null : { prev: Object.assign({}, this.pieces, { [from]: p }), move: [from, to] });
      this.legal = [];
      this.updateHighlights();
      if (this.opts.onMove) this.opts.onMove(m.uci);
    };
    if (cands.length > 1 && cands[0].promo) {
      if (this.opts.autoQueen) finish('q');
      else this.showPromo(from, to, finish);
    } else finish(cands[0].promo);
  }

  showPromo(from, to, cb) {
    const color = this.pieces[from].color;
    const { x, y } = this.posOf(to);
    const down = y === 0;
    const types = ['q', 'n', 'r', 'b'];
    let html = '<div class="promo-backdrop"></div>';
    types.forEach((t, i) => {
      const yy = down ? y + i : y - i;
      html += `<div class="promo-choice" data-t="${t}" style="left:${x * 12.5}%;top:${yy * 12.5}%">${pieceHTML(color, t)}</div>`;
    });
    this.promoLayer.innerHTML = html;
    this.promoLayer.classList.remove('hidden');
    if (this.pcEls[from]) this.pcEls[from].style.visibility = 'hidden';
    this.promoLayer.onclick = (e) => {
      const c = e.target.closest('.promo-choice');
      this.hidePromo();
      if (this.pcEls[from]) this.pcEls[from].style.visibility = '';
      if (c) cb(c.dataset.t);
      else { this.pcEls[from] && (this.pcEls[from].style.transform = ''); this.selected = null; this.updateHighlights(); }
    };
  }
  hidePromo() { this.promoLayer.classList.add('hidden'); this.promoLayer.innerHTML = ''; }

  setAutoArrows(arrows) { this.autoArrows = arrows || []; this.drawArrows(); }

  drawArrows() {
    // Pfeile im Chess.com-Stil: breiter Schaft, großer Dreieckskopf, Spitze in der Feldmitte,
    // Springerzüge als rechtwinkliges „L“. Jeder Pfeil ist ein einziges Polygon (keine Überlappung).
    const colors = { orange: '#ffaa00', green: '#9fcf3f', red: '#f2503a', blue: '#48c1f9', yellow: '#ffaa00', best: '#5b9bd5', hint: '#ffaa00' };
    const SQ = 12.5, HALF = 1.42, HEAD_W = 3.1, HEAD_L = 4.6, START = 4.6;
    const c = sq => { const p = this.posOf(sq); return { x: p.x * SQ + SQ / 2, y: p.y * SQ + SQ / 2 }; };
    const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });
    const unit = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; };
    const nrm = u => ({ x: -u.y, y: u.x });
    const pts = arr => arr.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
    const arrow = (a, color) => {
      const A = c(a.from), T = c(a.to);
      const fdx = Math.abs(FILES.indexOf(a.from[0]) - FILES.indexOf(a.to[0])), fdy = Math.abs(+a.from[1] - +a.to[1]);
      let poly;
      if ((fdx === 1 && fdy === 2) || (fdx === 2 && fdy === 1)) {
        // langer Schenkel zuerst, dann rechtwinklig zum Ziel
        const longX = Math.abs(T.x - A.x) > Math.abs(T.y - A.y);
        const C = longX ? { x: T.x, y: A.y } : { x: A.x, y: T.y };
        const u1 = unit(A, C), u2 = unit(C, T), n1 = nrm(u1), n2 = nrm(u2);
        const S = add(A, u1, START), B = add(T, u2, -HEAD_L);
        const qL = add(add(C, n1, HALF), n2, HALF), qR = add(add(C, n1, -HALF), n2, -HALF);
        poly = [add(S, n1, HALF), qL, add(B, n2, HALF), add(B, n2, HEAD_W), T, add(B, n2, -HEAD_W), add(B, n2, -HALF), qR, add(S, n1, -HALF)];
      } else {
        const u = unit(A, T), n = nrm(u);
        const S = add(A, u, START), B = add(T, u, -HEAD_L);
        poly = [add(S, n, HALF), add(B, n, HALF), add(B, n, HEAD_W), T, add(B, n, -HEAD_W), add(B, n, -HALF), add(S, n, -HALF)];
      }
      return `<polygon points="${pts(poly)}" fill="${colors[color] || colors.orange}" opacity="${color === 'best' ? 0.75 : 0.82}"/>`;
    };
    let s = '';
    for (const a of this.autoArrows) s += arrow(a, a.color || 'best');
    for (const a of this.userArrows) s += arrow(a, a.color);
    this.svg.innerHTML = s;
    // Rechtsklick-Markierungen als farbige Felder
    for (const sq in this.sqEls) {
      const m = this.userCircles.find(ci => ci.sq === sq);
      this.sqEls[sq].classList.remove('rmark-orange', 'rmark-green', 'rmark-blue', 'rmark-red');
      if (m) this.sqEls[sq].classList.add('rmark-' + m.color);
    }
  }

  /** Klassifizierungs-Symbol auf einem Feld anzeigen */
  setBadge(sq, html, cls) {
    this.pcLayer.querySelectorAll('.badge').forEach(b => b.remove());
    if (!sq) return;
    const { x, y } = this.posOf(sq);
    const b = document.createElement('span');
    b.className = 'badge ' + (cls || '');
    b.innerHTML = html;
    // oben rechts am Feld, leicht über den Rand hinaus – am Brettrand nach innen versetzt
    const size = 5.6;
    const left = Math.min((x + 1) * 12.5 - size * 0.62, 100 - size - 0.3);
    const top = Math.max(y * 12.5 - size * 0.38, 0.3);
    b.style.left = left + '%';
    b.style.top = top + '%';
    this.pcLayer.appendChild(b);
  }

  shake() { this.el.classList.remove('shake'); void this.el.offsetWidth; this.el.classList.add('shake'); }
}

/** Kleines statisches Brett (Vorschau) */
function miniBoardHTML(fen, orientation = 'w', lastMove, theme) {
  const pcs = parsePlacement(fen);
  let html = `<div class="mini-board"${theme ? ` data-pieces="${theme}"` : ''}>`;
  for (let i = 0; i < 64; i++) {
    const r = i >> 3, f = i & 7;
    const sq = orientation === 'w' ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1);
    const light = (FILES.indexOf(sq[0]) + +sq[1]) % 2 === 1;
    const p = pcs[sq];
    const lm = lastMove && lastMove.includes(sq) ? ' last' : '';
    html += `<div class="sq ${light ? 'light' : 'dark'}${lm}">${p ? `<span class="piece ${p.color}">${pieceInner(p.color, p.type, theme)}</span>` : ''}</div>`;
  }
  return html + '</div>';
}
