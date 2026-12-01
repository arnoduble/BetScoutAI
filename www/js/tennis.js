// Tennis (ATP / WTA) : historique (copie publiee avec le site), matchs du jour (ESPN),
// classement Elo, marches par sets, MyCombi, reglement.
//
// Modele : Elo par joueur (K degressif selon le nombre de matchs), facon FiveThirtyEight.
// La probabilite de gagner un set est deduite de celle du match (2 ou 3 sets gagnants).

const ESPN_TN = 'https://site.api.espn.com/apis/site/v2/sports/tennis';
// copie de l'historique construite par GitHub Actions (voir scripts/mirror-tennis.mjs)
const MIRROR_ABS = 'https://arnoduble.github.io/BetScoutAI/data/tennis/';
const DAY = 86400000;

// ---------- donnees ----------
/** Matchs de simple d'un tableau ESPN -> matchs normalises. tour = 'atp' | 'wta' */
export function normalizeTennisEvents(json, tour, code) {
  const slug = tour === 'atp' ? 'mens-singles' : 'womens-singles';
  const out = [];
  for (const e of json.events || []) {
    for (const g of e.groupings || []) {
      for (const c of g.competitions || []) {
        if (c.type?.slug !== slug) continue;
        const [x, y] = c.competitors || [];
        const n1 = x?.athlete?.displayName, n2 = y?.athlete?.displayName;
        if (!n1 || !n2 || /TBD|qualifier/i.test(n1 + n2)) continue;
        const st = c.status?.type?.name || '';
        const sets = (x.linescores || []).map((l, i) => [Number(l.value) || 0, Number(y.linescores?.[i]?.value) || 0]);
        const m = {
          id: c.id, div: code, sport: 'tennis', date: Date.parse(c.date || c.startDate || e.date),
          home: n1, away: n2, tournament: e.name, round: c.round?.displayName || '',
          bestOf: tour === 'atp' && e.major ? 5 : 3, odds: {}, hg: null, ag: null, fh: null, fa: null, sets: [], status: null,
        };
        if (c.status?.type?.completed || /FINAL|RETIRED|WALKOVER/.test(st)) {
          if (/WALKOVER/.test(st)) m.status = 'W';
          else if (/RETIRED/.test(st)) m.status = 'R';
          else m.status = 'F';
          m.sets = sets;
          let s1 = 0, s2 = 0;
          sets.forEach(([a, b]) => { if (a > b && a >= 6) s1++; else if (b > a && b >= 6) s2++; });
          const w1 = x.winner === true || (x.winner == null && s1 > s2);
          m.winner = w1 ? 1 : 2;
          m.hg = m.fh = s1; m.ag = m.fa = s2;
        }
        if (Number.isFinite(m.date)) out.push(m);
      }
    }
  }
  return out;
}

const pack = (m) => [m.id, m.date, m.home, m.away, m.winner, m.sets.map(s => s.join('-')).join(' '), m.bestOf, m.tournament, m.round, m.status];
export function unpackTennis(a, code) {
  const sets = a[5] ? a[5].split(' ').map(s => s.split('-').map(Number)) : [];
  let s1 = 0, s2 = 0;
  sets.forEach(([x, y]) => { if (x > y && x >= 6) s1++; else if (y > x && y >= 6) s2++; });
  return { id: a[0], date: a[1], home: a[2], away: a[3], winner: a[4], sets, bestOf: a[6], tournament: a[7], round: a[8], status: a[9],
    hg: s1, ag: s2, fh: s1, fa: s2, div: code, sport: 'tennis', odds: {} };
}
export const packTennis = pack;

const ymd = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };

/**
 * Charge un circuit : historique publie (12 derniers mois) + tableaux ESPN du moment
 * (resultats les plus recents et matchs a venir). deps = { fetchText, cacheGet, cacheSet, isNative }
 */
