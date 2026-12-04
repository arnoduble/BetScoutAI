// Hockey sur glace (NHL) : donnees ESPN, prediction, marches, MyCombi, reglement.
//
// Modele : Poisson Dixon-Coles sur les buts du TEMPS REGLEMENTAIRE (3 periodes),
// + prolongation / tirs au but quand le score est egal apres 60 minutes.
// Cotes ESPN (DraftKings) : vainqueur prolongation incluse, total et "puck line" 1,5.
import { poisson, scoreMatrix, eloProbs } from './model.js';

const ESPN_HK = 'https://site.api.espn.com/apis/site/v2/sports/hockey';
const DAY = 86400000;
const P1_SHARE = 0.32; // part des buts marques en 1re periode (NHL : ~32 %)

// ---------- donnees ----------
function americanToDecimal(a) {
  const n = parseFloat(String(a ?? '').replace(/[^0-9.+-]/g, ''));
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

/** Evenement ESPN -> match normalise (score reglementaire + final + periodes + cotes). */
export function normalizeHockeyEvent(ev, div) {
  const c = ev.competitions?.[0];
  const H = c?.competitors?.find(t => t.homeAway === 'home'), A = c?.competitors?.find(t => t.homeAway === 'away');
  if (!H || !A) return null;
  const st = ev.status?.type ?? {};
  const done = st.completed === true;
  const lines = (t) => (t.linescores || []).map(l => Number(l.value) || 0);
  const lh = lines(H), la = lines(A);
  const reg = (l) => l.slice(0, 3).reduce((a, b) => a + b, 0);
  const odds = {};
  const o = c.odds?.[0];
  if (o) {
    const pick = (x) => americanToDecimal(x?.close?.odds ?? x?.open?.odds);
    odds.mlh = pick(o.moneyline?.home); odds.mla = pick(o.moneyline?.away);
    if (Number.isFinite(o.overUnder)) {
      odds.line = o.overUnder; odds.over = pick(o.total?.over); odds.under = pick(o.total?.under);
    }
    const sl = parseFloat(o.pointSpread?.home?.close?.line ?? o.pointSpread?.home?.open?.line);
    if (Math.abs(sl) === 1.5) { odds.plLine = sl; odds.plh = pick(o.pointSpread?.home); odds.pla = pick(o.pointSpread?.away); }
    Object.keys(odds).forEach(k => { if (odds[k] == null || (k !== 'line' && k !== 'plLine' && !(odds[k] > 1))) delete odds[k]; });
  }
  const m = {
    id: ev.id, div, sport: 'hockey', date: Date.parse(ev.date),
    home: H.team.displayName, away: A.team.displayName, odds,
    hg: null, ag: null, fh: null, fa: null, p1h: null, p1a: null, ot: null,
  };
  if (done && lh.length >= 3 && la.length >= 3) {
    m.hg = reg(lh); m.ag = reg(la);
    m.fh = parseInt(H.score, 10); m.fa = parseInt(A.score, 10);
    m.p1h = lh[0]; m.p1a = la[0];
    m.ot = /SO/.test(st.detail || '') ? 'SO' : (lh.length > 3 || /OT/.test(st.detail || '')) ? 'OT' : null;
    if (!Number.isFinite(m.fh)) { m.fh = m.hg; m.fa = m.ag; }
  }
  return m;
}

/** Mois a charger : saison en cours et precedente (octobre a juin). */
function seasonMonths(now = new Date()) {
  const out = [];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)); // + le mois prochain (matchs a venir)
  for (let i = 0; i < 22 && out.length < 15; i++) {
    const m = d.getUTCMonth() + 1;
    if (m < 7 || m > 9) out.push(`${d.getUTCFullYear()}${String(m).padStart(2, '0')}`);
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

/**
 * Charge un championnat de hockey. deps = { fetchText, cacheGet, cacheSet } (fournis par data.js).
 * Les mois termines sont gardes en cache 20 jours, le mois en cours 15 minutes.
 */
export async function loadHockey(lg, deps, force = false) {
  const now = new Date();
  const curYm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const months = seasonMonths(now);
  let stale = false, updated = 0;
  const parts = await Promise.allSettled(months.map(async (ym) => {
    const key = `hk_${lg.code}_${ym}`;
    const c = deps.cacheGet(key);
    const live = ym >= curYm;
    const ttl = live ? 15 * 60000 : 20 * DAY;
    if (c && c.data?.length && !force && Date.now() - c.t < ttl) return c.data;
    if (c && c.data?.length && !live && !force) return c.data; // mois passe deja en cache
    try {
      const json = JSON.parse(await deps.fetchText(`${ESPN_HK}/${lg.hockey}/scoreboard?dates=${ym}&limit=500`, 20000));
      const list = (json.events || []).map(e => normalizeHockeyEvent(e, lg.code)).filter(Boolean);
      deps.cacheSet(key, list);
      updated = Math.max(updated, Date.now());
      return list;
    } catch (e) {
      if (c?.data) { stale = true; return c.data; }
      throw e;
    }
  }));
  // matchs a venir : petite requete separee (10 jours), pour ne pas dependre du gros fichier du mois
  const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
  parts.push(...await Promise.allSettled([(async () => {
    const key = `hk_${lg.code}_next`, c = deps.cacheGet(key);
    if (c && c.data?.length && !force && Date.now() - c.t < 15 * 60000) return c.data;
    try {
      const json = JSON.parse(await deps.fetchText(`${ESPN_HK}/${lg.hockey}/scoreboard?dates=${ymd(Date.now() - DAY)}-${ymd(Date.now() + 10 * DAY)}&limit=300`, 20000));
      const list = (json.events || []).map(e => normalizeHockeyEvent(e, lg.code)).filter(Boolean);
      deps.cacheSet(key, list);
      return list;
    } catch (e) { if (c?.data) return c.data; throw e; }
  })()]));
  const ok = parts.filter(p => p.status === 'fulfilled');
  if (!ok.length) throw new Error('Données hockey indisponibles. Vérifie ta connexion.');
  if (ok.length < parts.length) stale = true;
  const all = ok.flatMap(p => p.value);
  const byId = new Map();
  all.forEach(m => byId.set(m.id, m)); // la requete des 10 jours (la plus recente) passe en dernier
  const uniq = [...byId.values()];
  const t = Date.now();
  const results = uniq.filter(m => Number.isFinite(m.hg)).sort((a, b) => a.date - b.date);
  const fixtures = uniq.filter(m => !Number.isFinite(m.hg) && m.date > t - 3 * 3600000 && m.date < t + 10 * DAY).sort((a, b) => a.date - b.date);
  return { league: lg, results, fixtures, source: 'ESPN', updated: updated || t, stale };
}

// ---------- prediction ----------
/** Applique le coefficient d'egalites (le Poisson sous-estime les nuls a 60 min en hockey). */
function boostTies(M, k) {
  if (!k || Math.abs(k - 1) < 1e-6) return M;
  let diag = 0;
  M.forEach((r, i) => { diag += r[i]; });
  const target = Math.min(0.45, diag * k), scale = (1 - target) / (1 - diag);
  return M.map((r, i) => r.map((v, j) => (i === j ? v * target / diag : v * scale)));
}

/**
 * Calibre le coefficient d'egalites sur les matchs passes : egalites reelles / predites.
 * (a appeler apres fitModel ; renvoie ~1,2-1,35 en NHL)
 */
export function calibrateTies(model, results) {
  const recent = results.slice(-500);
  let pred = 0, real = 0, n = 0;
  for (const m of recent) {
    if ((model.games[m.home] ?? 0) < 5 || (model.games[m.away] ?? 0) < 5) continue;
    const lh = model.base * model.home * model.att[m.home] * model.def[m.away];
    const la = model.base / model.home * model.att[m.away] * model.def[m.home];
    const M = scoreMatrix(lh, la, model.rho);
    M.forEach((r, i) => { pred += r[i]; });
    if (m.hg === m.ag) real++;
    n++;
  }
  model.tieBoost = n >= 100 && pred > 0 ? Math.min(1.6, Math.max(1, real / pred)) : 1.25;
  return model.tieBoost;
}

const sum1x2 = (M) => {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) { if (i > j) h += M[i][j]; else if (i === j) d += M[i][j]; else a += M[i][j]; }
  return { h, d, a };
};
// part de la prolongation / tirs au but gagnee par l'equipe a domicile
const otShare = (h, a) => Math.min(0.68, Math.max(0.32, 0.5 + 0.4 * (h - a) / Math.max(0.05, h + a)));

