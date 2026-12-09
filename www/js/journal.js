// Journal des pronostics : les probabilites 1N2 de l'IA sont enregistrees avant chaque match par la tache
// automatique du site, puis comparees au resultat officiel. Sert a verifier les regles affichees dans l'appli
// (badge 🟰 « nul probable » a 28 %, pronostic 1N2, double chance quand rien ne depasse 50 %).
import { DRAW_ALERT } from './picks.js';
import { healthReport } from './health.js';

export const JOURNAL_AHEAD = 36 * 3600000;   // matchs des 36 prochaines heures
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Pronostic de l'appli : le resultat le plus probable, ou la double chance quand aucun ne depasse 50 %. */
export function aiPick(p1, pX, p2) {
  const m = Math.max(p1, pX, p2);
  if (m > 0.5) return m === p1 ? '1' : m === p2 ? '2' : 'X';
  return p1 >= p2 ? '1X' : 'X2';
}

/** Instantane des matchs a venir (football) : une ligne par match, jamais remplacee ensuite. */
export function journalSnapshot(entries, now = Date.now(), evFn = null, mcFn = null) {
  return entries.filter(e => !e.pred?.sport && e.pred?.final && e.fixture.date > now + 10 * 60000 && e.fixture.date <= now + JOURNAL_AHEAD).map(e => {
    const { h, d, a } = e.pred.final;
    const ev = evFn ? evFn(e) : null;
    const mc = mcFn ? mcFn(e) : null;
    const md = e.pred.model, mk = e.pred.market;
    const ia = md && mk?.h > 0 ? { m: [r3(md.h), r3(md.d), r3(md.a)], b: [r3(mk.h), r3(mk.d), r3(mk.a)] } : {};
    return { k: e.key, lg: e.league, h: e.fixture.home, a: e.fixture.away, t: e.fixture.date, p: [r3(h), r3(d), r3(a)], at: now, ...ia, ...(e.pred.retour ? { rl: e.pred.retour.lead } : {}), ...(ev ? { ev: { id: ev.id, f: ev.fam, l: ev.label, p: r3(ev.p), o: Math.round(ev.odds * 100) / 100 } } : {}), ...(mc ? { mc } : {}) };
  });
}

export function addSnapshot(journal, snap) {
  const seen = new Set(journal.map(j => j.k));
  let n = 0;
  for (const s of snap) if (!seen.has(s.k)) { journal.push(s); seen.add(s.k); n++; }
  return n;
}

const outcome = (j) => (j.s[0] > j.s[1] ? '1' : j.s[0] < j.s[1] ? '2' : 'X');
const hit = (pick, o) => pick.length === 1 ? pick === o : pick.includes(o);

/** Bilan de l'evenement le plus probable : reussite reelle contre probabilite moyenne annoncee, par famille. */
function evAgg(list) {
  const one = (l) => ({ n: l.length, ok: l.filter(j => j.ev.ok).length, pAvg: l.length ? l.reduce((s, j) => s + j.ev.p, 0) / l.length : 0, oAvg: l.length ? l.reduce((s, j) => s + j.ev.o, 0) / l.length : 0 });
  const fams = {};
  for (const f of ['tot', 'btts', 'ct', 'kt', 'sh']) { const l = list.filter(j => j.ev.f === f); if (l.length) fams[f] = one(l); }
  return { ...one(list), fams };
}

