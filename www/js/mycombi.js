// MyCombi : plusieurs paris sur le MEME match (bet builder).
// Les evenements d'un meme match sont lies (si le Barca gagne, "+2.5 buts" devient
// plus probable) : on calcule donc la probabilite JOINTE exacte, pas un simple produit.
//
// Buts : modele par mi-temps (45 % des buts en 1re MT), recale sur la matrice
// Dixon-Coles du match pour rester coherent avec les autres marches.
// Corners : loi de Poisson par equipe (moyennes de corners obtenus / concedes),
// supposes independants du score.
import { poisson, scoreMatrix } from './model.js';
import { settleHockey, hockeyLegLabel } from './hockey.js';
import { settleBasket, basketLabel } from './basket.js';
import { settleTennis, tennisLabel } from './tennis.js';

const H1_SHARE = 0.45;
const N1 = 6, N2 = 7;           // buts max par equipe et par mi-temps
const NC = 22;                  // corners max par equipe
const fr = (l) => String(l).replace('.', ',');
// Poisson sans table de factorielles (corners : valeurs jusqu'a 22)
function poissonN(k, l) { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; }
export const COMBI_MARGIN = 0.85; // marge typique d'un MyCombi bookmaker (cote ~ juste x 0.85)

// ---------- definition des selections ("legs") ----------
// f(s) avec s = { h1, a1, h2, a2, h, a } ; corners : fc(hc, ac)
export function legDefs(H, A) {
  const L = [];
  const add = (id, fam, group, label, f, extra = {}) => L.push({ id, fam, group, label, f, ...extra });
  add('R1', 'res', 'Résultat', `${H} gagne`, s => s.h > s.a);
  add('RX', 'res', 'Résultat', 'Match nul', s => s.h === s.a);
  add('R2', 'res', 'Résultat', `${A} gagne`, s => s.h < s.a);
  add('R1X', 'res', 'Résultat', `${H} ou nul`, s => s.h >= s.a);
  add('RX2', 'res', 'Résultat', `${A} ou nul`, s => s.h <= s.a);
  add('R12', 'res', 'Résultat', 'Pas de match nul', s => s.h !== s.a);
  for (const l of [0.5, 1.5, 2.5, 3.5, 4.5]) add(`O${l}`, 'tot', 'Total buts', `+ de ${fr(l)} buts`, s => s.h + s.a > l);
  for (const l of [1.5, 2.5, 3.5, 4.5]) add(`U${l}`, 'tot', 'Total buts', `- de ${fr(l)} buts`, s => s.h + s.a < l);
  add('BY', 'btts', 'Les 2 équipes marquent', 'Les 2 équipes marquent : Oui', s => s.h > 0 && s.a > 0);
  add('BN', 'btts', 'Les 2 équipes marquent', 'Les 2 équipes marquent : Non', s => !(s.h > 0 && s.a > 0));
  for (const l of [0.5, 1.5, 2.5]) {
    add(`HO${l}`, 'th', 'Buts par équipe', `${H} : + de ${fr(l)} buts`, s => s.h > l);
    add(`AO${l}`, 'ta', 'Buts par équipe', `${A} : + de ${fr(l)} buts`, s => s.a > l);
  }
  add('HCS', 'ta', 'Buts par équipe', `${A} ne marque pas`, s => s.a === 0);
  add('ACS', 'th', 'Buts par équipe', `${H} ne marque pas`, s => s.h === 0);
  add('M1O0.5', 'm1t', '1re mi-temps', '1re MT : + de 0,5 but', s => s.h1 + s.a1 > 0, { ht: true });
  add('M1O1.5', 'm1t', '1re mi-temps', '1re MT : + de 1,5 but', s => s.h1 + s.a1 > 1, { ht: true });
  add('M1U1.5', 'm1t', '1re mi-temps', '1re MT : - de 1,5 but', s => s.h1 + s.a1 < 2, { ht: true });
  add('M11X', 'm1r', '1re mi-temps', `1re MT : ${H} ou nul`, s => s.h1 >= s.a1, { ht: true });
  add('M1X2', 'm1r', '1re mi-temps', `1re MT : ${A} ou nul`, s => s.h1 <= s.a1, { ht: true });
  add('M11', 'm1r', '1re mi-temps', `1re MT : ${H} mène`, s => s.h1 > s.a1, { ht: true });
  add('M2O0.5', 'm2t', '2e mi-temps', '2e MT : + de 0,5 but', s => s.h2 + s.a2 > 0, { ht: true });
  add('M2O1.5', 'm2t', '2e mi-temps', '2e MT : + de 1,5 but', s => s.h2 + s.a2 > 1, { ht: true });
  add('M2U1.5', 'm2t', '2e mi-temps', '2e MT : - de 1,5 but', s => s.h2 + s.a2 < 2, { ht: true });
  add('M21X', 'm2r', '2e mi-temps', `2e MT : ${H} ou nul`, s => s.h2 >= s.a2, { ht: true });
  add('M2X2', 'm2r', '2e mi-temps', `2e MT : ${A} ou nul`, s => s.h2 <= s.a2, { ht: true });
  add('M21', 'm2r', '2e mi-temps', `2e MT : ${H} gagne la période`, s => s.h2 > s.a2, { ht: true });
  for (const l of [7.5, 8.5, 9.5, 10.5]) add(`CO${l}`, 'ct', 'Corners', `Corners : + de ${fr(l)}`, null, { fc: (h, a) => h + a > l });
  for (const l of [10.5, 11.5]) add(`CU${l}`, 'ct', 'Corners', `Corners : - de ${fr(l)}`, null, { fc: (h, a) => h + a < l });
  for (const l of [2.5, 3.5, 4.5, 5.5, 6.5]) {
    add(`CH${l}`, 'ch', 'Corners', `Corners ${H} : + de ${fr(l)}`, null, { fc: (h) => h > l });
    add(`CA${l}`, 'ca', 'Corners', `Corners ${A} : + de ${fr(l)}`, null, { fc: (h, a) => a > l });
  }
  return L;
}

