// Test 1 : plus / moins de buts championnat par championnat (20 championnats, 2019-2026, buts attendus du marche +2,5).
// Test 2 (avec l'historique API-Football, 5 grands championnats) : les xG apportent-ils quelque chose a cote egale ?
import { matchedRows, teamHistory } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const P = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
const under = (k, l) => { let s = 0; for (let i = 0; i <= k; i++) s += P(i, l); return s; };
const lamFromO25 = (p) => { let lo = 0.3, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (1 - under(2, m) < p) ? lo = m : hi = m; } return (lo + hi) / 2; };
const pc = (x) => (100 * x).toFixed(1).padStart(5) + ' %';
const gap = (l) => { const n = l.length, ann = l.reduce((s, x) => s + x.p, 0) / n, obs = l.filter(x => x.ok).length / n, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / n; return { n, ann, obs, d: obs - ann, z: (obs - ann) / se }; };
const LINES = [['O1.5', (l) => 1 - under(1, l), (g) => g >= 2], ['U2.5', (l) => under(2, l), (g) => g <= 2], ['U3.5', (l) => under(3, l), (g) => g <= 3], ['U4.5', (l) => under(4, l), (g) => g <= 4]];
console.log('=== TEST 1 : par championnat (réel - annoncé, en points ; * = au-delà de 2 marges d\'erreur) ===');
console.log('champ.     n    ' + LINES.map(x => x[0].padStart(16)).join(''));
const alerts = [];
for (const lg of LG) {
  const rows = [];
  for (const s of SEASONS) {
    let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
    const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
    const I = { hg: ix('FTHG'), ag: ix('FTAG'), o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5') };
    for (const ln of L.slice(1)) { const c = ln.split(','); const o = num(c[I.o]), u = num(c[I.u]); if (!o || !u || c[I.hg] === '') continue; rows.push({ lam: lamFromO25((1 / o) / (1 / o + 1 / u)), g: +c[I.hg] + +c[I.ag] }); }
  }
  const cells = LINES.map(([id, pf, okf]) => { const r = gap(rows.map(x => ({ p: pf(x.lam), ok: okf(x.g) }))); if (Math.abs(r.z) >= 2) alerts.push(`${lg} ${id} : annoncé ${pc(r.ann)} réel ${pc(r.obs)} (${(r.d * 100).toFixed(1)} pts, z=${r.z.toFixed(1)})`); return `${((r.d * 100).toFixed(1) + (Math.abs(r.z) >= 2 ? '*' : ' ')).padStart(16)}`; });
  console.log(`${lg.padEnd(6)} ${String(rows.length).padStart(6)} ${cells.join('')}`);
}
console.log('\nÉcarts prouvés :\n' + (alerts.join('\n') || 'aucun'));

console.log('\n=== TEST 2 : les xG à cote égale (5 grands championnats, historique API-Football) ===');
const rows = (await matchedRows(process.argv[2] || 'hist'));
const data = [];
for (const r of rows) {
  const pr = predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: 0.9, odds: r.m.odds });
  const xgAvg = (tid) => { const h = teamHistory(r.fx, tid, r.f.ts, 8).filter(f => f.stat?.[tid]?.xg != null); if (h.length < 5) return null;
    const opp = (f) => Object.keys(f.stat).find(k => +k !== +tid);
    return { f: h.reduce((s, f) => s + +f.stat[tid].xg, 0) / h.length, a: h.reduce((s, f) => s + +(f.stat[opp(f)]?.xg ?? 0), 0) / h.length,
      g: h.reduce((s, f) => s + (f.home.id === tid ? f.hg : f.ag), 0) / h.length, ga: h.reduce((s, f) => s + (f.home.id === tid ? f.ag : f.hg), 0) / h.length }; };
  const H = xgAvg(r.f.home.id), A = xgAvg(r.f.away.id); if (!H || !A) continue;
  const lm = pr.lh + pr.la, lx = (H.f + A.a + A.f + H.a) / 2, lgoals = (H.g + A.ga + A.g + H.ga) / 2;
  data.push({ lm, dx: lx - lm, dg: lgoals - lm, g: r.m.hg + r.m.ag, pU35: under(3, lm), pO15: 1 - under(1, lm) });
}
console.log(`Matchs avec xG : ${data.length}`);
for (const [name, key] of [['xG (occasions)', 'dx'], ['buts réels (forme)', 'dg']]) {
  const s = [...data].sort((a, b) => a[key] - b[key]), q = Math.floor(s.length / 4);
  for (const [lab, part] of [['quart où ils annoncent MOINS de buts que le marché', s.slice(0, q)], ['quart où ils annoncent PLUS de buts que le marché', s.slice(-q)]]) {
    const n = part.length, lam = part.reduce((t, x) => t + x.lm, 0) / n, g = part.reduce((t, x) => t + x.g, 0) / n;
    const u = gap(part.map(x => ({ p: x.pU35, ok: x.g <= 3 }))), o = gap(part.map(x => ({ p: x.pO15, ok: x.g >= 2 })));
    console.log(`${name.padEnd(20)} ${lab.padEnd(52)} n=${n} | buts attendus ${lam.toFixed(2)} réels ${g.toFixed(2)} | -3,5 : ${(u.d * 100).toFixed(1)} pts (z=${u.z.toFixed(1)}) | +1,5 : ${(o.d * 100).toFixed(1)} pts (z=${o.z.toFixed(1)})`);
  }
}
