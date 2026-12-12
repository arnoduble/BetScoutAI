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

test('week-end : un même match dans 2 coupons au plus', async () => {
  const { buildWeekendCoupons, WE_MAX_USE } = await import('../www/js/weekend.js');
  const { scoreMatrix } = await import('../www/js/model.js');
  const now = Date.parse('2026-12-11T18:10:00Z'), H = 3600000, LG = ['E0', 'SP1', 'I1', 'D1', 'F1', 'P1', 'N1', 'B1', 'T1', 'G1', 'SC0', 'E2'];
  const ents = [];
  for (let i = 0; i < 24; i++) { const lh = 1.2 + (i % 6) * 0.3, la = 0.6 + (i % 4) * 0.2, m = scoreMatrix(lh, la); let h = 0, d = 0, a = 0;
    m.forEach((r, x) => r.forEach((v, y) => { if (x > y) h += v; else if (x === y) d += v; else a += v; }));
    ents.push({ league: LG[i % LG.length], key: 'w' + i, fixture: { home: 'H' + i, away: 'A' + i, date: now + (20 + i) * H, odds: { h: 1 / (h * 1.05), d: 1 / (d * 1.05), a: 1 / (a * 1.05) } }, pred: { home: 'H' + i, away: 'A' + i, lh, la, matrix: m, final: { h, d, a }, known: true } }); }
  const we = buildWeekendCoupons(ents, now);
  const cnt = {}; we.coupons.filter(c => !c.none).forEach(c => c.legs.forEach(l => { cnt[l.key] = (cnt[l.key] || 0) + 1; }));
  assert.ok(Object.values(cnt).every(n => n <= WE_MAX_USE));
  const safe = we.coupons.find(c => c.profile === 'safe');
  assert.ok(!safe.none && safe.legs.length >= 1 && safe.legs.length <= 3);
  assert.ok(safe.legs.every(l => l.p >= 0.82 && !l.estimated));
  assert.equal(new Set(safe.legs.map(l => l.league)).size, safe.legs.length);
});
