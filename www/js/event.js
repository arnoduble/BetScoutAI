// « Événement le plus probable » d'un match, hors 1N2 et double chance : total de buts (plus/moins),
// les deux équipes marquent, total de corners, total de cartons. On garde le plus probable parmi ceux
// dont la cote estimée atteint 1,25 (sinon ce serait toujours « + de 0,5 but » à 1,02).
import { legProbs, settleLeg } from './mycombi.js';
import { healthAdjust } from './health.js';

export const EVENT_MIN_ODDS = 1.25;
export const EVENT_FAMS = { tot: 'Buts', btts: 'Les 2 marquent', ct: 'Corners', kt: 'Cartons', sh: 'Tirs' };
const MARGIN = 0.93;            // marge habituelle des bookmakers sur ces marches
const REAL = { 'O2.5': 'o25', 'U2.5': 'u25' }; // cotes reelles disponibles pour certains marches

// ---------- Tirs (total du match) ----------
// Teste sur 1 755 matchs de 2025-26 (5 grands championnats, jamais vus) : mieux que la moyenne du championnat
// sur toutes les lignes, loi de Poisson bien calibree. Les tirs cadres n'apportaient rien : non utilises.
export const SHOT_LEAGUES = ['E0', 'SP1', 'I1', 'D1', 'F1'];
export const SHOT_LINES = [20.5, 22.5, 24.5, 26.5];
const DAYMS = 86400000, HALF = 120 * DAYMS, PRIOR = 6;
const fr = (x) => String(x).replace('.', ',');

/** Tirs obtenus / concedes par equipe (ponderes dans le temps, ramenes vers la moyenne). */
export function shotModel(results, now = Date.now()) {
  const rows = results.filter(r => Number.isFinite(r.hs) && Number.isFinite(r.as) && r.date > now - 400 * DAYMS);
  if (rows.length < 100) return null;
  let wS = 0, hA = 0, aA = 0;
  const t = {}, T = (id) => (t[id] ||= { f: 0, c: 0, w: 0 });
  for (const r of rows) {
    const w = Math.pow(0.5, (now - r.date) / HALF);
    wS += w; hA += w * r.hs; aA += w * r.as;
    const th = T(r.home), ta = T(r.away);
    th.f += w * r.hs; th.c += w * r.as; th.w += w;
    ta.f += w * r.as; ta.c += w * r.hs; ta.w += w;
  }
  const LH = hA / wS, LA = aA / wS, L = (LH + LA) / 2;
  const rate = {};
  for (const [k, x] of Object.entries(t)) rate[k] = { att: (x.f + PRIOR * L) / (x.w + PRIOR) / L, def: (x.c + PRIOR * L) / (x.w + PRIOR) / L };
  return { LH, LA, rate };
}
/** Tirs attendus pour un match, ou null. */
export function expectedShots(sm, home, away) {
  if (!sm || !sm.rate[home] || !sm.rate[away]) return null;
  return { sh: sm.LH * sm.rate[home].att * sm.rate[away].def, sa: sm.LA * sm.rate[away].att * sm.rate[home].def };
}
function shotEvents(shots) {
  if (!shots) return [];
  const mu = shots.sh + shots.sa;
  let p = Math.exp(-mu), cdf = 0;
  const cum = [];
  for (let k = 0; k < 80; k++) { if (k) p *= mu / k; cdf += p; cum.push(cdf); }
  return SHOT_LINES.flatMap(l => { const under = cum[Math.floor(l)];
    return [{ id: `SHO${l}`, fam: 'sh', label: `Tirs : + de ${fr(l)}`, p: 1 - under }, { id: `SHU${l}`, fam: 'sh', label: `Tirs : - de ${fr(l)}`, p: under }]; });
}

/** Liste des evenements possibles, du plus probable au moins probable (cote >= 1,25). */
export function bestEvents(engine, odds = {}, shots = null) {
  const probs = legProbs(engine);
  const goals = engine.defs.filter(d => EVENT_FAMS[d.fam] && probs[d.id] > 0).map(d => ({ id: d.id, fam: d.fam, label: d.label, p: probs[d.id] }));
  // 🩺 sante de l'IA : correction ou retrait des familles trop optimistes
  return [...goals, ...shotEvents(shots)].map(e => { const p = healthAdjust(e.p, 'ev:' + e.fam); return p == null ? null : { ...e, p }; }).filter(Boolean).map(e => {
    const real = REAL[e.id] && odds[REAL[e.id]];
    return { ...e, odds: real ? real : Math.max(1.01, MARGIN / e.p), estimated: !real };
  }).filter(e => e.p > 0 && e.odds >= EVENT_MIN_ODDS).sort((a, b) => b.p - a.p);
}

/** Reglement d'un evenement : r = { hg, ag, hthg, htag, hc, ac, hy, ay, hr, ar, hsh, ash } -> true / false / null */
export function settleEvent(id, r) {
  const m = String(id).match(/^SH([OU])([\d.]+)$/);
  if (!m) return settleLeg(id, r);
  if (!Number.isFinite(r.hsh) || !Number.isFinite(r.ash)) return null;
  const tot = r.hsh + r.ash, l = parseFloat(m[2]);
  return m[1] === 'O' ? tot > l : tot < l;
}
export const bestEvent = (engine, odds) => bestEvents(engine, odds)[0] || null;
