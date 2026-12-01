import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitBasket, predictBasket, computeBasketMarkets, settleBasket, buildBasketEngine, Phi } from '../www/js/basket.js';
import { fitTennis, predictTennis, computeTennisMarkets, settleTennis, buildTennisEngine } from '../www/js/tennis.js';
import { jointProb } from '../www/js/mycombi.js';

function nba() {
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = () => { let u = 0; for (let i = 0; i < 12; i++) u += rnd(); return u - 6; };
  const str = { A: 8, B: 4, C: 0, D: -3, E: -9 }, T = Object.keys(str), out = []; let d = Date.UTC(2025, 9, 20);
  for (let r = 0; r < 12; r++) for (const h of T) for (const a of T) {
    if (h === a) continue; d += 3600e3 * 12;
    const mar = 2 + str[h] - str[a] + 12 * n(), tot = 225 + 18 * n();
    let hg = Math.round((tot + mar) / 2), ag = Math.round((tot - mar) / 2); if (hg === ag) hg++;
    out.push({ date: d, home: h, away: a, hg, ag, fh: hg, fa: ag, h1h: Math.round(hg / 2), h1a: Math.round(ag / 2) });
  }
  return out;
}

test('basket : modele, marches et reglement', () => {
  const m = fitBasket(nba(), { refDate: Date.UTC(2026, 5, 1) });
  const p = predictBasket(m, 'A', 'E', { marketWeight: 0 });
  assert.ok(p.ml.h > 0.75 && p.mu > 8);
  assert.ok(Math.abs(Phi(0) - 0.5) < 1e-6);
  const odds = { mlh: 1.3, mla: 3.6, spread: -10.5, sph: 1.9, spa: 1.9, line: 226.5, over: 1.9, under: 1.9 };
  const p2 = predictBasket(m, 'A', 'E', { odds });
  const mk = computeBasketMarkets(p2, odds);
  const g = (id) => mk.find(x => x.id === id);
  assert.ok(Math.abs(g('BK_ML1').p + g('BK_ML2').p - 1) < 0.01);
  assert.equal(g('BK_SP_-10.5').odds, 1.9);
  assert.ok(Math.abs(g('BK_O_226.5').p + g('BK_U_226.5').p - 1) < 1e-6);
  const e = buildBasketEngine(p2, odds);
  assert.ok(jointProb(e, ['BK_ML1', 'BK_SP_-10.5']) <= jointProb(e, ['BK_ML1']) + 1e-9);
  const r = { hg: 112, ag: 100, h1h: 50, h1a: 55 };
  assert.equal(settleBasket('BK_SP_-10.5', r), 'won');
  assert.equal(settleBasket('BK_U_226.5', r), 'won');
  assert.equal(settleBasket('BK_H1_1', r), 'lost');
});

test('tennis : Elo, sets et reglement', () => {
  const res = []; let d = 1;
  for (let i = 0; i < 40; i++) res.push({ date: d++, home: 'Fort', away: 'Faible', winner: 1, status: 'F', hg: 2, ag: 0 });
  const m = fitTennis(res);
  const p = predictTennis(m, 'Fort', 'Faible', { bestOf: 3 });
  assert.ok(p.ml.h > 0.8 && p.pSet > 0.5);
  const mk = Object.fromEntries(computeTennisMarkets(p).map(x => [x.id, x.p]));
  assert.ok(Math.abs(mk.TN_W1 - p.ml.h) < 1e-9);
  assert.ok(Math.abs(mk['TN_S2-0'] + mk['TN_S2-1'] + mk['TN_S0-2'] + mk['TN_S1-2'] - 1) < 1e-9);
  const p5 = predictTennis(m, 'Fort', 'Faible', { bestOf: 5 });
  assert.equal(buildTennisEngine(p5).cells.reduce((a, c) => a + c.p, 0).toFixed(9), '1.000000000');
  const r = { status: 'F', hg: 2, ag: 1, sets: [[4, 6], [6, 3], [6, 2]], bestOf: 3 };
  assert.equal(settleTennis('TN_W1', r), 'won');
  assert.equal(settleTennis('TN_FS1', r), 'lost');
  assert.equal(settleTennis('TN_TO2.5', r), 'won');
  assert.equal(settleTennis('TN_W1', { ...r, status: 'R' }), 'void');
});
