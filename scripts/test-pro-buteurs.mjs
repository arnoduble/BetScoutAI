// Test 3 : modele « buteur » (le joueur marque au moins un but, hors contre son camp).
// Chance = 1 - exp(-buts attendus de l'equipe x part du joueur x minutes attendues / 90).
// Composition officielle connue (titulaires). Reglage sur 2022-23 a 2024-25, verification sur 2025-26.
import { matchedRows, teamHistory } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');

const rows = await matchedRows(process.argv[2] || 'hist');
const POS_PRIOR = { F: 0.2, M: 0.07, D: 0.025, G: 0 };

// part des buts de l'equipe (lissee vers la moyenne du poste) et minutes attendues comme titulaire
function playerModel(fx, teamId, before, k) {
  const hist = teamHistory(fx, teamId, before, 38);
  const g = {}, minStart = {}, nStart = {}, pos = {};
  let G = 0;
  for (const f of hist) for (const p of f.players[teamId] || []) {
    g[p.id] = (g[p.id] || 0) + p.g; G += p.g;
    if (p.pos) pos[p.id] = p.pos;
    if (!p.sub && p.min > 0) { minStart[p.id] = (minStart[p.id] || 0) + p.min; nStart[p.id] = (nStart[p.id] || 0) + 1; }
  }
  return (pid, posNow) => {
    const pr = POS_PRIOR[posNow || pos[pid]] ?? 0.05;
    const share = ((g[pid] || 0) + k * pr) / (G + k);
    const mins = nStart[pid] ? minStart[pid] / nStart[pid] : 75;
    return { share, mins };
  };
}
const samples = [];
for (const r of rows) {
  const pred = predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: 0.3, odds: r.m.odds });
  const scorers = new Set(r.f.events.filter(e => e.t === 'G' && !/own/i.test(e.d || '')).map(e => e.p));
  for (const [teamId, lam] of [[r.f.home.id, pred.lh], [r.f.away.id, pred.la]]) {
    const xi = r.f.xi[teamId] || [];
    if (xi.length < 11) continue;
    const pm = { k5: playerModel(r.fx, teamId, r.f.ts, 5), k10: playerModel(r.fx, teamId, r.f.ts, 10) };
    const posOf = Object.fromEntries((r.f.players[teamId] || []).map(p => [p.id, p.pos]));
    for (const pid of xi) samples.push({ test: r.test, lam, y: scorers.has(pid) ? 1 : 0, pos: posOf[pid], m5: pm.k5(pid, posOf[pid]), m10: pm.k10(pid, posOf[pid]) });
  }
}
console.log(`${samples.length} titulaires analyses (${samples.filter(s => s.test).length} en 2025-26), ${(100 * samples.reduce((a, s) => a + s.y, 0) / samples.length).toFixed(1)} % ont marque`);
const prob = (s, v, c) => 1 - Math.exp(-c * s.lam * s[v].share * Math.min(1, s[v].mins / 90));
const ll = (list, f) => -list.reduce((a, s) => { const p = Math.min(0.999, Math.max(0.001, f(s))); return a + (s.y ? Math.log(p) : Math.log(1 - p)); }, 0) / list.length;
// reference naive : taux moyen par poste (appris sur l'entrainement)
const train = samples.filter(s => !s.test), test = samples.filter(s => s.test);
const posRate = {}; for (const s of train) { const p = posRate[s.pos || '?'] ||= [0, 0]; p[0] += s.y; p[1]++; }
const naive = (s) => { const p = posRate[s.pos || '?']; return p ? p[0] / p[1] : 0.1; };
let best = null;
for (const v of ['m5', 'm10']) for (const c of [0.8, 0.9, 1, 1.1, 1.2]) { const L = ll(train, s => prob(s, v, c)); if (!best || L < best.L) best = { v, c, L }; }
console.log(`Reglage : lissage ${best.v === 'm5' ? 5 : 10} buts, facteur ${best.c}`);
console.log(`Log-loss 2025-26 (plus bas = mieux) : modele ${ll(test, s => prob(s, best.v, best.c)).toFixed(4)} | reference « poste du joueur » ${ll(test, naive).toFixed(4)}`);
console.log('\nCalibration 2025-26 : chance annoncee -> a vraiment marque');
const B = [[0, 0.1], [0.1, 0.2], [0.2, 0.3], [0.3, 0.4], [0.4, 0.5], [0.5, 1]];
for (const [a, b] of B) {
  const l = test.filter(s => { const p = prob(s, best.v, best.c); return p >= a && p < b; });
  if (l.length < 20) continue;
  const pm = l.reduce((x, s) => x + prob(s, best.v, best.c), 0) / l.length;
  console.log(`  ${(a * 100).toFixed(0)}-${(b * 100).toFixed(0)} % : ${l.length} joueurs, annonce ${(pm * 100).toFixed(1)} %, reel ${(100 * l.reduce((x, s) => x + s.y, 0) / l.length).toFixed(1)} %`);
}
