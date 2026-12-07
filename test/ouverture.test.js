import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchType, pOver25 } from '../www/js/ouverture.js';

test('match fermé / ouvert et pas de victoire sèche sur un match fermé', () => {
  const closedPred = { final: { h: 0.4, d: 0.32, a: 0.28 }, matrix: [[0.12]] };
  assert.equal(matchType(closedPred, { o25: 2.4, u25: 1.55 }).type, 'ferme');
  assert.equal(matchType({ final: { h: 0.5, d: 0.2, a: 0.3 }, matrix: [[0.03]] }, { o25: 1.5, u25: 2.6 }).type, 'ouvert');
  assert.equal(matchType({ final: { h: 0.45, d: 0.27, a: 0.28 } }, { o25: 1.95, u25: 1.85 }), null);
  assert.equal(matchType({ sport: 'hockey', final: { h: 0.5, d: 0.2, a: 0.3 } }, { o25: 2.4, u25: 1.55 }), null);
  assert.ok(Math.abs(pOver25({}, { o25: 2, u25: 2 }) - 0.5) < 1e-9);
});
