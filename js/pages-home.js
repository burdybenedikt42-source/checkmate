/* =========================================================================
   Startseite, Archiv, Profil, Einstellungen, Lernen
   ========================================================================= */
const TIPS = [
  'Entwickle zuerst Springer und Läufer, bevor du die Dame ins Spiel bringst.',
  'Vor jedem Zug: Welche Figuren greift mein Gegner an? Was droht er?',
  'Ein Turm auf der 7. Reihe ist oft so viel wert wie ein Bauer.',
  'Im Endspiel wird der König zu einer starken Angriffsfigur – aktiviere ihn!',
  'Springer am Rand ist eine Schand’: Springer stehen im Zentrum am besten.',
  'Rochiere früh, um deinen König in Sicherheit zu bringen.',
  'Wenn du Material im Vorteil bist, tausche Figuren – aber keine Bauern.',
  'Prüfe vor jedem Zug alle Schachs, Schläge und Drohungen (für beide Seiten).',
  'Nutze nach jeder Partie die Partieanalyse, um aus Fehlern zu lernen.',
  'Ein Luftloch für den König (h3 oder h6) verhindert Grundreihenmatt.',
];

function resultInfo(g) {
  if (g.mode === 'local') return { cls: 'draw', txt: g.result === '1/2-1/2' ? '½' : g.result };
  if (g.score === 1) return { cls: 'win', txt: '+' };
  if (g.score === 0) return { cls: 'loss', txt: '−' };
  return { cls: 'draw', txt: '=' };
}
function gameRowHTML(g) {
  const ri = resultInfo(g);
  const tc = TIME_CONTROLS.find(t => t.id === g.tc) || {};
  const opp = g.mode === 'local' ? '👥 Lokale Partie' : g.mode === 'practice' ? `🎓 Übung: ${esc((PRACTICE.find(p => p.id === g.practiceId) || {}).name || '')}` : (() => { const b = botById(g.botId); return `${avatarHTML(b ? b.avatar : g.botAvatar, b ? b.color : g.botColor, 'sm')} ${esc(b ? b.name : g.botName)} <span class="muted">(${g.botElo})</span>`; })();
  const rc = g.ratingAfter && g.ratingBefore ? g.ratingAfter - g.ratingBefore : null;
  const acc = g.review ? (g.mode === 'local' ? null : g.review.acc[g.color]) : null;
  return `<a class="game-row" href="#review/${g.id}">
    <span class="gr-cat" title="${CATEGORIES[g.cat] ? CATEGORIES[g.cat].name : ''}">${CATEGORIES[g.cat] ? CATEGORIES[g.cat].icon : ''}<small>${tc.label || ''}</small></span>
    <span class="gr-opp"><span class="gr-opp-main">${opp}</span><small class="muted">${g.mode === 'bot' ? (g.color === 'w' ? '♔ Weiß' : '♚ Schwarz') : ''}${g.opening ? ' · ' + esc(g.opening) : ''}</small></span>
    <span class="gr-res ${ri.cls}">${ri.txt}</span>
    <span class="gr-reason muted">${esc(g.reason || '')}</span>
    <span class="gr-acc">${acc !== null && acc !== undefined ? acc.toFixed(1) + '%' : '<span class="muted">—</span>'}</span>
    <span class="gr-rc ${rc > 0 ? 'pos' : rc < 0 ? 'neg' : ''}">${rc !== null ? (rc > 0 ? '+' : '') + rc : (g.rated ? '' : '<span class="muted small">ungew.</span>')}</span>
    <span class="gr-moves muted">${Math.ceil(g.moves.length / 2)} Züge</span>
    <span class="gr-date muted">${fmtDate(g.date)}</span>
  </a>`;
}

