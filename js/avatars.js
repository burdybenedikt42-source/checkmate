/* =========================================================================
   Illustrierte Porträt-Avatare (eigene SVG-Zeichnungen, keine Fotos)
   look: { bg, skin, hair, hairStyle, beard, glasses, hat, clothes, shirt, tie, age }
   ========================================================================= */
function shadeColor(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = v => Math.max(0, Math.min(255, v + amt));
  const r = c(n >> 16), g = c((n >> 8) & 255), b = c(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

function makeAvatar(L) {
  const skin = L.skin || '#f1c9a5', skinD = shadeColor(skin, -28), hair = L.hair || '#3b2a20';
  const clothes = L.clothes || '#2c3e50', shirt = L.shirt || '#f4f1ea';
  let back = '', front = '', hatSvg = '';
  // Haare hinter dem Kopf (lang)
  if (L.hairStyle === 'long') back += `<path d="M17 27 C15 42 17 50 21 52 L43 52 C47 50 49 42 47 27 C46 15 18 15 17 27Z" fill="${hair}"/>`;
  if (L.hairStyle === 'wild') back += `<path d="M12 30 C8 22 13 12 20 11 C22 5 30 4 34 8 C40 3 49 7 49 14 C56 16 57 25 52 31 C55 36 50 40 47 36 L17 36 C14 40 9 36 12 30Z" fill="${hair}"/>`;
  if (L.hairStyle === 'sides') back += `<path d="M17 24 C14 34 15 42 19 44 L22 30Z M47 24 C50 34 49 42 45 44 L42 30Z" fill="${hair}"/>`;
  // Kleidung & Hals
  const body = `
    <path d="M6 64 C6 50 17 45 32 45 C47 45 58 50 58 64Z" fill="${clothes}"/>
    <path d="M25 45 L32 55 L39 45Z" fill="${shirt}"/>
    ${L.tie ? `<path d="M30.5 47 L33.5 47 L34.5 58 L32 61 L29.5 58Z" fill="${L.tie}"/>` : ''}
    ${L.hoodie ? `<path d="M18 47 C22 52 27 54 32 54 C37 54 42 52 46 47" fill="none" stroke="${shadeColor(clothes, -25)}" stroke-width="2.5"/>` : ''}
    <path d="M6 64 C6 52 14 47 24 46 L32 56 L40 46 C50 47 58 52 58 64" fill="none" stroke="${shadeColor(clothes, -30)}" stroke-width="1"/>
    <rect x="27" y="36" width="10" height="11" rx="3" fill="${skinD}"/>`;
  // Kopf
  const age = L.age || 0;
  const head = `
    <ellipse cx="18.6" cy="30" rx="3" ry="4" fill="${skinD}"/><ellipse cx="45.4" cy="30" rx="3" ry="4" fill="${skinD}"/>
    <ellipse cx="32" cy="28.5" rx="13" ry="15" fill="${skin}"/>
    ${age ? `<path d="M25 33.5 q2 1 3.5 0 M35.5 33.5 q2 1 3.5 0" stroke="${skinD}" stroke-width=".8" fill="none"/><path d="M26 20.5 q6 -1.5 12 0" stroke="${skinD}" stroke-width=".7" fill="none"/>` : ''}
    <ellipse cx="26.8" cy="29.5" rx="1.7" ry="1.9" fill="#2a211c"/><ellipse cx="37.2" cy="29.5" rx="1.7" ry="1.9" fill="#2a211c"/>
    <circle cx="27.3" cy="29" r=".5" fill="#fff"/><circle cx="37.7" cy="29" r=".5" fill="#fff"/>
    <path d="M23.8 ${L.brows === 'thick' ? '24.8' : '25.3'} q3 -1.6 5.8 -.2 M34.4 ${L.brows === 'thick' ? '24.6' : '25.1'} q2.8 -1.4 5.8 .2" stroke="${L.browColor || hair}" stroke-width="${L.brows === 'thick' ? 2.2 : 1.5}" fill="none" stroke-linecap="round"/>
    <path d="M32 30.5 q-2 4.5 .6 5" stroke="${skinD}" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M28 38.5 q4 ${L.smile === false ? 0.6 : 2.4} 8 0" stroke="#8a3f32" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
  // Haare vorne
  switch (L.hairStyle) {
    case 'short': front += `<path d="M18.6 27 C17 12 47 12 45.4 27 C43 20 39 17.5 32 17.5 C25 17.5 21 20 18.6 27Z" fill="${hair}"/>`; break;
    case 'side': front += `<path d="M18.6 28 C16 11 48 10 45.4 27 C44 22 41 19.5 36 18.5 C30 21 24 21 18.6 28Z" fill="${hair}"/><path d="M27 15 q4 2 9 3.5" stroke="${shadeColor(hair, 35)}" stroke-width="1" fill="none"/>`; break;
    case 'slick': front += `<path d="M18.6 26 C17 12 47 12 45.4 26 C44 19 38 16.5 32 16.8 C25 17 20.5 19 18.6 26Z" fill="${hair}"/><path d="M24 16.5 q8 -2.5 16 .5" stroke="${shadeColor(hair, 60)}" stroke-width="1.1" fill="none" opacity=".7"/>`; break;
    case 'curly': front += [[22, 18], [27, 15], [32, 14], [37, 15], [42, 18], [19.5, 23], [44.5, 23]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${hair}"/>`).join(''); break;
    case 'messy': front += `<path d="M18 28 C15 14 22 10 26 12 C28 8 36 8 38 12 C43 10 50 15 46 28 C44 21 40 19 37 20 C35 17 31 19 29 18 C26 20 21 20 18 28Z" fill="${hair}"/>`; break;
    case 'receding': front += `<path d="M18.6 27 C17.5 18 21 15 24 14.5 C22 18 21 22 18.6 27Z M45.4 27 C46.5 18 43 15 40 14.5 C42 18 43 22 45.4 27Z" fill="${hair}"/><path d="M25 14.6 q7 -2 14 0 q-7 2.5 -14 0Z" fill="${hair}"/>`; break;
    case 'long': front += `<path d="M18.6 28 C16 12 48 12 45.4 28 C43 19 38 17 32 17 C26 17 21 19 18.6 28Z" fill="${hair}"/>`; break;
    case 'wild': front += `<path d="M19 24 C18 15 25 12 32 13 C39 12 46 15 45 24 C42 18 37 17 32 18 C27 17 22 18 19 24Z" fill="${hair}"/>`; break;
    case 'sides': case 'bald': front += `<path d="M18.4 27 C17.6 22 18.6 19 20.5 18 C20 21 19.8 24 18.4 27Z M45.6 27 C46.4 22 45.4 19 43.5 18 C44 21 44.2 24 45.6 27Z" fill="${hair}"/>`; break;
  }
  // Bart
  const bc = L.beardColor || hair;
  if (L.beard === 'full') front += `<path d="M19 30 C18.5 44 25 49 32 49 C39 49 45.5 44 45 30 C43 37 39 40.5 32 40.5 C25 40.5 21 37 19 30Z" fill="${bc}"/><path d="M27 35.6 q5 -2.4 10 0 q-5 1.8 -10 0Z" fill="${bc}"/>`;
  if (L.beard === 'long') front += `<path d="M19 30 C18 46 25 58 32 60 C39 58 46 46 45 30 C43 37 39 40.5 32 40.5 C25 40.5 21 37 19 30Z" fill="${bc}"/><path d="M26.5 35.6 q5.5 -2.8 11 0 q-5.5 2 -11 0Z" fill="${bc}"/>`;
  if (L.beard === 'mustache') front += `<path d="M26 36.2 q6 -3.4 12 0 q-2 1.6 -6 .4 q-4 1.2 -6 -.4Z" fill="${bc}"/>`;
  if (L.beard === 'goatee') front += `<path d="M28.5 40.5 q3.5 1 7 0 q-.5 5 -3.5 5.5 q-3 -.5 -3.5 -5.5Z" fill="${bc}"/><path d="M27 36.2 q5 -2.6 10 0 q-5 1.4 -10 0Z" fill="${bc}"/>`;
  if (L.beard === 'stubble') front += `<path d="M20 32 C21 42 26 45.5 32 45.5 C38 45.5 43 42 44 32 C42 38 38 41 32 41 C26 41 22 38 20 32Z" fill="${hair}" opacity=".28"/>`;
  // Brille
  if (L.glasses) front += `<g fill="${L.glasses === 'round' ? 'rgba(255,255,255,.15)' : 'none'}" stroke="${L.glassesColor || '#2b2b2b'}" stroke-width="1.2"><circle cx="26.8" cy="29.5" r="3.9"/><circle cx="37.2" cy="29.5" r="3.9"/><path d="M30.7 29.3 q1.3 -1 2.6 0 M22.9 29 L19.5 28 M41.1 29 L44.5 28"/></g>`;
  // Hüte
  if (L.hat === 'bicorne') hatSvg = `<path d="M5 23 C14 6 50 6 59 23 C50 17 42 15.5 32 15.5 C22 15.5 14 17 5 23Z" fill="#161616"/><path d="M5 23 C14 6 50 6 59 23" fill="none" stroke="#c9a227" stroke-width="1.3"/><circle cx="32" cy="12.5" r="2.8" fill="#2a4a9a" stroke="#fff" stroke-width="1"/><circle cx="32" cy="12.5" r="1" fill="#d22"/>`;
  if (L.hat === 'fedora') hatSvg = `<ellipse cx="32" cy="18.5" rx="19" ry="3.6" fill="${L.hatColor || '#3a3127'}"/><path d="M19.5 18 C19 9 23 5.5 32 7.5 C41 5.5 45 9 44.5 18Z" fill="${L.hatColor || '#3a3127'}"/><path d="M20 15.8 L44 15.8 L44 18 L20 18Z" fill="#111"/><path d="M28 7.5 q4 3 8 0" stroke="${shadeColor(L.hatColor || '#3a3127', -25)}" stroke-width="1" fill="none"/>`;
  if (L.hat === 'tophat') hatSvg = `<ellipse cx="32" cy="17" rx="16" ry="3" fill="#111"/><rect x="22" y="3" width="20" height="14" rx="1.5" fill="#1a1a1a"/><rect x="22" y="12.5" width="20" height="2.6" fill="#7a1f1f"/>`;
  const bg = L.bg || '#555';
  return `<svg class="avatar-svg" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="${bg}"/><circle cx="32" cy="26" r="24" fill="${shadeColor(bg, 22)}" opacity=".55"/>${back}${body}${head}${front}${hatSvg}</svg>`;
}
