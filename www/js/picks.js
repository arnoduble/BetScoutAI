// Sélection automatique : paris les plus sûrs, value bets, coupons IA.
import { computeMarkets, expectedValue, confidence } from './markets.js';
import { healthAdjust, marketFam } from './health.js';
import { isClosed } from './ouverture.js';
import { stratAdjust, SAFE_LEAGUES, TESTED_LEAGUES, lisible } from './strategy.js';

// marchés retenus pour les coupons (les plus lisibles / disponibles partout)
const COUPON_MARKETS = ['1', '2', '1X', 'X2', '12', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'U4.5', 'BTTS_Y', 'BTTS_N', 'H_O0.5', 'A_O0.5', 'DNB1', 'DNB2', 'HT_O0.5', 'WH_H', 'WH_A',
  // hockey
  'HK_ML1', 'HK_ML2', 'HK_1X', 'HK_X2', 'HK_12', 'HK_O4.5', 'HK_O5.5', 'HK_U6.5', 'HK_U7.5', 'HK_PL1+', 'HK_PL2+', 'HK_BTTS_Y', 'HK_H1.5', 'HK_A1.5', 'HK_P1O0.5',
  // basket et tennis
  'BK_ML1', 'BK_ML2', 'TN_W1', 'TN_W2', 'TN_1S1', 'TN_1S2', 'TN_H1+1.5', 'TN_H2+1.5', 'TN_TU2.5', 'TN_TO2.5', 'TN_TU4.5', 'TN_FS1', 'TN_FS2'];
// lignes variables du basket (handicap, total) : BK_SP_-4.5, BK_O_221.5...
// Bilan au 29/12 (coupons du week-end) : « Moins de X buts » 14 sur 29 passés (annoncé 66 %), « BTTS Non » 5 sur 10.
// Retirés des coupons tant que la Santé de l'IA ne les a pas revalidés.
export const BANNED_COUPON_MARKETS = new Set(['U2.5', 'U3.5', 'U4.5', 'BTTS_N']);
const isCouponMarket = (id) => (COUPON_MARKETS.includes(id) || /^BK_(SP|SA|O|U)_/.test(id)) && !BANNED_COUPON_MARKETS.has(id);
// Profils proposés (bilan au 29/12) : Sûr 70 % et Safe gagnent ; Standard 0/4, Ambitieux 0/8, Millionnaire 1/8 : retirés.
export const SHOWN_PROFILES = ['sur70', 'safe'];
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
const FAV_H = new Set(['W1_BTTS', '1', '1X', '12', 'DNB1', '1_O15', '1X_U35', '1X_O15', 'AH1-1', 'AH1+1', 'WTN_H', 'CS_H', 'HT1']);
const FAV_A = new Set(['W2_BTTS', '2', 'X2', '12', 'DNB2', '2_O15', 'X2_U35', 'X2_O15', 'AH2-1', 'AH2+1', 'WTN_A', 'CS_A', 'HT2']);
const favMarket = (id, favH) => (favH ? FAV_H : FAV_A).has(id);