function renderHome(app) {
  const d = Store.data, p = d.profile;
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';
  const running = (Session && Session.status === 'playing') ? Session : null;
  const cur = running ? { bot: running.bot, moves: running.moves.length, tc: running.tc, mode: running.mode, fen: running.pos.fen(), color: running.color } :
    d.current ? (() => { try { const c = d.current; const pos = new Chess.Position(c.cfg.startFen || Chess.START_FEN); for (const u of c.moves) pos.makeMove(pos.moveFromUci(u)); return { bot: c.cfg.mode === 'practice' ? PRACTICE_BOT : botById(c.cfg.botId), moves: c.moves.length, tc: TIME_CONTROLS.find(t => t.id === c.cfg.tc), mode: c.cfg.mode, fen: pos.fen(), color: c.cfg.color }; } catch (e) { return null; } })() : null;
  const daily = dailyPuzzle();
  const dailyDone = d.puzzles.daily[dateKey()];
  const mainRating = ['rapid', 'blitz', 'bullet', 'classical'].reduce((a, c) => d.ratings[c].games > d.ratings[a].games ? c : a, 'rapid');
  const myR = d.ratings[mainRating].r;
  const suggest = BOTS.filter(b => !d.beaten[b.id]).sort((a, b) => Math.abs(a.elo - myR - 100) - Math.abs(b.elo - myR - 100))[0] || BOTS[BOTS.length - 1];
  const recent = d.games.slice(0, 6);
  const tip = TIPS[Math.floor(Date.now() / 86400000) % TIPS.length];
  const totals = d.games.filter(g => g.mode === 'bot').reduce((a, g) => { if (g.score === 1) a.w++; else if (g.score === 0) a.l++; else a.d++; return a; }, { w: 0, d: 0, l: 0 });

  app.innerHTML = `
    <div class="home">
      <div class="home-head">
        ${playerAvatar('xl')}
        <div><h1>${greet}, ${esc(p.name)}!</h1>
        <div class="home-pills"><span class="pill ${dayStreak() ? 'fire' : ''}" title="Tage in Folge geübt">🔥 ${dayStreak()} ${dayStreak() === 1 ? 'Tag' : 'Tage'} Serie</span><a class="pill" href="#profile" title="Erfolge">🏅 ${Object.keys(d.achievements || {}).length}/${ACHIEVEMENTS.length} Erfolge</a></div>
        <div class="muted">${totals.w + totals.d + totals.l} ${totals.w + totals.d + totals.l === 1 ? 'Partie' : 'Partien'} gegen Bots · <span class="pos">${totals.w} ${totals.w === 1 ? 'Sieg' : 'Siege'}</span> · ${totals.d} Remis · <span class="neg">${totals.l} ${totals.l === 1 ? 'Niederlage' : 'Niederlagen'}</span></div></div>
      </div>
      ${cur ? `<a class="resume-card" href="#game">
          <div class="mini-wrap">${miniBoardHTML(cur.fen, cur.mode === 'local' ? 'w' : cur.color)}</div>
          <div><div class="muted small">Laufende Partie</div><h3>${cur.mode === 'local' ? '👥 Lokale Partie' : 'gegen ' + esc(cur.bot.name)} ${cur.bot && cur.mode !== 'local' ? avatarHTML(cur.bot.avatar, cur.bot.color, 'sm') : ''}</h3>
          <div class="muted">${cur.tc ? cur.tc.label : ''} · ${Math.ceil(cur.moves / 2)} Züge gespielt</div></div>
          <span class="btn">Fortsetzen ➜</span></a>` : ''}
      <div class="home-grid">
        <div class="home-main">
          <div class="action-cards">
            <a class="action-card primary" href="#play"><span class="ac-icon">🤖</span><div><h3>Gegen Bots spielen</h3><p>15 Gegner von 250 bis 2750 Elo – gewertet oder zum Üben</p></div></a>
            <a class="action-card" href="#puzzles"><span class="ac-icon">🧩</span><div><h3>Rätsel</h3><p>${PUZZLES.length} Taktik-Aufgaben · Wertung ${d.ratings.puzzle.r}</p></div></a>
            <a class="action-card" href="#rush"><span class="ac-icon">⚡</span><div><h3>Puzzle Rush</h3><p>Rekord: ${Math.max(d.puzzles.rush['3'] || 0, d.puzzles.rush['5'] || 0, d.puzzles.rush.survival || 0)}</p></div></a>
            <a class="action-card" href="#learn"><span class="ac-icon">🎓</span><div><h3>Lernen</h3><p>Endspiel-Übungen & Grundlagen</p></div></a>
            <a class="action-card" href="#analysis"><span class="ac-icon">🔍</span><div><h3>Analyse</h3><p>Stellungen mit der Engine untersuchen</p></div></a>
            <a class="action-card" href="#play/local"><span class="ac-icon">👥</span><div><h3>Zwei Spieler</h3><p>Gegen einen Freund am selben Gerät</p></div></a>
            <a class="action-card" href="#coords"><span class="ac-icon">🗺️</span><div><h3>Koordinaten</h3><p>Felder blind finden · Rekord ${Math.max((d.coords || {}).w || 0, (d.coords || {}).b || 0)}</p></div></a>
            <a class="action-card" href="#profile"><span class="ac-icon">🏅</span><div><h3>Erfolge</h3><p>${Object.keys(d.achievements || {}).length} von ${ACHIEVEMENTS.length} freigeschaltet</p></div></a>
            <a class="action-card" href="#archive"><span class="ac-icon">📁</span><div><h3>Partien</h3><p>Archiv & Partie-Reviews</p></div></a>
            <a class="action-card" href="#settings"><span class="ac-icon">🎨</span><div><h3>Aussehen</h3><p>Brett, Figuren & Zugbewertung einstellen</p></div></a>
          </div>
          <div class="card">
            <div class="card-head"><h3>Letzte Partien</h3><a href="#archive" class="link">Alle ansehen ➜</a></div>
            ${recent.length ? `<div class="game-list">${recent.map(gameRowHTML).join('')}</div>` : `<div class="empty">Noch keine Partien gespielt. <a href="#play" class="link">Jetzt die erste Partie starten!</a></div>`}
          </div>
        </div>
        <div class="home-side">
          <a class="card daily" href="#puzzles/daily">
            <div class="card-head"><h3>📅 Tagesrätsel</h3>${dailyDone ? '<span class="tag ok">✓ gelöst</span>' : '<span class="tag">Neu</span>'}</div>
            ${miniBoardHTML(daily.fen, new Chess.Position(daily.fen).turn === Chess.WHITE ? 'w' : 'b')}
            <div class="muted small center">${new Chess.Position(daily.fen).turn === Chess.WHITE ? 'Weiß' : 'Schwarz'} am Zug · ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          </a>
          <div class="card">
            <div class="card-head"><h3>Deine Wertungen</h3><a class="link" href="#profile">Profil ➜</a></div>
            ${['bullet', 'blitz', 'rapid', 'classical', 'puzzle'].map(c => {
              const R = d.ratings[c];
              const h = R.history.slice(-2);
              const trend = h.length === 2 ? h[1].r - h[0].r : 0;
              return `<div class="rating-row"><span>${CATEGORIES[c].icon} ${CATEGORIES[c].name}</span><b>${R.r}${R.games < 10 ? '<span class="muted">?</span>' : ''}</b><span class="${trend > 0 ? 'pos' : trend < 0 ? 'neg' : 'muted'} small">${trend ? (trend > 0 ? '▲' : '▼') + Math.abs(trend) : ''}</span></div>`;
            }).join('')}
          </div>
          <a class="card bot-suggest" href="#play/bot/${suggest.id}">
            <div class="card-head"><h3>Nächste Herausforderung</h3></div>
            <div class="bs-row">${avatarHTML(suggest.avatar, suggest.color, 'lg')}<div><b>${suggest.name}</b> <span class="muted">(${suggest.elo})</span><div class="small muted">${esc(suggest.bio.split('.')[0])}.</div></div></div>
          </a>
          <div class="card tip"><div class="card-head"><h3>💡 Tipp des Tages</h3></div><p>${tip}</p></div>
        </div>
      </div>
    </div>`;
}

