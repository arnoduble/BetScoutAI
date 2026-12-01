// IA PronoBet - moteur de prediction
// Modele : Poisson bivarie corrige Dixon-Coles, forces attaque/defense ponderees
// dans le temps (demi-vie reglable), regularisation bayesienne, + classement Elo.

const DAY = 86400000;
const MAX_GOALS = 10;

function factorial(n) { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }
const FACT = Array.from({ length: MAX_GOALS + 1 }, (_, i) => factorial(i));
export function poisson(k, l) { return Math.exp(-l) * Math.pow(l, k) / FACT[k]; }

function tau(x, y, lh, la, rho) {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

/**
 * Ajuste le modele sur une liste de matchs joues.
 * match = { date: timestamp, home, away, hg, ag }
 * opts = { halfLife (jours), refDate, prior (pseudo-matchs), priorRatings }
 */
export function fitModel(matches, opts = {}) {
  const halfLife = opts.halfLife ?? 180;
  const refDate = opts.refDate ?? Math.max(...matches.map(m => m.date), 0);
  const prior = opts.prior ?? 3;
  const xi = Math.log(2) / halfLife;
  const played = matches.filter(m => m.date <= refDate && Number.isFinite(m.hg) && Number.isFinite(m.ag));

  const teams = new Set();
  played.forEach(m => { teams.add(m.home); teams.add(m.away); });
  const list = [...teams];
  const att = {}, def = {};
  list.forEach(t => { att[t] = 1; def[t] = 1; });

  const w = played.map(m => Math.exp(-xi * Math.max(0, (refDate - m.date) / DAY)));
  let sumW = 0, sumHG = 0, sumAG = 0;
  played.forEach((m, i) => { sumW += w[i]; sumHG += w[i] * m.hg; sumAG += w[i] * m.ag; });
  let base = sumW ? (sumHG + sumAG) / (2 * sumW) : 1.35;
  let home = sumAG > 0 ? Math.sqrt(sumHG / sumAG) : 1.15;
  if (!Number.isFinite(home) || home <= 0) home = 1.15;

  // priorRatings : niveau de depart (ex. equipe promue -> plus faible)
  const pAtt = t => opts.priorRatings?.[t]?.att ?? 1;
  const pDef = t => opts.priorRatings?.[t]?.def ?? 1;

  for (let it = 0; it < 60; it++) {
    const sc = {}, ec = {}, cc = {}, ecc = {};
    list.forEach(t => { sc[t] = 0; ec[t] = 0; cc[t] = 0; ecc[t] = 0; });
    played.forEach((m, i) => {
      const wi = w[i];
      sc[m.home] += wi * m.hg; ec[m.home] += wi * base * home * def[m.away];
      sc[m.away] += wi * m.ag; ec[m.away] += wi * base / home * def[m.home];
    });
    list.forEach(t => { att[t] = (sc[t] + prior * pAtt(t)) / (ec[t] + prior); });
    played.forEach((m, i) => {
      const wi = w[i];
      cc[m.home] += wi * m.ag; ecc[m.home] += wi * base / home * att[m.away];
      cc[m.away] += wi * m.hg; ecc[m.away] += wi * base * home * att[m.home];
    });
    list.forEach(t => { def[t] = (cc[t] + prior * pDef(t)) / (ecc[t] + prior); });
    // normalisation (moyenne geometrique = 1)
    const ga = Math.exp(list.reduce((s, t) => s + Math.log(att[t]), 0) / (list.length || 1));
    const gd = Math.exp(list.reduce((s, t) => s + Math.log(def[t]), 0) / (list.length || 1));
    list.forEach(t => { att[t] /= ga; def[t] /= gd; });
    // base et avantage domicile
    let eh = 0, ea = 0;
    played.forEach((m, i) => {
      eh += w[i] * att[m.home] * def[m.away];
      ea += w[i] * att[m.away] * def[m.home];
    });
    if (eh > 0 && ea > 0 && sumHG > 0 && sumAG > 0) {
      const bh = sumHG / eh, ba = sumAG / ea;
      base = Math.sqrt(bh * ba);
      home = Math.sqrt(bh / ba);
    }
  }

  // estimation de rho (Dixon-Coles) par recherche sur grille
  let rho = -0.05, best = -Infinity;
  for (let r = -0.2; r <= 0.0001; r += 0.01) {
    let ll = 0;
    played.forEach((m, i) => {
      if (m.hg > 1 || m.ag > 1) return;
      const lh = base * home * att[m.home] * def[m.away];
      const la = base / home * att[m.away] * def[m.home];
      const t = tau(m.hg, m.ag, lh, la, r);
      if (t > 0) ll += w[i] * Math.log(t); else ll -= 1e6;
    });
    if (ll > best) { best = ll; rho = r; }
  }

  const games = {};
  list.forEach(t => { games[t] = 0; });
  played.forEach(m => { games[m.home]++; games[m.away]++; });

  return { att, def, base, home, rho, teams: list, games, n: played.length, refDate, elo: computeElo(played, 22, 60, opts.eloInit) };
}

/** Classement Elo chronologique avec multiplicateur d'ecart de buts. */
export function computeElo(matches, K = 22, hfa = 60, init = {}) {
  const r = { ...init };
  const sorted = [...matches].sort((a, b) => a.date - b.date);
  sorted.forEach(m => {
    const rh = r[m.home] ?? 1500, ra = r[m.away] ?? 1500;
    const exp = 1 / (1 + Math.pow(10, (ra - rh - hfa) / 400));
    const res = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
    const gd = Math.abs(m.hg - m.ag);
    const mult = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8;
    const d = K * mult * (res - exp);
    r[m.home] = rh + d; r[m.away] = ra - d;
  });
  return r;
}

/** Matrice des scores (probabilites) pour des buts attendus donnes. */
export function scoreMatrix(lh, la, rho = 0) {
  const M = [];
  let total = 0;
  for (let i = 0; i <= MAX_GOALS; i++) {
    M[i] = [];
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = poisson(i, lh) * poisson(j, la) * tau(i, j, lh, la, rho);
      M[i][j] = Math.max(0, p); total += M[i][j];
    }
  }
  for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) M[i][j] /= total;
  return M;
}

