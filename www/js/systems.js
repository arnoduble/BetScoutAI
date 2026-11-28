// Coupon synthese (combine ou systeme) et montante : calculs purs.

/** Distribution du nombre de selections gagnantes (loi de Poisson-binomiale). */
export function winsDistribution(ps) {
  let d = [1];
  for (const p of ps) {
    const n = new Array(d.length + 1).fill(0);
    d.forEach((v, k) => { n[k] += v * (1 - p); n[k + 1] += v * p; });
    d = n;
  }
  return d; // d[k] = P(exactement k gagnantes)
}

/** Polynome symetrique elementaire e_m(x) : somme des produits de m elements distincts. */
export function elemSym(xs, m) {
  const e = new Array(m + 1).fill(0); e[0] = 1;
  for (const x of xs) for (let j = m; j >= 1; j--) e[j] += e[j - 1] * x;
  return e[m];
}

export function binom(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}

/**
 * Statistiques d'un pari systeme "m sur n" (toutes les combinaisons de m selections,
 * mise repartie a parts egales). errors = n - m erreurs couvertes (0 = combine classique).
 * legs = [{ p, odds }]
 */
export function systemStats(legs, errors = 0) {
  const n = legs.length, m = n - errors;
  const combos = binom(n, m);
  const dist = winsDistribution(legs.map(l => l.p));
  const pAny = dist.slice(m).reduce((a, b) => a + b, 0); // au moins m gagnantes
  // esperance de retour pour 1 unite misee au total
  const expRet = elemSym(legs.map(l => l.p * l.odds), m) / combos;
  const allWin = elemSym(legs.map(l => l.odds), m) / combos; // tout passe
  // pire cas avec exactement m gagnantes : les m plus petites cotes
  const sorted = legs.map(l => l.odds).sort((a, b) => a - b);
  const worst = sorted.slice(0, m).reduce((a, b) => a * b, 1) / combos;
  return { n, m, errors, combos, pAny, pAll: dist[n], expRet, ev: expRet - 1, allWin, worst };
}

/** Retour reel d'un systeme une fois les resultats connus (pour 1 unite misee). */
export function systemReturn(legs, m) {
  // legs : [{ odds, status: 'won'|'lost'|'void' }] ; une selection remboursee compte cote 1
  const live = legs.filter(l => l.status !== 'lost').map(l => (l.status === 'void' ? 1 : l.odds));
  return elemSym(live, m) / binom(legs.length, m);
}

/**
 * Coupon d'une etape de montante : 1 a 3 selections (matchs differents) dont la cote
 * totale atteint la cible, en maximisant la probabilite de passer.
 * cands = candidats deja tries (les plus surs d'abord) : { key, odds, market: { p } }
 */
export function montanteCoupon(cands, target = 1.5, maxOdds = target * 1.25) {
  const pool = cands.slice(0, 18);
  let best = null;
  const consider = (sel) => {
    const odds = sel.reduce((a, c) => a * c.odds, 1);
    if (odds < target || odds > maxOdds) return;
    const p = sel.reduce((a, c) => a * c.market.p, 1);
    // a proba egale, on prefere les vraies cotes et moins de selections
    const score = p - 0.01 * sel.filter(c => c.estimated).length - 0.005 * sel.length;
    if (!best || score > best.score) best = { sels: sel, odds, p, score };
  };
  for (let i = 0; i < pool.length; i++) {
    consider([pool[i]]);
    for (let j = i + 1; j < pool.length; j++) {
      if (pool[j].key === pool[i].key) continue;
      consider([pool[i], pool[j]]);
      for (let k = j + 1; k < pool.length; k++) {
        if (pool[k].key === pool[i].key || pool[k].key === pool[j].key) continue;
        consider([pool[i], pool[j], pool[k]]);
      }
    }
  }
  return best;
}

/**
 * Plan de la montante : mise et gain a chaque etape.
 * secure = part du benefice mise de cote a chaque etape gagnee (0 a 1).
 */
export function montantePlan(stake, odds, steps, secure = 0, pStep = null) {
  const rows = [];
  let s = stake, banked = 0, pCum = 1;
  for (let i = 1; i <= steps; i++) {
    const ret = s * odds;
    const profit = ret - s;
    const put = profit * secure;
    if (pStep) pCum *= pStep;
    rows.push({ step: i, stake: s, ret, banked: banked + put, pCum });
    banked += put;
    s = ret - put;
  }
  return rows;
}
