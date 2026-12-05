import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleFor, regleCoupons } from '../www/js/regle.js';
import { scoreMatrix } from '../www/js/model.js';

const E = (h, a, lh, la) => ({ league: 'E0', key: h + a, fixture: { home: h, away: a, date: 1, odds: {} }, pred: { home: h, away: a, lh, la, matrix: scoreMatrix(lh, la) } });

test('règle : gros favori -> double chance du favori, match serré -> pas de nul', () => {
  const strong = ruleFor(E('A', 'B', 2.3, 0.6));
  assert.equal(strong.choice, 'dc'); assert.equal(strong.market.id, '1X');
  const away = ruleFor(E('C', 'D', 0.6, 2.2));
  assert.equal(away.market.id, 'X2');
  const tight = ruleFor(E('E', 'F', 1.6, 1.5));
  assert.equal(tight.choice, '12');
  assert.ok(Math.abs(tight.minOdds - 1 / tight.market.p) < 1e-9);
});

test('règle : coupons 3 × DC + 1 × 12, 2 × 12 et 6 × DC', () => {
  const rules = [];
  for (let i = 0; i < 7; i++) rules.push(ruleFor(E('F' + i, 'O' + i, 2.0 + i * 0.1, 0.6)));
  for (let i = 0; i < 3; i++) rules.push(ruleFor(E('S' + i, 'T' + i, 1.6, 1.5)));
  const cps = regleCoupons(rules, 1);
  assert.deepEqual(cps.map(c => c.id), ['mix', 'nd2', 'dc6']);
  assert.equal(cps[0].legs.filter(r => r.choice === '12').length, 1);
  assert.ok(cps[0].p > 0 && cps[0].p < 1);
});