function solveSupremacy(targetMlH, total, rho, tb = 1) {
  let lo = -total * 0.9, hi = total * 0.9;
  for (let k = 0; k < 36; k++) {
    const s = (lo + hi) / 2;
    const r = sum1x2(boostTies(scoreMatrix((total + s) / 2, (total - s) / 2, rho), tb));
    const ml = r.h + r.d * otShare(r.h, r.a);
    if (ml < targetMlH) lo = s; else hi = s;
  }
  const s = (lo + hi) / 2;
  return { lh: Math.max(0.2, (total + s) / 2), la: Math.max(0.2, (total - s) / 2) };
}
// total reglementaire attendu tel que P(total final > line) = p (le but de prolongation compte)
function totalFromOver(line, p, rho) {
  let lo = 2, hi = 10;
  for (let k = 0; k < 32; k++) {
    const mid = (lo + hi) / 2;
    const M = scoreMatrix(mid / 2, mid / 2, rho);
    let over = 0;
    M.forEach((row, i) => row.forEach((q, j) => { if (i + j + (i === j ? 1 : 0) > line) over += q; }));
    if (over < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Prediction d'un match de hockey. opts : { eloWeight, marketWeight, odds } */
export function predictHockey(model, home, away, opts = {}) {
  const eloW = opts.eloWeight ?? 0.2, mktW = opts.marketWeight ?? 0.3, o = opts.odds || {};
  const ah = model.att[home] ?? 0.9, dh = model.def[home] ?? 1.1, aa = model.att[away] ?? 0.9, da = model.def[away] ?? 1.1;
  let lh = Math.min(7, Math.max(0.3, model.base * model.home * ah * da));
  let la = Math.min(7, Math.max(0.3, model.base / model.home * aa * dh));
  const tb = model.tieBoost ?? 1.25;
  const pois = sum1x2(boostTies(scoreMatrix(lh, la, model.rho), tb));
  const elo = eloProbs(model, home, away, pois.d, 35);
  const blend = { h: (1 - eloW) * pois.h + eloW * elo.h, d: (1 - eloW) * pois.d + eloW * elo.d, a: (1 - eloW) * pois.a + eloW * elo.a };
  let mlH = blend.h + blend.d * otShare(blend.h, blend.a);
  let market = null, total = lh + la;
  if (o.mlh > 1 && o.mla > 1) {
    const s = 1 / o.mlh + 1 / o.mla;
    market = { h: 1 / o.mlh / s, a: 1 / o.mla / s, margin: s - 1 };
    mlH = (1 - mktW) * mlH + mktW * market.h;
  }
  if (o.line && o.over > 1 && o.under > 1) {
    const s = 1 / o.over + 1 / o.under;
    total = (1 - mktW) * total + mktW * totalFromOver(o.line, 1 / o.over / s, model.rho);
  }
  ({ lh, la } = solveSupremacy(mlH, total, model.rho, tb));
  const matrix = boostTies(scoreMatrix(lh, la, model.rho), tb);
  const final = sum1x2(matrix);
  const ot = otShare(final.h, final.a);
  return {
    sport: 'hockey', home, away, lh, la, rho: model.rho, matrix, model: pois, elo, market, final,
    otH: ot, ml: { h: final.h + final.d * ot, a: final.a + final.d * (1 - ot) },
    eloHome: model.elo[home] ?? 1450, eloAway: model.elo[away] ?? 1450,
    known: (model.games[home] ?? 0) > 0 && (model.games[away] ?? 0) > 0,
    gamesHome: model.games[home] ?? 0, gamesAway: model.games[away] ?? 0,
  };
}

// ---------- marches (identifiants "HK_...") ----------
// s = { h, a } temps reglementaire, { fh, fa } final (prolongation incluse), { p1h, p1a } 1re periode
export function hockeyMarketDefs(H, A) {
  const d = [];
  const add = (id, fam, group, label, f, odd) => d.push({ id, fam, group, label, f, odd });
  const fr = (l) => String(l).replace('.', ',');
  add('HK_1', 'res', 'Résultat du match (t. rég)', `Victoire ${H} (60 min)`, s => s.h > s.a);
  add('HK_X', 'res', 'Résultat du match (t. rég)', 'Nul à 60 min', s => s.h === s.a);
  add('HK_2', 'res', 'Résultat du match (t. rég)', `Victoire ${A} (60 min)`, s => s.h < s.a);
  add('HK_1X', 'res', 'Double chance (t. rég)', `${H} ou nul (60 min)`, s => s.h >= s.a);
  add('HK_X2', 'res', 'Double chance (t. rég)', `Nul ou ${A} (60 min)`, s => s.h <= s.a);
  add('HK_12', 'res', 'Double chance (t. rég)', 'Pas de nul à 60 min', s => s.h !== s.a);
  add('HK_ML1', 'ml', 'Vainqueur (prolongations incluses)', `${H} vainqueur (prol. incl.)`, s => s.fh > s.fa, 'mlh');
  add('HK_ML2', 'ml', 'Vainqueur (prolongations incluses)', `${A} vainqueur (prol. incl.)`, s => s.fh < s.fa, 'mla');
  for (const l of [4.5, 5.5, 6.5, 7.5]) {
    add(`HK_O${l}`, 'tot', 'Nombre total de buts (prol. incluses)', `+ de ${fr(l)} buts (prol. incl.)`, s => s.fh + s.fa > l, `over@${l}`);
    add(`HK_U${l}`, 'tot', 'Nombre total de buts (prol. incluses)', `- de ${fr(l)} buts (prol. incl.)`, s => s.fh + s.fa < l, `under@${l}`);
  }
  for (const l of [4.5, 5.5]) {
    add(`HK_RO${l}`, 'rtot', 'Nombre total de buts (t. rég)', `+ de ${fr(l)} buts (60 min)`, s => s.h + s.a > l);
    add(`HK_RU${l}`, 'rtot', 'Nombre total de buts (t. rég)', `- de ${fr(l)} buts (60 min)`, s => s.h + s.a < l);
  }
  add('HK_PL1-', 'pl', 'Handicap 1,5 (prol. incluses)', `${H} -1,5 (handicap)`, s => s.fh - s.fa >= 2, 'plh-');
  add('HK_PL2+', 'pl', 'Handicap 1,5 (prol. incluses)', `${A} +1,5 (handicap)`, s => s.fh - s.fa <= 1, 'pla+');
  add('HK_PL2-', 'pl', 'Handicap 1,5 (prol. incluses)', `${A} -1,5 (handicap)`, s => s.fa - s.fh >= 2, 'pla-');
  add('HK_PL1+', 'pl', 'Handicap 1,5 (prol. incluses)', `${H} +1,5 (handicap)`, s => s.fa - s.fh <= 1, 'plh+');
  add('HK_BTTS_Y', 'btts', 'Les 2 équipes marquent (t. rég)', 'Les 2 équipes marquent : Oui', s => s.h > 0 && s.a > 0);
  add('HK_BTTS_N', 'btts', 'Les 2 équipes marquent (t. rég)', 'Les 2 équipes marquent : Non', s => !(s.h > 0 && s.a > 0));
  for (const l of [1.5, 2.5, 3.5]) {
    add(`HK_H${l}`, 'th', `Total de buts ${H} (prol. incl.)`, `${H} : + de ${fr(l)} buts`, s => s.fh > l);
    add(`HK_A${l}`, 'ta', `Total de buts ${A} (prol. incl.)`, `${A} : + de ${fr(l)} buts`, s => s.fa > l);
  }
  add('HK_OT_Y', 'otq', 'Prolongation ?', 'Prolongation (égalité à 60 min)', s => s.h === s.a);
  add('HK_P1O0.5', 'p1t', '1re période - Total de buts', '1re période : + de 0,5 but', s => s.p1h + s.p1a > 0);
  add('HK_P1O1.5', 'p1t', '1re période - Total de buts', '1re période : + de 1,5 but', s => s.p1h + s.p1a > 1);
  add('HK_P1U1.5', 'p1t', '1re période - Total de buts', '1re période : - de 1,5 but', s => s.p1h + s.p1a < 2);
  add('HK_P11', 'p1r', '1re période - Résultat', `1re période : ${H} mène`, s => s.p1h > s.p1a);
  add('HK_P1X', 'p1r', '1re période - Résultat', 'Nul en 1re période', s => s.p1h === s.p1a);
  add('HK_P12', 'p1r', '1re période - Résultat', `1re période : ${A} mène`, s => s.p1h < s.p1a);
  return d;
}

/**
 * Moteur : toutes les issues (1re periode, reste du match, vainqueur en prolongation)
 * ponderees pour retrouver la matrice Dixon-Coles du temps reglementaire.
 * Compatible avec les fonctions MyCombi (jointProb, autoCombi, legProbs).
 */
export function buildHockeyEngine(pred) {
  const l1h = pred.lh * P1_SHARE, l1a = pred.la * P1_SHARE, l2h = pred.lh * (1 - P1_SHARE), l2a = pred.la * (1 - P1_SHARE);
  const N1 = 6, N2 = 9;
  const q = (n, l) => Array.from({ length: n + 1 }, (_, k) => poisson(k, l));
  const p1h = q(N1, l1h), p1a = q(N1, l1a), p2h = q(N2, l2h), p2a = q(N2, l2a);
  const indep = scoreMatrix(pred.lh, pred.la, 0), M = pred.matrix;
  const cells = [];
  let tot = 0;
  for (let a1 = 0; a1 <= N1; a1++) for (let b1 = 0; b1 <= N1; b1++) for (let a2 = 0; a2 <= N2; a2++) for (let b2 = 0; b2 <= N2; b2++) {
    const h = a1 + a2, a = b1 + b2;
    if (h > 10 || a > 10) continue;
    const w = indep[h][a] > 0 ? M[h][a] / indep[h][a] : 1;
    const p = p1h[a1] * p1a[b1] * p2h[a2] * p2a[b2] * w;
    if (p < 1e-10) continue;
    if (h === a) {
      cells.push({ p1h: a1, p1a: b1, h, a, fh: h + 1, fa: a, p: p * pred.otH });
      cells.push({ p1h: a1, p1a: b1, h, a, fh: h, fa: a + 1, p: p * (1 - pred.otH) });
    } else cells.push({ p1h: a1, p1a: b1, h, a, fh: h, fa: a, p });
    tot += p;
  }
  cells.forEach(c => { c.p /= tot; });
  const defs = hockeyMarketDefs(pred.home, pred.away);
  return { cells, cm: null, corners: null, defs, byId: Object.fromEntries(defs.map(d => [d.id, d])) };
}

function realHockeyOdds(def, o) {
  if (!def.odd || !o) return null;
  if (def.odd === 'mlh') return o.mlh > 1 ? o.mlh : null;
  if (def.odd === 'mla') return o.mla > 1 ? o.mla : null;
  const m = def.odd.match(/^(over|under)@(.+)$/);
  if (m) return Number(m[2]) === o.line && o[m[1]] > 1 ? o[m[1]] : null;
  if (o.plLine === -1.5) { if (def.odd === 'plh-') return o.plh; if (def.odd === 'pla+') return o.pla; }
  if (o.plLine === 1.5) { if (def.odd === 'plh+') return o.plh; if (def.odd === 'pla-') return o.pla; }
  return null;
}

/** Tous les marches d'un match de hockey : { id, group, label, p, odds }. */
export function computeHockeyMarkets(pred, odds = {}, engine = null) {
  const eng = engine || buildHockeyEngine(pred);
  return eng.defs.map(d => {
    let p = 0;
    for (const c of eng.cells) if (d.f(c)) p += c.p;
    return { id: d.id, group: d.group, label: d.label, p, odds: realHockeyOdds(d, odds) };
  });
}

/** Reglement d'un pari de hockey : 'won' | 'lost' | null (resultat incomplet). */
export function settleHockey(id, r) {
  const d = hockeyMarketDefs('', '').find(x => x.id === id);
  if (!d || !Number.isFinite(r.hg) || !Number.isFinite(r.fh)) return null;
  if (id.startsWith('HK_P1') && !Number.isFinite(r.p1h)) return null;
  return d.f(r) ? 'won' : 'lost';
}

export const hockeyLegLabel = (id, H, A) => hockeyMarketDefs(H, A).find(d => d.id === id)?.label ?? id;
export const hockeyMarketName = (id, H, A) => hockeyMarketDefs(H, A).find(d => d.id === id)?.group ?? '';

/** Pronostic principal (vainqueur prolongation incluse ou double chance). */
export function hockeyMainTip(pred) {
  const { h, a } = pred.ml;
  if (h >= 0.6) return { code: 'V1', text: `Victoire ${pred.home} (prol. incl.)`, p: h };
  if (a >= 0.6) return { code: 'V2', text: `Victoire ${pred.away} (prol. incl.)`, p: a };
  const f = pred.final;
  if (f.h + f.d >= 0.68 && f.h > f.a) return { code: '1X', text: `${pred.home} ou nul (t. rég)`, p: f.h + f.d };
  if (f.a + f.d >= 0.68 && f.a > f.h) return { code: 'X2', text: `${pred.away} ou nul (t. rég)`, p: f.a + f.d };
  return h >= a ? { code: 'V1', text: `Victoire ${pred.home} (prol. incl.)`, p: h } : { code: 'V2', text: `Victoire ${pred.away} (prol. incl.)`, p: a };
}

/** Classement NHL : 2 pts victoire (prol. incluse), 1 pt defaite en prolongation. */
export function hockeyStandings(results, since = 0) {
  const t = {};
  const row = (n) => (t[n] ??= { team: n, p: 0, w: 0, otl: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] });
  results.filter(m => m.date >= since && Number.isFinite(m.fh)).forEach(m => {
    const h = row(m.home), a = row(m.away);
    h.p++; a.p++; h.gf += m.fh; h.ga += m.fa; a.gf += m.fa; a.ga += m.fh;
    const hw = m.fh > m.fa, extra = !!m.ot;
    const [w, l] = hw ? [h, a] : [a, h];
    w.w++; w.pts += 2; w.form.push('V');
    if (extra) { l.otl++; l.pts += 1; l.form.push('N'); } else { l.l++; l.form.push('D'); }
  });
  return Object.values(t).map(r => ({ ...r, d: r.otl, gd: r.gf - r.ga, form: r.form.slice(-5) }))
    .sort((a, b) => b.pts - a.pts || b.w - a.w || b.gd - a.gd);
}