export async function loadTennis(lg, deps, force = false) {
  const tour = lg.tennis;
  // 1) historique
  let hist = [];
  const hk = `tn_hist_${tour}`;
  const c = deps.cacheGet(hk);
  if (c?.data?.length && !force && Date.now() - c.t < 3 * 3600000) hist = c.data.map(a => unpackTennis(a, lg.code));
  else {
    const urls = deps.isNative() ? [MIRROR_ABS + `${tour}.json`] : [`data/tennis/${tour}.json`, MIRROR_ABS + `${tour}.json`];
    let ok = false;
    for (const u of urls) {
      try {
        const j = JSON.parse(await deps.fetchText(u, 25000));
        hist = (j.matches || []).map(a => unpackTennis(a, lg.code));
        deps.cacheSet(hk, j.matches || []); ok = true; break;
      } catch { /* source suivante */ }
    }
    if (!ok && c?.data) hist = c.data.map(a => unpackTennis(a, lg.code));
  }
  // 2) tableaux du moment (hier, aujourd'hui, demain)
  const live = [];
  for (const dt of [Date.now() - DAY, Date.now(), Date.now() + DAY]) {
    try { live.push(...normalizeTennisEvents(JSON.parse(await deps.fetchText(`${ESPN_TN}/${tour}/scoreboard?dates=${ymd(dt)}`, 20000)), tour, lg.code)); } catch { /* hors ligne */ }
  }
  if (!hist.length && !live.length) throw new Error('Données tennis indisponibles. Vérifie ta connexion.');
  const byId = new Map();
  [...hist, ...live].forEach(m => byId.set(m.id, m));
  const all = [...byId.values()];
  const t = Date.now();
  return {
    league: lg, source: hist.length ? 'ESPN (historique 12 mois)' : 'ESPN', updated: t, stale: !hist.length,
    results: all.filter(m => m.status && m.status !== 'W').sort((a, b) => a.date - b.date),
    fixtures: all.filter(m => !m.status && m.date > t - 3 * 3600000 && m.date < t + 3 * DAY).sort((a, b) => a.date - b.date),
  };
}

// ---------- modele ----------
export function fitTennis(results, { refDate = Date.now() } = {}) {
  const elo = {}, games = {}, last = {};
  for (const m of results) {
    if (m.date > refDate || !m.winner || m.status === 'W') continue;
    const a = m.home, b = m.away;
    const ra = elo[a] ?? 1500, rb = elo[b] ?? 1500;
    const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
    const ka = 250 / Math.pow((games[a] ?? 0) + 5, 0.4), kb = 250 / Math.pow((games[b] ?? 0) + 5, 0.4);
    const sa = m.winner === 1 ? 1 : 0;
    const w = m.status === 'R' ? 0.5 : 1; // abandon : moins d'information
    elo[a] = ra + w * ka * (sa - ea); elo[b] = rb + w * kb * ((1 - sa) - (1 - ea));
    games[a] = (games[a] ?? 0) + 1; games[b] = (games[b] ?? 0) + 1;
    last[a] = last[b] = m.date;
  }
  return { sport: 'tennis', elo, games, last, teams: Object.keys(elo), refDate };
}

