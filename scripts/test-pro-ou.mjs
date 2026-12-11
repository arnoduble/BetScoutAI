// Test des paris « plus / moins de buts » tels que l'appli les calcule (modele + 90 % marche, cote +2,5 comprise).
// 5 grands championnats 2022-2026 (historique API associe aux cotes football-data). Pour chaque ligne : annonce vs reel.
// Puis la regle « deux variables » : pour chaque match, garder le PLUS probable entre « plus de X » et « moins de Y ».
import { matchedRows } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');
const rows = await matchedRows(process.argv[2] || 'hist');
const L = { 'O0.5': [], 'O1.5': [], 'O2.5': [], 'O3.5': [], 'U1.5': [], 'U2.5': [], 'U3.5': [], 'U4.5': [] }, best = [], bestCal = [];
for (const r of rows) {
  const pr = predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: 0.9, odds: r.m.odds });
  const M = pr.matrix, tot = r.m.hg + r.m.ag;
  const pUnder = (k) => { let s = 0; for (let i = 0; i < M.length; i++) for (let j = 0; j < M[i].length; j++) if (i + j <= k) s += M[i][j]; return s; };
  const ps = { 'O0.5': 1 - pUnder(0), 'O1.5': 1 - pUnder(1), 'O2.5': 1 - pUnder(2), 'O3.5': 1 - pUnder(3), 'U1.5': pUnder(1), 'U2.5': pUnder(2), 'U3.5': pUnder(3), 'U4.5': pUnder(4) };
  const ok = (id) => id[0] === 'O' ? tot > parseFloat(id.slice(1)) : tot < parseFloat(id.slice(1));
  for (const id of Object.keys(L)) L[id].push({ p: ps[id], ok: ok(id), mkt: r.m.odds.o25 > 1 });
  // deux variables : la ligne « utile » la plus probable entre O1.5/O2.5 et U2.5/U3.5 (cote >= ~1,15 -> p <= 0,82)
  const opts = ['O1.5', 'O2.5', 'U2.5', 'U3.5'].map(id => ({ id, p: ps[id] })).filter(x => x.p <= 0.82).sort((a, b) => b.p - a.p);
  if (opts[0]) best.push({ id: opts[0].id, p: opts[0].p, ok: ok(opts[0].id) });
}
const pc = (x) => (100 * x).toFixed(1) + ' %';
const sum = (name, l) => { if (!l.length) return console.log(`${name} : aucun`); const ann = l.reduce((s, x) => s + x.p, 0) / l.length, obs = l.filter(x => x.ok).length / l.length, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / l.length;
  console.log(`${name.padEnd(40)} n=${String(l.length).padStart(6)} | annoncé ${pc(ann)} | réel ${pc(obs)} | écart ${((obs - ann) * 100).toFixed(1)} pts (±${(2 * se * 100).toFixed(1)})`); };
console.log(`Matchs : ${rows.length}`);
for (const [id, l] of Object.entries(L)) { console.log(`\n=== ${id} ===`); sum('toutes', l); for (const [a, b] of [[0.55, 0.65], [0.65, 0.72], [0.72, 0.78], [0.78, 0.85], [0.85, 1]]) sum(`  annoncé ${a * 100}-${b * 100} %`, l.filter(x => x.p >= a && x.p < b)); }
console.log('\n=== Deux variables : la ligne la plus probable entre +1,5 / +2,5 / -2,5 / -3,5 ===');
sum('toutes', best);
for (const id of ['O1.5', 'O2.5', 'U2.5', 'U3.5']) sum(`  choisie : ${id}`, best.filter(x => x.id === id));
for (const [a, b] of [[0.6, 0.7], [0.7, 0.75], [0.75, 0.82]]) sum(`  annoncé ${a * 100}-${b * 100} %`, best.filter(x => x.p >= a && x.p < b));
