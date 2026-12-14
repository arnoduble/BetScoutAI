// Calibrage des paris « type fifi007 » (cotes 1,12 - 1,40) : BotBet annonce-t-il la bonne chance ?
// Buts attendus tires des cotes du marche (1N2 + plus/moins de 2,5, comme BotBet a 90 % de cotes), puis
// probabilites calculees avec le code de l'appli (www/js/markets.js), comparees aux vrais resultats 2019-2026.
const { computeMarkets } = await import('../www/js/markets.js');
const { scoreMatrix } = await import('../www/js/model.js');
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SAFE = new Set(['P1', 'SC0', 'G1', 'T1', 'N1', 'I1', 'SP1', 'B1', 'D1', 'F1', 'E0', 'E2', 'E3', 'D2']);
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const CTRL = new Set(['2324', '2425', '2526']);
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const sum = (M, f) => { let s = 0; M.forEach((r, i) => r.forEach((v, j) => { if (f(i, j)) s += v; })); return s; };
const Pp = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
const under = (k, l) => { let s = 0; for (let i = 0; i <= k; i++) s += Pp(i, l); return s; };
const lamFromO25 = (p) => { let lo = 0.3, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (1 - under(2, m) < p) ? lo = m : hi = m; } return (lo + hi) / 2; };
function lambdas(fh, fa, T) { // part des buts de l'equipe qui recoit telle que P(1) - P(2) colle au marche
  let lo = 0.03, hi = 0.97;
  for (let k = 0; k < 30; k++) { const s = (lo + hi) / 2, M = scoreMatrix(s * T, (1 - s) * T); const d = sum(M, (i, j) => i > j) - sum(M, (i, j) => i < j); d < fh - fa ? lo = s : hi = s; }
  const s = (lo + hi) / 2; return [s * T, (1 - s) * T];
}

// Seuils de cote minimum 1,10 / 1,12 / 1,15 : que gagne-t-on, que perd-on ?
// A) VRAIES cotes (moyenne du marche et meilleure cote) : victoire du favori, plus/moins de 2,5 buts.
// B) Marches Requin (buts d'une equipe, double chance, mi-temps...) : cote estimee comme dans l'appli (cote juste x 0,93).
const TH = [1.10, 1.12, 1.15], MAXO = 1.45, M = 0.93;
const REQ = ['1X', 'X2', 'H_O0.5', 'A_O0.5', 'H_O1.5', 'A_O1.5', 'O1.5', 'U3.5', 'U4.5', 'WH_H', 'WH_A', 'DNB1', 'DNB2', '1', '2'];
const FAVSIDE = { '1X': 'H', X2: 'A', 'H_O0.5': 'H', 'A_O0.5': 'A', 'H_O1.5': 'H', 'A_O1.5': 'A', WH_H: 'H', WH_A: 'A', DNB1: 'H', DNB2: 'A', '1': 'H', '2': 'A' };
const corr = (id, p, fH) => { // corrections mesurees (www/js/strategy.js)
  const f = (h, a) => id === (fH ? h : a);
  if (p >= 0.75 && f('1', '2')) return p + 0.035;
  if (p < 0.7) return p;
  if (f('H_O0.5', 'A_O0.5')) return p + 0.015; if (f('H_O1.5', 'A_O1.5')) return p + 0.025; if (f('1X', 'X2')) return p + 0.02;
  if (id === 'O1.5' && p >= 0.8) return p + 0.015; return p; };
