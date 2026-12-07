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
