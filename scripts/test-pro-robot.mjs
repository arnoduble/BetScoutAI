// Robot BotBet : quels paris simples ont rapporte de l'argent sur 2019-2026, avec les VRAIES cotes ?
// Cotes football-data.co.uk : Avg (moyenne du marche avant le match), B365 (un bookmaker) et Max (meilleure cote, comparateur).
// Chaque regle est jugee sur 2 periodes separees : 2019-2023 (reglage) puis 2023-2026 (controle, jamais vu).
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SAFE = new Set(['P1', 'SC0', 'G1', 'T1', 'N1', 'I1', 'SP1', 'B1', 'D1', 'F1', 'E0', 'E2', 'E3', 'D2']);
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const CTRL = new Set(['2324', '2425', '2526']);
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const rows = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'),
    bH: ix('B365H'), bD: ix('B365D'), bA: ix('B365A'), mH: pick('MaxH', 'BbMxH'), mD: pick('MaxD', 'BbMxD'), mA: pick('MaxA', 'BbMxA'),
    o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5'), bo: ix('B365>2.5'), bu: ix('B365<2.5'), mo: pick('Max>2.5', 'BbMx>2.5'), mu: pick('Max<2.5', 'BbMx<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || !Number.isFinite(+c[I.hg])) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A) continue;
    rows.push({ lg, s, hg: +c[I.hg], ag: +c[I.ag], H, D, A, bH: num(c[I.bH]), bD: num(c[I.bD]), bA: num(c[I.bA]), mH: num(c[I.mH]), mD: num(c[I.mD]), mA: num(c[I.mA]),
      o: num(c[I.o]), u: num(c[I.u]), bo: num(c[I.bo]), bu: num(c[I.bu]), mo: num(c[I.mo]), mu: num(c[I.mu]) });
  }
}
console.log(`${rows.length} matchs lus.`);
// chance juste (sans la marge) d'apres la moyenne du marche
const fair = (m) => { const t = 1 / m.H + 1 / m.D + 1 / m.A; return { h: 1 / m.H / t, d: 1 / m.D / t, a: 1 / m.A / t }; };
const fairOU = (m) => m.o && m.u ? (1 / m.o) / (1 / m.o + 1 / m.u) : null;

// une regle = un pari simple par match : { p: chance juste, win: gagne ?, odds: { avg, b365, max } } ou null
const RULES = {};
for (const [lo, hi] of [[0.5, 0.6], [0.6, 0.7], [0.7, 0.75], [0.75, 0.8], [0.8, 0.85], [0.85, 1]]) {
  RULES[`Victoire du favori, chance ${Math.round(lo * 100)}-${Math.round(hi * 100)} %`] = (m) => {
    const f = fair(m), home = f.h >= f.a, p = home ? f.h : f.a; if (p < lo || p >= hi) return null;
    return { p, win: home ? m.hg > m.ag : m.ag > m.hg, odds: { avg: home ? m.H : m.A, b365: home ? m.bH : m.bA, max: home ? m.mH : m.mA } };
  };
}
RULES['Plus de 2,5 buts, Bundesliga'] = (m) => m.lg !== 'D1' || !m.o ? null : { p: fairOU(m), win: m.hg + m.ag >= 3, odds: { avg: m.o, b365: m.bo, max: m.mo } };
RULES['Moins de 2,5 buts, Championship'] = (m) => m.lg !== 'E1' || !m.u ? null : { p: 1 - fairOU(m), win: m.hg + m.ag <= 2, odds: { avg: m.u, b365: m.bu, max: m.mu } };
RULES['Nul, chance 28 %+'] = (m) => { const f = fair(m); return f.d < 0.28 ? null : { p: f.d, win: m.hg === m.ag, odds: { avg: m.D, b365: m.bD, max: m.mD } }; };
RULES['Outsider, chance 15-25 %'] = (m) => { const f = fair(m), home = f.h < f.a, p = home ? f.h : f.a; if (p < 0.15 || p >= 0.25) return null;
  return { p, win: home ? m.hg > m.ag : m.ag > m.hg, odds: { avg: home ? m.H : m.A, b365: home ? m.bH : m.bA, max: home ? m.mH : m.mA } }; };

const roi = (list, k) => { const l = list.filter(x => x.odds[k]); if (!l.length) return null;
  const g = l.map(x => (x.win ? x.odds[k] - 1 : -1)), mean = g.reduce((a, b) => a + b, 0) / g.length;
  const sd = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length) / Math.sqrt(g.length);
  return { n: l.length, roi: mean, se: sd, rate: l.filter(x => x.win).length / l.length }; };
const fmt = (r) => r ? `${(r.roi * 100).toFixed(1).padStart(6)} % ± ${(r.se * 196).toFixed(1)}` : '     -';
for (const scope of ['Tous les championnats', 'Championnats fiables (SAFE)']) {
  console.log(`\n=== ${scope} ===  rendement (± marge d'erreur à 95 %) | réglage 2019-23 | contrôle 2023-26`);
  for (const [name, f] of Object.entries(RULES)) {
    const all = rows.filter(m => scope.startsWith('Tous') || SAFE.has(m.lg)).map(m => { const b = f(m); return b && { ...b, ctrl: CTRL.has(m.s) }; }).filter(Boolean);
    const tr = all.filter(x => !x.ctrl), ct = all.filter(x => x.ctrl);
    console.log(`\n${name} : ${all.length} paris, réussite ${(100 * all.filter(x => x.win).length / all.length).toFixed(1)} %`);
    for (const k of ['avg', 'b365', 'max']) console.log(`  cote ${k.padEnd(4)} : tout ${fmt(roi(all, k))} | réglage ${fmt(roi(tr, k))} | contrôle ${fmt(roi(ct, k))}`);
  }
}
// Combines de 2 et 3 gros favoris (75 %+), meme journee, meilleure cote : le rendement se multiplie-t-il ?
console.log('\n=== Combinés de gros favoris (chance 75 %+), cote max, championnats fiables ===');
const big = rows.filter(m => SAFE.has(m.lg)).map(m => { const b = RULES['Victoire du favori, chance 75-80 %'](m) || RULES['Victoire du favori, chance 80-85 %'](m) || RULES['Victoire du favori, chance 85-100 %'](m); return b && b.odds.max && { ...b, s: m.s }; }).filter(Boolean);
for (const k of [2, 3]) {
  let gain = 0, n = 0, w = 0;
  for (let i = 0; i + k <= big.length; i += k) { const g = big.slice(i, i + k); const ok = g.every(x => x.win); n++; if (ok) { w++; gain += g.reduce((a, x) => a * x.odds.max, 1) - 1; } else gain -= 1; }
  console.log(`  ${k} sélections : ${n} coupons, ${(100 * w / n).toFixed(1)} % gagnés, rendement ${(100 * gain / n).toFixed(1)} %`);
}
