// Test : modèle du nombre de tirs (total et tirs cadrés) d'un match.
// Pour chaque équipe : tirs obtenus et concédés (pondérés dans le temps, ramenés vers la moyenne),
// tirs attendus = moyenne du championnat × attaque × défense adverse, loi binomiale négative.
// Réglé sur 2022-2025, vérifié sur 2025-26 (jamais vue). Comparé à une prévision naïve (moyenne du championnat).
// Usage : node scripts/test-pro-tirs.mjs hist
import { apiLeague, LEAGUES, TEST_FROM, DAY } from './pro-lib.mjs';
const dir = process.argv[2] || 'hist';

const HALF = 120 * DAY, PRIOR = 6;                       // demi-vie et nombre de matchs « fictifs » à la moyenne
const LINES = { sh: [20.5, 22.5, 24.5, 26.5], sot: [6.5, 7.5, 8.5, 9.5] };
const lgamma = (x) => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
const nbPmf = (k, mu, r) => (r > 1e6 ? Math.exp(-mu + k * Math.log(mu) - lgamma(k + 1)) : Math.exp(lgamma(k + r) - lgamma(r) - lgamma(k + 1) + r * Math.log(r / (r + mu)) + k * Math.log(mu / (r + mu))));
const pmf = (mu, r, N = 70) => Array.from({ length: N }, (_, k) => nbPmf(k, mu, r));
const conv = (a, b) => { const o = new Array(a.length + b.length).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };
const pOver = (dist, l) => dist.reduce((s, p, k) => (k > l ? s + p : s), 0);

const out = {};
for (const [lid, code] of Object.entries(LEAGUES)) {
  const fx = apiLeague(dir, +lid).fx.filter(f => f.stat?.[f.home.id]?.sh != null && f.stat?.[f.away.id]?.sh != null);
  const hist = [];       // matchs passés : { ts, h, a, hs, as, hsot, asot }
  for (const kind of ['sh', 'sot']) out[kind] ||= { rows: [] };
  for (const f of fx) {
    const S = (id, k) => f.stat[id][k];
    const m = { ts: f.ts, h: f.home.id, a: f.away.id, hs: S(f.home.id, 'sh'), as: S(f.away.id, 'sh'), hsot: S(f.home.id, 'sot'), asot: S(f.away.id, 'sot') };
    if (f.ts >= TEST_FROM && hist.length > 200) {
      const past = hist.filter(x => x.ts > f.ts - 400 * DAY);
      for (const kind of ['sh', 'sot']) {
        const H = kind === 'sh' ? ['hs', 'as'] : ['hsot', 'asot'];
        let wS = 0, hA = 0, aA = 0;
        const t = {};
        const T = (id) => (t[id] ||= { f: 0, c: 0, w: 0 });
        for (const x of past) {
          const w = Math.pow(0.5, (f.ts - x.ts) / HALF);
          wS += w; hA += w * x[H[0]]; aA += w * x[H[1]];
          const th = T(x.h), ta = T(x.a);
          th.f += w * x[H[0]] / 1; th.c += w * x[H[1]]; th.w += w;
          ta.f += w * x[H[1]]; ta.c += w * x[H[0]]; ta.w += w;
        }
        const LH = hA / wS, LA = aA / wS, L = (LH + LA) / 2;
        const r = (id, k) => { const x = t[id] || { f: 0, c: 0, w: 0 }; return (x[k] + PRIOR * L) / (x.w + PRIOR) / L; };
        const muH = LH * r(m.h, 'f') * r(m.a, 'c'), muA = LA * r(m.a, 'f') * r(m.h, 'c');
        // dispersion (binomiale négative) estimée sur le passé : var = mu + mu²/r
        const vals = past.flatMap(x => [x[H[0]], x[H[1]]]), mean = vals.reduce((s, v) => s + v, 0) / vals.length;
        const v = vals.reduce((s, x) => s + (x - mean) ** 2, 0) / vals.length;
        const rr = v > mean ? mean * mean / (v - mean) : 1e9;
        const dist = conv(pmf(muH, rr), pmf(muA, rr)), distP = conv(pmf(muH, 1e9), pmf(muA, 1e9));
        const naive = conv(pmf(LH, rr), pmf(LA, rr));
        const tot = m[H[0]] + m[H[1]];
        out[kind].rows.push({ code, tot, mu: muH + muA, lines: LINES[kind].map(l => ({ l, p: pOver(dist, l), pp: pOver(distP, l), pn: pOver(naive, l), o: tot > l })) });
      }
    }
    hist.push(m);
  }
}

for (const [kind, { rows }] of Object.entries(out)) {
  const name = kind === 'sh' ? 'TIRS (total du match)' : 'TIRS CADRÉS (total du match)';
  console.log(`\n=== ${name} : ${rows.length} matchs de test (2025-26) ===`);
  const mae = rows.reduce((s, r) => s + Math.abs(r.tot - r.mu), 0) / rows.length, avg = rows.reduce((s, r) => s + r.tot, 0) / rows.length;
  console.log(`moyenne réelle ${avg.toFixed(1)} | erreur moyenne du modèle ${mae.toFixed(2)} | erreur d'une prévision fixe ${(rows.reduce((s, r) => s + Math.abs(r.tot - avg), 0) / rows.length).toFixed(2)}`);
  for (let i = 0; i < LINES[kind].length; i++) {
    const L = rows.map(r => r.lines[i]), br = (k) => L.reduce((s, x) => s + (x[k] - x.o) ** 2, 0) / L.length;
    console.log(`+ de ${L[0].l} : réel ${(L.filter(x => x.o).length / L.length * 100).toFixed(1)} % | Brier modèle ${br('p').toFixed(4)} (Poisson ${br('pp').toFixed(4)}) | naïf ${br('pn').toFixed(4)}`);
  }
  // calibration : toutes les lignes (plus ET moins) regroupées par probabilité annoncée
  const bins = {};
  for (const r of rows) for (const x of r.lines) for (const [p, o] of [[x.p, x.o], [1 - x.p, !x.o]]) { if (p < 0.5) continue; const b = Math.min(9, Math.floor(p * 10)); (bins[b] ||= []).push([p, o]); }
  console.log('Calibration (annoncé -> réel) :', Object.keys(bins).sort().map(b => { const v = bins[b]; return `${(v.reduce((s, x) => s + x[0], 0) / v.length * 100).toFixed(0)}%->${(v.filter(x => x[1]).length / v.length * 100).toFixed(0)}% (${v.length})`; }).join(' | '));
  // « événement le plus probable » tirs avec cote estimée >= 1,25 (p <= 0,744)
  const best = rows.map(r => r.lines.flatMap(x => [{ p: x.p, o: x.o }, { p: 1 - x.p, o: !x.o }]).filter(x => 0.93 / x.p >= 1.25).sort((a, b) => b.p - a.p)[0]).filter(Boolean);
  console.log(`Meilleur pari tirs (cote >= 1,25) : ${best.length} matchs, annoncé ${(best.reduce((s, x) => s + x.p, 0) / best.length * 100).toFixed(1)} %, réel ${(best.filter(x => x.o).length / best.length * 100).toFixed(1)} %`);
}
