/* =========================================================================
   Start der App
   ========================================================================= */
function updateSidebar() {
  const d = Store.data;
  const el = $('.side-profile');
  if (el) el.innerHTML = `${playerAvatar('sm')}<span class="sp-name">${esc(d.profile.name)}</span>`;
}

function onboarding() {
  if (Store.data.profile.onboarded) return;
  const levels = [
    { r: 400, t: 'Neu im Schach', d: 'Ich lerne gerade die Regeln', i: '🌱' },
    { r: 800, t: 'Anfänger', d: 'Ich kenne die Regeln und spiele ab und zu', i: '♟️' },
    { r: 1200, t: 'Fortgeschritten', d: 'Ich kenne Taktiken und Eröffnungen', i: '♞' },
    { r: 1600, t: 'Erfahren', d: 'Ich spiele regelmäßig im Verein / online', i: '♛' },
  ];
  let sel = 800;
  const m = modal(`
    <div class="onboard">
      <div class="ob-logo">♞</div>
      <h2>Willkommen bei Check-Mate!</h2>
      <p class="muted">Kostenlos üben gegen Bots, mit Wertungen, Rätseln und Partieanalyse – komplett offline.</p>
      <label class="opt-label">Wie heißt du?</label>
      <input class="input ob-name" maxlength="24" placeholder="Dein Name" value="">
      <label class="opt-label">Wie gut spielst du?</label>
      <div class="ob-levels">${levels.map(l => `<button class="ob-level ${l.r === sel ? 'sel' : ''}" data-r="${l.r}"><span class="ob-i">${l.i}</span><b>${l.t}</b><small>${l.d}</small><span class="ob-r">Start: ${l.r}</span></button>`).join('')}</div>
      <button class="btn big ob-go">Los geht's!</button>
    </div>`, { noClose: true, cls: 'wide' });
  $$('.ob-level', m.el).forEach(b => b.onclick = () => { sel = +b.dataset.r; $$('.ob-level', m.el).forEach(x => x.classList.toggle('sel', x === b)); });
  $('.ob-go', m.el).onclick = () => {
    const name = $('.ob-name', m.el).value.trim() || 'Spieler';
    const d = Store.data;
    d.profile.name = name; d.profile.onboarded = true; d.profile.startRating = sel;
    for (const c of CAT_KEYS) d.ratings[c] = { r: sel, games: 0, best: sel, history: [] };
    const sug = BOTS.slice().sort((a, b) => Math.abs(a.elo - sel) - Math.abs(b.elo - sel))[0];
    d.lastSetup.bot = sug.id;
    Store.save(); updateSidebar();
    m.close();
    Router.render();
    toast(`Viel Spaß, ${name}! Vorschlag: Spiel gegen ${sug.name} (${sug.elo}).`, 4000);
  };
  setTimeout(() => $('.ob-name', m.el).focus(), 50);
}

function init() {
  Store.load();
  applyTheme();
  Book.init();
  engine = new EngineClient();
  Router.register('home', renderHome);
  Router.register('play', renderPlay);
  Router.register('game', renderGame);
  Router.register('puzzles', renderPuzzles);
  Router.register('rush', renderRush);
  Router.register('learn', renderLearn);
  Router.register('analysis', renderAnalysis);
  Router.register('review', renderReview);
  Router.register('archive', renderArchive);
  Router.register('profile', renderProfile);
  Router.register('settings', renderSettings);
  Router.register('coords', renderCoords);
  window.addEventListener('hashchange', () => Router.render());
  $('.menu-toggle').onclick = () => document.body.classList.toggle('nav-open');
  document.addEventListener('pointerdown', () => Sound.init(), { once: true });
  // Einstellungen aus anderen Tabs sofort übernehmen (z. B. Figuren-Design)
  window.addEventListener('storage', e => {
    if (e.key !== Store.KEY || !e.newValue) return;
    try {
      const nd = JSON.parse(e.newValue);
      if (!nd.settings) return;
      const key = s => JSON.stringify([s.pieceTheme, s.boardTheme, s.pieceSize, s.coords]);
      const changed = key(nd.settings) !== key(S());
      Object.assign(Store.data.settings, nd.settings);
      applyTheme();
      if (changed) Router.render();
    } catch (err) { /* ignorieren */ }
  });
  window.addEventListener('beforeunload', () => { if (Session && Session.status === 'playing') Session.saveCurrent(); });
  updateSidebar();
  Router.render();
  onboarding();
  checkAchievements(true); // bereits erreichte Erfolge still nachtragen
}
document.addEventListener('DOMContentLoaded', init);
