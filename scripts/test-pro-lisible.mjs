// Test « match lisible » : les sélections sûres (80 %+) passent-elles mieux quand le match a un vrai favori ?
// football-data.co.uk, 20 championnats, 2019-2026, cotes moyennes réelles (marge retirée).
// Pour chaque match on prend le pari « sûr » le plus probable parmi : double chance du favori, pas de nul (12),
// victoire du favori, plus / moins de 2,5 buts. Puis on regarde la réussite selon la force du favori.
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SAFE = new Set(['P1', 'SC0', 'G1', 'T1', 'N1', 'I1', 'SP1', 'B1', 'D1', 'F1', 'E0', 'E2', 'E3', 'D2']);
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const M = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^\uFEFF/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { d: ix('Date'), hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), O: pick('Avg>2.5', 'BbAv>2.5'), U: pick('Avg<2.5', 'BbAv<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || c[I.hg] == null) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A) continue;
    const hg = +c[I.hg], ag = +c[I.ag], s3 = 1 / H + 1 / D + 1 / A, ph = 1 / H / s3, pd = 1 / D / s3, pa = 1 / A / s3;
    const favH = ph >= pa, fav = Math.max(ph, pa);
    const opts = [
      { k: 'DC', p: fav + pd, ok: favH ? hg >= ag : ag >= hg },
      { k: '12', p: ph + pa, ok: hg !== ag },
      { k: 'Victoire', p: fav, ok: favH ? hg > ag : ag > hg },
    ];
    const O = num(c[I.O]), U = num(c[I.U]);
    if (O && U) { const po = (1 / O) / (1 / O + 1 / U); opts.push({ k: '+2,5', p: po, ok: hg + ag > 2 }, { k: '-2,5', p: 1 - po, ok: hg + ag < 3 }); }
    const best = opts.filter(o => o.p >= 0.80).sort((a, b) => b.p - a.p)[0];
    if (best) M.push({ lg, day: lg.slice(0, 0) + c[I.d], fav, ...best, safe: SAFE.has(lg) });
  }
}
const pc = (x) => (100 * x).toFixed(1) + ' %';
console.log(`Sélections sûres (80 %+) : ${M.length}`);
console.log('\n=== Réussite selon la force du favori ===');
for (const [a, b] of [[0, 0.45], [0.45, 0.5], [0.5, 0.55], [0.55, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 0.8], [0.8, 1]]) {
  const g = M.filter(x => x.fav >= a && x.fav < b); if (!g.length) continue;
  const ok = g.filter(x => x.ok).length / g.length, ann = g.reduce((s, x) => s + x.p, 0) / g.length;
  const types = {}; g.forEach(x => types[x.k] = (types[x.k] || 0) + 1);
  console.log(`favori ${Math.round(a * 100)}-${Math.round(b * 100)} % | n=${String(g.length).padStart(5)} | réel ${pc(ok)} | annoncé ${pc(ann)} | écart ${((ok - ann) * 100).toFixed(1)} pts | ${Object.entries(types).map(([k, v]) => k + ' ' + v).join(', ')}`);
}
console.log('\n=== Seuils (championnats fiables seulement) : sélections gardées, réussite, coupons de 2 ===');
const days = new Map(); M.filter(x => x.safe).forEach(x => { (days.get(x.day) || days.set(x.day, []).get(x.day)).push(x); });
const nDays = days.size;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const T of [0, 0.5, 0.55, 0.6, 0.65, 0.7]) {
  const g = M.filter(x => x.safe && x.fav >= T); const ok = g.filter(x => x.ok).length / g.length, ann = g.reduce((s, x) => s + x.p, 0) / g.length;
  // jours ou un coupon de 2 selections (championnats differents) est possible, et son taux de reussite
  let possible = 0, won = 0, tried = 0;
  for (const l of days.values()) {
    const f = l.filter(x => x.fav >= T); const lgs = [...new Set(f.map(x => x.lg))]; if (lgs.length < 2) continue; possible++;
    for (let r = 0; r < 20; r++) { const a = lgs[Math.floor(rnd() * lgs.length)]; let b; do b = lgs[Math.floor(rnd() * lgs.length)]; while (b === a);
      const pa = f.filter(x => x.lg === a), pb = f.filter(x => x.lg === b); const x1 = pa[Math.floor(rnd() * pa.length)], x2 = pb[Math.floor(rnd() * pb.length)];
      tried++; won += x1.ok && x2.ok; }
  }
  console.log(`favori ≥ ${Math.round(T * 100)} % | sélections ${String(g.length).padStart(5)} | réel ${pc(ok)} (annoncé ${pc(ann)}) | coupon de 2 possible ${pc(possible / nDays)} des jours de match | coupon gagné ${pc(won / tried)}`);
}
