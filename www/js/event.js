// « Événement le plus probable » d'un match, hors 1N2 et double chance : total de buts (plus/moins),
// les deux équipes marquent, total de corners, total de cartons. On garde le plus probable parmi ceux
// dont la cote estimée atteint 1,25 (sinon ce serait toujours « + de 0,5 but » à 1,02).
import { legProbs } from './mycombi.js';

export const EVENT_MIN_ODDS = 1.25;
export const EVENT_FAMS = { tot: 'Buts', btts: 'Les 2 marquent', ct: 'Corners', kt: 'Cartons' };
const MARGIN = 0.93;            // marge habituelle des bookmakers sur ces marches
const REAL = { 'O2.5': 'o25', 'U2.5': 'u25' }; // cotes reelles disponibles pour certains marches

/** Liste des evenements possibles, du plus probable au moins probable (cote >= 1,25). */
export function bestEvents(engine, odds = {}) {
  const probs = legProbs(engine);
  return engine.defs.filter(d => EVENT_FAMS[d.fam] && probs[d.id] > 0).map(d => {
    const p = probs[d.id], real = REAL[d.id] && odds[REAL[d.id]];
    return { id: d.id, fam: d.fam, label: d.label, p, odds: real ? real : Math.max(1.01, MARGIN / p), estimated: !real };
  }).filter(e => e.odds >= EVENT_MIN_ODDS).sort((a, b) => b.p - a.p);
}
export const bestEvent = (engine, odds) => bestEvents(engine, odds)[0] || null;
