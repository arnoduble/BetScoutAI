// Test anti-nul : victoire seche contre « Rembourse si nul » (DNB), et taux de nuls par championnat.
// football-data.co.uk, 20 championnats, 2019-2026, cotes moyennes reelles. Cote DNB = cote victoire x (cote nul - 1) / cote nul.
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const legs = [], byLg = {};
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '') continue; const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A) continue;
    const hg = +c[I.hg], ag = +c[I.ag], s3 = 1 / H + 1 / D + 1 / A, pD = 1 / D / s3, favH = H <= A, ow = favH ? H : A, pw = (favH ? 1 / H : 1 / A) / s3;
    const res = hg === ag ? 'D' : (hg > ag) === favH ? 'W' : 'L';
    legs.push({ lg, pD, pw, ow, odnb: ow * (D - 1) / D, res });
    (byLg[lg] ||= []).push({ pD, d: hg === ag });
  }
}
const pc = (x) => (100 * x).toFixed(1) + ' %';
console.log(`Matchs : ${legs.length}`);
// 1) par selection : rendement (mise 1) victoire seche vs DNB, selon le risque de nul
console.log('\n=== Victoire du favori : sèche contre « Remboursé si nul », selon le risque de nul annoncé ===');
for (const [a, b] of [[0, 0.20], [0.20, 0.25], [0.25, 0.28], [0.28, 0.40]]) {
  const l = legs.filter(x => x.pD >= a && x.pD < b && x.pw >= 0.45); if (!l.length) continue;
  const roiW = l.reduce((s, x) => s + (x.res === 'W' ? x.ow - 1 : -1), 0) / l.length, roiD = l.reduce((s, x) => s + (x.res === 'W' ? x.odnb - 1 : x.res === 'D' ? 0 : -1), 0) / l.length;
  const lostW = l.filter(x => x.res !== 'W').length / l.length, lostD = l.filter(x => x.res === 'L').length / l.length;
  console.log(`nul ${a * 100}-${b * 100} % (n=${l.length}) | sèche : perdue ${pc(lostW)}, rendement ${pc(roiW)} | DNB : perdue ${pc(lostD)}, rendement ${pc(roiD)} | cote moy. ${(l.reduce((s, x) => s + x.ow, 0) / l.length).toFixed(2)} → DNB ${(l.reduce((s, x) => s + x.odnb, 0) / l.length).toFixed(2)}`);
}
// 2) coupons de 3 favoris (risque de nul >= 25 %) tires au hasard : seche vs DNB
console.log('\n=== Coupons de 3 favoris (nul ≥ 25 %), 20 000 coupons tirés au hasard ===');
const pool = legs.filter(x => x.pD >= 0.25 && x.pw >= 0.45);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const st = { W: { won: 0, roi: 0 }, D: { won: 0, roi: 0 } }, N = 20000;
for (let k = 0; k < N; k++) {
  const c = [0, 1, 2].map(() => pool[Math.floor(rnd() * pool.length)]);
  const w = c.every(x => x.res === 'W'); st.W.won += w; st.W.roi += w ? c.reduce((s, x) => s * x.ow, 1) - 1 : -1;
  const lost = c.some(x => x.res === 'L'); const od = c.reduce((s, x) => s * (x.res === 'D' ? 1 : x.odnb), 1);
  st.D.won += !lost; st.D.roi += lost ? -1 : od - 1;
}
console.log(`Sèche : coupon gagné ${pc(st.W.won / N)}, rendement ${pc(st.W.roi / N)}`);
console.log(`Remboursé si nul : coupon gagné ou remboursé ${pc(st.D.won / N)}, rendement ${pc(st.D.roi / N)}`);
// 3) nuls par championnat
console.log('\n=== Nuls par championnat (réel / annoncé par les cotes) ===');
Object.entries(byLg).map(([k, l]) => { const ann = l.reduce((s, x) => s + x.pD, 0) / l.length, obs = l.filter(x => x.d).length / l.length, se = Math.sqrt(l.reduce((s, x) => s + x.pD * (1 - x.pD), 0)) / l.length; return [k, l.length, ann, obs, (obs - ann) / se]; })
  .sort((a, b) => b[3] - a[3]).forEach(([k, n, ann, obs, z]) => console.log(`${k.padEnd(4)} n=${String(n).padStart(5)} | nuls ${pc(obs)} | annoncé ${pc(ann)} | écart ${((obs - ann) * 100).toFixed(1)} pts${Math.abs(z) >= 2 ? ' *' : ''}`));
