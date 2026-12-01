// Sélection automatique : paris les plus sûrs, value bets, coupons IA.
import { computeMarkets, expectedValue, confidence } from './markets.js';

// marchés retenus pour les coupons (les plus lisibles / disponibles partout)
const COUPON_MARKETS = ['1', '2', '1X', 'X2', '12', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'U4.5', 'BTTS_Y', 'BTTS_N', 'H_O0.5', 'A_O0.5', 'DNB1', 'DNB2', 'HT_O0.5',
  // hockey
  'HK_ML1', 'HK_ML2', 'HK_1X', 'HK_X2', 'HK_12', 'HK_O4.5', 'HK_O5.5', 'HK_U6.5', 'HK_U7.5', 'HK_PL1+', 'HK_PL2+', 'HK_BTTS_Y', 'HK_H1.5', 'HK_A1.5', 'HK_P1O0.5',
  // basket et tennis
  'BK_ML1', 'BK_ML2', 'TN_W1', 'TN_W2', 'TN_1S1', 'TN_1S2', 'TN_H1+1.5', 'TN_H2+1.5', 'TN_TU2.5', 'TN_TO2.5', 'TN_TU4.5', 'TN_FS1', 'TN_FS2'];
// lignes variables du basket (handicap, total) : BK_SP_-4.5, BK_O_221.5...
const isCouponMarket = (id) => COUPON_MARKETS.includes(id) || /^BK_(SP|SA|O|U)_/.test(id);
const EST_MARGIN = 0.93; // cote estimée = cote juste x 0.93 (marge bookmaker moyenne)

/** Cote utilisable : reelle si dispo, sinon estimee. */
export function bookOdds(mk) {
  if (mk.odds) return { odds: mk.odds, estimated: false };
  return { odds: Math.max(1.01, (1 / mk.p) * EST_MARGIN), estimated: true };
}

/**
 * entries = [{ league, fixture, pred, key }]
 * Renvoie les candidats (1 ligne par marche) enrichis de la cote et de l'EV.
 */
export function candidates(entries) {
  const out = [];
  for (const e of entries) {
    const mks = computeMarkets(e.pred, e.fixture.odds || {});
    for (const mk of mks) {
      const { odds, estimated } = bookOdds(mk);
      out.push({ ...e, market: mk, odds, estimated, ev: expectedValue(mk.p, odds) });
    }
  }
  return out;
}

export function safest(cands, minP = 0.75, limit = 30) {
  const best = new Map();
  cands.filter(c => isCouponMarket(c.market.id) && c.market.p >= minP && c.odds >= 1.12)
    .forEach(c => {
      // score : probabilite, avec petit bonus pour une cote moins ecrasee
      const s = c.market.p + Math.log(c.odds) * 0.15;
      const cur = best.get(c.key);
      if (!cur || s > cur.s) best.set(c.key, { ...c, s });
    });
  return [...best.values()].sort((a, b) => b.s - a.s).slice(0, limit);
}

export function valueBets(cands, edge = 0.05, limit = 30) {
  return cands
    .filter(c => !c.estimated && c.ev >= edge && c.odds <= 10 && c.market.p >= 0.2)
    .sort((a, b) => b.ev - a.ev)
    .slice(0, limit);
}

export const PROFILES = [
  { id: 'safe', name: 'Safe', icon: '🛡️', minP: 0.8, target: 2, max: 4, desc: 'Sélections à 80 %+ - cote ~2' },
  { id: 'standard', name: 'Standard', icon: '⚖️', minP: 0.68, target: 4, max: 5, desc: 'Équilibre fiabilité / cote ~4' },
  { id: 'ambitieux', name: 'Ambitieux', icon: '🚀', minP: 0.56, target: 12, max: 7, desc: 'Cote ~12 avec des paris solides' },
  { id: 'millionnaire', name: 'Millionnaire', icon: '💎', minP: 0.45, target: 60, max: 10, desc: 'Gros coup - cote 60+' },
];