// ---------- modele de corners ----------
/** Moyennes de corners par equipe a partir des resultats (colonnes HC / AC). */
export function cornerModel(results, prior = 6) {
  const rows = results.filter(r => Number.isFinite(r.hc) && Number.isFinite(r.ac)).slice(-600);
  if (rows.length < 40) return null;
  const Lh = rows.reduce((s, r) => s + r.hc, 0) / rows.length;
  const La = rows.reduce((s, r) => s + r.ac, 0) / rows.length;
  const acc = {};
  const get = (t) => (acc[t] ??= { forN: 0, forE: 0, agN: 0, agE: 0 });
  rows.forEach(r => {
    const h = get(r.home), a = get(r.away);
    h.forN += r.hc; h.forE += Lh; h.agN += r.ac; h.agE += La;
    a.forN += r.ac; a.forE += La; a.agN += r.hc; a.agE += Lh;
  });
  const att = {}, def = {};
  for (const [t, v] of Object.entries(acc)) {
    att[t] = (v.forN + prior * Lh) / (v.forE + prior * Lh);
    def[t] = (v.agN + prior * Lh) / (v.agE + prior * Lh);
  }
  return { Lh, La, att, def };
}

/** Corners attendus pour un match (ou null si pas de donnees). */
export function expectedCorners(cm, home, away) {
  if (!cm) return null;
  const ah = cm.att[home], aa = cm.att[away], dh = cm.def[home], da = cm.def[away];
  if (ah == null || aa == null) return null;
  return { ch: cm.Lh * ah * (da ?? 1), ca: cm.La * aa * (dh ?? 1) };
}

// ---------- moteur de probabilite jointe ----------
/**
 * Prepare un match : cellules (h1, a1, h2, a2) ponderees pour retrouver
 * exactement la matrice des scores du modele.
 */