/** Buts attendus d'un match d'apres le modele ajuste. */
export function expectedGoals(model, homeTeam, awayTeam, neutral = false) {
  const ah = model.att[homeTeam] ?? 0.85, dh = model.def[homeTeam] ?? 1.15;
  const aa = model.att[awayTeam] ?? 0.85, da = model.def[awayTeam] ?? 1.15;
  const hf = neutral ? 1 : model.home;
  return {
    lh: Math.min(6, Math.max(0.1, model.base * hf * ah * da)),
    la: Math.min(6, Math.max(0.1, model.base / hf * aa * dh)),
  };
}

/** Probabilites 1X2 a partir de l'Elo (le nul est repris du modele Poisson). */
export function eloProbs(model, homeTeam, awayTeam, pDraw, hfa = 60) {
  const rh = model.elo[homeTeam] ?? 1450, ra = model.elo[awayTeam] ?? 1450;
  const e = 1 / (1 + Math.pow(10, (ra - rh - hfa) / 400));
  let h = e - pDraw / 2, a = 1 - e - pDraw / 2;
  h = Math.max(0.02, h); a = Math.max(0.02, a);
  const s = h + a + pDraw;
  return { h: h / s, d: pDraw / s, a: a / s };
}

/** Retire la marge bookmaker (normalisation proportionnelle). */
export function impliedProbs(oh, od, oa) {
  if (!(oh > 1 && od > 1 && oa > 1)) return null;
  const s = 1 / oh + 1 / od + 1 / oa;
  return { h: 1 / oh / s, d: 1 / od / s, a: 1 / oa / s, margin: s - 1 };
}

/**
 * Prediction complete d'un match.
 * opts : { eloWeight, marketWeight, odds: {h,d,a,o25,u25}, neutral }
 */
