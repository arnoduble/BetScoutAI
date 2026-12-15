// Montante du père de famille : simulation 2019-2026 avec la règle du coupon (2 sélections très sûres de 2 championnats
// fiables différents, cote totale 1,25 à 1,50), vraies cotes moyennes. Mise de départ 10 000 F, tout le gain est remis
// le lendemain, on recommence à 10 000 F après chaque échec. Avec ou sans objectif d'encaissement.
const SAFE = ['P1', 'SC0', 'G1', 'T1', 'N1', 'I1', 'SP1', 'B1', 'D1', 'F1', 'E0', 'E2', 'E3', 'D2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const byDay = {};
for (const lg of SAFE) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { d: ix('Date'), hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || c[I.hg] == null) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A) continue;
    const [dd, mm, yy] = c[I.d].split('/'), day = `${yy.length === 2 ? '20' + yy : yy}-${mm}-${dd}`;
    const hg = +c[I.hg], ag = +c[I.ag], t = 1 / H + 1 / D + 1 / A, ph = 1 / H / t, pd = 1 / D / t, pa = 1 / A / t, fH = ph >= pa, pw = fH ? ph : pa, oW = fH ? H : A;
    const l = byDay[day] ||= [];
    // double chance du favori (+2 pts mesures) et victoire du gros favori (+3,5 pts), cotes reelles (double chance tiree du 1N2)
    l.push({ lg, p: pw + pd + 0.02, odds: 1 / (1 / oW + 1 / D), win: fH ? hg >= ag : ag >= hg });
    if (pw >= 0.75) l.push({ lg, p: pw + 0.035, odds: oW, win: fH ? hg > ag : ag > hg });
    const o = num(c[I.o]), u = num(c[I.u]);
    if (o && u) { const po = (1 / o) / (1 / o + 1 / u); l.push({ lg, p: po, odds: o, win: hg + ag >= 3 }, { lg, p: 1 - po, odds: u, win: hg + ag <= 2 }); }
  }
}
// coupon du jour (regle www/js/pdf.js) : 2 paris a 80 %+ chacun, cote 1,12+ chacun, 2 championnats differents, cote totale 1,25 - 1,50, la paire la plus sure
const days = Object.keys(byDay).sort(), coupons = [];
for (const d of days) {
  const legs = byDay[d].filter(x => x.p >= 0.80 && x.odds >= 1.12).sort((a, b) => b.p - a.p).slice(0, 40);
  let best = null;
  for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) {
    const a = legs[i], b = legs[j]; if (a.lg === b.lg) continue;
    const o = a.odds * b.odds, p = a.p * b.p; if (o < 1.25 || o > 1.5) continue;
    if (!best || p > best.p) best = { day: d, odds: o, p, win: a.win && b.win };
  }
  if (best) coupons.push(best);
}
const pc = (x) => (100 * x).toFixed(1) + ' %', F = (x) => Math.round(x).toLocaleString('fr-FR') + ' F';
const won = coupons.filter(c => c.win).length;
if (!coupons.length) { console.log('Aucun coupon simulé.'); process.exit(0); }
console.log(`${days.length} jours de match, ${coupons.length} coupons du père de famille simulés (${coupons[0].day} -> ${coupons.at(-1).day}).`);
console.log(`Réussite par jour : ${pc(won / coupons.length)} (annoncée ${pc(coupons.reduce((a, c) => a + c.p, 0) / coupons.length)}), cote moyenne ${(coupons.reduce((a, c) => a + c.odds, 0) / coupons.length).toFixed(2)}.`);
// reussites d'affilee
const runs = []; let r = 0; for (const c of coupons) { if (c.win) r++; else { runs.push(r); r = 0; } }
console.log(`Séries gagnantes avant un échec : moyenne ${(runs.reduce((a, b) => a + b, 0) / runs.length).toFixed(2)} jours, médiane ${runs.slice().sort((a, b) => a - b)[Math.floor(runs.length / 2)]}, record ${Math.max(...runs)}.`);
for (const k of [1, 2, 3, 4, 5, 7, 10]) console.log(`  atteindre ${String(k).padStart(2)} paliers d'affilée : ${pc(runs.filter(x => x >= k).length / runs.length)} des montantes`);
console.log('\nMontante de 10 000 F selon l\'objectif d\'encaissement (on encaisse après N paliers gagnés, puis on repart à 10 000 F) :');
for (const goal of [2, 3, 4, 5, 7, 10, Infinity]) {
  let bank = 0, stake = 10000, step = 0, n = 0, cashed = 0, lost = 0, dur = 0, durs = [];
  for (const c of coupons) {
    dur++;
    if (c.win) { stake *= c.odds; step++; if (step >= goal) { bank += stake - 10000; cashed++; n++; durs.push(dur); stake = 10000; step = 0; dur = 0; } }
    else { bank -= 10000; lost++; n++; durs.push(dur); stake = 10000; step = 0; dur = 0; }
  }
  const name = goal === Infinity ? 'sans objectif (tout jusqu\'à l\'échec)' : `objectif ${goal} paliers`;
  console.log(`  ${name.padEnd(38)} : ${n} montantes, ${pc(cashed / n)} encaissées, durée moy. ${(durs.reduce((a, b) => a + b, 0) / durs.length).toFixed(1)} jours, bilan ${F(bank)} (${F(bank / n)} par montante)`);
}
console.log('\nPar saison (objectif 3 paliers) :');
for (const s of ['2019', '2020', '2021', '2022', '2023', '2024', '2025']) {
  const cs = coupons.filter(c => c.day >= `${s}-07-01` && c.day < `${+s + 1}-07-01`); if (!cs.length) continue;
  let bank = 0, stake = 10000, step = 0, n = 0;
  for (const c of cs) { if (c.win) { stake *= c.odds; if (++step >= 3) { bank += stake - 10000; n++; stake = 10000; step = 0; } } else { bank -= 10000; n++; stake = 10000; step = 0; } }
  console.log(`  ${s}-${+s + 1} : ${cs.length} coupons, réussite ${pc(cs.filter(c => c.win).length / cs.length)}, ${n} montantes, bilan ${F(bank)}`);
}
