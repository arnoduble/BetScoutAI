// 🎰 Coupons à grosse cote (style des longs coupons à petites cotes) : on vise une cote totale (50, 100, 1 000...)
// en sachant que la chance est faible. BotBet affiche la VRAIE chance et ce qu'on récupère en moyenne.
// Calcul honnête : avec une marge m par sélection, chance = m^n / cote visée -> pour une même cote, MOINS de
// sélections = PLUS de chances. Le style « petites cotes » (1,10 - 1,35) demande beaucoup plus de matchs.
import { SAFE_LEAGUES } from './strategy.js';

export const LONG_FAMILIES = {
  equipe: { label: '⚽ Buts d\'une équipe', ids: ['H_O0.5', 'A_O0.5', 'H_O1.5', 'A_O1.5', 'H_U1.5', 'A_U1.5', 'H_U2.5', 'A_U2.5', 'H_U3.5', 'A_U3.5'] },
  match: { label: '🔢 Plus / moins de buts', ids: ['O0.5', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'U4.5', 'U5.5'] },
  dc: { label: '🛡️ Double chance', ids: ['1X', 'X2'] },
  mt: { label: '⏱️ Gagne une mi-temps', ids: ['WH_H', 'WH_A'] },
  victoire: { label: '🏆 Victoire / remboursé si nul', ids: ['1', '2', 'DNB1', 'DNB2'] },
};
export const LONG_STYLES = {
  petites: { label: 'Petites cotes (1,10 - 1,35)', p: [0.70, 0.92] },
  moyennes: { label: 'Cotes moyennes (1,35 - 2,00)', p: [0.48, 0.74] },
};
export const LONG_TARGETS = [10, 50, 100, 500, 1000, 5000];
export const LONG_MAX_LEGS = 40;
export const LONG_MIN_ODDS = 1.10; // cote minimum de chaque sélection (choix de Dublé, déc. 2026)
export const MARGIN = 0.93; // marge moyenne par sélection (cotes estimées)
// paris « du côté du favori » : jamais l'outsider sur ces marchés (comme les coupons type fifi007)
const FAV_SIDE = { '1X': 'H', X2: 'A', 'H_O0.5': 'H', 'A_O0.5': 'A', 'H_O1.5': 'H', 'A_O1.5': 'A', WH_H: 'H', WH_A: 'A', DNB1: 'H', DNB2: 'A', '1': 'H', '2': 'A' };

/** Sélections possibles : une par match (la meilleure : cote réelle généreuse d'abord, sinon la plus haute dans la fourchette). */
export function longLegs(cands, { now = Date.now(), ahead = 7 * 864e5, style = 'petites', families = Object.keys(LONG_FAMILIES), safeOnly = true } = {}) {
  const ids = new Set(families.flatMap(f => LONG_FAMILIES[f]?.ids || []));
  const [lo, hi] = (LONG_STYLES[style] || LONG_STYLES.petites).p;
  const best = new Map();
  for (const c of cands) {
    const f = c.fixture, id = c.market?.id, p = c.market?.p;
    if (!f || c.pred?.sport || !ids.has(id) || (safeOnly && !SAFE_LEAGUES.has(c.league))) continue;
    if (!(f.date > now + 5 * 60000 && f.date <= now + ahead) || !(p >= lo && p <= hi) || !(c.odds >= LONG_MIN_ODDS)) continue;
    const fin = c.pred?.final || {}, favH = (fin.h ?? 0) >= (fin.a ?? 0);
    if (FAV_SIDE[id] && FAV_SIDE[id] !== (favH ? 'H' : 'A')) continue;
    const leg = { key: c.key, league: c.league, home: f.home, away: f.away, date: f.date, marketId: id, label: c.market.label,
      p: Math.round(p * 1000) / 1000, odds: Math.round(c.odds * 100) / 100, r: p * c.odds, ...(c.estimated ? { estimated: true } : {}), ...(c.strat?.length ? { why: c.strat.join(' · ') } : {}), _c: c };
    const cur = best.get(c.key);
    if (!cur || leg.r > cur.r + 1e-9 || (Math.abs(leg.r - cur.r) < 1e-9 && leg.odds > cur.odds)) best.set(c.key, leg);
  }
  return [...best.values()].sort((a, b) => b.r - a.r || b.odds - a.odds);
}

/** Un coupon : on ajoute les meilleures sélections jusqu'à atteindre la cote visée (40 au plus). */
export function longCoupon(legs, target) {
  const pick = [];
  let odds = 1;
  for (const l of legs) { if (odds >= target || pick.length >= LONG_MAX_LEGS) break; pick.push(l); odds *= l.odds; }
  if (pick.length < 2) return null;
  const p = pick.reduce((x, l) => x * l.p, 1), ret = pick.reduce((x, l) => x * l.r, 1);
  return { legs: [...pick].sort((a, b) => a.date - b.date), odds: Math.round(odds * 100) / 100, p, ret, reached: odds >= target, estimated: pick.some(l => l.estimated) };
}

/** Jusqu'à n variantes sans match en commun (pour tenter plusieurs fois la même cote). */
export function longCoupons(legs, target, n = 3) {
  const out = [];
  let rest = legs;
  while (out.length < n) {
    const c = longCoupon(rest, target);
    if (!c || !c.reached) { if (c && !out.length) out.push(c); break; }
    out.push(c);
    const used = new Set(c.legs.map(l => l.key));
    rest = rest.filter(l => !used.has(l.key));
  }
  return out;
}

/** Chance d'atteindre une cote avec n sélections, marge m chacune : m^n / cote. */
export const chanceFor = (target, n, m = MARGIN) => Math.min(1, m ** n / target);
/** Nombre de sélections pour une cote visée avec une cote moyenne par sélection. */
export const legsFor = (target, avgOdds) => Math.max(1, Math.ceil(Math.log(target) / Math.log(avgOdds)));
