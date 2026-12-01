// Basket (NBA) : donnees ESPN, modele de points, marches, MyCombi, reglement.
//
// Modele : chaque equipe a une note d'attaque et de defense (en points), estimees
// sur 2 saisons avec ponderation temporelle et regularisation. Ecart et total
// suivent une loi normale (ecarts-types mesures sur les matchs passes).
// Melange avec l'Elo et les cotes du marche (vainqueur, handicap, total).

const ESPN_BK = 'https://site.api.espn.com/apis/site/v2/sports/basketball';
const DAY = 86400000;

// ---------- loi normale ----------
const erf = (x) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
};
export const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
export function PhiInv(p) {
  let lo = -8, hi = 8;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (Phi(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const pdf = (x, mu, s) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));

function americanToDecimal(a) {
  const n = parseFloat(String(a ?? '').replace(/[^0-9.+-]/g, ''));
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

// ---------- donnees ----------
export function normalizeBasketEvent(ev, div) {
  const c = ev.competitions?.[0];
  const H = c?.competitors?.find(t => t.homeAway === 'home'), A = c?.competitors?.find(t => t.homeAway === 'away');
  if (!H || !A) return null;
  const done = ev.status?.type?.completed === true;
  const q = (t) => (t.linescores || []).map(l => Number(l.value) || 0);
  const qh = q(H), qa = q(A);
  const odds = {};
  const o = c.odds?.[0];
  if (o) {
    const pick = (x) => americanToDecimal(x?.close?.odds ?? x?.open?.odds);
    odds.mlh = pick(o.moneyline?.home); odds.mla = pick(o.moneyline?.away);
    if (Number.isFinite(o.overUnder)) { odds.line = o.overUnder; odds.over = pick(o.total?.over); odds.under = pick(o.total?.under); }
    const sl = parseFloat(o.pointSpread?.home?.close?.line ?? o.pointSpread?.home?.open?.line);
    if (Number.isFinite(sl)) { odds.spread = sl; odds.sph = pick(o.pointSpread?.home); odds.spa = pick(o.pointSpread?.away); }
    Object.keys(odds).forEach(k => { if (odds[k] == null || (!['line', 'spread'].includes(k) && !(odds[k] > 1))) delete odds[k]; });
  }
  const m = { id: ev.id, div, sport: 'basket', date: Date.parse(ev.date), home: H.team.displayName, away: A.team.displayName, odds,
    hg: null, ag: null, fh: null, fa: null, h1h: null, h1a: null, ot: null };
  if (done) {
    m.hg = m.fh = parseInt(H.score, 10); m.ag = m.fa = parseInt(A.score, 10);
    if (qh.length >= 2 && qa.length >= 2) { m.h1h = qh[0] + qh[1]; m.h1a = qa[0] + qa[1]; }
    m.ot = qh.length > 4 ? 'OT' : null;
    if (!Number.isFinite(m.hg)) return null;
  }
  return m;
}

function seasonMonths(now = new Date()) {
  const out = [];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  for (let i = 0; i < 22 && out.length < 15; i++) {
    const m = d.getUTCMonth() + 1;
    if (m !== 7 && m !== 8 && m !== 9) out.push(`${d.getUTCFullYear()}${String(m).padStart(2, '0')}`);
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

/** Charge la NBA mois par mois (mois termines en cache 20 jours). deps = { fetchText, cacheGet, cacheSet } */
export async function loadBasket(lg, deps, force = false) {
  const now = new Date();
  const curYm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  let stale = false;
  const parts = await Promise.allSettled(seasonMonths(now).map(async (ym) => {
    const key = `bk_${lg.code}_${ym}`;
    const c = deps.cacheGet(key);
    const live = ym >= curYm;
    if (c?.data?.length && !force && (Date.now() - c.t < (live ? 15 * 60000 : 20 * DAY) || !live)) return c.data;
    try {
      const json = JSON.parse(await deps.fetchText(`${ESPN_BK}/${lg.basket}/scoreboard?dates=${ym}&limit=500`, 20000));
      const list = (json.events || []).map(e => normalizeBasketEvent(e, lg.code)).filter(Boolean);
      deps.cacheSet(key, list);
      return list;
    } catch (e) { if (c?.data) { stale = true; return c.data; } throw e; }
  }));
  const ok = parts.filter(p => p.status === 'fulfilled');
  if (!ok.length) throw new Error('Données basket indisponibles. Vérifie ta connexion.');
  const seen = new Set();
  const all = ok.flatMap(p => p.value).filter(m => (seen.has(m.id) ? false : seen.add(m.id)));
  const t = Date.now();
  return {
    league: lg, source: 'ESPN', updated: t, stale: stale || ok.length < parts.length,
    results: all.filter(m => Number.isFinite(m.hg)).sort((a, b) => a.date - b.date),
    fixtures: all.filter(m => !Number.isFinite(m.hg) && m.date > t - 3 * 3600000 && m.date < t + 8 * DAY).sort((a, b) => a.date - b.date),
  };
}

// ---------- modele ----------
/** Notes d'attaque / defense (points) + avantage du terrain + Elo + ecarts-types. */
export function fitBasket(results, { halfLife = 120, refDate = Date.now(), prior = 8 } = {}) {
  const xi = Math.log(2) / halfLife;
  const played = results.filter(m => m.date <= refDate && Number.isFinite(m.hg));
  const w = played.map(m => Math.exp(-xi * Math.max(0, (refDate - m.date) / DAY)));
  const teams = [...new Set(played.flatMap(m => [m.home, m.away]))];
  const off = {}, def = {}, games = {};
  teams.forEach(t => { off[t] = 0; def[t] = 0; games[t] = 0; });
  played.forEach(m => { games[m.home]++; games[m.away]++; });
  let W = 0, sh = 0, sa = 0;
  played.forEach((m, i) => { W += w[i]; sh += w[i] * m.hg; sa += w[i] * m.ag; });
  let base = W ? (sh + sa) / (2 * W) : 112, hca = W ? (sh - sa) / (2 * W) : 1.5;
  for (let it = 0; it < 40; it++) {
    const so = {}, sd = {}, wt = {};
    teams.forEach(t => { so[t] = 0; sd[t] = 0; wt[t] = 0; });
    played.forEach((m, i) => {
      const wi = w[i];
      // points marques par domicile = base + hca + off_dom - def_ext
      so[m.home] += wi * (m.hg - base - hca + def[m.away]); sd[m.away] += wi * (base + hca + off[m.home] - m.hg);
      so[m.away] += wi * (m.ag - base + hca + def[m.home]); sd[m.home] += wi * (base - hca + off[m.away] - m.ag);
      wt[m.home] += wi; wt[m.away] += wi;
    });
    teams.forEach(t => { off[t] = so[t] / (wt[t] + prior); def[t] = sd[t] / (wt[t] + prior); });
    const mo = teams.reduce((s, t) => s + off[t], 0) / teams.length, md = teams.reduce((s, t) => s + def[t], 0) / teams.length;
    teams.forEach(t => { off[t] -= mo; def[t] -= md; });
    let rh = 0, ra = 0;
    played.forEach((m, i) => { rh += w[i] * (m.hg - off[m.home] + def[m.away]); ra += w[i] * (m.ag - off[m.away] + def[m.home]); });
    if (W) { base = (rh + ra) / (2 * W); hca = (rh - ra) / (2 * W); }
  }
  // ecarts-types (residus ponderes) de l'ecart et du total
  let vm = 0, vt = 0;
  played.forEach((m, i) => {
    const eh = base + hca + off[m.home] - def[m.away], ea = base - hca + off[m.away] - def[m.home];
    vm += w[i] * ((m.hg - m.ag) - (eh - ea)) ** 2; vt += w[i] * ((m.hg + m.ag) - (eh + ea)) ** 2;
  });
  const sdM = W ? Math.min(16, Math.max(10, Math.sqrt(vm / W))) : 12.5;
  const sdT = W ? Math.min(24, Math.max(14, Math.sqrt(vt / W))) : 19;
  // Elo (style FiveThirtyEight : 28 points d'Elo = 1 point d'ecart)
  const elo = {};
  [...played].sort((a, b) => a.date - b.date).forEach(m => {
    const rh = elo[m.home] ?? 1500, ra = elo[m.away] ?? 1500;
    const e = 1 / (1 + Math.pow(10, (ra - rh - 70) / 400));
    const mov = Math.abs(m.hg - m.ag), win = m.hg > m.ag ? 1 : 0;
    const mult = Math.pow(mov + 3, 0.8) / (7.5 + 0.006 * (win ? rh - ra : ra - rh));
    const d = 20 * mult * (win - e);
    elo[m.home] = rh + d; elo[m.away] = ra - d;
  });
  return { sport: 'basket', off, def, base, hca, sdM, sdT, elo, games, teams, n: played.length, refDate };
}

/** Prediction : ecart (dom - ext) et total attendus, probabilites. opts : { eloWeight, marketWeight, odds } */
export function predictBasket(model, home, away, opts = {}) {
  const eloW = opts.eloWeight ?? 0.2, mktW = opts.marketWeight ?? 0.3, o = opts.odds || {};
  const oh = model.off[home] ?? -2, dh = model.def[home] ?? -2, oa = model.off[away] ?? -2, da = model.def[away] ?? -2;
  const eh = model.base + model.hca + oh - da, ea = model.base - model.hca + oa - dh;
  let mu = eh - ea, tot = eh + ea;
  const eloH = model.elo[home] ?? 1450, eloA = model.elo[away] ?? 1450;
  const muElo = (eloH - eloA + 70) / 28;
  const muModel = mu;
  mu = (1 - eloW) * mu + eloW * muElo;
  const pModel = Phi(muModel / model.sdM);
  let market = null;
  const mk = [];
  if (o.mlh > 1 && o.mla > 1) {
    const s = 1 / o.mlh + 1 / o.mla;
    market = { h: 1 / o.mlh / s, a: 1 / o.mla / s, d: 0, margin: s - 1 };
    mk.push(model.sdM * PhiInv(market.h));
  }
  if (Number.isFinite(o.spread)) mk.push(-o.spread);
  if (mk.length) mu = (1 - mktW) * mu + mktW * (mk.reduce((a, b) => a + b, 0) / mk.length);
  if (Number.isFinite(o.line)) tot = (1 - mktW) * tot + mktW * o.line;
  const pH = Phi(mu / model.sdM);
  return {
    sport: 'basket', home, away, mu, tot, sdM: model.sdM, sdT: model.sdT,
    lh: (tot + mu) / 2, la: (tot - mu) / 2,
    final: { h: pH, d: 0, a: 1 - pH }, ml: { h: pH, a: 1 - pH },
    model: { h: pModel, d: 0, a: 1 - pModel }, elo: { h: Phi(muElo / model.sdM), d: 0, a: 1 - Phi(muElo / model.sdM) }, market,
    eloHome: eloH, eloAway: eloA,
    known: (model.games[home] ?? 0) > 0 && (model.games[away] ?? 0) > 0,
    gamesHome: model.games[home] ?? 0, gamesAway: model.games[away] ?? 0,
  };
}

// ---------- marches (identifiants "BK_...") ----------
const fr = (v) => String(v).replace('.', ',');
const half = (x) => Math.round(x * 2) / 2 + (Number.isInteger(Math.round(x * 2) / 2) ? 0.5 : 0); // ligne en ,5

/** Lignes proposees autour de la prediction (et de la ligne du bookmaker). */
function basketLines(pred, odds = {}) {
  const sp = Number.isFinite(odds.spread) ? odds.spread : half(-pred.mu);
  const tl = Number.isFinite(odds.line) ? odds.line : half(pred.tot);
  return {
    spreads: [...new Set([sp - 8, sp - 4, sp, sp + 4, sp + 8].map(x => half(x - 0.01)))].sort((a, b) => a - b),
    totals: [...new Set([tl - 12, tl - 6, tl, tl + 6, tl + 12].map(x => half(x - 0.01)))].sort((a, b) => a - b),
    teamH: half(pred.lh), teamA: half(pred.la), sp, tl,
  };
}

/** Definitions : f(s) avec s = { h, a } score final (prolongation incluse), { h1h, h1a } 1re mi-temps. */
export function basketMarketDefs(H, A, lines) {
  const d = [];
  const add = (id, fam, group, label, f, odd) => d.push({ id, fam, group, label, f, odd });
  add('BK_ML1', 'ml', 'Vainqueur (prolongations incluses)', `${H} vainqueur`, s => s.h > s.a, 'mlh');
  add('BK_ML2', 'ml', 'Vainqueur (prolongations incluses)', `${A} vainqueur`, s => s.h < s.a, 'mla');
  for (const l of lines.spreads) {
    add(`BK_SP_${l}`, 'sp', 'Handicap (prol. incl.)', `${H} ${l > 0 ? '+' : ''}${fr(l)}`, s => s.h - s.a + l > 0, l === lines.sp ? 'sph' : null);
    add(`BK_SA_${-l}`, 'sp', 'Handicap (prol. incl.)', `${A} ${-l > 0 ? '+' : ''}${fr(-l)}`, s => s.a - s.h - l > 0, l === lines.sp ? 'spa' : null);
  }
  for (const l of lines.totals) {
    add(`BK_O_${l}`, 'tot', 'Total de points (prol. incl.)', `+ de ${fr(l)} points`, s => s.h + s.a > l, l === lines.tl ? 'over' : null);
    add(`BK_U_${l}`, 'tot', 'Total de points (prol. incl.)', `- de ${fr(l)} points`, s => s.h + s.a < l, l === lines.tl ? 'under' : null);
  }
  add(`BK_TH_${lines.teamH}`, 'th', `Points ${H}`, `${H} : + de ${fr(lines.teamH)} points`, s => s.h > lines.teamH);
  add(`BK_TA_${lines.teamA}`, 'ta', `Points ${A}`, `${A} : + de ${fr(lines.teamA)} points`, s => s.a > lines.teamA);
  return d;
}

/** Moteur : grille (ecart, total) en loi normale. Compatible avec les fonctions MyCombi. */
export function buildBasketEngine(pred, odds = {}) {
  const lines = basketLines(pred, odds);
  const cells = [];
  let tot = 0;
  for (let M = -60; M <= 60; M++) {
    if (M === 0) continue; // pas de nul : la prolongation departage
    const pm = pdf(M, pred.mu, pred.sdM) * (Math.abs(M) === 1 ? 1.5 : 1); // les nuls a 48 min finissent souvent a 1-3 points
    if (pm < 1e-6) continue;
    for (let T = Math.round(pred.tot - 4 * pred.sdT); T <= pred.tot + 4 * pred.sdT; T++) {
      if ((T + M) % 2) continue;
      const p = pm * pdf(T, pred.tot, pred.sdT);
      cells.push({ h: (T + M) / 2, a: (T - M) / 2, p }); tot += p;
    }
  }
  cells.forEach(c => { c.p /= tot; });
  const defs = basketMarketDefs(pred.home, pred.away, lines);
  return { cells, cm: null, corners: null, defs, byId: Object.fromEntries(defs.map(d => [d.id, d])), lines };
}

export function computeBasketMarkets(pred, odds = {}, engine = null) {
  const eng = engine || buildBasketEngine(pred, odds);
  const out = eng.defs.map(d => {
    let p = 0;
    for (const c of eng.cells) if (d.f(c)) p += c.p;
    const o = d.odd ? odds[d.odd] : null;
    return { id: d.id, group: d.group, label: d.label, p, odds: o > 1 ? o : null };
  });
  // 1re mi-temps (loi normale, environ 49 % des points)
  const sh = pred.sdM * 0.68, mu1 = pred.mu * 0.5, t1 = half(pred.tot * 0.49);
  const p1 = Phi(mu1 / sh);
  out.push({ id: 'BK_H1_1', group: '1re mi-temps', label: `1re mi-temps : ${pred.home} mène`, p: p1 * 0.97, odds: null });
  out.push({ id: 'BK_H1_2', group: '1re mi-temps', label: `1re mi-temps : ${pred.away} mène`, p: (1 - p1) * 0.97, odds: null });
  const pO = 1 - Phi((t1 - pred.tot * 0.49) / (pred.sdT * 0.7));
  out.push({ id: `BK_H1O_${t1}`, group: '1re mi-temps', label: `1re mi-temps : + de ${fr(t1)} points`, p: pO, odds: null });
  out.push({ id: `BK_H1U_${t1}`, group: '1re mi-temps', label: `1re mi-temps : - de ${fr(t1)} points`, p: 1 - pO, odds: null });
  return out;
}

/** Reglement : la ligne est dans l'identifiant (ex. BK_O_221.5). */
export function settleBasket(id, r) {
  if (!Number.isFinite(r.hg)) return null;
  const s = { h: r.hg, a: r.ag };
  const num = (x) => parseFloat(x);
  let m;
  if (id === 'BK_ML1') return s.h > s.a ? 'won' : 'lost';
  if (id === 'BK_ML2') return s.h < s.a ? 'won' : 'lost';
  if ((m = id.match(/^BK_SP_(-?[\d.]+)$/))) return s.h - s.a + num(m[1]) > 0 ? 'won' : 'lost';
  if ((m = id.match(/^BK_SA_(-?[\d.]+)$/))) return s.a - s.h + num(m[1]) > 0 ? 'won' : 'lost';
  if ((m = id.match(/^BK_O_([\d.]+)$/))) return s.h + s.a > num(m[1]) ? 'won' : 'lost';
  if ((m = id.match(/^BK_U_([\d.]+)$/))) return s.h + s.a < num(m[1]) ? 'won' : 'lost';
  if ((m = id.match(/^BK_TH_([\d.]+)$/))) return s.h > num(m[1]) ? 'won' : 'lost';
  if ((m = id.match(/^BK_TA_([\d.]+)$/))) return s.a > num(m[1]) ? 'won' : 'lost';
  if (!Number.isFinite(r.h1h)) return null;
  if (id === 'BK_H1_1') return r.h1h > r.h1a ? 'won' : 'lost';
  if (id === 'BK_H1_2') return r.h1h < r.h1a ? 'won' : 'lost';
  if ((m = id.match(/^BK_H1O_([\d.]+)$/))) return r.h1h + r.h1a > num(m[1]) ? 'won' : 'lost';
  if ((m = id.match(/^BK_H1U_([\d.]+)$/))) return r.h1h + r.h1a < num(m[1]) ? 'won' : 'lost';
  return null;
}

/** Libelle d'une selection a partir de son identifiant (pour les paris deja enregistres). */
export function basketLabel(id, H, A) {
  let m;
  if (id === 'BK_ML1') return `${H} vainqueur`;
  if (id === 'BK_ML2') return `${A} vainqueur`;
  if ((m = id.match(/^BK_SP_(-?[\d.]+)$/))) return `${H} ${+m[1] > 0 ? '+' : ''}${fr(m[1])}`;
  if ((m = id.match(/^BK_SA_(-?[\d.]+)$/))) return `${A} ${+m[1] > 0 ? '+' : ''}${fr(m[1])}`;
  if ((m = id.match(/^BK_O_([\d.]+)$/))) return `+ de ${fr(m[1])} points`;
  if ((m = id.match(/^BK_U_([\d.]+)$/))) return `- de ${fr(m[1])} points`;
  if ((m = id.match(/^BK_TH_([\d.]+)$/))) return `${H} : + de ${fr(m[1])} points`;
  if ((m = id.match(/^BK_TA_([\d.]+)$/))) return `${A} : + de ${fr(m[1])} points`;
  return id;
}
export function basketMarketName(id) {
  if (/^BK_ML/.test(id)) return 'Vainqueur (prolongations incluses)';
  if (/^BK_S[PA]/.test(id)) return 'Handicap (prol. incl.)';
  if (/^BK_[OU]_/.test(id)) return 'Total de points (prol. incl.)';
  if (/^BK_T[HA]/.test(id)) return 'Points par équipe';
  return '1re mi-temps';
}

export function basketMainTip(pred) {
  const { h, a } = pred.ml;
  const fav = h >= a ? pred.home : pred.away, p = Math.max(h, a);
  if (p >= 0.62) return { code: 'V', text: `Victoire ${fav}`, p };
  return { code: 'V', text: `Victoire ${fav} (serré)`, p };
}

/** Classement : victoires / defaites. */
export function basketStandings(results, since = 0) {
  const t = {};
  const row = (n) => (t[n] ??= { team: n, p: 0, w: 0, l: 0, gf: 0, ga: 0, form: [] });
  results.filter(m => m.date >= since).forEach(m => {
    const h = row(m.home), a = row(m.away);
    h.p++; a.p++; h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.form.push('V'); a.form.push('D'); } else { a.w++; h.l++; a.form.push('V'); h.form.push('D'); }
  });
  return Object.values(t).map(r => ({ ...r, pts: r.w, gd: r.gf - r.ga, pct: r.p ? r.w / r.p : 0, form: r.form.slice(-5) }))
    .sort((a, b) => b.pct - a.pct || b.gd - a.gd);
}

/** Test sur le passe (reentrainement chaque semaine). */
export function backtestBasket(results, settings = {}, maxMatches = 300) {
  const test = results.slice(Math.max(150, results.length - maxMatches));
  let model = null, wk = 0;
  const st = { n: 0, correct: 0, brier: 0, logloss: 0, totErr: 0, ou: 0, calib: Array.from({ length: 10 }, () => ({ n: 0, p: 0, hit: 0 })) };
  for (const m of test) {
    if (!model || m.date - wk > 7 * DAY) { wk = m.date; model = fitBasket(results.filter(r => r.date < wk - 3600000), { refDate: wk }); }
    if ((model.games[m.home] ?? 0) < 5 || (model.games[m.away] ?? 0) < 5) continue;
    const p = predictBasket(model, m.home, m.away, { eloWeight: settings.eloWeight, marketWeight: 0 });
    const hw = m.hg > m.ag, ph = p.ml.h;
    st.n++; if ((ph >= 0.5) === hw) st.correct++;
    st.brier += (ph - (hw ? 1 : 0)) ** 2; st.logloss -= Math.log(Math.max(1e-6, hw ? ph : 1 - ph));
    st.totErr += Math.abs(m.hg + m.ag - p.tot);
    for (const [pp, hit] of [[ph, hw], [1 - ph, !hw]]) { const b = st.calib[Math.min(9, Math.floor(pp * 10))]; b.n++; b.p += pp; if (hit) b.hit++; }
  }
  if (!st.n) return null;
  return { ...st, accuracy: st.correct / st.n, brier: st.brier / st.n, logloss: st.logloss / st.n, totMAE: st.totErr / st.n };
}
