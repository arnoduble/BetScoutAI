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
// paris exprimes du point de vue du favori (F) et de l'outsider (O)
const BETS = {
  'Favori marque au moins 1 but (F +0,5)': { id: (fH) => fH ? 'H_O0.5' : 'A_O0.5' },
  'Favori marque 2 buts ou + (F +1,5)': { id: (fH) => fH ? 'H_O1.5' : 'A_O1.5' },
  'Outsider marque au moins 1 but (O +0,5)': { id: (fH) => fH ? 'A_O0.5' : 'H_O0.5' },
  'Favori marque 2 buts ou moins (F -2,5)': { f: (fH) => fH ? (i) => i <= 2 : (i, j) => j <= 2 },
  'Favori marque 3 buts ou moins (F -3,5)': { f: (fH) => fH ? (i) => i <= 3 : (i, j) => j <= 3 },
  'Outsider marque 1 but ou moins (O -1,5)': { f: (fH) => fH ? (i, j) => j <= 1 : (i) => i <= 1 },
  'Moins de 4,5 buts': { id: () => 'U4.5' }, 'Moins de 5,5 buts': { id: () => 'U5.5' },
  'Plus de 1,5 but': { id: () => 'O1.5' }, 'Plus de 0,5 but': { id: () => 'O0.5' },
  'Double chance du favori': { id: (fH) => fH ? '1X' : 'X2' },
  'Favori gagne au moins une mi-temps': { id: (fH) => fH ? 'WH_H' : 'WH_A' },
  'Victoire du favori': { id: (fH) => fH ? '1' : '2' },
};
const res = {}; Object.keys(BETS).forEach(k => { res[k] = []; });
let n = 0;
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), hh: ix('HTHG'), ha: ix('HTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || c[I.hh] === '' || !Number.isFinite(+c[I.hh])) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]), o = num(c[I.o]), u = num(c[I.u]); if (!H || !D || !A || !o || !u) continue;
    const t = 1 / H + 1 / D + 1 / A, fh = 1 / H / t, fa = 1 / A / t;
    const T = lamFromO25((1 / o) / (1 / o + 1 / u)), [lh, la] = lambdas(fh, fa, T);
    const M = scoreMatrix(lh, la), mk = computeMarkets({ home: 'H', away: 'A', lh, la, matrix: M }, {});
    const hg = +c[I.hg], ag = +c[I.ag], hh = +c[I.hh], ha = +c[I.ha], fH = fh >= fa, ctrl = CTRL.has(s), safe = SAFE.has(lg);
    for (const [k, b] of Object.entries(BETS)) {
      let p, ok;
      if (b.id) { const id = b.id(fH), m = mk.find(x => x.id === id); p = m.p;
        ok = id === 'WH_H' ? (hh > ha || hg - hh > ag - ha) : id === 'WH_A' ? (ha > hh || ag - ha > hg - hh)
          : ({ '1': hg > ag, '2': ag > hg, '1X': hg >= ag, X2: ag >= hg, 'U4.5': hg + ag <= 4, 'U5.5': hg + ag <= 5, 'O1.5': hg + ag >= 2, 'O0.5': hg + ag >= 1,
            'H_O0.5': hg >= 1, 'A_O0.5': ag >= 1, 'H_O1.5': hg >= 2, 'A_O1.5': ag >= 2 })[id]; }
      else { const f = b.f(fH); p = sum(M, f); ok = f(hg, ag); }
      if (p >= 0.7) res[k].push({ p, ok, ctrl, safe });
    }
    n++;
  }
}
console.log(`${n} matchs (2019-2026, 20 championnats). Paris annoncés à 70 %+ seulement (zone des cotes 1,12 - 1,40).`);
const pc = (x) => (100 * x).toFixed(1) + ' %';
const gap = (l) => { const k = l.length; if (k < 50) return null; const ann = l.reduce((s, x) => s + x.p, 0) / k, obs = l.filter(x => x.ok).length / k, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / k; return { k, ann, obs, d: obs - ann, z: (obs - ann) / se }; };
const fmt = (g) => g ? `${String(g.k).padStart(6)} | annoncé ${pc(g.ann)} réel ${pc(g.obs)} | ${(g.d >= 0 ? '+' : '') + (100 * g.d).toFixed(1)} pts${Math.abs(g.z) >= 2 ? ' *' : ''}` : '     -';
for (const [k, l] of Object.entries(res)) {
  console.log(`\n${k}`);
  for (const [lo, hi] of [[0.7, 0.8], [0.8, 0.9], [0.9, 1]]) {
    const b = l.filter(x => x.p >= lo && x.p < hi);
    console.log(`  ${Math.round(lo * 100)}-${Math.round(hi * 100)} % : tout ${fmt(gap(b))}`);
    console.log(`            réglage ${fmt(gap(b.filter(x => !x.ctrl)))} · contrôle ${fmt(gap(b.filter(x => x.ctrl)))}`);
  }
  console.log(`  80 %+ championnats fiables : ${fmt(gap(l.filter(x => x.p >= 0.8 && x.safe)))}`);
}