const real = [], req = [];
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { d: ix('Date'), hg: ix('FTHG'), ag: ix('FTAG'), hh: ix('HTHG'), ha: ix('HTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), mH: pick('MaxH', 'BbMxH'), mA: pick('MaxA', 'BbMxA'),
    o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5'), mo: pick('Max>2.5', 'BbMx>2.5'), mu: pick('Max<2.5', 'BbMx<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || c[I.hh] === '' || !Number.isFinite(+c[I.hh])) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]), o = num(c[I.o]), u = num(c[I.u]); if (!H || !D || !A || !o || !u) continue;
    const day = lg.length && SAFE.has(lg) ? c[I.d] : null;
    const hg = +c[I.hg], ag = +c[I.ag], hh = +c[I.hh], ha = +c[I.ha];
    const t = 1 / H + 1 / D + 1 / A, fh = 1 / H / t, fa = 1 / A / t, fH = fh >= fa;
    // A) vraies cotes
    real.push({ k: 'fav', odds: fH ? H : A, max: num(fH ? c[I.mH] : c[I.mA]), win: fH ? hg > ag : ag > hg, safe: SAFE.has(lg), day });
    real.push({ k: 'ou', odds: o, max: num(c[I.mo]), win: hg + ag >= 3, safe: SAFE.has(lg), day: null });
    real.push({ k: 'ou', odds: u, max: num(c[I.mu]), win: hg + ag <= 2, safe: SAFE.has(lg), day: null });
    // B) marches Requin
    if (!SAFE.has(lg)) continue;
    const T = lamFromO25((1 / o) / (1 / o + 1 / u)), [lh, la] = lambdas(fh, fa, T);
    const mk = computeMarkets({ home: 'H', away: 'A', lh, la, matrix: scoreMatrix(lh, la) }, {});
    const ok = { '1': hg > ag, '2': ag > hg, '1X': hg >= ag, X2: ag >= hg, DNB1: hg > ag ? 1 : hg === ag ? null : 0, DNB2: ag > hg ? 1 : hg === ag ? null : 0, 'U3.5': hg + ag <= 3, 'U4.5': hg + ag <= 4, 'O1.5': hg + ag >= 2,
      'H_O0.5': hg >= 1, 'A_O0.5': ag >= 1, 'H_O1.5': hg >= 2, 'A_O1.5': ag >= 2, WH_H: hh > ha || hg - hh > ag - ha, WH_A: ha > hh || ag - ha > hg - hh };
    const legs = [];
    for (const m of mk) {
      if (!REQ.includes(m.id) || (FAVSIDE[m.id] && FAVSIDE[m.id] !== (fH ? 'H' : 'A'))) continue;
      const p = corr(m.id, m.p, fH), est = Math.max(1.01, M / m.p);
      if (p < 0.72 || p > 0.93) continue;
      legs.push({ id: m.id, p, est, win: ok[m.id] });
    }
    req.push({ day: c[I.d] + lg, date: c[I.d], legs });
  }
}
const pc = (x) => (100 * x).toFixed(1) + ' %', sg = (x) => (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' %';
console.log(`A) VRAIES COTES (${real.length / 3} matchs, 2019-2026) : un pari simple par sélection entre la cote minimum et ${MAXO}`);
for (const [k, name] of [['fav', 'Victoire du favori'], ['ou', 'Plus/moins de 2,5 buts']]) for (const safe of [false, true]) {
  console.log(`\n${name}${safe ? ' — championnats fiables' : ' — tous'}`);
  for (const th of TH) {
    const l = real.filter(x => x.k === k && (!safe || x.safe) && x.odds >= th && x.odds <= MAXO); if (!l.length) continue;
    const roi = (f) => { const q = l.filter(x => f(x)); return q.reduce((a, x) => a + (x.win ? f(x) - 1 : -1), 0) / q.length; };
    console.log(`  cote ≥ ${th.toFixed(2)} : ${String(l.length).padStart(6)} paris, réussite ${pc(l.filter(x => x.win).length / l.length)}, cote moy. ${(l.reduce((a, x) => a + x.odds, 0) / l.length).toFixed(2)} | rendement cote moyenne ${sg(roi(x => x.odds))}, meilleure cote ${sg(roi(x => x.max))}`);
  }
}
console.log('\nCombinés de 3 victoires de favoris le même jour (championnats fiables, vraies cotes) :');
for (const th of TH) {
  const byDay = {}; real.filter(x => x.k === 'fav' && x.day && x.odds >= th && x.odds <= MAXO).forEach(x => (byDay[x.day] ||= []).push(x));
  let n = 0, w = 0, g = 0, gm = 0;
  for (const l of Object.values(byDay)) for (let i = 0; i + 3 <= l.length; i += 3) { const c = l.slice(i, i + 3), win = c.every(x => x.win); n++; if (win) { w++; g += c.reduce((a, x) => a * x.odds, 1) - 1; gm += c.reduce((a, x) => a * (x.max || x.odds), 1) - 1; } else { g--; gm--; } }
  console.log(`  cote ≥ ${th.toFixed(2)} : ${n} coupons, ${pc(w / n)} gagnés | rendement cote moyenne ${sg(g / n)}, meilleure cote ${sg(gm / n)}`);
}
console.log(`\nB) MARCHÉS REQUIN (championnats fiables, cote estimée = cote juste x 0,93 comme dans l'appli) : la meilleure sélection de chaque match`);
for (const th of TH) {
  const legs = req.map(r => { const l = r.legs.filter(x => x.est >= th && x.win != null).sort((a, b) => b.p - a.p)[0]; return l && { ...l, day: r.day.slice(0, 10), date: r.date }; }).filter(Boolean);
  const ann = legs.reduce((a, x) => a + x.p, 0) / legs.length, hit = legs.filter(x => x.win).length / legs.length, odds = legs.reduce((a, x) => a + x.est, 0) / legs.length;
  const ret = legs.reduce((a, x) => a + (x.win ? x.est : 0), 0) / legs.length - 1;
  const byDay = {}; legs.forEach(x => (byDay[x.date] ||= []).push(x));
  let n = 0, w = 0, g = 0, co = 0;
  for (const l of Object.values(byDay)) { l.sort((a, b) => b.p - a.p); for (let i = 0; i + 3 <= l.length; i += 3) { const c = l.slice(i, i + 3), o = c.reduce((a, x) => a * x.est, 1); n++; co += o; if (c.every(x => x.win)) { w++; g += o - 1; } else g--; } }
  console.log(`  cote ≥ ${th.toFixed(2)} : ${legs.length} sélections, chance annoncée ${pc(ann)}, réussite réelle ${pc(hit)}, cote moy. ${odds.toFixed(2)}, rendement estimé ${sg(ret)}`);
  console.log(`              coupons de 3 du même jour : ${n}, gagnés ${pc(w / n)}, cote moy. ${(co / n).toFixed(2)}, rendement estimé ${sg(g / n)}`);
}
