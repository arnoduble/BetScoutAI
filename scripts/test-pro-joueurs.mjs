// Test des nouveaux coupons : buteurs, passeurs, cartons et badge « equipe agressive ».
// Saison 2025-26 (jamais vue pendant les reglages), 5 grands championnats, formules EXACTES de l'appli.
// - buteur / passeur : stats de la saison avant le match (buts, passes, titularisations, minutes), sans composition officielle
//   (cas le plus courant dans l'appli). Un joueur qui ne joue pas = pari annule chez le bookmaker : on le compte a part.
// - cartons : modele cartons de l'appli ajuste sur les matchs precedents ; ligne la plus haute a >= 72 %.
import { matchedRows, teamHistory } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');
const { cardModel, expectedCards } = await import('../www/js/mycombi.js');

const SC_BASE = { F: 0.06, M: 0.04, D: 0.015, G: 0 }, SC_PRIOR = { F: 0.2, M: 0.07, D: 0.025, G: 0 };
const AS_BASE = { F: 0.04, M: 0.04, D: 0.01, G: 0 }, AS_PRIOR = { F: 0.12, M: 0.1, D: 0.04, G: 0 };
const SC_CAL = +(process.env.SC_CAL || 0.78), AS_CAL = +(process.env.AS_CAL || 0.85);
const seasonStart = (t) => { const d = new Date(t); return Date.UTC(d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 6, 1); };

// meme formule que scorers() dans app.js
function players(fx, teamId, before, lam) {
  const hist = teamHistory(fx, teamId, before, 60).filter(f => f.ts >= seasonStart(before));
  if (hist.length < 5) return null;
  const P = {};
  for (const f of hist) for (const p of f.players[teamId] || []) {
    if (!p.min) continue;
    const x = (P[p.id] ??= { id: p.id, n: p.n, pos: (p.pos || 'M')[0], g: 0, a: 0, ap: 0, st: 0, min: 0 });
    x.g += p.g; x.a += p.a; x.ap++; x.min += p.min; if (!p.sub) x.st++; if (p.pos) x.pos = p.pos[0];
  }
  const list = Object.values(P), G = list.reduce((s, p) => s + p.g, 0), A = list.reduce((s, p) => s + p.a, 0), games = Math.max(1, ...list.map(p => p.ap));
  return list.filter(p => p.pos !== 'G' && p.st / games >= 0.5).map(p => {
    const share = (p.g + 10 * (SC_PRIOR[p.pos] ?? 0.07)) / (G + 10);
    const mins = p.st ? Math.max(45, Math.min(90, (p.min - 20 * Math.max(0, p.ap - p.st)) / p.st)) : 60;
    const m = mins / 90, sa = (p.a + 20 * (AS_PRIOR[p.pos] ?? 0.08)) / (A + 20);
    return { id: p.id, n: p.n, p: 1 - Math.exp(-SC_CAL * ((SC_BASE[p.pos] ?? 0.04) + 1.1 * lam * share * m)), pa: 1 - Math.exp(-AS_CAL * ((AS_BASE[p.pos] ?? 0.04) + 0.6 * lam * sa * m)) };
  });
}
const nb = (k, m, r = 8) => { let lg = 0; for (let i = 0; i < k; i++) lg += Math.log(r + i) - Math.log(i + 1); return Math.exp(lg + r * Math.log(r / (r + m)) + k * Math.log(m / (r + m))); };
function pCardsOver(kh, ka, line) { let p = 0, s = 0; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = nb(i, kh) * nb(j, ka); s += q; if (i + j > line) p += q; } return p / s; }