export function buildEngine(pred, corners = null, cards = null) {
  const l1h = pred.lh * H1_SHARE, l1a = pred.la * H1_SHARE;
  const l2h = pred.lh * (1 - H1_SHARE), l2a = pred.la * (1 - H1_SHARE);
  const p1h = [], p1a = [], p2h = [], p2a = [];
  for (let k = 0; k <= N2; k++) { p1h[k] = poisson(k, l1h); p1a[k] = poisson(k, l1a); p2h[k] = poisson(k, l2h); p2a[k] = poisson(k, l2a); }
  // matrice "independante" equivalente -> poids de recalage vers Dixon-Coles
  const indep = scoreMatrix(pred.lh, pred.la, 0);
  const M = pred.matrix;
  const cells = [];
  let tot = 0;
  for (let h1 = 0; h1 <= N1; h1++) for (let a1 = 0; a1 <= N1; a1++) for (let h2 = 0; h2 <= N2; h2++) for (let a2 = 0; a2 <= N2; a2++) {
    const h = h1 + h2, a = a1 + a2;
    if (h > 10 || a > 10) continue;
    const w = indep[h][a] > 0 ? M[h][a] / indep[h][a] : 1;
    const p = p1h[h1] * p1a[a1] * p2h[h2] * p2a[a2] * w;
    if (p < 1e-9) continue;
    cells.push({ h1, a1, h2, a2, h, a, p }); tot += p;
  }
  cells.forEach(c => { c.p /= tot; });
  let cm = null;
  if (corners) {
    cm = [];
    for (let i = 0; i <= NC; i++) for (let j = 0; j <= NC; j++) cm.push({ h: i, a: j, p: poissonN(i, corners.ch) * poissonN(j, corners.ca) });
    const s = cm.reduce((x, c) => x + c.p, 0); cm.forEach(c => { c.p /= s; });
  }
  // cartons : loi binomiale negative par equipe (les cartons sont plus disperses qu'un Poisson)
  let km = null;
  if (cards) {
    const nb = (k, m, r = 8) => { let lg = 0; for (let i = 0; i < k; i++) lg += Math.log(r + i) - Math.log(i + 1); return Math.exp(lg + r * Math.log(r / (r + m)) + k * Math.log(m / (r + m))); };
    km = [];
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) km.push({ h: i, a: j, p: nb(i, cards.kh) * nb(j, cards.ka) });
    const s2 = km.reduce((x, c) => x + c.p, 0); km.forEach(c => { c.p /= s2; });
  }
  const defs = [...legDefs(pred.home, pred.away).filter(d => !d.fc || cm), ...(cards ? cardLegDefs(pred.home, pred.away) : [])];
  return { cells, cm, km, cards, defs, byId: Object.fromEntries(defs.map(d => [d.id, d])), corners };
}

/** Probabilite que TOUTES les selections passent. */
export function jointProb(engine, ids) {
  const legs = ids.map(id => engine.byId[id]).filter(Boolean);
  const g = legs.filter(l => l.f), c = legs.filter(l => l.fc), k = legs.filter(l => l.fk), r = legs.filter(l => l.red);
  let pg = 1, pc = 1, pk = 1, pr = 1;
  if (g.length) pg = engine.cells.reduce((s, x) => (g.every(l => l.f(x)) ? s + x.p : s), 0);
  if (c.length) pc = engine.cm.reduce((s, x) => (c.every(l => l.fc(x.h, x.a)) ? s + x.p : s), 0);
  if (k.length) pk = engine.km.reduce((s, x) => (k.every(l => l.fk(x.h, x.a)) ? s + x.p : s), 0);
  if (r.length) { const y = r.filter(l => l.red === 'Y').length, n = r.length - y; pr = y && n ? 0 : y ? engine.cards.pRed : 1 - engine.cards.pRed; }
  return pg * pc * pk * pr;
}

/** Probabilite de chaque selection seule. */
export function legProbs(engine) {
  return Object.fromEntries(engine.defs.map(d => [d.id, jointProb(engine, [d.id])]));
}

export const COMBI_PROFILES = [
  { id: 'sur', name: 'Sûr', minP: 0.6, maxLegs: 6 },
  { id: 'equilibre', name: 'Équilibré', minP: 0.4, maxLegs: 8 },
  { id: 'audacieux', name: 'Audacieux', minP: 0.2, maxLegs: 10 },
];

/**
 * Construit automatiquement le meilleur MyCombi : on ajoute a chaque etape la
 * selection qui fait le plus monter la cote tout en gardant la proba jointe
 * au-dessus du seuil. Une seule selection par famille (comme chez les bookmakers)
 * et pas de selection redondante (qui ne change presque rien a la proba).
 */
