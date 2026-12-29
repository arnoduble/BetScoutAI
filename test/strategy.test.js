import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stratAdjust } from '../www/js/strategy.js';

test('moteur stratégie BotBet', () => {
  const fav = { final: { h: 0.80, d: 0.13, a: 0.07 }, matrix: [[0.03]] };
  const w = stratAdjust({ id: '1', p: 0.80 }, fav, { h: 1.2, d: 6, a: 12 });
  assert.ok(w.p > 0.83 && w.tags[0].includes('gros favori'));
  assert.equal(stratAdjust({ id: '2', p: 0.45 }, { final: { h: 0.27, d: 0.28, a: 0.45 }, matrix: [[0.07]] }, { h: 3.4, d: 3.5, a: 2.0 }), null); // match equilibre
  const closed = { final: { h: 0.40, d: 0.32, a: 0.28 }, matrix: [[0.12]] }, o = { h: 2.4, d: 3.0, a: 3.3, o25: 2.4, u25: 1.55 };
  assert.equal(stratAdjust({ id: '1', p: 0.40 }, closed, o), null);
  assert.ok(stratAdjust({ id: '12', p: 0.68 }, closed, o).p < 0.68);
  assert.ok(stratAdjust({ id: '1X', p: 0.72 }, closed, o).p > 0.72);
  assert.deepEqual(stratAdjust({ id: 'HK_ML1', p: 0.6 }, { sport: 'hockey' }), { p: 0.6, tags: [] });
});

test('buts par championnat : Bundesliga et Championship', () => {
  const pred = { final: { h: 0.45, d: 0.27, a: 0.28 }, matrix: [[0.06]] };
  assert.ok(stratAdjust({ id: 'U3.5', p: 0.62 }, pred, {}, 'D1').p < 0.62);
  assert.ok(stratAdjust({ id: 'O1.5', p: 0.80 }, pred, {}, 'D1').p > 0.80);
  assert.ok(stratAdjust({ id: 'U3.5', p: 0.74 }, pred, {}, 'E1').p > 0.74);
  assert.equal(stratAdjust({ id: 'U3.5', p: 0.74 }, pred, {}, 'F1').p, 0.74);
});

import { setAntiDraw } from '../www/js/strategy.js';
test('mode anti-nul', () => {
  const pred = { final: { h: 0.47, d: 0.27, a: 0.26 }, matrix: [[0.06]] };
  assert.equal(stratAdjust({ id: '1', p: 0.47 }, pred, {}), null);
  assert.match(stratAdjust({ id: 'DNB1', p: 0.64 }, pred, {}).tags.join(), /anti-nul/);
  setAntiDraw(false); assert.ok(stratAdjust({ id: '1', p: 0.47 }, pred, {})); setAntiDraw(true);
  assert.ok(stratAdjust({ id: '12', p: 0.71 }, pred, {}, 'I2').p < 0.71);
});

test('match lisible : vrai favori à 60 % ou plus', async () => {
  const { lisible } = await import('../www/js/strategy.js');
  assert.equal(lisible({ final: { h: 0.62, d: 0.22, a: 0.16 } }), true);
  assert.equal(lisible({ final: { h: 0.16, d: 0.22, a: 0.62 } }), true);
  assert.equal(lisible({ final: { h: 0.45, d: 0.27, a: 0.28 } }), false);
  assert.equal(lisible({ sport: 'basket', final: { h: 0.9, d: 0, a: 0.1 } }), false);
});