/* ---------------------------- Archiv ------------------------------------ */
function renderArchive(app) {
  let filter = 'all', cat = 'all';
  app.innerHTML = `<div class="page-pad">
    <div class="page-head"><h1>📁 Partien-Archiv</h1>
      <div class="btn-row"><button class="btn ghost" data-a="export">⬇ Alle als PGN speichern</button></div></div>
    <div class="filters">
      <div class="seg small" data-f="res"><button data-v="all" class="sel">Alle</button><button data-v="win">Siege</button><button data-v="draw">Remis</button><button data-v="loss">Niederlagen</button></div>
      <select class="select" data-f="cat"><option value="all">Alle Kategorien</option>${Object.keys(CATEGORIES).filter(c => c !== 'puzzle').map(c => `<option value="${c}">${CATEGORIES[c].icon} ${CATEGORIES[c].name}</option>`).join('')}</select>
    </div>
    <div class="card"><div class="game-list archive-list"></div></div></div>`;
  function list() {
    const gs = Store.data.games.filter(g => {
      if (cat !== 'all' && g.cat !== cat) return false;
      const ri = resultInfo(g).cls;
      return filter === 'all' || ri === filter;
    });
    $('.archive-list', app).innerHTML = gs.length ? `<div class="game-row head"><span></span><span>Gegner</span><span>Erg.</span><span>Grund</span><span>Genauigk.</span><span>Wertung</span><span>Länge</span><span>Datum</span></div>` + gs.map(gameRowHTML).join('') : '<div class="empty">Keine Partien gefunden.</div>';
  }
  $$('[data-f=res] button', app).forEach(b => b.onclick = () => { filter = b.dataset.v; $$('[data-f=res] button', app).forEach(x => x.classList.toggle('sel', x === b)); list(); });
  $('[data-f=cat]', app).onchange = e => { cat = e.target.value; list(); };
  $('[data-a=export]', app).onclick = () => {
    if (!Store.data.games.length) { toast('Keine Partien vorhanden'); return; }
    download('check-mate-partien.pgn', Store.data.games.slice().reverse().map(buildPgn).join('\n'), 'application/x-chess-pgn');
  };
  list();
}

