import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekendWindow, buildWeekendCoupons, addWeekendIfDue, weekendStats } from '../www/js/weekend.js';
import { scoreMatrix } from '../www/js/model.js';

test('week-end : fenêtre de publication du vendredi 18 h au samedi midi', () => {
  assert.equal(weekendWindow(Date.parse('2026-12-11T17:59:00Z')), null);
  assert.equal(weekendWindow(Date.parse('2026-12-11T18:07:00Z')).key, '2026-12-12');
  assert.equal(weekendWindow(Date.parse('2026-12-12T09:00:00Z')).key, '2026-12-12');
  assert.equal(weekendWindow(Date.parse('2026-12-12T13:00:00Z')), null);
  assert.equal(weekendWindow(Date.parse('2026-12-09T20:00:00Z')), null);
});

test('week-end : 5 coupons, uniquement des matchs du samedi et du dimanche', () => {
  const now = Date.parse('2026-12-11T18:10:00Z'), H = 3600000;
  const teams = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const entries = [];
  for (let i = 0; i < 24; i += 2) {
    const lh = 1.2 + (i % 5) * 0.35, la = 0.6 + (i % 3) * 0.3;
    entries.push({ league: 'E0', key: teams[i] + teams[i + 1], fixture: { home: teams[i], away: teams[i + 1], date: now + (8 + i * 2) * H, odds: {} }, pred: { home: teams[i], away: teams[i + 1], lh, la, matrix: scoreMatrix(lh, la) } });
  }
  entries.push({ league: 'E0', key: 'vendredi', fixture: { home: 'X', away: 'Y', date: now + 2 * H, odds: {} }, pred: { lh: 2.5, la: 0.3, matrix: scoreMatrix(2.5, 0.3) } });
  const w = buildWeekendCoupons(entries, now);
  assert.equal(w.weekend, '2026-12-12');
  assert.deepEqual(w.coupons.map(c => c.profile), ['sur70', 'safe', 'standard', 'ambitieux', 'millionnaire']);
  for (const c of w.coupons.filter(c => !c.none)) for (const l of c.legs) {
    assert.ok(l.date >= Date.parse('2026-12-12T00:00:00Z') && l.date < Date.parse('2026-12-14T00:00:00Z'));
    assert.notEqual(l.home, 'X');
  }
  const h = [];
  assert.equal(addWeekendIfDue(h, w), true);
  assert.equal(addWeekendIfDue(h, { ...w, coupons: [] }), false);
  const si = h[0].coupons.findIndex(c => c.profile === 'safe');
  h[0].coupons.forEach((c, i) => { if (!c.none) { c.legs.forEach(l => { l.status = i === si ? 'won' : 'lost'; }); c.status = i === si ? 'won' : 'lost'; } });
  const s = weekendStats(h, 'safe');
  if (!h[0].coupons[si].none) { assert.equal(s.won, 1); assert.ok(s.profit > 0); }
});