export function candidates(entries) {
  const out = [];
  for (const e of entries) {
    const mks = computeMarkets(e.pred, e.fixture.odds || {});
    const closed = isClosed(e.pred, e.fixture.odds || {});
    for (const mk of mks) {
      // match piege : pas de pari sur la victoire du favori (les paris sur les buts restent)
      if (e.trap && favMarket(mk.id, e.trap.favH)) continue;
      // match ferme (le nul y est sous-estime) : pas de victoire seche
      if ((mk.id === '1' || mk.id === '2') && closed) continue;
      const { odds, estimated } = bookOdds(mk);
      // 🩺 sante de l'IA : famille ou championnat trop optimiste de facon prouvee -> probabilite corrigee ou pari retire
      const hp = e.pred.sport ? mk.p : healthAdjust(mk.p, marketFam(mk.id), e.league);
      if (hp == null) continue;
      // 🧠 strategie BotBet : effets mesures (gros favori, match ferme / equilibre, match retour, mi-temps)
      const st = stratAdjust(hp === mk.p ? mk : { ...mk, p: hp }, e.pred, e.fixture.odds || {}, e.league);
      if (!st) continue;
      const m2 = st.p === mk.p ? mk : { ...mk, p: st.p, raw: mk.p };
      out.push({ ...e, market: m2, odds, estimated, ev: expectedValue(m2.p, odds), strat: st.tags });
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
  // test 2019-2026 (48 495 matchs) : 2 selections a 78-85 % -> coupon gagne ~68-71 % du temps ; la victoire du favori est le pari le plus sous-estime
  // safeOnly : seulement les championnats fiables ; maxUntested : sélections permises hors des 20 championnats testés
  { id: 'sur70', name: 'Sûr 70 %', icon: '🎯', minP: 0.78, target: 9, max: 2, safeOnly: true, desc: '2 sélections à 78 %+ · gagne ~7 fois sur 10 · cote ~1,35' },
  // test : 2 sélections à 80 %+ de championnats différents -> coupon gagné 76 % ; 3 -> 67 % ; 4 -> ~55 %
  { id: 'safe', name: 'Safe', icon: '🛡️', minP: 0.82, target: 1.6, max: 3, safeOnly: true, desc: '2 à 3 sélections à 82 %+, vrais favoris, championnats fiables · cote ~1,5' },
  { id: 'standard', name: 'Standard', icon: '⚖️', minP: 0.68, target: 4, max: 5, maxUntested: 1, desc: 'Équilibre fiabilité / cote ~4' },
  { id: 'ambitieux', name: 'Ambitieux', icon: '🚀', minP: 0.56, target: 12, max: 7, maxUntested: 2, desc: 'Cote ~12 avec des paris solides' },
  { id: 'millionnaire', name: 'Millionnaire', icon: '💎', minP: 0.45, target: 60, max: 10, maxUntested: 3, desc: 'Gros coup - cote 60+' },
];

/** Construit un coupon pour un profil (1 sélection max par match). */
const isGoals = (id) => /^(O|U)\d|^BTTS_/.test(id);
export function buildCoupon(cands, profile) {
  const foot = (c) => !c.pred?.sport;
  const pool = cands.filter(c => isCouponMarket(c.market.id) && c.market.p >= profile.minP && c.odds >= 1.15
    && !(profile.safeOnly && foot(c) && (!SAFE_LEAGUES.has(c.league) || c.estimated || !lisible(c.pred))));
  // meilleure option par match selon le profil
  const perMatch = new Map();
  for (const c of pool) {
    // safe : on maximise la proba ; profils agressifs : proba x log(cote) + valeur
    const s = profile.id === 'sur70'
      ? c.market.p + (c.market.id === '1' || c.market.id === '2' ? 0.03 : c.market.id === '1X' || c.market.id === 'X2' ? 0.015 : 0) + (c.estimated ? -0.05 : 0.25 * Math.max(-0.1, Math.min(0.1, c.ev || 0)))
      : profile.id === 'safe'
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
  // variete : pas que des paris sur les buts ; peu de selections dans des championnats jamais testes ;
  // coupons surs : une selection par championnat (une mauvaise journee d'un championnat ne fait pas tout tomber)
  const goalCap = Math.max(2, Math.ceil(profile.max / 2)), untestedCap = profile.maxUntested ?? Infinity;
  let nGoals = 0, nUntested = 0; const lgs = new Set();
  for (const c of sorted) {
    if (picks.length >= profile.max || odds >= profile.target) break;
    const sp = c.pred?.sport || 'foot';
    if ((perSport[sp] ?? 0) >= cap) continue;
    const g = isGoals(c.market.id), un = foot(c) && !TESTED_LEAGUES.has(c.league);
    if (g && nGoals >= goalCap) continue;
    if (un && nUntested >= untestedCap) continue;
    if (profile.safeOnly && foot(c) && lgs.has(c.league)) continue;
    nGoals += g; nUntested += un; lgs.add(c.league);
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
  // filtre anti 0-0 (teste : +1,5 buts passe de 84,5 % a 87 %)
  if (c.market.id === 'O1.5' && (pred.matrix?.[0]?.[0] ?? 0) >= 0.04) return null;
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
    if (BANNED_COUPON_MARKETS.has(c.market.id)) continue;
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

// ---------- COUPON C10 ----------
// 10 matchs (1 par championnat si possible) melangeant trois paris testes sur le passe :
//  - resultat / double chance a cote ~1,40 (1,30 a 1,50) : ~71 % de reussite
//  - +1,5 buts : ~85 %          - -4,5 buts : ~89 %
const C10_RESULT = new Set(['1', '2', '1X', 'X2', '12']);
export const C10_MIXES = [
  { id: 'equilibre', name: 'Équilibré', res: 4, o15: 3, u45: 3 },
  { id: 'securite', name: 'Sécurité', res: 2, o15: 4, u45: 4 },
  { id: 'cote', name: 'Cote', res: 6, o15: 2, u45: 2 },
];
export function c10Type(c) {
  const id = c.market.id;
  if (C10_RESULT.has(id) && c.odds >= 1.3 && c.odds <= 1.5) return 'res';
  // pas de cote minimale : teste sur le passe, l'imposer degrade nettement les resultats
  // filtre anti 0-0 : pas de « +1,5 buts » si l'IA voit plus de 4 % de risque de 0-0
  if (id === 'O1.5') return (c.pred?.matrix?.[0]?.[0] ?? 0) < 0.04 ? 'o15' : null;
  if (id === 'U4.5') return 'u45';
  return null;
}
/**
 * cands : candidats (football). mix : quotas par type. size : nombre de matchs (10).
 * Chaque match recoit au plus un pari ; on remplit d'abord avec 1 match par championnat.
 */
export function buildC10(cands, mix = C10_MIXES[0], size = 10) {
  // meilleure option de chaque type pour chaque match
  const byMatch = new Map();
  for (const c of cands) {
    if ((c.pred?.sport || 'foot') !== 'foot') continue;
    const t = c10Type(c);
    if (!t) continue;
    const m = byMatch.get(c.key) || {};
    if (!m[t] || c.market.p > m[t].market.p) m[t] = c;
    byMatch.set(c.key, m);
  }
  const quota = { res: mix.res, o15: mix.o15, u45: mix.u45 };
  // toutes les options classees : d'abord la plus sure par rapport au taux de reussite moyen de son type
  const base = { res: 0.71, o15: 0.85, u45: 0.89 };
  const opts = [];
  for (const [key, m] of byMatch) for (const t of Object.keys(m)) opts.push({ key, t, c: m[t], s: m[t].market.p - base[t] });
  opts.sort((a, b) => b.s - a.s);
  const picks = [], usedMatch = new Set(), perLeague = {};
  for (const pass of [1, 2]) {
    for (const o of opts) {
      if (picks.length >= size) break;
      if (usedMatch.has(o.key) || quota[o.t] <= 0) continue;
      if ((perLeague[o.c.league] ?? 0) >= pass) continue;
      picks.push({ ...o.c, c10: o.t }); usedMatch.add(o.key); quota[o.t]--;
      perLeague[o.c.league] = (perLeague[o.c.league] ?? 0) + 1;
    }
  }
  // quotas impossibles a remplir : on complete avec les meilleures options restantes
  if (picks.length < size) {
    for (const o of opts) {
      if (picks.length >= size) break;
      if (usedMatch.has(o.key)) continue;
      picks.push({ ...o.c, c10: o.t }); usedMatch.add(o.key);
    }
  }
  if (picks.length < 3) return null;
  picks.sort((a, b) => a.fixture.date - b.fixture.date);
  const odds = picks.reduce((a, c) => a * c.odds, 1), p = picks.reduce((a, c) => a * c.market.p, 1);
  return { mix, picks, odds, p };
}

// ---------- CREER MON COUPON : cote recherchee + sous-coupons ----------
/** Chance prudente : jamais plus de 3 points au-dessus de ce que dit la vraie cote du bookmaker. */
export const prudentP = (c) => (!c.estimated && c.odds > 1 ? Math.min(c.market.p, 0.95 / c.odds + 0.03) : c.market.p);
/**
 * Coupon principal de n selections (1 par match) dont la cote totale approche `target`.
 * On part d'une cote ~target^(1/n) par match en prenant les paris les plus probables,
 * puis on ajuste selection par selection en perdant le moins de probabilite possible.
 */
export const CREATOR_MARKETS = {
  '1n2': new Set(['1', 'X', '2', 'HK_1', 'HK_X', 'HK_2', 'BK_ML1', 'BK_ML2', 'TN_W1', 'TN_W2']),
  dc: new Set(['1', 'X', '2', '1X', 'X2', '12', 'HK_1', 'HK_X', 'HK_2', 'HK_1X', 'HK_X2', 'HK_12', 'BK_ML1', 'BK_ML2', 'TN_W1', 'TN_W2']),
};
/** Probabilite de nul de l'IA quand elle est elevee (>= 28 %), sinon null.
 *  Teste sur 5 675 matchs : IA >= 28 % -> nul reel ~29 % (moyenne 25,5 %, IA < 22 % -> 16 %). */
export const DRAW_ALERT = 0.28;
/** Desaccord IA / bookmaker : ecart d'au moins 10 points sur 1, N ou 2 entre le modele seul et les cotes.
 * Renvoie { gap, side, ia, bk } ou null. Le pronostic affiche reste celui de l'appli (90 % cotes). */
export const DISAGREE_GAP = 0.10;
export function disagreement(pred) {
  const ia = pred?.model, bk = pred?.market;
  if (!ia || !bk || !(bk.h > 0)) return null;
  const d = [['1', ia.h - bk.h], ['N', ia.d - bk.d], ['2', ia.a - bk.a]].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  return Math.abs(d[1]) >= DISAGREE_GAP ? { gap: d[1], side: d[0], ia, bk } : null;
}
export const drawRisk = (pred) => (pred?.final?.d != null && pred.final.d >= DRAW_ALERT ? pred.final.d : null);

export function targetCoupon(cands, { n = 5, target = null, minP = 0.45, markets = 'all', minOdds = 1, avoidDraw = false } = {}) {
  const allowed = CREATOR_MARKETS[markets];
  if (allowed) minP = Math.min(minP, 0.2); // en 1N2 pur, le resultat le plus probable peut etre sous 45 %
  const byMatch = new Map();
  for (const c of cands) {
    if (allowed ? !allowed.has(c.market.id) : !isCouponMarket(c.market.id)) continue;
    if (c.odds < 1.03 || c.odds > 8 || prudentP(c) < minP) continue;
    if (avoidDraw && drawRisk(c.pred)) continue; // match a fort risque de nul ecarte
    if (!byMatch.has(c.key)) byMatch.set(c.key, []);
    byMatch.get(c.key).push(c);
  }
  // cote minimum : en 1N2 sans cote recherchee, on garde le resultat le plus probable seulement s'il est assez cote
  // (on ne remplace pas un favori trop peu cote par l'outsider) ; sinon on filtre les options
  for (const [k, opts] of byMatch) {
    const keep = allowed && !target ? [opts.reduce((b, o) => (!b || prudentP(o) > prudentP(b) ? o : b), null)].filter(o => o.odds >= minOdds) : opts.filter(o => o.odds >= minOdds);
    if (keep.length) byMatch.set(k, keep); else byMatch.delete(k);
  }
  if (!byMatch.size) return null;
  if (!target) { // pas de cote recherchee : le pari le plus probable de chaque match, les matchs les plus surs
    const best = [...byMatch.values()].map(opts => opts.reduce((b, o) => (!b || prudentP(o) > prudentP(b) ? o : b), null));
    best.sort((a, b) => prudentP(b) - prudentP(a));
    const picks = best.slice(0, n);
    return { picks, odds: picks.reduce((a, c) => a * c.odds, 1), p: picks.reduce((a, c) => a * prudentP(c), 1), target: null, reached: true };
  }
  const r = Math.log(Math.max(1.05, target)) / n; // log de la cote visee par selection
  const first = [];
  for (const opts of byMatch.values()) {
    opts.sort((a, b) => a.odds - b.odds);
    // la plus probable parmi les cotes proches de la cote visee par match
    const near = opts.filter(o => Math.abs(Math.log(o.odds) - r) <= 0.25);
    const pick = (near.length ? near : opts).reduce((b, o) => (!b || prudentP(o) * (near.length ? 1 : 1 / (1 + Math.abs(Math.log(o.odds) - r))) > prudentP(b) * (near.length ? 1 : 1 / (1 + Math.abs(Math.log(b.odds) - r))) ? o : b), null);
    first.push({ pick, opts, s: prudentP(pick) + 0.15 * Math.min(Math.log(pick.odds), r) });
  }
  first.sort((a, b) => b.s - a.s);
  const chosen = first.slice(0, n).map(x => ({ cur: x.pick, opts: x.opts }));
  const G = Math.log(target), tol = Math.log(1.08);
  const L = () => chosen.reduce((s, x) => s + Math.log(x.cur.odds), 0);
  for (let it = 0; it < 200; it++) {
    const l = L(), gap = l - G;
    if (Math.abs(gap) <= tol) break;
    let best = null;
    for (const x of chosen) for (const o of x.opts) {
      if (o === x.cur) continue;
      const dOdds = Math.log(o.odds) - Math.log(x.cur.odds);
      if ((gap < 0 && dOdds <= 0) || (gap > 0 && dOdds >= 0)) continue;
      const newGap = Math.abs(gap + dOdds);
      if (newGap >= Math.abs(gap)) continue; // doit rapprocher de la cote visee
      const dLogP = Math.log(prudentP(o)) - Math.log(prudentP(x.cur)); // < 0 si on perd de la proba
      // on monte la cote en perdant le moins de proba / on baisse la cote en gagnant le plus de proba
      const eff = gap < 0 ? dOdds / Math.max(1e-6, -dLogP) : dLogP / Math.max(1e-6, -dOdds);
      if (!best || eff > best.eff) best = { x, o, eff };
    }
    if (!best) break;
    best.x.cur = best.o;
  }
  const picks = chosen.map(x => x.cur);
  const odds = picks.reduce((a, c) => a * c.odds, 1), p = picks.reduce((a, c) => a * prudentP(c), 1);
  return { picks, odds, p, target, reached: Math.abs(Math.log(odds) - G) <= Math.log(1.15) };
}

/**
 * Sous-coupons : on retire des matchs du coupon principal pour que la chance
 * de gagner (selon l'IA) atteigne `thr` (0,5 ou 0,6). On garde les k plus fortes cotes,
 * en evitant les sous-coupons presque identiques.
 */
export function subCoupons(picks, thr = 0.5, k = 10) {
  const n = picks.length;
  const items = picks.map((c, i) => ({ i, lp: Math.log(prudentP(c)), lo: Math.log(c.odds) }));
  const all = [];
  let nodes = 0;
  const lthr = Math.log(thr);
  const dfs = (start, set, lp, lo) => {
    if (++nodes > 300000) return;
    if (set.length >= 2 && set.length < n) all.push({ set: [...set], lp, lo });
    for (let j = start; j < n; j++) {
      const it = items[j];
      if (lp + it.lp < lthr) continue;
      set.push(j); dfs(j + 1, set, lp + it.lp, lo + it.lo); set.pop();
    }
  };
  dfs(0, [], 0, 0);
  all.sort((a, b) => b.lo - a.lo);
  const out = [];
  const diff = (a, b) => { const A = new Set(a.set), B = new Set(b.set); let d = 0; A.forEach(x => { if (!B.has(x)) d++; }); B.forEach(x => { if (!A.has(x)) d++; }); return d; }; // nb de selections differentes
  for (const minDiff of [2, 1]) {
    for (const s of all) {
      if (out.length >= k) break;
      if (out.includes(s) || out.some(o => diff(o, s) < minDiff)) continue;
      out.push(s);
    }
    if (out.length >= k) break;
  }
  const subs = out.sort((a, b) => b.lo - a.lo).map(s => ({
    keep: s.set, removed: picks.map((_, i) => i).filter(i => !s.set.includes(i)),
    odds: Math.exp(s.lo), p: Math.exp(s.lp),
  }));
  // chance qu'au moins un sous-coupon passe et gain moyen (mise egale), par simulation
  let any = 0, ret = 0;
  const T = 20000;
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0; t < T && subs.length; t++) {
    const ok = picks.map(c => rnd() < prudentP(c));
    let won = false, r = 0;
    for (const s of subs) if (s.keep.every(i => ok[i])) { won = true; r += s.odds; }
    if (won) any++;
    ret += r / subs.length;
  }
  return { subs, pAny: subs.length ? any / T : 0, avgReturn: subs.length ? ret / T : 0 };
}

/** Chance qu'au moins un sous-coupon passe (simulation, matchs independants). */
function anyWins(picks, subs, T = 20000) {
  if (!subs.length) return 0;
  let any = 0, seed = 98765;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0; t < T; t++) {
    const ok = picks.map(c => rnd() < prudentP(c));
    if (subs.some(s => s.keep.every(i => ok[i]))) any++;
  }
  return any / T;
}

/**
 * Sous-coupons « je garde X % des matchs » : 10 sous-coupons de m = X % des matchs du coupon principal.
 * Tirage au hasard qui favorise les matchs les plus surs, puis choix de 10 sous-coupons differents
 * de facon a ce que chaque match soit retire d'au moins un sous-coupon (une erreur ne fait pas tout tomber).
 */
export function subCouponsKeep(picks, keep = 0.6, k = 10, { hasard = 0, seed: seed0 = 4242 } = {}) {
  // hasard = 0 : on favorise au maximum les matchs les plus surs ; 1 : hasard pur (tous les matchs ont la meme chance d'etre gardes)
  const h = Math.max(0, Math.min(1, hasard));
  const n = picks.length, m = Math.max(2, Math.min(n - 1, Math.round(n * keep)));
  if (n < 3) return { subs: [], pAny: 0, size: m };
  const lp = picks.map(c => Math.log(prudentP(c)));
  let seed = Math.abs(Math.floor(seed0)) % 2147483647 || 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const w = picks.map(c => Math.pow(prudentP(c), 4 * (1 - h)));
  const seen = new Set(), pool = [];
  for (let t = 0; t < 4000 && pool.length < 1500; t++) {
    // tirage pondere sans remise (cle de Efraimidis-Spirakis)
    const keys = picks.map((_, i) => ({ i, k: Math.pow(rnd(), 1 / w[i]) })).sort((a, b) => b.k - a.k).slice(0, m).map(x => x.i).sort((a, b) => a - b);
    const id = keys.join(',');
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push({ keep: keys, lp: keys.reduce((s, i) => s + lp[i], 0) });
  }
  if (h < 1) pool.sort((a, b) => b.lp - a.lp);
  const chosen = [], removedOnce = new Set();
  const differ = (a, b) => { const A = new Set(a.keep); return b.keep.filter(i => !A.has(i)).length; };
  const minDiff = Math.max(1, Math.round((n - m) / 3));
  const lpMax = pool[0]?.lp ?? 0, lpMin = pool[pool.length - 1]?.lp ?? 0, span = Math.max(1e-6, lpMax - lpMin);
  while (chosen.length < k) {
    let best = null;
    for (const s of pool) {
      if (chosen.includes(s) || chosen.some(c => differ(c, s) < minDiff)) continue;
      const K = new Set(s.keep);
      const gain = picks.reduce((g, _, i) => g + (!K.has(i) && !removedOnce.has(i) ? 1 : 0), 0);
      // dose savante : part de surete (proba du sous-coupon) + part de hasard + couverture des matchs
      const score = (1 - h) * (s.lp - lpMin) / span + h * rnd() + 0.12 * gain;
      if (!best || score > best.score) best = { s, score };
    }
    if (!best) break;
    chosen.push(best.s);
    const K = new Set(best.s.keep);
    picks.forEach((_, i) => { if (!K.has(i)) removedOnce.add(i); });
  }
  const subs = chosen.map(s => ({
    keep: s.keep, removed: picks.map((_, i) => i).filter(i => !s.keep.includes(i)),
    odds: s.keep.reduce((a, i) => a * picks[i].odds, 1), p: Math.exp(s.lp),
  })).sort((a, b) => b.p - a.p);
  return { subs, pAny: anyWins(picks, subs), size: m, covered: removedOnce.size };
}
