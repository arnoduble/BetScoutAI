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
