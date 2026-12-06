import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEngine } from '../www/js/mycombi.js';
import { bestEvents } from '../www/js/event.js';
import { scoreMatrix } from '../www/js/model.js';

test('événement le plus probable : hors 1N2, cote >= 1,25, trié par probabilité', () => {
  const pred = { home: 'A', away: 'B', lh: 2.0, la: 0.8, matrix: scoreMatrix(2.0, 0.8) };
  const ev = bestEvents(buildEngine(pred, { ch: 6, ca: 4 }, null), {});
  assert.ok(ev.length > 3);
  for (const e of ev) { assert.ok(e.odds >= 1.25); assert.ok(['tot', 'btts', 'ct', 'kt'].includes(e.fam)); }
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i - 1].p >= ev[i].p);
  assert.ok(!ev.some(e => e.id === 'O0.5'));
});

import { shotModel, expectedShots, settleEvent } from '../www/js/event.js';
test('tirs : modèle par équipe, événements et réglement', () => {
  const now = Date.parse('2026-12-01T00:00:00Z'), rows = [];
  const T = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (let i = 0; i < 150; i++) { const h = T[i % 6], a = T[(i + 1 + (i % 4)) % 6]; rows.push({ date: now - (150 - i) * 86400000, home: h, away: a, hs: h === 'A' ? 20 : 12, as: a === 'A' ? 18 : 11 }); }
  const sm = shotModel(rows, now);
  const sA = expectedShots(sm, 'A', 'B'), sB = expectedShots(sm, 'B', 'C');
  assert.ok(sA.sh > sB.sh);
  const ev = bestEvents(buildEngine({ home: 'A', away: 'B', lh: 1.5, la: 1.1, matrix: scoreMatrix(1.5, 1.1) }, null, null), {}, sA);
  assert.ok(ev.some(e => e.fam === 'sh'));
  assert.equal(settleEvent('SHO24.5', { hsh: 14, ash: 11 }), true);
  assert.equal(settleEvent('SHU24.5', { hsh: 14, ash: 11 }), false);
  assert.equal(settleEvent('SHO24.5', {}), null);
  assert.equal(settleEvent('U3.5', { hg: 2, ag: 1 }), true);
});
