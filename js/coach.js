/* =========================================================================
   Coach: eigene Coach-Figur und automatische Zug-Erklärungen
   ========================================================================= */
const COACH = {
  id: 'coach', name: 'Coach Max', elo: 1200, color: '#3d6b8c', style: 'normal',
  look: { bg: '#3d6b8c', hair: '#6b4a2e', hairStyle: 'side', beard: 'full', glasses: 'round', glassesColor: '#1d1d1d', clothes: '#2f5d46', shirt: '#f4f1ea' },
  hello: 'Hi, ich bin Max, dein Coach! Ich sage dir nach jedem Zug, wie gut er war. Viel Spaß!',
  win: 'Diesmal habe ich gewonnen – schau dir die Partie-Review an, da lernst du am meisten!',
  lose: 'Super gespielt! Du hast mich geschlagen. 🎉',
  draw: 'Remis – ein ordentliches Ergebnis!',
};
COACH.avatar = makeAvatar(COACH.look);

const COACH_LEVELS = [
  { elo: 400, name: 'Anfänger' },
  { elo: 800, name: 'Leicht' },
  { elo: 1200, name: 'Mittel' },
  { elo: 1600, name: 'Fortgeschritten' },
  { elo: 2000, name: 'Stark' },
];

const PIECE_ACC = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
const CLS_PHRASE = {
  brilliant: 'ist brillant!', great: 'ist ein großartiger Zug!', best: 'ist der beste Zug', excellent: 'ist exzellent', good: 'ist gut',
  book: 'ist ein Theoriezug', forced: 'ist erzwungen', inaccuracy: 'ist eine Ungenauigkeit', mistake: 'ist ein Fehler',
  miss: 'ist eine verpasste Chance', blunder: 'ist ein Patzer',
};

/** SAN mit deutschen Figurenbuchstaben (K, D, T, L, S) */
function sanDE(san) {
  const map = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
  return san.replace(/^[KQRBN]/, c => map[c]).replace(/=([QRBN])/, (_, c) => '=' + map[c]);
}

/** Was macht ein Zug? (Stellung VOR dem Zug) */
function describeMove(pos, uci) {
  const m = pos.moveFromUci(uci);
  if (!m) return null;
  const legal = pos.legalMoves();
  const san = pos.san(m, legal);
  const flags = Chess.mFlags(m), to = Chess.mTo(m);
  let capture = null;
  if (flags & Chess.F_CAPTURE) capture = (flags & Chess.F_EP) ? 'p' : Chess.PIECE_CHARS[pos.board[to] & 7];
  pos.makeMove(m);
  const check = pos.inCheck();
  const mate = check && pos.legalMoves().length === 0;
  pos.unmakeMove();
  return { san: sanDE(san), sanEn: san, capture, check, mate, to: uci.slice(2, 4), promo: !!Chess.mPromo(m) };
}

/**
 * Erklärung eines Zugs.
 * pos = Stellung VOR dem Zug, E0/E1 = Bewertungen vor/nach ({white, mate, best, pv}),
 * you = true, wenn der Zug vom Spieler stammt (Du-Form), sonst 3. Person
 */