/** P(gagner le match) a partir de p = P(gagner un set). */
const matchProb = (p, bo) => (bo === 5 ? p ** 3 * (1 + 3 * (1 - p) + 6 * (1 - p) ** 2) : p * p * (1 + 2 * (1 - p)));
function setProb(P, bo) {
  let lo = 0.01, hi = 0.99;
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (matchProb(m, bo) < P) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** opts : { marketWeight, odds: { mlh, mla }, bestOf } */
export function predictTennis(model, p1, p2, opts = {}) {
  const r1 = model.elo[p1] ?? 1400, r2 = model.elo[p2] ?? 1400;
  const pElo = 1 / (1 + Math.pow(10, (r2 - r1) / 400));
  let P = pElo, market = null;
  const o = opts.odds || {}, w = opts.marketWeight ?? 0.3;
  if (o.mlh > 1 && o.mla > 1) {
    const s = 1 / o.mlh + 1 / o.mla;
    market = { h: 1 / o.mlh / s, a: 1 / o.mla / s, d: 0, margin: s - 1 };
    P = (1 - w) * P + w * market.h;
  }
  const bo = opts.bestOf || 3;
  return {
    sport: 'tennis', home: p1, away: p2, bestOf: bo, pSet: setProb(P, bo),
    final: { h: P, d: 0, a: 1 - P }, ml: { h: P, a: 1 - P }, model: { h: pElo, d: 0, a: 1 - pElo }, elo: null, market,
    eloHome: r1, eloAway: r2, lh: null, la: null,
    known: (model.games[p1] ?? 0) >= 5 && (model.games[p2] ?? 0) >= 5,
    gamesHome: Math.min(40, model.games[p1] ?? 0), gamesAway: Math.min(40, model.games[p2] ?? 0),
  };
}

// ---------- marches (identifiants "TN_...") ----------
export function tennisMarketDefs(P1, P2, bo = 3) {
  const d = [];
  const add = (id, fam, group, label, f, odd) => d.push({ id, fam, group, label, f, odd });
  const need = bo === 5 ? 3 : 2;
  add('TN_W1', 'win', 'Vainqueur du match', `${P1} vainqueur`, s => s.h > s.a, 'mlh');
  add('TN_W2', 'win', 'Vainqueur du match', `${P2} vainqueur`, s => s.a > s.h, 'mla');
  for (let l = 0; l < need; l++) {
    add(`TN_S${need}-${l}`, 'exact', 'Score exact en sets', `${P1} gagne ${need}-${l}`, s => s.h === need && s.a === l);
    add(`TN_S${l}-${need}`, 'exact', 'Score exact en sets', `${P2} gagne ${need}-${l}`, s => s.a === need && s.h === l);
  }
  const tl = bo === 5 ? [3.5, 4.5] : [2.5];
  for (const l of tl) {
    add(`TN_TO${l}`, 'tot', 'Nombre de sets', `+ de ${String(l).replace('.', ',')} sets`, s => s.h + s.a > l);
    add(`TN_TU${l}`, 'tot', 'Nombre de sets', `- de ${String(l).replace('.', ',')} sets`, s => s.h + s.a < l);
  }
  add('TN_H1-1.5', 'hcp', 'Handicap sets', `${P1} -1,5 set`, s => s.h - s.a >= 2);
  add('TN_H2+1.5', 'hcp', 'Handicap sets', `${P2} +1,5 set`, s => s.h - s.a <= 1);
  add('TN_H2-1.5', 'hcp', 'Handicap sets', `${P2} -1,5 set`, s => s.a - s.h >= 2);
  add('TN_H1+1.5', 'hcp', 'Handicap sets', `${P1} +1,5 set`, s => s.a - s.h <= 1);
  add('TN_1S1', 'one', 'Gagne au moins un set', `${P1} gagne au moins un set`, s => s.h >= 1);
  add('TN_1S2', 'one', 'Gagne au moins un set', `${P2} gagne au moins un set`, s => s.a >= 1);
  add('TN_FS1', 'first', '1er set', `1er set : ${P1}`, s => s.first === 1);
  add('TN_FS2', 'first', '1er set', `1er set : ${P2}`, s => s.first === 2);
  return d;
}

/** Moteur : toutes les suites de sets possibles (compatible MyCombi). */
export function buildTennisEngine(pred) {
  const need = pred.bestOf === 5 ? 3 : 2, p = pred.pSet;
  const cells = [];
  const walk = (h, a, first, prob) => {
    if (h === need || a === need) { cells.push({ h, a, first, p: prob }); return; }
    walk(h + 1, a, first || 1, prob * p);
    walk(h, a + 1, first || 2, prob * (1 - p));
  };
  walk(0, 0, 0, 1);
  const defs = tennisMarketDefs(pred.home, pred.away, pred.bestOf);
  return { cells, cm: null, corners: null, defs, byId: Object.fromEntries(defs.map(d => [d.id, d])) };
}

export function computeTennisMarkets(pred, odds = {}) {
  const eng = buildTennisEngine(pred);
  return eng.defs.map(d => {
    let p = 0;
    for (const c of eng.cells) if (d.f(c)) p += c.p;
    const o = d.odd ? odds[d.odd] : null;
    return { id: d.id, group: d.group, label: d.label, p, odds: o > 1 ? o : null };
  });
}

/** Reglement : abandon ou forfait = rembourse. */
export function settleTennis(id, r) {
  if (!r.status) return null;
  if (r.status !== 'F') return 'void';
  const first = r.sets?.[0] ? (r.sets[0][0] > r.sets[0][1] ? 1 : 2) : null;
  const s = { h: r.hg, a: r.ag, first };
  const d = tennisMarketDefs('', '', r.bestOf || 3).find(x => x.id === id) || tennisMarketDefs('', '', 5).find(x => x.id === id);
  if (!d) return null;
  return d.f(s) ? 'won' : 'lost';
}
export const tennisLabel = (id, P1, P2) => (tennisMarketDefs(P1, P2, 3).find(d => d.id === id) || tennisMarketDefs(P1, P2, 5).find(d => d.id === id))?.label ?? id;
export const tennisMarketName = (id) => (tennisMarketDefs('', '', 3).find(d => d.id === id) || tennisMarketDefs('', '', 5).find(d => d.id === id))?.group ?? '';

export function tennisMainTip(pred) {
  const { h, a } = pred.ml;
  const fav = h >= a ? pred.home : pred.away, p = Math.max(h, a);
  return { code: 'V', text: `Victoire ${fav}`, p };
}

/** Classement Elo (joueurs actifs ces 6 derniers mois, 8 matchs minimum). */
export function tennisRanking(model, results) {
  const since = Date.now() - 182 * DAY;
  const form = {};
  results.slice(-4000).forEach(m => {
    if (!m.winner) return;
    (form[m.home] ??= []).push(m.winner === 1 ? 'V' : 'D');
    (form[m.away] ??= []).push(m.winner === 2 ? 'V' : 'D');
  });
  return model.teams.filter(t => (model.games[t] ?? 0) >= 8 && (model.last[t] ?? 0) >= since)
    .map(t => ({ team: t, p: model.games[t], elo: model.elo[t], form: (form[t] || []).slice(-5) }))
    .sort((a, b) => b.elo - a.elo).slice(0, 100);
}

/** Test : prediction Elo avant chaque match (aucun biais du futur). */
export function backtestTennis(results, maxMatches = 1500) {
  const elo = {}, games = {};
  const st = { n: 0, correct: 0, brier: 0, logloss: 0, calib: Array.from({ length: 10 }, () => ({ n: 0, p: 0, hit: 0 })) };
  const start = results.length - maxMatches;
  results.forEach((m, i) => {
    if (!m.winner || m.status === 'W') return;
    const a = m.home, b = m.away, ra = elo[a] ?? 1500, rb = elo[b] ?? 1500;
    const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
    if (i >= start && (games[a] ?? 0) >= 10 && (games[b] ?? 0) >= 10 && m.status === 'F') {
      const w1 = m.winner === 1;
      st.n++; if ((ea >= 0.5) === w1) st.correct++;
      st.brier += (ea - (w1 ? 1 : 0)) ** 2; st.logloss -= Math.log(Math.max(1e-6, w1 ? ea : 1 - ea));
      for (const [pp, hit] of [[ea, w1], [1 - ea, !w1]]) { const c = st.calib[Math.min(9, Math.floor(pp * 10))]; c.n++; c.p += pp; if (hit) c.hit++; }
    }
    const ka = 250 / Math.pow((games[a] ?? 0) + 5, 0.4), kb = 250 / Math.pow((games[b] ?? 0) + 5, 0.4), sa = m.winner === 1 ? 1 : 0, w = m.status === 'R' ? 0.5 : 1;
    elo[a] = ra + w * ka * (sa - ea); elo[b] = rb + w * kb * ((1 - sa) - (1 - ea));
    games[a] = (games[a] ?? 0) + 1; games[b] = (games[b] ?? 0) + 1;
  });
  if (!st.n) return null;
  return { ...st, accuracy: st.correct / st.n, brier: st.brier / st.n, logloss: st.logloss / st.n };
}