export function predict(model, homeTeam, awayTeam, opts = {}) {
  const eloW = opts.eloWeight ?? 0.2;
  const mktW = opts.marketWeight ?? 0.3;
  let { lh, la } = expectedGoals(model, homeTeam, awayTeam, opts.neutral);
  const M0 = scoreMatrix(lh, la, model.rho);
  const pois = sum1x2(M0);
  const elo = eloProbs(model, homeTeam, awayTeam, pois.d);
  let target = {
    h: (1 - eloW) * pois.h + eloW * elo.h,
    d: (1 - eloW) * pois.d + eloW * elo.d,
    a: (1 - eloW) * pois.a + eloW * elo.a,
  };
  const market = opts.odds ? impliedProbs(opts.odds.h, opts.odds.d, opts.odds.a) : null;
  if (market && mktW > 0) {
    target = {
      h: (1 - mktW) * target.h + mktW * market.h,
      d: (1 - mktW) * target.d + mktW * market.d,
      a: (1 - mktW) * target.a + mktW * market.a,
    };
  }
  // recalibre les buts attendus pour coller aux probabilites 1X2 cibles
  // (garde le total de buts, ajuste la repartition) -> matrice coherente
  let total = lh + la;
  if (market && mktW > 0 && opts.odds.o25 > 1 && opts.odds.u25 > 1) {
    const s = 1 / opts.odds.o25 + 1 / opts.odds.u25;
    const pOver = 1 / opts.odds.o25 / s;
    const tMkt = totalFromOver25(pOver);
    total = (1 - mktW) * total + mktW * tMkt;
  }
  const fit = fitSupremacy(target.h - target.a, total, model.rho);
  lh = fit.lh; la = fit.la;
  const M = scoreMatrix(lh, la, model.rho);
  return {
    home: homeTeam, away: awayTeam, lh, la, rho: model.rho, matrix: M,
    model: pois, elo, market, final: sum1x2(M),
    eloHome: model.elo[homeTeam] ?? 1450, eloAway: model.elo[awayTeam] ?? 1450,
    known: (model.games[homeTeam] ?? 0) > 0 && (model.games[awayTeam] ?? 0) > 0,
    gamesHome: model.games[homeTeam] ?? 0, gamesAway: model.games[awayTeam] ?? 0,
  };
}

function sum1x2(M) {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) {
    if (i > j) h += M[i][j]; else if (i === j) d += M[i][j]; else a += M[i][j];
  }
  return { h, d, a };
}

