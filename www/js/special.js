// Coupons de corners et de buteurs : chaque selection est comparee au modele de l'appli
// (corners : moyennes par equipe + loi de Poisson ; buteurs : part des buts de l'equipe et minutes jouees).
const fr = (x) => String(x).replace('.', ',');
const pois = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
/** P(X > line) pour une loi de Poisson de moyenne lam (line en ,5). */
export function pOver(lam, line) { let c = 0; for (let k = 0; k <= Math.floor(line); k++) c += pois(k, lam); return Math.max(0, 1 - c); }
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Type de selection : 'corner', 'scorer' ou null (1N2, buts... : traite ailleurs). */
export function specialKind(leg) {
  const t = norm(`${leg.market} ${leg.pick}`);
  if (/corner/.test(t)) return 'corner';
  if (/buteur|marque (un|a tout|au moins)|to score|anytime|premier but|1er buteur|dernier buteur|marquer/.test(t) && !/les (2|deux) equipes|equipe.*marque|btts/.test(t)) return 'scorer';
  return null;
}

/**
 * Corners : « + de 9,5 », « Corners Arsenal : - de 5,5 »... ec = { ch, ca } corners attendus.
 * Renvoie { p, desc, side, line, over } ou null si la ligne n'est pas lisible.
 */
export function cornerProb(leg, ec, sameTeam) {
  if (!ec) return null;
  const t = norm(`${leg.market} ${leg.pick}`).replace(',', '.');
  const lm = t.match(/(\+|-|plus|moins|over|under)\s*(de\s*)?(\d+(?:\.5)?)/);
  if (!lm) return null;
  const line = parseFloat(lm[3]), over = /\+|plus|over/.test(lm[1]);
  const side = sameTeam(leg.home) ? 'h' : sameTeam(leg.away) ? 'a' : null;
  const lam = side === 'h' ? ec.ch : side === 'a' ? ec.ca : ec.ch + ec.ca;
  const po = pOver(lam, line);
  return { p: over ? po : 1 - po, line, over, side, lam, desc: `${side ? (side === 'h' ? leg.home : leg.away) + ' : ' : ''}${over ? '+' : '-'} de ${fr(line)} corners` };
}
/** Meilleure ligne de corners sure (>= minP) dans le meme sens, pour remplacer une ligne trop risquee. */
export function saferCornerLine(c, minP = 0.75) {
  for (let k = 0; k < 8; k++) {
    const line = c.over ? c.line - k : c.line + k;
    if (line < 0.5) break;
    const po = pOver(c.lam, line), p = c.over ? po : 1 - po;
    if (p >= minP) return { line, p };
  }
  return null;
}

/** Buteur : retrouve le joueur cite dans les buteurs probables du match (nom de famille). */
export function findScorer(pick, sc) {
  if (!sc) return null;
  const words = norm(pick).replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !/^(buteur|marque|match|temps|reglementaire|oui|non|tout|moment|premier|dernier|but|buts)$/.test(w));
  const all = [...sc.home, ...sc.away];
  return all.find(s => { const n = norm(s.name); return words.some(w => n.split(/[\s.'-]+/).includes(w)); }) || null;
}

/** Verdict commun : probabilite IA vs probabilite du bookmaker (cote, marge ~7 %). */
export function verdict(p, odds, minP) {
  const bk = odds > 1 ? 0.93 / odds : null;
  const val = odds > 1 ? p * odds - 1 : null;
  if (p >= minP && (val == null || val > -0.08)) return { k: 'ok', bk, val };
  if (val != null && val > 0.05) return { k: 'value', bk, val };
  return { k: 'risk', bk, val };
}
