// Grille IA 12 : 12 matchs du week-end au maximum, avec 4 à 5 nuls ciblés et 7 à 8 victoires sèches.
// Publiée le vendredi à partir de 18 h par la tâche automatique du site (même fenêtre que les coupons
// du week-end), jamais modifiée ensuite, puis réglée avec les scores officiels.
//
// Règles (tests 2019-2026) :
// - le nul n'est mis que si sa probabilité atteint GR_DRAW_MIN (28 %) : en dessous, il n'est pas justifié ;
//   s'il n'y en a pas 4, la grille le dit au lieu d'inventer des nuls ;
// - Serie B : +2,7 points sur le nul (seul championnat où il est vraiment sous-estimé) ;
// - victoires sèches : les favoris les plus sûrs, jamais sur un match déjà pris pour le nul ;
// - version « sécurisée » : les 3 lignes les plus fragiles passent en double (1N / N2 / 12).
import { weekendWindow } from './weekend.js';

export const GR_MAX = 12, GR_DRAWS = [4, 5], GR_DRAW_MIN = 0.28, GR_DOUBLES = 3;
const DRAW_BONUS = { I2: 0.027 };
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Résultat 1 / X / 2 d'un score. */
export const outcomeOf = (s) => (s[0] > s[1] ? '1' : s[0] < s[1] ? '2' : 'X');
/** Le choix (« 1 », « X », « 1X »...) est-il bon pour ce score ? */
export const pickOk = (pick, s) => pick.includes(outcomeOf(s));
const pOf = (pick, q) => pick.split('').reduce((s, c) => s + q[c === '1' ? 0 : c === 'X' ? 1 : 2], 0);

/** Double qui couvre le mieux une ligne : on ajoute le résultat le plus probable parmi les deux autres. */
export function doubleOf(pick, q) {
  const others = ['1', 'X', '2'].filter(c => c !== pick).sort((x, y) => pOf(y, q) - pOf(x, q));
  return ['1', 'X', '2'].filter(c => c === pick || c === others[0]).join('');
}