const rows = (await matchedRows(process.argv[2] || 'hist')).filter(r => r.test);
console.log(`Matchs de test (2025-26) : ${rows.length}`);
const all = { g: [], a: [] }, pick = { g: [], a: [] }, cards = [], cardsAll = [], aggro = { on: [], off: [] };
let notPlayed = { g: 0, a: 0 };
let km = null, kmWeek = 0, kmCode = '';
for (const r of rows) {
  const pred = predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: 0.9, odds: r.m.odds });
  const sides = [[r.f.home.id, pred.lh], [r.f.away.id, pred.la]];
  const best = { g: null, a: null };
  for (const [tid, lam] of sides) {
    const pl = players(r.fx, tid, r.f.ts, lam); if (!pl) continue;
    const res = Object.fromEntries((r.f.players[tid] || []).map(p => [p.id, p]));
    for (const p of pl) {
      const x = res[p.id], played = x && x.min > 0;
      for (const [k, pk] of [['g', 'p'], ['a', 'pa']]) {
        if (!played) { notPlayed[k]++; continue; }
        all[k].push({ p: p[pk], ok: (x[k === 'g' ? 'g' : 'a'] || 0) > 0 });
        if (!best[k] || p[pk] > best[k].p) best[k] = { p: p[pk], ok: (x[k === 'g' ? 'g' : 'a'] || 0) > 0 };
      }
    }
  }
  if (best.g && best.g.p >= 0.30) pick.g.push(best.g);
  if (best.a && best.a.p >= 0.20) pick.a.push(best.a);
  // cartons (football-data : HY/AY + rouges), modele ajuste chaque semaine sur le passe
  if (Number.isFinite(r.m.hy) && Number.isFinite(r.m.ay)) {
    if (!km || r.code !== kmCode || r.m.date - kmWeek > 7 * 864e5) { kmCode = r.code; kmWeek = r.m.date; km = cardModel(r.res.filter(x => x.date < r.m.date - 3600e3)); }
    const ec = km && expectedCards(km, r.m.home, r.m.away, r.m.ref);
    if (ec) {
      const tot = r.m.hy + r.m.ay + (r.m.hr || 0) + (r.m.ar || 0);
      const lines = [5.5, 4.5, 3.5, 2.5].map(l => ({ l, p: pCardsOver(ec.kh, ec.ka, l) }));
      for (const x of lines) cardsAll.push({ p: x.p, ok: tot > x.l });
      const ch = lines.find(x => x.p >= 0.72); if (ch) cards.push({ p: ch.p, ok: tot > ch.l, l: ch.l });
      for (const [t, c] of [[r.m.home, r.m.hy + (r.m.hr || 0)], [r.m.away, r.m.ay + (r.m.ar || 0)]]) {
        const a = km.att[t]; if (a == null) continue;
        (a >= 1.25 ? aggro.on : aggro.off).push(c);
      }
    }
  }
}
const pc = (x) => (100 * x).toFixed(1) + ' %';
const sum = (name, l) => { if (!l.length) return console.log(`${name} : aucun cas`); const ann = l.reduce((s, x) => s + x.p, 0) / l.length, obs = l.filter(x => x.ok).length / l.length, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / l.length;
  console.log(`${name.padEnd(46)} n=${String(l.length).padStart(6)} | annoncé ${pc(ann)} | réel ${pc(obs)} | écart ${((obs - ann) * 100).toFixed(1)} pts (±${(2 * se * 100).toFixed(1)})`); };
const buckets = (name, l, edges) => { console.log(`  calibration ${name} :`); for (let i = 0; i < edges.length - 1; i++) sum(`   ${pc(edges[i])} - ${pc(edges[i + 1])}`, l.filter(x => x.p >= edges[i] && x.p < edges[i + 1])); };

console.log('\n=== ⚽ BUTEURS (joueurs qui ont joué ; non-partants = pari annulé) ===');
sum('Tous les joueurs pronostiqués', all.g); buckets('buteurs', all.g, [0, 0.1, 0.2, 0.3, 0.4, 0.5, 1]);
sum('Coupon : meilleur buteur du match (>= 30 %)', pick.g);
console.log(`  non-partants (annulés) : ${notPlayed.g}`);
console.log('\n=== 🅰️ PASSEURS ===');
sum('Tous les joueurs pronostiqués', all.a); buckets('passeurs', all.a, [0, 0.1, 0.15, 0.2, 0.25, 0.3, 1]);
sum('Coupon : meilleur passeur du match (>= 20 %)', pick.a);
console.log('\n=== 🟨 CARTONS (jaunes + rouges) ===');
sum('Toutes les lignes 2,5 à 5,5', cardsAll); buckets('cartons', cardsAll, [0, 0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
sum('Coupon : ligne la plus haute à >= 72 %', cards);
for (const l of [2.5, 3.5, 4.5, 5.5]) sum(`   dont + de ${l}`, cards.filter(x => x.l === l));
const avg = (l) => l.reduce((s, x) => s + x, 0) / Math.max(1, l.length);
console.log(`\n=== 🟨 BADGE « ÉQUIPE AGRESSIVE » (att >= 1,25) ===\nAvec badge : ${avg(aggro.on).toFixed(2)} cartons/match (n=${aggro.on.length}) · sans : ${avg(aggro.off).toFixed(2)} (n=${aggro.off.length}) · rapport ${(avg(aggro.on) / avg(aggro.off)).toFixed(2)}`);
