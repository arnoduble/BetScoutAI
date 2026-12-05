// Règle « double chance du favori ou pas de nul » (étude sur 24 373 matchs de 20 championnats, 2020-2025) :
// avec un vrai favori, il fait plus souvent nul qu'il ne perd -> 1X / X2 du favori ;
// sur un match serré, l'outsider gagne plus souvent qu'il ne fait nul -> 12 « pas de nul ».
// Ici la règle est appliquée avec les probabilités de l'IA pour chaque match : nul contre défaite du favori.
import { computeMarkets } from './markets.js';
import { bookOdds } from './picks.js';

/** Choix de la règle pour un match de football. */
export function ruleFor(e) {
  const mk = computeMarkets(e.pred, e.fixture.odds || {});
  const g = (id) => mk.find(m => m.id === id);
  const p1 = g('1')?.p ?? 0, p2 = g('2')?.p ?? 0, pX = g('X')?.p ?? 0;
  const favHome = p1 >= p2, favP = favHome ? p1 : p2, loss = favHome ? p2 : p1;
  const dc = g(favHome ? '1X' : 'X2'), nd = g('12');
  if (!dc || !nd) return null;
  const choice = pX >= loss ? 'dc' : '12';
  const m = choice === 'dc' ? dc : nd;
  const o = bookOdds(m);
  return { e, choice, close: Math.abs(pX - loss) < 0.02, favP, pX, loss, market: m, odds: o.odds, estimated: o.estimated, minOdds: 1 / m.p, goals: (e.pred.lh || 0) + (e.pred.la || 0) };
}

/** Coupons de la règle : 3 × 1X/X2 + 1 × pas de nul, 2 × pas de nul, 6 × 1X/X2. */
export const REGLE_MIN_ODDS = 1.2; // en dessous, le pari ne rapporte presque rien
export function regleCoupons(rules, minOdds = REGLE_MIN_ODDS) {
  rules = rules.filter(r => r.odds >= minOdds);
  const dcs = rules.filter(r => r.choice === 'dc').sort((a, b) => b.market.p - a.market.p);
  // pas de nul : de preference dans les matchs ou l'on attend beaucoup de buts (moins de nuls)
  const nds = rules.filter(r => r.choice === '12').sort((a, b) => (b.market.p + (b.goals >= 2.9 ? 0.02 : 0)) - (a.market.p + (a.goals >= 2.9 ? 0.02 : 0)));
  const mk = (id, name, legs) => legs.length ? { id, name, legs, p: legs.reduce((x, r) => x * r.market.p, 1), odds: legs.reduce((x, r) => x * r.odds, 1), minOdds: legs.reduce((x, r) => x * r.minOdds, 1) } : null;
  const out = [];
  if (dcs.length >= 3 && nds.length >= 1) out.push(mk('mix', '3 × double chance + 1 × pas de nul', [...dcs.slice(0, 3), nds[0]]));
  if (nds.length >= 2) out.push(mk('nd2', '2 × pas de nul', nds.slice(0, 2)));
  if (dcs.length >= 6) out.push(mk('dc6', '6 × double chance du favori', dcs.slice(0, 6)));
  return out.filter(Boolean);
}
