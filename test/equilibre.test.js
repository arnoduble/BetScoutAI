import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanced } from '../www/js/ouverture.js';
import { computeMarkets, settle, WH_CORR } from '../www/js/markets.js';
import { scoreMatrix } from '../www/js/model.js';

test('match équilibré et « gagne au moins une mi-temps »', () => {
  assert.equal(balanced({ h: 3.1, d: 3.6, a: 2.0 }).fav, 'a');
  assert.equal(balanced({ h: 2.23, d: 3.43, a: 2.95 }).fav, 'h');
  assert.equal(balanced({ h: 1.5, d: 4.2, a: 6 }), null);
  const pred = { home: 'A', away: 'B', lh: 1.8, la: 0.9, matrix: scoreMatrix(1.8, 0.9) };
  const wh = computeMarkets(pred).find(m => m.id === 'WH_H');
  assert.ok(wh.p > 0.6 && wh.p < 0.97 && WH_CORR === 0.03);
  assert.equal(settle('WH_H', { hg: 1, ag: 1, hthg: 1, htag: 0 }), 'won');   // gagne la 1re mi-temps
  assert.equal(settle('WH_H', { hg: 1, ag: 2, hthg: 0, htag: 1 }), 'lost');  // 1re perdue 0-1, 2e nulle 1-1
  assert.equal(settle('WH_H', { hg: 2, ag: 1, hthg: 0, htag: 1 }), 'won');   // 2e mi-temps gagnee 2-0
});

import { likelyScore, topScores } from '../www/js/markets.js';
test('score exact : le plus probable dans le résultat prévu', () => {
  const pred = { home: 'A', away: 'B', lh: 1.25, la: 1.1, matrix: scoreMatrix(1.25, 1.1), final: { h: 0.40, d: 0.28, a: 0.32 } };
  assert.equal(topScores(pred, 1)[0].score, '1-1');          // le 1-1 sort en tete...
  const ls = likelyScore(pred); assert.equal(ls.res, 'h'); assert.ok(ls.i > ls.j); // ...mais l'appli montre une victoire
});
