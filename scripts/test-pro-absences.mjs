// Test 1 : absences ponderees par l'importance du joueur (minutes, buts + passes, note) contre le simple comptage.
// Reglage sur 2022-23 a 2024-25, verification sur 2025-26 (jamais vue).
import { matchedRows, teamHistory, brier, DAY } from './pro-lib.mjs';
const { predict, lineupAdjust } = await import('../www/js/model.js');

const rows = await matchedRows(process.argv[2] || 'hist');
console.log(`${rows.length} matchs testables (${rows.filter(r => r.test).length} en 2025-26)`);

// importance de chaque joueur pour son equipe sur les 10 derniers matchs avant la date
function importance(fx, teamId, before) {
  const hist = teamHistory(fx, teamId, before, 10);
  const mins = {}, ga = {}, rat = {};
  let teamGA = 0;
  for (const f of hist) for (const p of f.players[teamId] || []) {
    mins[p.id] = (mins[p.id] || 0) + p.min;
    ga[p.id] = (ga[p.id] || 0) + p.g + p.a; teamGA += p.g + p.a;
    if (p.rat) (rat[p.id] ||= []).push(p.rat);
  }
  const games = Math.max(1, hist.length);
  return (pid) => ({
    min: Math.min(1, (mins[pid] || 0) / (90 * games)), // part des minutes jouees
    ga: teamGA ? (ga[pid] || 0) / teamGA : 0, // part des buts + passes
    rat: rat[pid] ? rat[pid].reduce((s, x) => s + x, 0) / rat[pid].length : 0,
  });
}
// absents du match (API « Missing Fixture ») ; nouveaux = pas absents au match precedent de l'equipe
for (const r of rows) {
  const byFix = {};
  for (const x of r.inj) if (!x.q) (byFix[`${x.f}|${x.team}`] ||= new Set()).add(x.p);
  const side = (teamId) => {
    const now = byFix[`${r.f.id}|${teamId}`] || new Set();
    const prev = teamHistory(r.fx, teamId, r.f.ts, 1)[0];
    const before = prev ? byFix[`${prev.id}|${teamId}`] || new Set() : new Set();
    const imp = importance(r.fx, teamId, r.f.ts);
    const fresh = [...now].filter(p => !before.has(p));
    const sum = (list, k) => list.reduce((s, p) => s + imp(p)[k], 0);
    return { n: fresh.length, min: sum(fresh, 'min'), ga: sum(fresh, 'ga'), key: fresh.filter(p => imp(p).min >= 0.6).length };
  };
  r.ah = side(r.f.home.id); r.aa = side(r.f.away.id);
}
const evalSet = (sel, feat, c, mw) => {
  let b = 0, n = 0;
  for (const r of rows) {
    if (!sel(r)) continue;
    let model = r.model;
    if (c > 0) model = lineupAdjust(model, r.m.home, r.m.away, Math.min(0.6, c * r.ah[feat]), Math.min(0.6, c * r.aa[feat]), 1);
    b += brier(predict(model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: mw, odds: r.m.odds }).final, r.m); n++;
  }
  return b / n;
};
const GRIDS = { n: [0, 0.02, 0.03, 0.05, 0.08], min: [0, 0.03, 0.05, 0.08, 0.12, 0.18], ga: [0, 0.1, 0.2, 0.35, 0.5, 0.8], key: [0, 0.03, 0.05, 0.08, 0.12] };
const LABEL = { n: 'nouveaux absents (comptage, version actuelle)', min: 'pondérés par les minutes jouées', ga: 'pondérés par buts + passes', key: 'titulaires réguliers seulement (60 %+ des minutes)' };
for (const mw of [0.3, 0.7]) {
  console.log(`\nPoids des cotes ${mw * 100} % — Brier 1X2 (plus bas = mieux)`);
  const base = evalSet(r => r.test, 'n', 0, mw);
  console.log(`  sans absences : 2025-26 ${base.toFixed(4)}`);
  for (const feat of Object.keys(GRIDS)) {
    const train = GRIDS[feat].map(c => ({ c, b: evalSet(r => !r.test, feat, c, mw) }));
    const best = train.reduce((a, b) => (b.b < a.b ? b : a));
    const t = evalSet(r => r.test, feat, best.c, mw);
    console.log(`  ${LABEL[feat]} : reglage ${best.c} | 2025-26 : ${t.toFixed(4)} (${(t - base >= 0 ? '+' : '') + (t - base).toFixed(4)})`);
  }
}
