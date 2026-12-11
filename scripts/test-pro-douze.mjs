// Test : le pari « pas de nul » (12) est-il aussi sur qu'annonce ? Comparaison avec « favori ou nul » (1X / X2) et la victoire du favori.
// football-data.co.uk, 20 championnats, 2019-20 a 2025-26, cotes moyennes du marche sans marge (le pronostic final de l'appli = 90 % marche).
// Regle « 12 » de l'appli : buts attendus >= 2,6 et 0-0 < 8 % (Poisson sur le marche +2,5 buts).
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const pois = (k, l) => Math.exp(-l) * l ** k / [1, 1, 2, 6, 24][k];
const lamFromO25 = (p) => { let lo = 0.3, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (1 - pois(0, m) - pois(1, m) - pois(2, m) < p) ? lo = m : hi = m; } return (lo + hi) / 2; };
const rows = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (n) => h.indexOf(n), pick = (...n) => n.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','), hg = +c[I.hg], ag = +c[I.ag]; if (c[I.hg] === '' || !Number.isFinite(hg)) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]), o = num(c[I.o]), u = num(c[I.u]); if (!H || !D || !A) continue;
    const s3 = 1 / H + 1 / D + 1 / A, pH = 1 / H / s3, pD = 1 / D / s3, pA = 1 / A / s3;
    const lam = o && u ? lamFromO25((1 / o) / (1 / o + 1 / u)) : null;
    rows.push({ lg, pH, pD, pA, lam, p00: lam ? pois(0, lam / 2) ** 2 : null, r: hg > ag ? 'H' : hg < ag ? 'A' : 'D' });
  }
}
console.log(`Matchs testés : ${rows.length}`);
const pc = (x) => (100 * x).toFixed(1) + ' %';
const sum = (name, l) => { if (!l.length) return console.log(`${name} : aucun`); const ann = l.reduce((s, x) => s + x.p, 0) / l.length, obs = l.filter(x => x.ok).length / l.length, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / l.length;
  console.log(`${name.padEnd(52)} n=${String(l.length).padStart(6)} | annoncé ${pc(ann)} | réel ${pc(obs)} | écart ${((obs - ann) * 100).toFixed(1)} pts (±${(2 * se * 100).toFixed(1)})`); };
const BANDS = [[0.70, 0.75], [0.75, 0.80], [0.80, 0.85], [0.85, 0.90], [0.90, 1]];
const twelve = rows.map(x => ({ p: x.pH + x.pA, ok: x.r !== 'D', open: x.lam != null && x.lam >= 2.6 && x.p00 < 0.08 }));
const dc = rows.map(x => x.pH >= x.pA ? { p: x.pH + x.pD, ok: x.r !== 'A' } : { p: x.pA + x.pD, ok: x.r !== 'H' });
const win = rows.map(x => x.pH >= x.pA ? { p: x.pH, ok: x.r === 'H' } : { p: x.pA, ok: x.r === 'A' });
for (const [name, l] of [['« 12 » (pas de nul), tous', twelve], ['« 12 » avec la règle de l\'appli (match ouvert)', twelve.filter(x => x.open)], ['« Favori ou nul » (1X / X2)', dc], ['Victoire du favori', win]]) {
  console.log(`\n=== ${name} ===`);
  for (const [a, b] of BANDS) sum(`annoncé ${a * 100}-${b * 100} %`, l.filter(x => x.p >= a && x.p < b));
}
// coupons de 2 selections a >= 78 % (nouveau Pere de famille) : chance reelle = produit des reussites (matchs independants)
console.log('\n=== Coupon de 2 sélections tirées au hasard parmi les paris à 78-85 % ===');
for (const [name, l] of [['2 × « 12 » (règle de l\'appli)', twelve.filter(x => x.open && x.p >= 0.78 && x.p < 0.85)], ['2 × « favori ou nul »', dc.filter(x => x.p >= 0.78 && x.p < 0.85)], ['2 × victoire du favori', win.filter(x => x.p >= 0.78 && x.p < 0.85)]]) {
  const obs = l.filter(x => x.ok).length / l.length, ann = l.reduce((s, x) => s + x.p, 0) / l.length;
  console.log(`${name.padEnd(36)} sélection : ${pc(obs)} réels (${pc(ann)} annoncés) → coupon : ~${pc(obs * obs)} réels (${pc(ann * ann)} annoncés), cote juste ~${(1 / (ann * ann) * 0.93 * 0.93).toFixed(2)}`);
}