function download(name, content, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------------------------- Profil ------------------------------------ */
const AVATARS = ['♟️', '😀', '😎', '🦁', '🐯', '🐼', '🐸', '🦄', '🐲', '👑', '🚀', '⭐', '🎯', '🧙', '🥷', '🤠'];
function renderProfile(app) {
  const d = Store.data;
  let chartCat = ['rapid', 'blitz', 'bullet', 'classical', 'puzzle'].reduce((a, c) => d.ratings[c].games > d.ratings[a].games ? c : a, 'rapid');
  const bots = d.games.filter(g => g.mode === 'bot');
  const stat = (arr) => arr.reduce((a, g) => { if (g.score === 1) a.w++; else if (g.score === 0) a.l++; else a.d++; return a; }, { w: 0, d: 0, l: 0 });
  const tot = stat(bots);
  const n = tot.w + tot.d + tot.l || 1;
  const wStat = stat(bots.filter(g => g.color === 'w')), bStat = stat(bots.filter(g => g.color === 'b'));
  const reviewed = bots.filter(g => g.review && g.review.acc[g.color] !== null);
  const avgAcc = reviewed.length ? reviewed.reduce((a, g) => a + g.review.acc[g.color], 0) / reviewed.length : null;
  // Lieblingseröffnungen
  const ops = {};
  for (const g of bots) if (g.opening) { const k = g.opening.split(':')[0]; ops[k] = ops[k] || { n: 0, w: 0 }; ops[k].n++; if (g.score === 1) ops[k].w++; }
  const topOps = Object.entries(ops).sort((a, b) => b[1].n - a[1].n).slice(0, 5);

  app.innerHTML = `<div class="page-pad profile">
    <div class="profile-head card">
      <button class="avatar-btn" title="Avatar ändern">${playerAvatar('xxl')}</button>
      <div class="ph-info">
        <div class="name-row"><h1 class="pname">${esc(d.profile.name)}</h1><button class="btn ghost small" data-a="rename">✎ Ändern</button></div>
        <div class="muted">Mitglied seit ${fmtDate(d.profile.created)} · ${d.games.length} Partien · ${Object.keys(d.puzzles.solved).length} Rätsel gelöst</div>
      </div>
    </div>
    <div class="rating-cards">
      ${['bullet', 'blitz', 'rapid', 'classical', 'puzzle'].map(c => {
        const R = d.ratings[c];
        return `<button class="rating-card ${c === chartCat ? 'sel' : ''}" data-cat="${c}"><span class="rc-icon">${CATEGORIES[c].icon}</span><span class="rc-name">${CATEGORIES[c].name}</span><b>${R.r}${R.games < 10 ? '?' : ''}</b><small class="muted">${R.games} ${c === 'puzzle' ? 'Versuche' : 'Partien'} · Best ${R.best || R.r}</small></button>`;
      }).join('')}
    </div>
    <div class="card"><div class="card-head"><h3 class="chart-title"></h3></div><div class="chart-box"></div></div>
    <div class="profile-grid">
      <div class="card">
        <h3>Statistik gegen Bots</h3>
        <div class="wdl-bar"><span class="w" style="width:${tot.w / n * 100}%"></span><span class="d" style="width:${tot.d / n * 100}%"></span><span class="l" style="width:${tot.l / n * 100}%"></span></div>
        <div class="wdl-legend"><span class="pos">${tot.w} Siege (${Math.round(tot.w / n * 100)}%)</span><span>${tot.d} Remis</span><span class="neg">${tot.l} Niederlagen</span></div>
        <table class="stat-table">
          <tr><td>Mit Weiß</td><td class="pos">${wStat.w}</td><td>${wStat.d}</td><td class="neg">${wStat.l}</td></tr>
          <tr><td>Mit Schwarz</td><td class="pos">${bStat.w}</td><td>${bStat.d}</td><td class="neg">${bStat.l}</td></tr>
          <tr><td>Ø Genauigkeit</td><td colspan="3">${avgAcc !== null ? avgAcc.toFixed(1) + '% <span class="muted small">(' + reviewed.length + ' analysiert)</span>' : '<span class="muted">noch keine Analyse</span>'}</td></tr>
        </table>
      </div>
      <div class="card">
        <h3>Rätsel</h3>
        <div class="stat-grid">
          <div><b>${d.ratings.puzzle.r}</b><span>Wertung</span></div>
          <div><b>${Object.keys(d.puzzles.solved).length}</b><span>gelöst</span></div>
          <div><b>${d.puzzles.attempts ? Math.round(d.puzzles.correct / d.puzzles.attempts * 100) : 0}%</b><span>Quote</span></div>
          <div><b>${d.puzzles.bestStreak}</b><span>beste Serie</span></div>
        </div>
        <h4>Puzzle Rush Rekorde</h4>
        <div class="stat-grid three"><div><b>${d.puzzles.rush['3'] || 0}</b><span>3 Min</span></div><div><b>${d.puzzles.rush['5'] || 0}</b><span>5 Min</span></div><div><b>${d.puzzles.rush.survival || 0}</b><span>Überleben</span></div></div>
      </div>
      <div class="card">
        <h3>Eröffnungen</h3>
        ${topOps.length ? `<table class="stat-table">${topOps.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.n}×</td><td class="pos">${Math.round(v.w / v.n * 100)}% Siege</td></tr>`).join('')}</table>` : '<div class="muted">Noch keine Daten</div>'}
      </div>
    </div>
    <div class="card">
      <h3>🏅 Erfolge <span class="muted small">${Object.keys(d.achievements || {}).length}/${ACHIEVEMENTS.length}</span></h3>
      ${achievementsHTML()}
    </div>
    <div class="card">
      <h3>🏆 Besiegte Bots <span class="muted small">${Object.keys(d.beaten).length}/${BOTS.length}</span></h3>
      <div class="trophy-grid">${BOTS.map(b => `<a href="#play/bot/${b.id}" class="trophy-item ${d.beaten[b.id] ? 'won' : ''}" title="${b.name} (${b.elo})">${avatarHTML(b.avatar, b.color, 'lg')}<span>${b.name}</span><small>${b.elo}</small></a>`).join('')}</div>
    </div>
  </div>`;
  function chart() {
    const R = d.ratings[chartCat];
    $('.chart-title', app).textContent = `${CATEGORIES[chartCat].icon} ${CATEGORIES[chartCat].name}-Wertung`;
    const pts = [{ y: d.profile.startRating || 800, label: 'Start' }].concat(R.history.map(h => ({ y: h.r, label: fmtDate(h.t) })));
    $('.chart-box', app).innerHTML = R.history.length ? lineChartSVG(pts, { w: 800, h: 200 }) : '<div class="empty-chart">Noch keine gewerteten Partien in dieser Kategorie.</div>';
  }
  $$('.rating-card', app).forEach(b => b.onclick = () => { chartCat = b.dataset.cat; $$('.rating-card', app).forEach(x => x.classList.toggle('sel', x === b)); chart(); });
  $('[data-a=rename]', app).onclick = () => {
    const m = modal(`<h3>Name ändern</h3><input class="input" maxlength="24" value="${esc(d.profile.name)}"><div class="btn-row"><button class="btn">Speichern</button></div>`);
    const inp = $('input', m.el); inp.focus(); inp.select();
    const save = () => { const v = inp.value.trim(); if (v) { d.profile.name = v; Store.save(); updateSidebar(); } m.close(); Router.render(); };
    $('.btn', m.el).onclick = save; inp.onkeydown = e => { if (e.key === 'Enter') save(); };
  };
  $('.avatar-btn', app).onclick = () => {
    const m = modal(`<h3>Avatar wählen</h3><div class="avatar-pick">${AVATARS.map(a => `<button data-av="${a}">${a}</button>`).join('')}</div>`);
    $$('[data-av]', m.el).forEach(b => b.onclick = () => { d.profile.avatar = b.dataset.av; Store.save(); updateSidebar(); m.close(); Router.render(); });
  };
  chart();
}

/* ---------------------------- Einstellungen ----------------------------- */
const BOARD_THEMES = { green: 'Grün', brown: 'Holz', blue: 'Blau', gray: 'Grau', purple: 'Lila', coral: 'Koralle', ice: 'Eis', dark: 'Nacht' };
function renderSettings(app) {
  const s = S();
  const toggle = (key, label, sub) => `<label class="toggle-row"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="switch" data-k="${key}" ${s[key] ? 'checked' : ''}></label>`;
  app.innerHTML = `<div class="page-pad settings">
    <h1>⚙️ Einstellungen</h1>
    <div class="card"><h3>Brett</h3>
      <div class="theme-grid">${Object.entries(BOARD_THEMES).map(([k, v]) => `<button class="theme-opt ${s.boardTheme === k ? 'sel' : ''}" data-theme="${k}"><div class="theme-sw" data-board="${k}"><i></i><i></i><i></i><i></i></div><span>${v}</span></button>`).join('')}</div>
      <div class="opt-label">Figuren-Design</div>
      <div class="ptheme-grid">${Object.entries(PIECE_THEMES).map(([k, v]) => `<button class="ptheme-opt ${(s.pieceTheme || 'classic') === k ? 'sel' : ''}" data-ptheme="${k}"><div class="ptheme-prev" data-pieces="${k}">${[['w', 'k'], ['b', 'q'], ['w', 'n'], ['b', 'b'], ['w', 'r'], ['b', 'p']].map(([c, t]) => `<div><span class="piece ${c}">${pieceInner(c, t, k)}</span></div>`).join('')}</div><span>${v}</span></button>`).join('')}</div>
      <div class="opt-label">Figurengröße</div>
      <div class="seg psize-seg"><button data-v="small" class="${s.pieceSize === 'small' ? 'sel' : ''}">Klein</button><button data-v="normal" class="${s.pieceSize === 'normal' ? 'sel' : ''}">Normal</button><button data-v="large" class="${s.pieceSize === 'large' ? 'sel' : ''}">Groß</button></div>
      <div class="settings-preview">${miniBoardHTML('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'w', ['g1', 'f3'])}</div>
      ${toggle('coords', 'Koordinaten anzeigen')}
      ${toggle('legal', 'Mögliche Züge anzeigen', 'Punkte auf erreichbaren Feldern')}
      ${toggle('anim', 'Zug-Animationen')}
      ${toggle('autoQueen', 'Automatisch zur Dame umwandeln')}
    </div>
    <div class="card"><h3>Spiel</h3>
      ${toggle('sound', 'Töne', 'Zug-, Schlag- und Schachgeräusche')}
      ${toggle('liveGrade', 'Zugbewertung live', 'Nach jedem Zug ein Symbol wie ★ Bester Zug oder ?? Patzer – ohne den besseren Zug zu verraten')}
      ${toggle('evalBar', 'Bewertungsbalken in ungewerteten Partien')}
      ${toggle('confirmResign', 'Aufgeben bestätigen')}
    </div>
    <div class="card"><h3>Daten</h3>
      <p class="muted">Alle Daten (Wertungen, Partien, Rätsel) werden nur lokal in diesem Browser gespeichert. Erstelle regelmäßig eine Sicherung!</p>
      <div class="btn-row"><button class="btn secondary" data-a="export">⬇ Sicherung speichern</button><label class="btn secondary">⬆ Sicherung laden<input type="file" accept=".json" hidden class="import-file"></label></div>
      <div class="danger-zone"><b>Gefahrenzone</b><div class="btn-row"><button class="btn ghost danger" data-a="resetratings">Wertungen zurücksetzen</button><button class="btn ghost danger" data-a="resetall">Alle Daten löschen</button></div></div>
    </div>
    <div class="card about"><h3>Über</h3><p class="muted small">Check-Mate – kostenloses Offline-Schachtraining. Eigene Schach-Engine (Alpha-Beta-Suche mit Transpositionstabelle), ${BOTS.length} Bots, ${PUZZLES.length} von der Engine geprüfte Rätsel, ${OPENINGS.length} Eröffnungen. Keine Internetverbindung, kein Konto, keine Werbung.</p><p class="muted small">Figurensatz „Turnier“ (cburnett) von Colin M. L. Burnett, lizenziert unter GPLv2+ bzw. CC BY-SA 3.0.</p></div>
  </div>`;
  $$('[data-k]', app).forEach(i => i.onchange = () => { s[i.dataset.k] = i.checked; Store.save(); if (i.dataset.k === 'sound' && i.checked) Sound.play('move'); });
  $$('[data-theme]', app).forEach(b => b.onclick = () => { s.boardTheme = b.dataset.theme; Store.save(); applyTheme(); $$('[data-theme]', app).forEach(x => x.classList.toggle('sel', x === b)); });
  $$('[data-ptheme]', app).forEach(b => b.onclick = () => {
    s.pieceTheme = b.dataset.ptheme; Store.save(); applyTheme();
    $$('[data-ptheme]', app).forEach(x => x.classList.toggle('sel', x === b));
    $('.settings-preview', app).innerHTML = miniBoardHTML('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'w', ['g1', 'f3']);
    updateSidebar();
  });
  $$('.psize-seg button', app).forEach(b => b.onclick = () => { s.pieceSize = b.dataset.v; Store.save(); applyTheme(); $$('.psize-seg button', app).forEach(x => x.classList.toggle('sel', x === b)); });
  $('[data-a=export]', app).onclick = () => download(`check-mate-sicherung-${dateKey()}.json`, JSON.stringify(Store.data), 'application/json');
  $('.import-file', app).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (!obj.ratings || !obj.profile) throw new Error('Keine gültige Sicherung');
      if (!(await confirmDialog('Sicherung laden? Die aktuellen Daten werden ersetzt.', 'Laden'))) return;
      localStorage.setItem(Store.KEY, JSON.stringify(obj)); Store.load(); applyTheme(); updateSidebar(); toast('Sicherung geladen'); Router.render();
    } catch (err) { toast('Fehler: ' + err.message); }
  };
  $('[data-a=resetratings]', app).onclick = async () => {
    if (!(await confirmDialog('Alle Wertungen auf den Startwert zurücksetzen? Partien bleiben erhalten.', 'Zurücksetzen'))) return;
    const base = Store.data.profile.startRating || 800;
    for (const c of CAT_KEYS) Store.data.ratings[c] = { r: base, games: 0, best: base, history: [] };
    Store.save(); toast('Wertungen zurückgesetzt'); Router.render();
  };
  $('[data-a=resetall]', app).onclick = async () => {
    if (!(await confirmDialog('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.', 'Alles löschen'))) return;
    localStorage.removeItem(Store.KEY); Store.load(); if (Session) { Session.destroy(); Session = null; }
    applyTheme(); updateSidebar(); Router.go('home'); onboarding();
  };
}

/* ---------------------------- Lernen ------------------------------------ */
function renderLearn(app) {
  app.innerHTML = `<div class="page-pad learn">
    <h1>🎓 Lernen</h1>
    <p class="muted">Übe wichtige Endspieltechniken gegen eine starke Engine und lerne die Grundlagen.</p>
    <a class="action-card coords-card" href="#coords"><span class="ac-icon">🗺️</span><div><h3>Koordinaten-Training</h3><p>Finde in 30 Sekunden so viele Felder wie möglich – ohne Beschriftung. Rekord: ${Math.max((Store.data.coords || {}).w || 0, (Store.data.coords || {}).b || 0)}</p></div></a>
    <h2>Übungsstellungen</h2>
    <div class="practice-grid">${PRACTICE.map(p => {
      const col = new Chess.Position(p.fen).turn === Chess.WHITE ? 'w' : 'b';
      return `<div class="practice-card ${Store.data.practice[p.id] ? 'done' : ''}">
        ${miniBoardHTML(p.fen, col)}
        <div class="pc-body"><div class="pc-level">${p.level}${Store.data.practice[p.id] ? ' · <span class="pos">✓ geschafft</span>' : ''}</div><h3>${p.name}</h3><p>${p.desc}</p>
        <button class="btn" data-p="${p.id}">Üben</button></div></div>`;
    }).join('')}</div>
    <h2>Grundlagen & Taktik</h2>
    <div class="lesson-grid">${LESSONS.map(l => `<div class="lesson"><div class="lesson-icon">${l.icon}</div><h3>${l.title}</h3><p>${l.text}</p>${l.theme ? `<a class="link" href="#puzzles/theme/${encodeURIComponent(l.theme)}">Rätsel dazu üben ➜</a>` : ''}</div>`).join('')}</div>
  </div>`;
  $$('[data-p]', app).forEach(b => b.onclick = async () => {
    const p = PRACTICE.find(x => x.id === b.dataset.p);
    if (!(await ensureNoRunningGame())) return;
    const col = new Chess.Position(p.fen).turn === Chess.WHITE ? 'w' : 'b';
    startNewGame({ mode: 'practice', practiceId: p.id, startFen: p.fen, color: col, tc: 'none', rated: false });
  });
}
