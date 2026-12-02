import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targetCoupon, subCoupons } from '../www/js/picks.js';

// faux candidats : 12 matchs, plusieurs marches par match
const mk = (key, id, p, odds) => ({ key, league: 'E0', fixture: { home: 'H' + key, away: 'A' + key, date: 1 }, pred: {}, market: { id, p }, odds, estimated: false });
const cands = [];
for (let m = 0; m < 12; m++) {
  const k = 'm' + m, base = 0.55 + (m % 5) * 0.06;
  cands.push(mk(k, '1', base, 0.95 / base), mk(k, '1X', Math.min(0.95, base + 0.25), 0.95 / Math.min(0.95, base + 0.25)), mk(k, 'O1.5', 0.78, 1.22), mk(k, 'O2.5', 0.52, 1.83));
}

test('creer mon coupon : la cote totale approche la cote recherchee', () => {
  for (const [n, target] of [[4, 3], [6, 10], [8, 25]]) {
    const c = targetCoupon(cands, { n, target });
    assert.equal(c.picks.length, n);
    assert.equal(new Set(c.picks.map(x => x.key)).size, n); // 1 selection par match
    assert.ok(c.odds > target / 1.15 && c.odds < target * 1.15, `${n} matchs cote ${target} -> ${c.odds.toFixed(2)}`);
  }
});

test('sous-coupons : chance >= seuil, au plus 10, cotes decroissantes', () => {
  const c = targetCoupon(cands, { n: 8, target: 20 });
  for (const thr of [0.5, 0.6]) {
    const r = subCoupons(c.picks, thr, 10);
    assert.ok(r.subs.length > 0 && r.subs.length <= 10);
    r.subs.forEach(s => { assert.ok(s.p >= thr - 1e-9); assert.ok(s.keep.length >= 2 && s.removed.length >= 1); });
    for (let i = 1; i < r.subs.length; i++) assert.ok(r.subs[i - 1].odds >= r.subs[i].odds);
    assert.ok(r.pAny >= Math.max(...r.subs.map(s => s.p)) - 0.02);
  }
});

import { subCouponsKeep } from '../www/js/picks.js';
test('sous-coupons « garder 60 % des matchs » : 10 sous-coupons differents de 60 % des matchs', () => {
  const big = [];
  for (let m = 0; m < 30; m++) { const p = 0.45 + (m % 7) * 0.05; big.push(mk('b' + m, '1', p, 0.95 / p)); }
  const main = targetCoupon(big, { n: 30, markets: '1n2' });
  assert.equal(main.picks.length, 30);
  for (const keep of [0.6, 0.5]) {
    const r = subCouponsKeep(main.picks, keep, 10);
    assert.equal(r.subs.length, 10);
    r.subs.forEach(s => { assert.equal(s.keep.length, Math.round(30 * keep)); assert.equal(s.removed.length, 30 - Math.round(30 * keep)); });
    assert.equal(new Set(r.subs.map(s => s.keep.join(','))).size, 10);
    assert.equal(r.covered, 30); // chaque match est retire d'au moins un sous-coupon
    assert.ok(r.pAny > main.p);
  }
});

test('dose de hasard : 0 % plus sur, 100 % hasard pur, couverture toujours complete', () => {
  const big = [];
  for (let m = 0; m < 20; m++) { const p = 0.4 + (m % 9) * 0.06; big.push(mk('h' + m, '1', p, 0.95 / p)); }
  const main = targetCoupon(big, { n: 20, markets: '1n2' });
  const avg = (r) => r.subs.reduce((a, s) => a + Math.log(s.p), 0) / r.subs.length;
  const r0 = subCouponsKeep(main.picks, 0.6, 10, { hasard: 0 }), r1 = subCouponsKeep(main.picks, 0.6, 10, { hasard: 1 });
  assert.ok(avg(r0) > avg(r1)); // sans hasard, les sous-coupons sont plus surs en moyenne
  for (const r of [r0, r1, subCouponsKeep(main.picks, 0.6, 10, { hasard: 0.5, seed: 77 })]) { assert.equal(r.subs.length, 10); assert.equal(r.covered, 20); }
  const a = subCouponsKeep(main.picks, 0.6, 10, { hasard: 0.5, seed: 1 }), b = subCouponsKeep(main.picks, 0.6, 10, { hasard: 0.5, seed: 2 });
  assert.notDeepEqual(a.subs.map(s => s.keep.join()), b.subs.map(s => s.keep.join())); // nouveau tirage = autres sous-coupons
});

test('cote minimum et matchs a fort risque de nul', () => {
  const list = [];
  for (let m = 0; m < 12; m++) {
    const ph = 0.35 + m * 0.04, pd = m % 3 === 0 ? 0.31 : 0.24;
    const pred = { final: { h: ph, d: pd, a: 1 - ph - pd } };
    for (const [id, p] of [['1', ph], ['X', pd], ['2', 1 - ph - pd]]) list.push({ ...mk('d' + m, id, p, 0.95 / p), pred });
  }
  const c = targetCoupon(list, { n: 12, markets: '1n2', minOdds: 1.6 });
  assert.ok(c.picks.every(x => x.odds >= 1.6));
  assert.ok(c.picks.every(x => x.market.id === '1')); // jamais l'outsider a la place d'un favori trop peu cote
  const d = targetCoupon(list, { n: 12, markets: '1n2', minOdds: 1.6, avoidDraw: true });
  assert.ok(d.picks.every(x => x.pred.final.d < 0.28));
  assert.ok(d.picks.length < c.picks.length);
});
