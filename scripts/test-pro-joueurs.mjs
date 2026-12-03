// Tests 4 et 5 : passeur decisif (au moins une passe decisive) et carton jaune d'un joueur titulaire.
// Meme methode que le test buteur : reglage sur 2022-23 a 2024-25, verification sur 2025-26 jamais vue,
// comparaison avec la simple moyenne par poste. Composition officielle connue (titulaires).
import { matchedRows, teamHistory } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');

const rows = await matchedRows(process.argv[2] || 'hist');
const PRIOR = { a: { F: 0.12, M: 0.1, D: 0.04, G: 0 }, yc: { F: 0.12, M: 0.2, D: 0.2, G: 0.04 } };

function playerStats(fx, teamId, before) {
  const hist = teamHistory(fx, teamId, before, 38);
  const s = {};
  let A = 0;
  for (const f of hist) for (const p of f.players[teamId] || []) {
    const x = s[p.id] ||= { a: 0, yc: 0, min: 0, ms: 0, ns: 0, pos: p.pos };
    x.a += p.a; x.yc += p.yc; x.min += p.min; A += p.a;
    if (!p.sub && p.min > 0) { x.ms += p.min; x.ns++; }
  }
  return { s, A };
}
const samples = [];
for (const r of rows) {
  const pred = predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: 0.3, odds: r.m.odds });
  const assisters = new Set(r.f.events.filter(e => e.t === 'G' && e.a).map(e => e.a));
  const booked = new Set(r.f.events.filter(e => e.t === 'C' && /yellow/i.test(e.d || '')).map(e => e.p));
  for (const [teamId, lam, side] of [[r.f.home.id, pred.lh, 'h'], [r.f.away.id, pred.la, 'a']]) {
    const xi = r.f.xi[teamId] || [];
    if (xi.length < 11) continue;
    const { s, A } = playerStats(r.fx, teamId, r.f.ts);
    const posOf = Object.fromEntries((r.f.players[teamId] || []).map(p => [p.id, p.pos]));
    // equipe outsider : plus de fautes ; intensite = ecart de force
    const fav = side === 'h' ? pred.final.h - pred.final.a : pred.final.a - pred.final.h;
    for (const pid of xi) {
      const x = s[pid] || { a: 0, yc: 0, min: 0, ms: 0, ns: 0 };
      samples.push({ test: r.test, lam, fav, pos: posOf[pid] || x.pos || 'M', ya: assisters.has(pid) ? 1 : 0, yy: booked.has(pid) ? 1 : 0,
        a: x.a, A, yc: x.yc, min: x.min, mins: x.ns ? x.ms / x.ns : 75 });
    }
  }
}
const train = samples.filter(s => !s.test), test = samples.filter(s => s.test);
const ll = (list, f, y) => -list.reduce((a, s) => { const p = Math.min(0.999, Math.max(0.001, f(s))); return a + (s[y] ? Math.log(p) : Math.log(1 - p)); }, 0) / list.length;
const posRate = (y) => { const r = {}; for (const s of train) { const p = r[s.pos] ||= [0, 0]; p[0] += s[y]; p[1]++; } return (s) => { const p = r[s.pos]; return p ? p[0] / p[1] : 0.1; }; };
const calib = (list, P, y) => {
  const B = [[0, 0.05], [0.05, 0.1], [0.1, 0.15], [0.15, 0.2], [0.2, 0.3], [0.3, 1]];
  for (const [a, b] of B) {
    const l = list.filter(s => { const p = P(s); return p >= a && p < b; });
    if (l.length < 30) continue;
    console.log(`  ${(a * 100).toFixed(0)}-${(b * 100).toFixed(0)} % : ${l.length} joueurs, annonce ${(100 * l.reduce((x, s) => x + P(s), 0) / l.length).toFixed(1)} %, reel ${(100 * l.reduce((x, s) => x + s[y], 0) / l.length).toFixed(1)} %`);
  }
};

// --- passeur : base du poste + part des passes de l'equipe x buts attendus x minutes
{
  const f = (s, k, c, b) => 1 - Math.exp(-((b[s.pos] ?? b.M) + c * s.lam * ((s.a + k * (PRIOR.a[s.pos] ?? 0.08)) / (s.A + k)) * Math.min(1, s.mins / 90)));
  let best = null;
  for (const k of [5, 10, 20]) for (const c of [0.6, 0.8, 1, 1.2]) for (const bF of [0, 0.02, 0.04]) for (const bM of [0, 0.02, 0.04]) for (const bD of [0, 0.01, 0.02]) {
    const b = { F: bF, M: bM, D: bD, G: 0 }; const L = ll(train, s => f(s, k, c, b), 'ya'); if (!best || L < best.L) best = { k, c, b, L };
  }
  const P = (s) => f(s, best.k, best.c, best.b);
  console.log(`\nPASSEUR DECISIF — ${(100 * samples.reduce((a, s) => a + s.ya, 0) / samples.length).toFixed(1)} % des titulaires font une passe decisive`);
  console.log(`Reglage : ${JSON.stringify({ k: best.k, c: best.c, base: best.b })}`);
  console.log(`Log-loss 2025-26 : modele ${ll(test, P, 'ya').toFixed(4)} | reference « poste » ${ll(test, posRate('ya'), 'ya').toFixed(4)}`);
  calib(test, P, 'ya');
}
// --- carton jaune : cartons par 90 min du joueur (lisses vers son poste) x minutes x effet outsider
{
  const f = (s, k, c, u) => { const per90 = (s.yc + k * (PRIOR.yc[s.pos] ?? 0.15)) / (s.min / 90 + k); return 1 - Math.exp(-(c * per90 * Math.min(1, s.mins / 90) * Math.exp(-u * s.fav))); };
  let best = null;
  for (const k of [3, 6, 10, 20]) for (const c of [0.8, 0.9, 1, 1.1, 1.2]) for (const u of [0, 0.3, 0.6]) {
    const L = ll(train, s => f(s, k, c, u), 'yy'); if (!best || L < best.L) best = { k, c, u, L };
  }
  const P = (s) => f(s, best.k, best.c, best.u);
  console.log(`\nCARTON JAUNE — ${(100 * samples.reduce((a, s) => a + s.yy, 0) / samples.length).toFixed(1)} % des titulaires prennent un jaune`);
  console.log(`Reglage : ${JSON.stringify({ k: best.k, c: best.c, outsider: best.u })}`);
  console.log(`Log-loss 2025-26 : modele ${ll(test, P, 'yy').toFixed(4)} | reference « poste » ${ll(test, posRate('yy'), 'yy').toFixed(4)}`);
  calib(test, P, 'yy');
}
