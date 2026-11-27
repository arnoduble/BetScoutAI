import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreMatrix } from '../www/js/model.js';
import { buildEngine, jointProb, legProbs, autoCombi, settleCombi, cornerModel } from '../www/js/mycombi.js';

const pred = { home: 'Barcelone', away: 'Deportivo', lh: 2.4, la: 0.8, matrix: scoreMatrix(2.4, 0.8, -0.08) };

test('les probabilites MyCombi restent coherentes avec la matrice des scores', () => {
  const e = buildEngine(pred, { ch: 7, ca: 3 });
  const s = legProbs(e);
  let h = 0; pred.matrix.forEach((r, i) => r.forEach((p, j) => { if (i > j) h += p; }));
  assert.ok(Math.abs(s.R1 - h) < 1e-3); // ecart de troncature (scores extremes)
  assert.ok(Math.abs(s['O2.5'] + s['U2.5'] - 1) < 1e-6);
});

test('la proba jointe tient compte de la correlation', () => {
  const e = buildEngine(pred, null);
  const s = legProbs(e);
  // victoire + over 2.5 sont lies positivement
  assert.ok(jointProb(e, ['R1', 'O2.5']) > s.R1 * s['O2.5']);
  // evenements incompatibles
  assert.ok(jointProb(e, ['R1', 'R2']) < 1e-9);
  // une MT a 2+ buts implique + de 1,5 buts au total
  assert.ok(Math.abs(jointProb(e, ['M1O1.5', 'O1.5']) - s['M1O1.5']) < 1e-9);
});

test('construction automatique', () => {
  const e = buildEngine(pred, { ch: 7, ca: 3 });
  const cb = autoCombi(e, 0.4, 8);
  assert.ok(cb.legs.length >= 2 && cb.p >= 0.4);
  assert.ok(Math.abs(cb.p - jointProb(e, cb.legs)) < 1e-12);
});

test('reglement MyCombi', () => {
  const r = { hg: 3, ag: 1, hthg: 1, htag: 0, hc: 8, ac: 2 };
  assert.equal(settleCombi(['R1', 'O2.5', 'BY', 'M1O0.5', 'M2O1.5', 'CH6.5'], r), 'won');
  assert.equal(settleCombi(['R1', 'BN'], r), 'lost');
  assert.equal(settleCombi(['R1', 'CO7.5'], { hg: 2, ag: 0 }), null); // corners inconnus
});

test('modele de corners', () => {
  const res = [];
  for (let k = 0; k < 60; k++) res.push({ home: k % 2 ? 'A' : 'B', away: k % 2 ? 'B' : 'A', hc: k % 2 ? 8 : 4, ac: k % 2 ? 3 : 5 });
  const cm = cornerModel(res);
  assert.ok(cm.att.A > cm.att.B);
});