/** Construit la grille à partir des matchs analysés (football). */
export function buildGrille(entries, from, to, now = Date.now()) {
  const ok = entries.filter(e => !e.pred?.sport && e.pred?.final && e.fixture.date > now + 30 * 60000 && e.fixture.date >= from && e.fixture.date <= to);
  const seen = new Set();
  const pool = ok.filter(e => { const k = e.fixture.home + '|' + e.fixture.away; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(e => { const { h, d, a } = e.pred.final, dd = Math.min(0.5, d + (DRAW_BONUS[e.league] || 0)), s = h + dd + a;
      return { e, q: [h / s, dd / s, a / s], real: !!e.fixture.odds?.h }; });
  // nuls : les plus probables, au moins 28 %, cotes réelles en priorité
  const drawsOk = pool.filter(x => x.q[1] >= GR_DRAW_MIN).sort((x, y) => (y.real - x.real) || (y.q[1] - x.q[1]));
  const nD = Math.min(GR_DRAWS[1], drawsOk.length);
  const draws = drawsOk.slice(0, nD);
  const used = new Set(draws.map(x => x.e));
  const nW = GR_MAX - Math.max(nD, GR_DRAWS[0]);  // 8 victoires si 4 nuls ou moins, 7 si 5 nuls
  const wins = pool.filter(x => !used.has(x.e)).sort((x, y) => Math.max(y.q[0], y.q[2]) - Math.max(x.q[0], x.q[2])).slice(0, nW);
  if (draws.length + wins.length < 6) return null;
  const leg = (x, pick) => ({ key: x.e.key, league: x.e.league, home: x.e.fixture.home, away: x.e.fixture.away, date: x.e.fixture.date,
    pick, p: r3(pOf(pick, x.q)), q: x.q.map(r3), ...(x.e.fixture.odds?.h ? { o: [x.e.fixture.odds.h, x.e.fixture.odds.d, x.e.fixture.odds.a].map(v => Math.round(v * 100) / 100) } : {}) });
  const legs = [...draws.map(x => leg(x, 'X')), ...wins.map(x => leg(x, x.q[0] >= x.q[2] ? '1' : '2'))].sort((a, b) => a.date - b.date);
  // version sécurisée : les lignes les plus fragiles passent en double
  [...legs].sort((a, b) => a.p - b.p).slice(0, GR_DOUBLES).forEach(l => { l.dbl = doubleOf(l.pick, l.q); l.pd = r3(pOf(l.dbl, l.q)); });
  return { legs, ...grilleProbs(legs), draws: draws.length, wins: wins.length, ...(draws.length < GR_DRAWS[0] ? { fewDraws: true } : {}) };
}

/** Grille sur une liste de matchs imposée (ex. grille Loto Foot) : chaque match reçoit 1, N ou 2.
 *  Nuls : les 4 à 5 plus probables (au moins 28 %) ; les autres : le favori. */
export function buildFixedGrille(entries) {
  const pool = entries.filter(e => e.pred?.final).map(e => { const { h, d, a } = e.pred.final, dd = Math.min(0.5, d + (DRAW_BONUS[e.league] || 0)), s = h + dd + a; return { e, q: [h / s, dd / s, a / s] }; });
  if (!pool.length) return null;
  const draws = pool.filter(x => x.q[1] >= GR_DRAW_MIN).sort((x, y) => y.q[1] - x.q[1]).slice(0, GR_DRAWS[1]);
  const legs = pool.map(x => { const pick = draws.includes(x) ? 'X' : x.q[0] >= x.q[2] ? '1' : '2';
    return { key: x.e.key, league: x.e.league, home: x.e.fixture.home, away: x.e.fixture.away, date: x.e.fixture.date, pick, p: r3(pOf(pick, x.q)), q: x.q.map(r3) }; });
  [...legs].sort((a, b) => a.p - b.p).slice(0, GR_DOUBLES).forEach(l => { l.dbl = doubleOf(l.pick, l.q); l.pd = r3(pOf(l.dbl, l.q)); });
  return { legs, ...grilleProbs(legs), draws: draws.length, wins: legs.length - draws.length, ...(draws.length < GR_DRAWS[0] ? { fewDraws: true } : {}) };
}

/** Probabilités : grille entièrement juste (sèche / sécurisée) et nombre moyen de bons résultats. */
export function grilleProbs(legs) {
  return {
    pAll: legs.reduce((x, l) => x * l.p, 1),
    pSec: legs.reduce((x, l) => x * (l.pd ?? l.p), 1),
    exp: r3(legs.reduce((s, l) => s + l.p, 0)),
  };
}

/** Grille du week-end (null hors fenêtre de publication). */
export function buildWeekendGrille(entries, now = Date.now(), force = false) {
  const w = weekendWindow(now, force);
  if (!w) return null;
  const g = buildGrille(entries, w.from, w.to, now);
  return { weekend: w.key, createdAt: new Date(now).toISOString(), ...(g || { none: true }) };
}

export function addGrilleIfDue(history, built) {
  if (!built || history.some(h => h.weekend === built.weekend)) return false;
  history.push(built);
  return true;
}

/** Règle une ligne avec le score final ; puis la grille quand toutes les lignes sont réglées. */
export function settleGrille(g) {
  if (g.none) return g;
  for (const l of g.legs) if (Array.isArray(l.s)) { l.ok = pickOk(l.pick, l.s); if (l.dbl) l.okd = pickOk(l.dbl, l.s); }
  const done = g.legs.every(l => typeof l.ok === 'boolean');
  if (done) {
    g.good = g.legs.filter(l => l.ok).length;
    g.goodSec = g.legs.filter(l => l.dbl ? l.okd : l.ok).length;
    g.status = 'done';
  }
  return g;
}

/** Bilan de toutes les grilles réglées : bons résultats par grille, nuls et victoires (réel contre annoncé). */
export function grilleStats(history) {
  const done = history.filter(g => !g.none && g.status === 'done');
  const legs = done.flatMap(g => g.legs);
  const fam = (l) => { const n = l.length; return { n, ok: l.filter(x => x.ok).length, pAvg: n ? l.reduce((s, x) => s + x.p, 0) / n : 0 }; };
  return {
    grids: done.length,
    avgGood: done.length ? done.reduce((s, g) => s + g.good, 0) / done.length : null,
    avgExp: done.length ? done.reduce((s, g) => s + g.exp, 0) / done.length : null,
    best: done.length ? Math.max(...done.map(g => g.good)) : null,
    full: done.filter(g => g.good === g.legs.length).length,
    fullSec: done.filter(g => g.goodSec === g.legs.length).length,
    draws: fam(legs.filter(l => l.pick === 'X')),
    wins: fam(legs.filter(l => l.pick !== 'X')),
  };
}