/** Construit un coupon pour un profil (1 sélection max par match). */
export function buildCoupon(cands, profile) {
  const pool = cands.filter(c => isCouponMarket(c.market.id) && c.market.p >= profile.minP && c.odds >= 1.15);
  // meilleure option par match selon le profil
  const perMatch = new Map();
  for (const c of pool) {
    // safe : on maximise la proba ; profils agressifs : proba x log(cote) + valeur
    const s = profile.id === 'safe'
      ? c.market.p + 0.1 * Math.log(c.odds)
      : c.market.p * Math.log(c.odds) + Math.max(0, c.ev) * 0.5 + (c.estimated ? 0 : 0.02);
    const cur = perMatch.get(c.key);
    if (!cur || s > cur.s) perMatch.set(c.key, { ...c, s });
  }
  const sorted = [...perMatch.values()].sort((a, b) => b.s - a.s);
  const picks = [];
  let odds = 1, p = 1;
  // coupon mixte : on alterne les sports (pas plus de la moitie des selections d'un meme sport)
  const perSport = {}, cap = profile.mixed ? Math.max(1, Math.ceil(profile.max / 2)) : Infinity;
  for (const c of sorted) {
    if (picks.length >= profile.max || odds >= profile.target) break;
    const sp = c.pred?.sport || 'foot';
    if ((perSport[sp] ?? 0) >= cap) continue;
    perSport[sp] = (perSport[sp] ?? 0) + 1;
    picks.push(c); odds *= c.odds; p *= c.market.p;
  }
  if (!picks.length) return null;
  return { profile, picks, odds, p, ev: p * odds - 1 };
}

// ---------- TIPSTER IA ----------
// Ne garde que les pronostics ou plusieurs signaux sont d'accord :
//  1. probabilite IA elevee ;
//  2. indice de confiance du match (nettete, volume de donnees, accord modele / marche) ;
//  3. le marche ne contredit pas l'IA (cote reelle compatible) ;
//  4. assez de matchs connus pour les deux equipes / joueurs.
const TIP_MARKETS = new Set(['1', '2', '1X', 'X2', '12', 'O1.5', 'U3.5', 'U4.5', 'H_O0.5', 'A_O0.5', 'DNB1', 'DNB2',
  'HK_ML1', 'HK_ML2', 'HK_1X', 'HK_X2', 'HK_O4.5', 'HK_U7.5', 'HK_PL1+', 'HK_PL2+',
  'BK_ML1', 'BK_ML2', 'TN_W1', 'TN_W2', 'TN_1S1', 'TN_1S2', 'TN_H1+1.5', 'TN_H2+1.5']);
const isTipMarket = (id) => TIP_MARKETS.has(id) || /^BK_(SP|SA)_/.test(id);

/** Analyse d'un candidat : signaux, note sur 5, raisons affichees. null si rejete. */
export function tipsterCheck(c) {
  const p = c.market.p, pred = c.pred;
  if (!isTipMarket(c.market.id) || c.odds < 1.12) return null;
  if (!pred.known) return null;
  const conf = confidence(pred);
  const reasons = [`IA ${Math.round(p * 100)} %`];
  let score = p;
  // le marche ne doit pas etre nettement moins optimiste que l'IA
  if (!c.estimated) {
    const implied = (1 / c.odds) * 0.95; // marge bookmaker approximative retiree
    if (implied < p - 0.08) return null;
    reasons.push(`marché ${Math.round(implied * 100)} %`);
    score += 0.03;
  } else if (p < 0.8) return null; // sans cote reelle, on exige plus
  if (conf < 40) return null;
  reasons.push(`confiance ${conf}`);
  score += conf / 1000;
  if (pred.gamesHome >= 15 && pred.gamesAway >= 15) { reasons.push('données solides'); score += 0.01; }
  if (p < 0.72) return null;
  const stars = Math.max(1, Math.min(5, Math.round((p - 0.7) / 0.05) + (conf >= 60 ? 1 : 0)));
  return { ...c, score, stars, reasons, conf };
}

/** Meilleurs tips : 1 par match, 2 maximum par championnat. */
export function tipsterPicks(cands, limit = 8) {
  const best = new Map();
  for (const c of cands) {
    const t = tipsterCheck(c);
    if (!t) continue;
    const cur = best.get(c.key);
    if (!cur || t.score > cur.score) best.set(c.key, t);
  }
  const perLeague = {};
  return [...best.values()].sort((a, b) => b.score - a.score).filter(t => {
    perLeague[t.league] = (perLeague[t.league] ?? 0) + 1;
    return perLeague[t.league] <= 2;
  }).slice(0, limit);
}
