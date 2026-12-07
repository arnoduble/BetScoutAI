import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiPick, journalSnapshot, addSnapshot, journalStats } from '../www/js/journal.js';

test('journal : pronostic IA = résultat le plus probable, ou double chance sous 50 %', () => {
  assert.equal(aiPick(0.55, 0.25, 0.20), '1');
  assert.equal(aiPick(0.2, 0.25, 0.55), '2');
  assert.equal(aiPick(0.45, 0.30, 0.25), '1X');
  assert.equal(aiPick(0.25, 0.30, 0.45), 'X2');
});

test('journal : instantané avant match, jamais remplacé, puis bilan', () => {
  const now = Date.parse('2026-12-12T09:00:00Z'), H = 3600000;
  const e = (k, t, h, d, a) => ({ league: 'E0', key: k, fixture: { home: k + 'H', away: k + 'A', date: now + t * H }, pred: { final: { h, d, a } } });
  const snap = journalSnapshot([e('a', 5, 0.6, 0.25, 0.15), e('b', 6, 0.36, 0.30, 0.34), e('c', 50, 0.5, 0.3, 0.2), e('d', 0.1, 0.5, 0.3, 0.2)], now);
  assert.deepEqual(snap.map(s => s.k), ['a', 'b']); // c trop loin, d commence dans 6 min
  const j = [];
  assert.equal(addSnapshot(j, snap), 2);
  assert.equal(addSnapshot(j, [{ ...snap[0], p: [0.1, 0.1, 0.8] }]), 0);
  assert.equal(j[0].p[0], 0.6);
  j[0].s = [2, 0]; j[1].s = [1, 1];
  const st = journalStats(j);
  assert.equal(st.total.n, 2); assert.equal(st.total.draws, 1);
  assert.equal(st.total.flagged, 1); assert.equal(st.total.flaggedDraws, 1);
  assert.equal(st.total.singleOk, 1); assert.equal(st.total.dc, 1); assert.equal(st.total.dcOk, 1);
  assert.equal(st.weeks[0].week, '2026-12-07');
});

import { mcResult } from '../www/js/journal.js';
test('journal : MyCombi IA, combiné entier et sélections', () => {
  assert.equal(mcResult([true, true]), true);
  assert.equal(mcResult([true, false, null]), false);
  assert.equal(mcResult([true, null]), null);
  const j = [{ k: 'x', t: Date.parse('2026-12-08T20:00:00Z'), p: [0.5, 0.3, 0.2], s: [2, 1], mc: { sur: { l: ['a', 'b'], p: 0.62, r: [true, true], ok: true }, equilibre: { l: ['a', 'b', 'c'], p: 0.45, r: [true, false, true], ok: false } } }];
  const st = journalStats(j);
  assert.equal(st.total.mc.sur.ok, 1); assert.equal(st.total.mc.equilibre.ok, 0);
  assert.equal(st.total.mc.equilibre.legs, 3); assert.equal(st.total.mc.equilibre.legsOk, 2);
});

import { disagreement } from '../www/js/picks.js';
test('désaccord IA / bookmaker : badge à 10 points, bilan de qui avait raison', () => {
  assert.equal(disagreement({ model: { h: 0.5, d: 0.25, a: 0.25 }, market: { h: 0.45, d: 0.28, a: 0.27 } }), null);
  const dg = disagreement({ model: { h: 0.62, d: 0.2, a: 0.18 }, market: { h: 0.48, d: 0.27, a: 0.25 } });
  assert.equal(dg.side, '1'); assert.ok(dg.gap > 0.13);
  const j = [{ k: 'a', t: Date.parse('2026-12-08T20:00:00Z'), p: [0.5, 0.3, 0.2], m: [0.62, 0.2, 0.18], b: [0.48, 0.27, 0.25], s: [2, 0] },
    { k: 'b', t: Date.parse('2026-12-08T20:00:00Z'), p: [0.5, 0.3, 0.2], m: [0.6, 0.2, 0.2], b: [0.45, 0.3, 0.25], s: [0, 1] }];
  const st = journalStats(j);
  assert.equal(st.total.dis.n, 2); assert.equal(st.total.dis.iaBetter, 1);
});

import { journalStats as jStats2 } from '../www/js/journal.js';
test('désaccords IA / bookmaker : derniers matchs et bilan en jouant le choix de l’IA', () => {
  const t = Date.parse('2026-12-01T20:00:00Z');
  const j = [{ k: 'a', lg: 'F1', h: 'Rennes', a: 'Brest', t, p: [0.5, 0.25, 0.25], m: [0.62, 0.2, 0.18], b: [0.48, 0.27, 0.25], s: [4, 3] },
    { k: 'b', lg: 'F1', h: 'Lens', a: 'Nice', t: t + 1, p: [0.5, 0.25, 0.25], m: [0.30, 0.3, 0.40], b: [0.50, 0.27, 0.23], s: [1, 0] }];
  const st = jStats2(j);
  assert.equal(st.total.dis.n, 2); assert.equal(st.total.dis.bets, 2); assert.equal(st.total.dis.won, 1);
  assert.equal(st.disRecent.length, 2); assert.equal(st.disRecent[0].h, 'Lens'); assert.equal(st.disRecent[0].ok, false); assert.equal(st.disRecent[1].ok, true);
});
