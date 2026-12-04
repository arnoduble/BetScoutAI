import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../www/js/chat.js';
import { settle, computeMarkets } from '../www/js/markets.js';
import { scoreMatrix } from '../www/js/model.js';

test('Dublé : nouvelles demandes (BTTS non, score exact, anti-nul, victoire ou les 2 marquent)', () => {
  assert.equal(parseQuery('BTTS non ce week-end').intent, 'bttsn');
  assert.equal(parseQuery('coupon les deux équipes ne marquent pas').intent, 'bttsn');
  assert.equal(parseQuery('coupon BTTS oui de 5 matchs').intent, 'btts');
  assert.equal(parseQuery('coupon BTTS oui de 5 matchs').n, 5);
  assert.equal(parseQuery('score exact ce soir').intent, 'score');
  assert.equal(parseQuery('quel score pour PSG Lyon').intent, 'score');
  assert.equal(parseQuery('coupon anti nul de 4 matchs').intent, 'antinul');
  assert.equal(parseQuery('victoire ou les 2 équipes marquent').intent, 'antinul');
  assert.equal(parseQuery('un coupon qui évite les nuls').intent, 'antinul');
  assert.equal(parseQuery('match nul probable').intent, 'draws');
});

test('« victoire ou les 2 marquent » : ne perd que sur 0-0 ou victoire du challenger sans encaisser', () => {
  const r = (hg, ag) => settle('W1_BTTS', { hg, ag });
  assert.equal(r(1, 0), 'won'); assert.equal(r(3, 2), 'won'); assert.equal(r(1, 1), 'won'); assert.equal(r(1, 2), 'won');
  assert.equal(r(0, 0), 'lost'); assert.equal(r(0, 1), 'lost'); assert.equal(r(0, 2), 'lost');
  const m = computeMarkets({ home: 'A', away: 'B', lh: 1.8, la: 1.0, matrix: scoreMatrix(1.8, 1.0) }, {});
  const p = (id) => m.find(x => x.id === id).p;
  assert.ok(p('W1_BTTS') > p('1') && p('W1_BTTS') > p('BTTS_Y'));
});
