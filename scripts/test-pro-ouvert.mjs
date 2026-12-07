// Test : peut-on reperer avant le coup d'envoi un match FERME (peu de buts, 0-0, nul) ou OUVERT (buts, les 2 marquent) ?
// Donnees football-data.co.uk, 22 championnats, saisons 2019-20 a 2025-26, avec les cotes moyennes du marche.
// Indicateurs testes (tous connus avant le match) :
//  A. marche : probabilite de +2,5 buts tiree des cotes (sans marge)
//  B. forme : moyenne de buts des 2 equipes sur leurs 8 derniers matchs (marques + encaisses)
//  C. regle de l'appli « pas de nul » : buts attendus >= 2,6 et 0-0 < 8 % (Poisson sur les buts attendus du marche)
//  D. nul probable selon le marche (cote du nul)
// Question cle : la forme (B) apporte-t-elle quelque chose EN PLUS du marche (A) ?
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2', 'SC3', 'EC'].slice(0, 20);
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const pois = (k, l) => Math.exp(-l) * l ** k / [1, 1, 2, 6, 24, 120, 720][k];
// buts attendus totaux qui donnent cette probabilite de +2,5 buts (Poisson)
const lamFromO25 = (p) => { let lo = 0.3, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, pu = pois(0, m) + pois(1, m) + pois(2, m); (1 - pu < p) ? lo = m : hi = m; } return (lo + hi) / 2; };

const rows = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = '';
  try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const lines = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = lines[0].split(','), ix = (n) => h.indexOf(n);
  const I = { ht: ix('HomeTeam'), at: ix('AwayTeam'), hg: ix('FTHG'), ag: ix('FTAG'), o: ix('Avg>2.5') >= 0 ? ix('Avg>2.5') : ix('BbAv>2.5'), u: ix('Avg<2.5') >= 0 ? ix('Avg<2.5') : ix('BbAv<2.5'),
    H: ix('AvgH') >= 0 ? ix('AvgH') : ix('BbAvH'), D: ix('AvgD') >= 0 ? ix('AvgD') : ix('BbAvD'), A: ix('AvgA') >= 0 ? ix('AvgA') : ix('BbAvA') };
  const hist = {}; // equipe -> buts totaux de ses derniers matchs
  for (const ln of lines.slice(1)) {
    const c = ln.split(','), hg = +c[I.hg], ag = +c[I.ag];
    if (!c[I.ht] || !Number.isFinite(hg) || !Number.isFinite(ag) || c[I.hg] === '') continue;
    const o = num(c[I.o]), u = num(c[I.u]), H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]);
    const fh = hist[c[I.ht]] || [], fa = hist[c[I.at]] || [];
    if (o && u && H && D && A && fh.length >= 6 && fa.length >= 6) {
      const pO = (1 / o) / (1 / o + 1 / u), s3 = 1 / H + 1 / D + 1 / A;
      const form = (fh.slice(-8).reduce((a, b) => a + b, 0) / Math.min(8, fh.length) + fa.slice(-8).reduce((a, b) => a + b, 0) / Math.min(8, fa.length)) / 2;
      const lam = lamFromO25(pO);
      rows.push({ lg, pO, pD: (1 / D) / s3, form, lam, p00: pois(0, lam / 2) ** 2, g: hg + ag, z: hg + ag === 0, d: hg === ag, btts: hg > 0 && ag > 0 });
    }
    (hist[c[I.ht]] ||= []).push(hg + ag); (hist[c[I.at]] ||= []).push(hg + ag);
  }
}
console.log(`Matchs testés : ${rows.length} (${LG.length} championnats, saisons ${SEASONS[0]}-${SEASONS.at(-1)})`);
const pc = (x) => (100 * x).toFixed(1).padStart(5) + ' %';
const line = (name, l) => l.length ? console.log(`${name.padEnd(42)} n=${String(l.length).padStart(6)} | buts ${(l.reduce((a, r) => a + r.g, 0) / l.length).toFixed(2)} | +2,5 ${pc(l.filter(r => r.g > 2).length / l.length)} (marché ${pc(l.reduce((a, r) => a + r.pO, 0) / l.length)}) | -1,5 ${pc(l.filter(r => r.g < 2).length / l.length)} | 0-0 ${pc(l.filter(r => r.z).length / l.length)} | nul ${pc(l.filter(r => r.d).length / l.length)} (marché ${pc(l.reduce((a, r) => a + r.pD, 0) / l.length)}) | 2 marquent ${pc(l.filter(r => r.btts).length / l.length)}`) : null;

console.log('\n=== A. Selon le marché (probabilité de +2,5 buts) ===');
for (const [a, b] of [[0, 0.40], [0.40, 0.47], [0.47, 0.53], [0.53, 0.60], [0.60, 0.67], [0.67, 1]]) line(`marché +2,5 entre ${a * 100} et ${b * 100} %`, rows.filter(r => r.pO >= a && r.pO < b));

console.log('\n=== B. Selon la forme des 2 équipes (buts par match, 8 derniers) ===');
for (const [a, b] of [[0, 2], [2, 2.4], [2.4, 2.8], [2.8, 3.2], [3.2, 9]]) line(`forme entre ${a} et ${b} buts`, rows.filter(r => r.form >= a && r.form < b));

console.log('\n=== B en plus de A : à marché égal, la forme change-t-elle quelque chose ? ===');
for (const [a, b] of [[0.40, 0.47], [0.47, 0.53], [0.53, 0.60]]) {
  const l = rows.filter(r => r.pO >= a && r.pO < b).sort((x, y) => x.form - y.form), q = Math.floor(l.length / 4);
  line(`marché ${a * 100}-${b * 100} % · forme basse (quart)`, l.slice(0, q));
  line(`marché ${a * 100}-${b * 100} % · forme haute (quart)`, l.slice(-q));
}

console.log('\n=== C. Règle « match ouvert » de l\'appli (buts attendus ≥ 2,6 et 0-0 < 8 %) ===');
line('ouvert selon la règle', rows.filter(r => r.lam >= 2.6 && r.p00 < 0.08));
line('pas ouvert', rows.filter(r => !(r.lam >= 2.6 && r.p00 < 0.08)));

console.log('\n=== D. Match fermé : marché +2,5 < 45 % ET nul marché ≥ 30 % ===');
line('fermé (double signal)', rows.filter(r => r.pO < 0.45 && r.pD >= 0.30));
line('tous les matchs', rows);

console.log('\n=== Par championnat : les plus fermés et les plus ouverts ===');
const by = {}; rows.forEach(r => (by[r.lg] ||= []).push(r));
Object.entries(by).sort((x, y) => x[1].reduce((a, r) => a + r.g, 0) / x[1].length - y[1].reduce((a, r) => a + r.g, 0) / y[1].length).forEach(([k, l]) => line(k, l));
