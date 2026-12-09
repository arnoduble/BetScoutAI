import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupStat, healthReport, setHealth, healthAdjust, marketFam } from '../www/js/health.js';

test('santé de l’IA : détection prudente et correction plafonnée', () => {
  const rows = (n, p, rate) => Array.from({ length: n }, (_, i) => ({ p, ok: i < Math.round(n * rate) }));
  assert.equal(groupStat('x', 'x', rows(50, 0.72, 0.40)).status, 'wait');           // trop peu de cas
  assert.equal(groupStat('x', 'x', rows(200, 0.72, 0.70)).status, 'ok');           // dans la marge
  const bad = groupStat('x', 'x', rows(200, 0.72, 0.62));
  assert.equal(bad.status, 'bad'); assert.equal(bad.corr, -0.1); assert.equal(bad.excluded, false);
  const worse = groupStat('x', 'x', rows(200, 0.72, 0.50));
  assert.ok(worse.excluded && worse.corr === -0.1);
  assert.equal(groupStat('x', 'x', rows(300, 0.60, 0.70)).status, 'good');         // jamais corrige vers le haut
  const j = Array.from({ length: 150 }, (_, i) => ({ lg: 'E0', p: [0.7, 0.2, 0.1], s: i % 2 ? [1, 0] : [0, 1], ev: { f: 'ct', p: 0.72, ok: i % 3 === 0 } }));
  const H = healthReport(j);
  const ct = H.groups.find(g => g.key === 'ev:ct'); assert.ok(ct.excluded);
  setHealth(H);
  assert.equal(healthAdjust(0.72, 'ev:ct'), null);
  assert.equal(marketFam('O2.5'), 'ev:tot'); assert.equal(marketFam('1X'), 'dc');
  setHealth(null); assert.equal(healthAdjust(0.72, 'ev:ct'), 0.72);
});
