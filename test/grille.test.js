import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrille, buildWeekendGrille, settleGrille, grilleStats, doubleOf, pickOk, addGrilleIfDue } from '../www/js/grille.js';

const H = 3600000, now = Date.parse('2026-12-11T18:10:00Z');
const mk = (i, h, d, a, lg = 'F1') => ({ league: lg, key: 'k' + i, fixture: { home: 'H' + i, away: 'A' + i, date: now + (10 + i) * H, odds: { h: 1 / h, d: 1 / d, a: 1 / a } }, pred: { final: { h, d, a } } });

test('grille : 5 nuls + 7 victoires quand assez de nuls probables', () => {
  const e = [];
  for (let i = 0; i < 6; i++) e.push(mk(i, 0.36, 0.30 + i * 0.005, 0.34 - i * 0.005));
  for (let i = 6; i < 20; i++) e.push(mk(i, 0.5 + i * 0.02, 0.22, 0.28 - i * 0.02 + 0.0));
  const g = buildGrille(e, now, now + 3 * 86400000, now);
  assert.equal(g.legs.length, 12);
  assert.equal(g.draws, 5); assert.equal(g.wins, 7);
  assert.equal(g.legs.filter(l => l.pick === 'X').length, 5);
  assert.equal(g.legs.filter(l => l.dbl).length, 3);
  assert.ok(g.pSec > g.pAll);
  assert.ok(!g.fewDraws);
  assert.equal(new Set(g.legs.map(l => l.key)).size, 12);
});

test('grille : pas de nul inventé sous 28 %, 8 victoires et avertissement', () => {
  const e = [mk(0, 0.38, 0.30, 0.32), mk(1, 0.4, 0.29, 0.31)];
  for (let i = 2; i < 20; i++) e.push(mk(i, 0.6, 0.22, 0.18));
  const g = buildGrille(e, now, now + 3 * 86400000, now);
  assert.equal(g.draws, 2); assert.equal(g.wins, 8); assert.ok(g.fewDraws);
});

test('grille : Serie B, bonus de nul', () => {
  const e = [mk(0, 0.4, 0.265, 0.335, 'I2')];
  for (let i = 1; i < 12; i++) e.push(mk(i, 0.6, 0.22, 0.18));
  const g = buildGrille(e, now, now + 3 * 86400000, now);
  assert.equal(g.legs.find(l => l.league === 'I2').pick, 'X');
});

test('grille : doubles, réglage et suivi', () => {
  assert.equal(doubleOf('X', [0.4, 0.3, 0.3]), '1X');
  assert.equal(doubleOf('2', [0.2, 0.3, 0.5]), 'X2');
  assert.ok(pickOk('X', [1, 1])); assert.ok(!pickOk('1', [0, 2]));
  const e = []; for (let i = 0; i < 14; i++) e.push(mk(i, 0.4 + i * 0.02, 0.3 - i * 0.01, 0.3 - i * 0.01));
  const g = buildWeekendGrille(e, now);
  assert.equal(g.weekend, '2026-12-12');
  const hist = []; assert.ok(addGrilleIfDue(hist, g)); assert.ok(!addGrilleIfDue(hist, g));
  g.legs.forEach(l => { l.s = l.pick === 'X' ? [1, 1] : l.pick === '1' ? [2, 0] : [0, 1]; });
  g.legs[0].s = [5, 5]; if (g.legs[0].pick === 'X') g.legs[0].s = [3, 0];
  settleGrille(g);
  assert.equal(g.status, 'done'); assert.equal(g.good, g.legs.length - 1);
  const st = grilleStats(hist);
  assert.equal(st.grids, 1); assert.equal(st.best, g.legs.length - 1);
  assert.equal(st.draws.n + st.wins.n, g.legs.length);
});

import { buildFixedGrille } from '../www/js/grille.js';
test('grille imposée : chaque match reçoit 1, N ou 2, nuls limités à 5', () => {
  const e = []; for (let i = 0; i < 15; i++) e.push(mk(i, 0.38, 0.29 + (i % 3) * 0.01, 0.33 - (i % 3) * 0.01));
  const g = buildFixedGrille(e);
  assert.equal(g.legs.length, 15);
  assert.equal(g.draws, 5);
  assert.ok(g.legs.every(l => ['1', 'X', '2'].includes(l.pick)));
});