/** Matchs ou l'IA seule et le bookmaker s'ecartent d'au moins 10 points : qui avait raison (score de Brier sur 1N2) ? */
function disAgg(list) {
  const brier = (q, o) => ['1', 'X', '2'].reduce((s, k, i) => s + (q[i] - (o === k ? 1 : 0)) ** 2, 0);
  const l = list.filter(j => j.m && j.b && Math.max(...j.m.map((x, i) => Math.abs(x - j.b[i]))) >= 0.10);
  if (!l.length) return { n: 0 };
  let ia = 0, bk = 0, better = 0;
  for (const j of l) { const o = outcome(j), a = brier(j.m, o), b = brier(j.b, o); ia += a; bk += b; if (a < b) better++; }
  // jouer le resultat que l'IA voit plus probable que le bookmaker (cote ~ 1 / (proba bookmaker x 1,05), mise 1)
  let bets = 0, won = 0, profit = 0;
  for (const j of l) { const i = disSide(j); if (i < 0) continue; bets++; const odds = 1 / (j.b[i] * 1.05); if (outcome(j) === ['1', 'X', '2'][i]) { won++; profit += odds - 1; } else profit -= 1; }
  return { n: l.length, iaBetter: better, iaBrier: ia / l.length, bkBrier: bk / l.length, bets, won, profit: Math.round(profit * 100) / 100 };
}
/** Resultat (0 = 1, 1 = nul, 2 = 2) que l'IA voit le plus au-dessus du bookmaker, ou -1. */
export function disSide(j) {
  let best = -1, g = 0.10 - 1e-9;
  j.m.forEach((x, i) => { if (x - j.b[i] >= g) { g = x - j.b[i]; best = i; } });
  return best;
}
/** Derniers desaccords termines, pour la rubrique (le plus recent d'abord). */
export function disRecent(list, n = 40) {
  return list.filter(j => Array.isArray(j.s) && j.m && j.b && disSide(j) >= 0).sort((a, b) => b.t - a.t).slice(0, n)
    .map(j => ({ lg: j.lg, h: j.h, a: j.a, t: j.t, m: j.m, b: j.b, s: j.s, side: disSide(j), ok: outcome(j) === ['1', 'X', '2'][disSide(j)] }));
}

/** Bilan des MyCombi IA (Sur, Equilibre, Audacieux) : combine entier et selections une par une. */
export const MC_PROFILES = ['sur', 'equilibre', 'audacieux'];
export function mcResult(legRes) { return legRes.includes(false) ? false : legRes.includes(null) ? null : true; }
function mcAgg(list) {
  const out = {};
  for (const k of MC_PROFILES) {
    const l = list.map(j => j.mc?.[k]).filter(c => c && typeof c.ok === 'boolean');
    if (!l.length) continue;
    const legs = l.flatMap(c => c.r || []).filter(v => typeof v === 'boolean');
    out[k] = { n: l.length, ok: l.filter(c => c.ok).length, pAvg: l.reduce((s, c) => s + c.p, 0) / l.length, legs: legs.length, legsOk: legs.filter(Boolean).length };
  }
  return out;
}

/** Bilan : cumul et par semaine (lundi). */
export function journalStats(journal) {
  const done = journal.filter(j => Array.isArray(j.s));
  const agg = (list) => {
    const n = list.length, dr = list.filter(j => outcome(j) === 'X').length;
    const fl = list.filter(j => j.p[1] >= DRAW_ALERT), low = list.filter(j => j.p[1] < 0.22);
    const picks = list.map(j => ({ pk: aiPick(...j.p), o: outcome(j) }));
    const sg = picks.filter(x => x.pk.length === 1), dc = picks.filter(x => x.pk.length === 2);
    return { n, draws: dr, flagged: fl.length, flaggedDraws: fl.filter(j => outcome(j) === 'X').length, low: low.length, lowDraws: low.filter(j => outcome(j) === 'X').length,
      single: sg.length, singleOk: sg.filter(x => hit(x.pk, x.o)).length, dc: dc.length, dcOk: dc.filter(x => hit(x.pk, x.o)).length,
      ev: evAgg(list.filter(j => j.ev && typeof j.ev.ok === 'boolean')), mc: mcAgg(list), dis: disAgg(list) };
  };
  const monday = (t) => { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const byWeek = {};
  done.forEach(j => (byWeek[monday(j.t)] ||= []).push(j));
  return { updated: new Date().toISOString(), since: done.length ? new Date(Math.min(...done.map(j => j.t))).toISOString().slice(0, 10) : null,
    total: agg(done), disRecent: disRecent(done), health: healthReport(done), weeks: Object.keys(byWeek).sort().reverse().slice(0, 26).map(w => ({ week: w, ...agg(byWeek[w]) })) };
}