// total de buts attendu tel que P(over 2.5) = p
function totalFromOver25(p) {
  let lo = 0.5, hi = 6;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const under = poisson(0, mid) + poisson(1, mid) + poisson(2, mid);
    if (1 - under < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// trouve (lh, la) avec lh+la = total tel que P(H)-P(A) = diff
function fitSupremacy(diff, total, rho) {
  let lo = -total * 0.95, hi = total * 0.95;
  for (let k = 0; k < 40; k++) {
    const s = (lo + hi) / 2;
    const r = sum1x2(scoreMatrix((total + s) / 2, (total - s) / 2, rho));
    if (r.h - r.a < diff) lo = s; else hi = s;
  }
  const s = (lo + hi) / 2;
  return { lh: Math.max(0.05, (total + s) / 2), la: Math.max(0.05, (total - s) / 2) };
}

// ---------- pression offensive ("quasi-xG") ----------
// Tirs cadres, tirs totaux et corners disent si une equipe s'est cree des occasions, meme sans marquer.
// Chaque indicateur est converti en buts au taux du championnat, puis melange aux vrais buts.
// Tests (2 843 matchs, modele seul) :
//   buts seuls                                   Brier 1X2 0,6034 | +/-2,5 0,2490
//   50 % buts + 50 % tirs cadres                 Brier 1X2 0,5997 | +/-2,5 0,2438
//   30 % buts + 30 % cadres + 20 % tirs + 20 % corners  0,5989 | 0,2425  <- retenu
export const PRESSURE_MIX = { goals: 0.3, sot: 0.3, shots: 0.2, corners: 0.2 };
export function blendShots(results, mix = PRESSURE_MIX) {
  const full = (m) => [m.hst, m.ast, m.hs, m.as, m.hc, m.ac].every(Number.isFinite);
  const sotOnly = (m) => Number.isFinite(m.hst) && Number.isFinite(m.ast);
  const ok = results.filter(sotOnly);
  if (ok.length < 50) return null;
  const G = ok.reduce((s, m) => s + m.hg + m.ag, 0);
  const rate = (f) => { const l = results.filter(full); const d = l.reduce((s, m) => s + f(m), 0); return d ? l.reduce((s, m) => s + m.hg + m.ag, 0) / d : 0; };
  const ks = G / Math.max(1, ok.reduce((s, m) => s + m.hst + m.ast, 0));
  const kt = rate(m => m.hs + m.as), kc = rate(m => m.hc + m.ac);
  return results.map(m => {
    if (full(m) && kt && kc) {
      return { ...m, hg: mix.goals * m.hg + mix.sot * ks * m.hst + mix.shots * kt * m.hs + mix.corners * kc * m.hc,
        ag: mix.goals * m.ag + mix.sot * ks * m.ast + mix.shots * kt * m.as + mix.corners * kc * m.ac };
    }
    if (sotOnly(m)) return { ...m, hg: 0.5 * m.hg + 0.5 * ks * m.hst, ag: 0.5 * m.ag + 0.5 * ks * m.ast };
    return m;
  });
}
/** Modele football : forces d'attaque/defense sur buts + tirs cadres ; rho et Elo sur les vrais buts. */
export function fitModelShots(results, opts = {}) {
  const base = fitModel(results, opts);
  const mixed = blendShots(results);
  if (!mixed) return base;
  const m = fitModel(mixed, opts);
  m.rho = base.rho; m.elo = base.elo; m.games = base.games; m.shots = true;
  return m;
}

// ---------- possession de balle ----------
// poss = { equipe: possession moyenne recente - 50 (en points) } (calcule depuis ESPN, voir scripts/mirror-possession.mjs)
// Test (1 411 matchs, 5 grands championnats) : Brier 1X2 0,5932 -> 0,5888 (modele seul),
// 0,5881 -> 0,5851 avec 30 % de cotes, 0,5837 -> 0,5824 avec 70 %.
export const POSS_BETA = 0.04;
/** Copie du modele ou l'equipe qui a le plus le ballon voit son attaque renforcee et la defense adverse affaiblie. */
export function possAdjust(model, home, away, poss, beta = POSS_BETA) {
  if (!poss) return model;
  const ph = poss[home], pa = poss[away];
  if (ph == null && pa == null) return model;
  const k = Math.exp(beta * ((ph ?? 0) - (pa ?? 0)) / 4);
  const att = { ...model.att }, def = { ...model.def };
  att[home] = (model.att[home] ?? 1) * k; def[away] = (model.def[away] ?? 1) * k;
  att[away] = (model.att[away] ?? 1) / k; def[home] = (model.def[home] ?? 1) / k;
  return { ...model, att, def };
}

// ---------- attaquants cles absents du onze ----------
// miss = part des buts de l'equipe marques par ses meilleurs buteurs absents du onze de depart (0 a 1).
// Le rapport de force bouge, le total de buts attendu reste le meme (les remplacants marquent aussi).
// Test (1 489 matchs, 5 grands championnats, feuilles de match ESPN) : Brier 1X2 0,5884 -> 0,5863
// avec 30 % de cotes (0,5933 -> 0,5911 sans cotes) ; +/-2,5 buts inchange. Force retenue : 50 %.
export const LINEUP_GAMMA = 0.5;
export function lineupAdjust(model, home, away, missH = 0, missA = 0, gamma = LINEUP_GAMMA) {
  if (!missH && !missA) return model;
  const { lh, la } = expectedGoals(model, home, away);
  const kh = 1 - gamma * missH, ka = 1 - gamma * missA;
  const s = (lh + la) / (lh * kh + la * ka);
  const att = { ...model.att };
  att[home] = (model.att[home] ?? 1) * kh * s;
  att[away] = (model.att[away] ?? 1) * ka * s;
  return { ...model, att };
}