function explainMove(pos, uci, E0, E1, cls, you = true) {
  const moverW = pos.turn === Chess.WHITE;
  const moverName = moverW ? 'Weiß' : 'Schwarz', oppName = moverW ? 'Schwarz' : 'Weiß';
  const d = describeMove(pos, uci);
  if (!d) return { title: uci, text: '', best: '' };
  const W = {
    opp: you ? 'dein Gegner' : oppName,
    Opp: you ? 'Dein Gegner' : oppName,
    allow: you ? 'erlaubst du' : `erlaubt ${moverName}`,
    hadMate: you ? 'Du hattest' : `${moverName} hatte`,
    couldHave: you ? 'Du hättest' : `${moverName} hätte`,
    take: you ? 'Du schlägst' : `${moverName} schlägt`,
    you: you ? 'du' : moverName,
    your: you ? 'deine' : 'die',
  };
  const title = `${d.sanEn} ${CLS_PHRASE[cls] || ''}`;
  // Bester Zug
  const bestD = E0 && E0.best && E0.best !== uci ? describeMove(pos, E0.best) : null;
  const mateFor = (E, white) => E && E.mate !== null && E.mate !== undefined && E.mate !== 0 && ((E.mate > 0) === white);
  let best;
  if (!bestD) best = you ? 'Du hast den besten Zug gefunden! ★' : 'Das war der beste Zug. ★';
  else best = `Am besten war <b>${bestD.san}</b>` + (bestD.mate ? ' – Schachmatt!' : mateFor(E0, moverW) ? ` – damit beginnt ein Matt in ${Math.abs(E0.mate)}.` : bestD.capture ? ` – damit ${you ? 'schlägst du' : 'schlägt ' + moverName} ${PIECE_ACC[bestD.capture]} auf ${bestD.to}.` : bestD.check ? ' mit Schach.' : '.');

  let text = '';
  const bad = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(cls);
  if (cls === 'book') text = 'Ein bekannter Eröffnungszug – gut, die Theorie zu kennen!';
  else if (cls === 'forced') text = 'Das war der einzige legale Zug.';
  else if (d.mate) text = 'Schachmatt! Perfekt zu Ende gespielt. 🎉';
  else {
    const m = pos.moveFromUci(uci);
    pos.makeMove(m);
    const reply = E1 && E1.best ? describeMove(pos, E1.best) : null;
    pos.unmakeMove();
    if (bad) {
      if (mateFor(E1, !moverW)) text = `Damit ${W.allow} ein Matt in ${Math.abs(E1.mate)}${reply ? `, beginnend mit ${reply.san}` : ''}.`;
      else if (mateFor(E0, moverW)) text = `${W.hadMate} ein Matt in ${Math.abs(E0.mate)} – ${bestD ? bestD.san : 'der beste Zug'} hätte es eingeleitet.`;
      else if (reply && reply.capture) text = `Jetzt kann ${W.opp} mit ${reply.san} ${PIECE_ACC[reply.capture]} auf ${reply.to} schlagen.`;
      else if (bestD && bestD.capture) text = `${W.couldHave} mit ${bestD.san} ${PIECE_ACC[bestD.capture]} auf ${bestD.to} gewinnen können.`;
      else if (reply && reply.check) text = `Danach hat ${W.opp} mit ${reply.san} ein unangenehmes Schach.`;
      else if (cls === 'inaccuracy') text = `Nicht ganz genau – ${bestD ? bestD.san : 'ein anderer Zug'} war etwas stärker.`;
      else text = `Damit verschlechtert sich die Stellung deutlich.${bestD ? ` Besser war ${bestD.san}.` : ''}`;
    } else {
      const wp = winPct(E1 ? E1.white : 0, E1 ? E1.mate : null);
      const mine = moverW ? wp : 100 - wp;
      if (cls === 'brilliant') text = 'Ein brillantes Opfer – die Figur darf nicht ungestraft genommen werden!';
      else if (cls === 'great') text = `${W.you === 'du' ? 'Du hast' : W.you + ' hat'} den Fehler sofort bestraft!`;
      else if (mateFor(E1, moverW)) text = `Stark! Jetzt gibt es ein Matt in ${Math.abs(E1.mate)}.`;
      else if (d.capture) text = `${W.take} ${PIECE_ACC[d.capture]} auf ${d.to}${mine > 60 ? ' und steht jetzt besser' : ''}.`;
      else if (d.check) text = 'Ein starkes Schach, das Druck macht.';
      else if (mine >= 85) text = 'Der Vorteil wird weiter ausgebaut – fast gewonnen!';
      else if (mine >= 60) text = 'Ein guter Zug, die Stellung ist vorteilhaft.';
      else if (mine >= 42) text = 'Die Stellung bleibt ausgeglichen.';
      else text = 'Ein guter Verteidigungszug in schwieriger Lage.';
      if (cls === 'good') text += ' Es gab aber noch etwas Stärkeres.';
    }
  }
  return { title, text, best, san: d.sanEn };
}

/** Kurzer Coach-Kommentar für die Partie gegen den Coach */
function coachComment(cls, exp) {
  const intro = {
    brilliant: 'Wow! 🤩', great: 'Klasse!', best: 'Perfekt!', excellent: 'Sehr gut!', good: 'Gut.', book: 'Schön.',
    forced: '', inaccuracy: 'Hmm…', mistake: 'Achtung!', miss: 'Schade!', blunder: 'Oh nein!',
  }[cls] || '';
  return `${intro} ${exp.text}`.trim();
}
