import { test } from 'node:test';
import assert from 'node:assert/strict';
import { winsDistribution, elemSym, binom, systemStats, systemReturn, montanteCoupon, montantePlan } from '../www/js/systems.js';

test('distribution du nombre de gagnants', () => {
  const d = winsDistribution([0.5, 0.5]);
  assert.deepEqual(d.map(x => +x.toFixed(3)), [0.25, 0.5, 0.25]);
  assert.ok(Math.abs(winsDistribution([0.8, 0.7, 0.9]).reduce((a, b) => a + b) - 1) < 1e-12);
});

test('combinaisons', () => {
  assert.equal(binom(5, 4), 5);
  assert.equal(binom(20, 18), 190);
  assert.equal(elemSym([2, 3, 4], 2), 2 * 3 + 2 * 4 + 3 * 4);
});

test('systeme : combine classique et couverture d erreurs', () => {
  const legs = [{ p: 0.8, odds: 1.2 }, { p: 0.8, odds: 1.2 }, { p: 0.8, odds: 1.2 }, { p: 0.8, odds: 1.2 }];
  const c = systemStats(legs, 0);
  assert.equal(c.combos, 1);
  assert.ok(Math.abs(c.pAny - 0.8 ** 4) < 1e-12);
  assert.ok(Math.abs(c.allWin - 1.2 ** 4) < 1e-9);
  const s = systemStats(legs, 1);
  assert.equal(s.combos, 4);
  assert.ok(s.pAny > c.pAny);
  assert.ok(Math.abs(s.pAny - (0.8 ** 4 + 4 * 0.8 ** 3 * 0.2)) < 1e-12);
});

test('retour reel d un systeme 3 sur 4 avec une erreur', () => {
  const r = systemReturn([{ odds: 2, status: 'won' }, { odds: 2, status: 'won' }, { odds: 2, status: 'won' }, { odds: 2, status: 'lost' }], 3);
  assert.ok(Math.abs(r - 8 / 4) < 1e-12); // une seule combinaison gagnante sur 4
});

test('coupon de montante', () => {
  const c = (key, p, odds) => ({ key, odds, estimated: false, market: { p } });
  const best = montanteCoupon([c('a', 0.9, 1.2), c('b', 0.85, 1.25), c('c', 0.7, 1.5), c('a', 0.88, 1.3)], 1.5);
  assert.ok(best.odds >= 1.5);
  assert.equal(new Set(best.sels.map(s => s.key)).size, best.sels.length);
  assert.ok(Math.abs(best.p - 0.9 * 0.85) < 1e-12); // a+b : 76,5 % > 70 %
});

test('plan de montante', () => {
  const plan = montantePlan(1000, 1.5, 10, 0);
  assert.ok(Math.abs(plan[9].ret - 1000 * 1.5 ** 10) < 1e-6);
  const sec = montantePlan(1000, 1.5, 2, 0.5);
  assert.equal(sec[0].banked, 250);
  assert.equal(sec[1].stake, 1250);
});
