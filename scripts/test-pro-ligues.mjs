// Test « championnats fiables » : dans quels championnats les sélections très sûres (celles du coupon Safe
// et du père de famille) passent-elles vraiment aussi souvent que les cotes l'annoncent ?
// football-data.co.uk, 20 championnats, 2019-2026, cotes moyennes réelles (marge retirée).
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const legs = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), O: pick('Avg>2.5', 'BbAv>2.5'), U: pick('Avg<2.5', 'BbAv<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || c[I.hg] == null) continue; const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A) continue;
    const hg = +c[I.hg], ag = +c[I.ag], s3 = 1 / H + 1 / D + 1 / A, ph = 1 / H / s3, pd = 1 / D / s3, pa = 1 / A / s3;
    const favH = ph >= pa, pw = favH ? ph : pa, win = favH ? hg > ag : ag > hg, notLose = favH ? hg >= ag : ag >= hg;
    legs.push({ lg, s, pw, pdc: pw + pd, win, notLose, oW: favH ? H : A, oDC: 1 / (1 / (favH ? H : A) + 1 / D) });
  }
}
const pc = (x) => (100 * x).toFixed(1) + ' %';
console.log(`Matchs : ${legs.length}`);
const row = (l, p, ok) => { const n = l.length, ann = l.reduce((s, x) => s + p(x), 0) / n, obs = l.filter(ok).length / n, se = Math.sqrt(l.reduce((s, x) => s + p(x) * (1 - p(x)), 0)) / n; return { n, ann, obs, z: (obs - ann) / se }; };
const groups = {};
for (const x of legs) (groups[x.lg] ||= []).push(x);
for (const [title, f, p, ok] of [
  ['Double chance du favori à 80 % ou plus (type Safe / père de famille)', (x) => x.pdc >= 0.80, (x) => x.pdc, (x) => x.notLose],
  ['Victoire du favori à 70 % ou plus', (x) => x.pw >= 0.70, (x) => x.pw, (x) => x.win],
]) {
  console.log(`\n=== ${title} ===`);
  Object.entries(groups).map(([k, l]) => [k, row(l.filter(f), p, ok)]).filter(([, r]) => r.n >= 50)
    .sort((a, b) => (b[1].obs - b[1].ann) - (a[1].obs - a[1].ann))
    .forEach(([k, r]) => console.log(`${k.padEnd(4)} n=${String(r.n).padStart(5)} | réel ${pc(r.obs)} | annoncé ${pc(r.ann)} | écart ${((r.obs - r.ann) * 100).toFixed(1)} pts${Math.abs(r.z) >= 2 ? ' *' : ''} | ratés ${pc(1 - r.obs)}`));
}
// coupons de 2 et 3 sélections tirées dans des championnats différents, à partir des sélections les plus sûres
console.log('\n=== Coupons « Safe » simulés (sélections de championnats différents, 20 000 coupons) ===');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const [lab, f, p, ok, odd] of [
  ['DC ≥ 85 %', (x) => x.pdc >= 0.85, (x) => x.pdc, (x) => x.notLose, (x) => x.oDC],
  ['DC ≥ 80 %', (x) => x.pdc >= 0.80, (x) => x.pdc, (x) => x.notLose, (x) => x.oDC],
  ['Victoire ≥ 75 %', (x) => x.pw >= 0.75, (x) => x.pw, (x) => x.win, (x) => x.oW],
]) for (const k of [2, 3]) {
  const pool = legs.filter(f); let won = 0, ann = 0, roi = 0, od = 0; const N = 20000;
  for (let i = 0; i < N; i++) {
    const c = []; while (c.length < k) { const x = pool[Math.floor(rnd() * pool.length)]; if (!c.some(y => y.lg === x.lg)) c.push(x); }
    const w = c.every(ok), o = c.reduce((s, x) => s * odd(x), 1); won += w; ann += c.reduce((s, x) => s * p(x), 1); od += o; roi += w ? o - 1 : -1;
  }
  console.log(`${lab}, ${k} sélections : gagné ${pc(won / N)} (annoncé ${pc(ann / N)}), cote moy. ${(od / N).toFixed(2)}, rendement ${pc(roi / N)}`);
}