export function autoCombi(engine, minP = 0.4, maxLegs = 6) {
  const cacheKey = minP + '|' + maxLegs;
  if (engine._auto?.has(cacheKey)) return engine._auto.get(cacheKey);
  const single = legProbs(engine);
  const legs = [];
  const fams = new Set();
  let p = 1;
  // calcul incremental : on garde seulement les cases encore compatibles avec les selections
  // deja choisies, chaque candidat ne teste plus que son propre critere (meme resultat, bien plus rapide)
  let aliveG = engine.cells || [], aliveC = engine.cm || [], aliveK = engine.km || [];
  let pg = 1, pc = 1, pk = 1, chosenRed = false;
  const sum = (arr, f) => { let t = 0; for (const x of arr) if (f(x)) t += x.p; return t; };
  for (let step = 0; step < maxLegs; step++) {
    let best = null;
    for (const d of engine.defs) {
      if (d.manual || fams.has(d.fam) || single[d.id] < 0.5) continue; // cartons : choix manuel uniquement
      const kinds = (d.f ? 1 : 0) + (d.fc ? 1 : 0) + (d.fk ? 1 : 0) + (d.red ? 1 : 0);
      let np;
      if (!legs.length) np = single[d.id];
      else if (kinds !== 1 || d.red || chosenRed) np = jointProb(engine, [...legs, d.id]);
      else if (d.f) np = sum(aliveG, d.f) * pc * pk;
      else if (d.fc) np = pg * sum(aliveC, x => d.fc(x.h, x.a)) * pk;
      else np = pg * pc * sum(aliveK, x => d.fk(x.h, x.a));
      if (np < minP || np > p * 0.94) continue; // doit apporter de la cote (au moins +6 %)
      // on privilegie la selection la plus probable SACHANT les precedentes
      // (forte correlation = cote qui monte sans trop de risque en plus)
      const score = np / p;
      if (!best || score > best.score) best = { id: d.id, fam: d.fam, np, score, d };
    }
    if (!best) break;
    legs.push(best.id); fams.add(best.fam); p = best.np;
    const d = best.d;
    if (d.red) chosenRed = true;
    if (d.f) { aliveG = aliveG.filter(d.f); pg = sum(aliveG, () => true); }
    if (d.fc) { aliveC = aliveC.filter(x => d.fc(x.h, x.a)); pc = sum(aliveC, () => true); }
    if (d.fk) { aliveK = aliveK.filter(x => d.fk(x.h, x.a)); pk = sum(aliveK, () => true); }
  }
  const naive = legs.reduce((x, id) => x * single[id], 1);
  const res = legs.length < 2 ? null : { legs, p, naive, fair: 1 / p, est: Math.max(1.05, COMBI_MARGIN / p) };
  (engine._auto ||= new Map()).set(cacheKey, res);
  return res;
}

/** Reglement d'une selection MyCombi sur un resultat (null = donnees manquantes). */
export function settleLeg(id, r) {
  if (/^(HK|BK|TN)_/.test(String(id))) {
    const f = id.startsWith('HK_') ? settleHockey : id.startsWith('BK_') ? settleBasket : settleTennis;
    const st = f(id, r);
    return st == null ? null : st !== 'lost'; // rembourse = selection neutre
  }
  const d = legDefs('', '').find(x => x.id === id) || cardLegDefs('', '').find(x => x.id === id);
  if (!d) return null;
  if (d.fk) {
    if (!Number.isFinite(r.hy) || !Number.isFinite(r.ay)) return null;
    return d.fk(r.hy + (r.hr || 0), r.ay + (r.ar || 0));
  }
  if (d.red) {
    if (!Number.isFinite(r.hr) || !Number.isFinite(r.ar)) return null;
    return (r.hr + r.ar > 0) === (d.red === 'Y');
  }
  if (d.fc) {
    if (!Number.isFinite(r.hc) || !Number.isFinite(r.ac)) return null;
    return d.fc(r.hc, r.ac);
  }
  if (!Number.isFinite(r.hg) || !Number.isFinite(r.ag)) return null;
  const s = { h: r.hg, a: r.ag, h1: r.hthg, a1: r.htag, h2: r.hg - r.hthg, a2: r.ag - r.htag };
  if (d.ht && !(Number.isFinite(r.hthg) && Number.isFinite(r.htag))) return null;
  return d.f(s);
}

export function settleCombi(legs, r) {
  const res = legs.map(id => settleLeg(id, r));
  if (res.includes(false)) return 'lost';
  if (res.includes(null)) return null;
  return 'won';
}

export function legLabel(id, H, A) {
  if (String(id).startsWith('CK')) return cardLegDefs(H, A).find(d => d.id === id)?.label ?? id;
  if (String(id).startsWith('HK_')) return hockeyLegLabel(id, H, A);
  if (String(id).startsWith('BK_')) return basketLabel(id, H, A);
  if (String(id).startsWith('TN_')) return tennisLabel(id, H, A);
  return legDefs(H, A).find(d => d.id === id)?.label ?? id;
}

