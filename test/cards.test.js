import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreMatrix } from '../www/js/model.js';
import { cardModel, expectedCards, buildEngine, jointProb, legProbs, settleLeg, autoCombi } from '../www/js/mycombi.js';
import { settle } from '../www/js/markets.js';

test('cartons : modele, marches et reglement', () => {
  const res = [];
  for (let k = 0; k < 120; k++) res.push({ home: k % 2 ? 'Dur' : 'Propre', away: k % 2 ? 'Propre' : 'Dur', hy: k % 2 ? 4 : 1, ay: k % 2 ? 1 : 3, hr: k % 10 === 0 ? 1 : 0, ar: 0 });
  const km = cardModel(res);
  assert.ok(km.att.Dur > km.att.Propre);
  const e = expectedCards(km, 'Dur', 'Propre');
  assert.ok(e.kh > e.ka && e.pRed > 0 && e.pRed < 1);
  const pred = { home: 'Dur', away: 'Propre', lh: 1.4, la: 1.1, matrix: scoreMatrix(1.4, 1.1, -0.05) };
  const eng = buildEngine(pred, null, e);
  const p = legProbs(eng);
  assert.ok(Math.abs(p['CK_O4.5'] + p['CK_U4.5'] - 1) < 1e-9);
  assert.ok(Math.abs(p.CK_RED_Y + p.CK_RED_N - 1) < 1e-9);
  assert.equal(jointProb(eng, ['CK_RED_Y', 'CK_RED_N']), 0);
  const cb = autoCombi(eng, 0.3, 8);
  assert.ok(!cb || cb.legs.every(id => !id.startsWith('CK'))); // pas de cartons dans les MyCombi automatiques
  const r = { hg: 1, ag: 0, hy: 3, ay: 2, hr: 1, ar: 0 };
  assert.equal(settleLeg('CK_O4.5', r), true); // 3 + 1 rouge + 2 = 6 cartons
  assert.equal(settleLeg('CK_RED_N', r), false);
  assert.equal(settle('CKH_O2.5', r), 'won');
  assert.equal(settle('CK_O4.5', { hg: 1, ag: 0 }), null); // cartons inconnus
});

import { lineupAdjust, expectedGoals } from '../www/js/model.js';
test('attaquants cles : le rapport de force change, pas le total de buts', () => {
  const m = { att: { A: 1.2, B: 0.9 }, def: { A: 0.9, B: 1.1 }, base: 1.4, home: 1.1, rho: -0.05, elo: {}, games: { A: 10, B: 10 } };
  const b = expectedGoals(m, 'A', 'B'), a = expectedGoals(lineupAdjust(m, 'A', 'B', 0.4, 0), 'A', 'B');
  assert.ok(a.lh < b.lh && a.la > b.la);
  assert.ok(Math.abs((a.lh + a.la) - (b.lh + b.la)) < 1e-9);
  assert.equal(lineupAdjust(m, 'A', 'B', 0, 0), m);
});
