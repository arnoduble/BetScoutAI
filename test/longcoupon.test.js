import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longLegs, longCoupon, longCoupons, chanceFor, legsFor } from '../www/js/longcoupon.js';

const NOW = Date.parse('2026-12-14T10:00:00Z'), H = 3600000;
const c = (key, id, p, odds, { league = 'E0', favH = true, estimated = true, date = NOW + 5 * H } = {}) => ({ key, league, fixture: { home: key + 'H', away: key + 'A', date }, pred: { final: favH ? { h: 0.6, a: 0.15 } : { h: 0.15, a: 0.6 } }, market: { id, label: id, p }, odds, estimated, strat: [] });

test('coupon long : une sélection par match, côté du favori, cote 1,10 minimum, fourchette du style, types choisis', () => {
  const legs = longLegs([c('a', 'H_U2.5', 0.8, 1.2), c('a', 'U4.5', 0.88, 1.08), c('b', 'A_O0.5', 0.8, 1.16), c('c', 'O1.5', 0.97, 1.02), c('d', '1X', 0.8, 1.2, { league: 'ROU' }), c('e', 'WH_H', 0.75, 1.24)], { now: NOW });
  assert.deepEqual(legs.map(l => l.key + ':' + l.marketId).sort(), ['a:H_U2.5', 'e:WH_H']);
  assert.equal(longLegs([c('a', 'WH_H', 0.75, 1.24)], { now: NOW, families: ['match'] }).length, 0);
  assert.equal(longLegs([c('a', '1X', 0.6, 1.55)], { now: NOW, style: 'moyennes' }).length, 1);
});

test('coupon long : atteint la cote visée, variantes sans match commun, chance honnête', () => {
  const legs = Array.from({ length: 60 }, (_, i) => ({ key: 'k' + i, league: 'E0', date: NOW + i * H, marketId: 'U4.5', p: 0.8, odds: 1.2, r: 0.96 }));
  const one = longCoupon(legs, 100);
  assert.ok(one.reached && one.odds >= 100 && one.legs.length === 26);
  const many = longCoupons(legs, 100, 3);
  assert.equal(many.length, 2); // 60 matchs = 2 coupons de 26
  assert.equal(new Set(many.flatMap(x => x.legs.map(l => l.key))).size, 52);
  assert.ok(chanceFor(1000, 12) > 2.5 * chanceFor(1000, 30)); // moins de selections = plus de chances
  assert.equal(legsFor(1000, 1.22), 35);
});