// ---------- modele de cartons ----------
// Cartons d'une equipe = jaunes + rouges. Pour chaque equipe : tendance a etre sanctionnee
// et a faire sanctionner l'adversaire ; + severite de l'arbitre quand il est connu.
export function cardModel(results, prior = 8, refPrior = 10) {
  const rows = results.filter(r => Number.isFinite(r.hy) && Number.isFinite(r.ay)).slice(-700);
  if (rows.length < 60) return null;
  const cards = (r, side) => (side === 'h' ? r.hy + (r.hr || 0) : r.ay + (r.ar || 0));
  const Lh = rows.reduce((s, r) => s + cards(r, 'h'), 0) / rows.length;
  const La = rows.reduce((s, r) => s + cards(r, 'a'), 0) / rows.length;
  const red = rows.reduce((s, r) => s + (r.hr || 0) + (r.ar || 0), 0) / rows.length;
  const acc = {}, refs = {};
  const get = (t) => (acc[t] ??= { forN: 0, forE: 0, agN: 0, agE: 0 });
  rows.forEach(r => {
    const h = get(r.home), a = get(r.away), ch = cards(r, 'h'), ca = cards(r, 'a');
    h.forN += ch; h.forE += Lh; h.agN += ca; h.agE += La;
    a.forN += ca; a.forE += La; a.agN += ch; a.agE += Lh;
    if (r.ref) { const x = (refs[r.ref] ??= { n: 0, e: 0 }); x.n += ch + ca; x.e += Lh + La; }
  });
  const att = {}, def = {}, ref = {};
  for (const [t, v] of Object.entries(acc)) {
    att[t] = (v.forN + prior * Lh) / (v.forE + prior * Lh);
    def[t] = (v.agN + prior * La) / (v.agE + prior * La);
  }
  for (const [n, v] of Object.entries(refs)) ref[n] = (v.n + refPrior * (Lh + La)) / (v.e + refPrior * (Lh + La));
  return { Lh, La, red, att, def, ref };
}

/** Cartons attendus (domicile, exterieur) et probabilite d'au moins un rouge. */
export function expectedCards(km, home, away, referee = null) {
  if (!km) return null;
  const ah = km.att[home], aa = km.att[away];
  if (ah == null || aa == null) return null;
  const rf = (referee && km.ref[referee]) || 1;
  const kh = km.Lh * ah * (km.def[away] ?? 1) * rf, ka = km.La * aa * (km.def[home] ?? 1) * rf;
  const redRate = km.red * ((kh + ka) / (km.Lh + km.La));
  return { kh, ka, pRed: 1 - Math.exp(-redRate), referee: km.ref[referee] ? referee : null, refFactor: rf };
}

/** Selections cartons (jaunes + rouges). Pas utilisees par les MyCombi automatiques. */
export function cardLegDefs(H, A) {
  const L = [];
  const fr = (l) => String(l).replace('.', ',');
  const add = (id, fam, label, fk, extra = {}) => L.push({ id, fam, group: 'Cartons', label, fk, manual: true, ...extra });
  for (const l of [2.5, 3.5, 4.5, 5.5, 6.5]) add(`CK_O${l}`, 'kt', `Cartons : + de ${fr(l)}`, (h, a) => h + a > l);
  for (const l of [3.5, 4.5, 5.5]) add(`CK_U${l}`, 'kt', `Cartons : - de ${fr(l)}`, (h, a) => h + a < l);
  for (const l of [1.5, 2.5]) {
    add(`CKH_O${l}`, 'kh', `Cartons ${H} : + de ${fr(l)}`, (h) => h > l);
    add(`CKA_O${l}`, 'ka', `Cartons ${A} : + de ${fr(l)}`, (h, a) => a > l);
  }
  add('CK_MOREH', 'km', `${H} prend plus de cartons`, (h, a) => h > a);
  add('CK_MOREA', 'km', `${A} prend plus de cartons`, (h, a) => a > h);
  L.push({ id: 'CK_RED_Y', fam: 'kr', group: 'Cartons', label: 'Carton rouge dans le match : Oui', red: 'Y', manual: true });
  L.push({ id: 'CK_RED_N', fam: 'kr', group: 'Cartons', label: 'Carton rouge dans le match : Non', red: 'N', manual: true });
  return L;
}
