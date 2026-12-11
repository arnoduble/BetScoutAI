// Match ferme / ouvert : test sur 40 701 matchs (20 championnats, 2019-2026, cotes moyennes du marche).
// - FERME (marche +2,5 buts < 45 % ET nul >= 30 %) : 2,2 buts/match, 0-0 12 %, nul 33,5 % (le marche dit 31,3 %)
//   -> le nul y est sous-estime : jamais de victoire seche, plutot double chance ou moins de 3,5 buts
// - OUVERT (marche +2,5 buts >= 60 %) : 3,3 a 3,6 buts/match, 0-0 2 a 4 %, nul 14 a 21 %
//   -> « pas de nul » et « plus de buts » ; PAS « les 2 marquent » sur ce seul signal (il plafonne a ~57 %)
// La forme recente des equipes n'apporte rien de plus que la cote : non utilisee.
export const CLOSED_O25 = 0.45, CLOSED_DRAW = 0.30, OPEN_O25 = 0.60;

/** Probabilite de +2,5 buts : cotes du bookmaker si presentes (sans marge), sinon grille de scores de l'IA. */
export function pOver25(pred, odds = {}) {
  if (odds.o25 > 1 && odds.u25 > 1) return (1 / odds.o25) / (1 / odds.o25 + 1 / odds.u25);
  const m = pred?.matrix; if (!m) return null;
  let u = 0; for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) if (i + j <= 2) u += m[i][j];
  return 1 - u;
}
/** { type: 'ferme' | 'ouvert', pO, p00, pD } ou null (match ordinaire, autre sport, pas de donnees). */
export function matchType(pred, odds = {}) {
  if (!pred || pred.sport || !pred.final) return null;
  const pO = pOver25(pred, odds); if (pO == null) return null;
  const pD = pred.final.d, p00 = pred.matrix?.[0]?.[0] ?? null;
  if (pO < CLOSED_O25 && pD >= CLOSED_DRAW) return { type: 'ferme', pO, p00, pD };
  if (pO >= OPEN_O25) return { type: 'ouvert', pO, p00, pD };
  return null;
}
export const isClosed = (pred, odds) => matchType(pred, odds)?.type === 'ferme';

// Match equilibre : favori 1,85-2,30, nul 3,30-3,70, outsider 2,90-3,90 (test 2019-2026, 8 761 matchs).
// Victoire du favori seulement 45 %, « les 2 marquent » 55 %, « +2,5 buts » 51 % ; solides : -4,5 buts 87 %, le favori marque 79 %,
// but en 2e mi-temps 78 %, +1,5 but 75 %.
export function balanced(odds = {}) {
  const { h, d, a } = odds;
  if (!(h > 1 && d > 1 && a > 1) || d < 3.3 || d > 3.7) return null;
  const fav = h <= a ? 'h' : 'a', fo = Math.min(h, a), dog = Math.max(h, a);
  return fo >= 1.85 && fo <= 2.30 && dog >= 2.9 && dog <= 3.9 ? { fav } : null;
}
export const BALANCED_EVENTS = [['Moins de 4,5 buts', 87, 1.15], ['Le favori marque', 79, 1.27], ['But en 2e mi-temps', 78, 1.28], ['Plus de 1,5 but', 75, 1.33], ['Favori ou nul', 73, 1.37], ['Les 2 équipes marquent', 55, 1.81], ['Plus de 2,5 buts', 51, 1.96], ['Victoire du favori', 45, 2.2]];
