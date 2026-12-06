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
