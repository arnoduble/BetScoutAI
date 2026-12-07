import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdfCoupon, couponStatus, pdfStats, addTodayIfDue, PDF_LEGS } from '../www/js/pdf.js';
import { scoreMatrix } from '../www/js/model.js';

const NOW = Date.parse('2026-12-05T09:17:00Z');
const H = 3600000;
const entry = (home, away, lh, la, date) => ({ league: 'E0', key: home + away, fixture: { home, away, date, odds: {} }, pred: { home, away, lh, la, matrix: scoreMatrix(lh, la) } });

test('père de famille : 3 matchs du jour, cote >= 1,25 et chance >= 70 % par ligne', () => {
  const entries = [
    entry('A', 'B', 1.8, 0.9, NOW + 3 * H), entry('C', 'D', 1.6, 1.0, NOW + 5 * H),
    entry('E', 'F', 1.5, 1.2, NOW + 8 * H), entry('G', 'H', 1.2, 1.0, NOW + 10 * H),
    entry('M', 'N', 2.4, 0.5, NOW + 6 * H), // meilleure chance < 70 % : exclu
    entry('I', 'J', 1.6, 1.0, NOW + 20 * H),  // demain : exclu
    entry('K', 'L', 1.6, 1.0, NOW + 10 * 60000), // commence dans 10 min : exclu
  ];
  const c = buildPdfCoupon(entries, NOW);
  assert.equal(c.day, '2026-12-05');
  assert.equal(c.legs.length, PDF_LEGS);
  for (const l of c.legs) { assert.ok(l.odds >= 1.25); assert.ok(l.p >= 0.7); assert.ok(!['I', 'K', 'M'].includes(l.home)); }
  assert.ok(c.legs[0].date <= c.legs[1].date && c.legs[1].date <= c.legs[2].date);
  assert.equal(c.status, 'pending');
});

test('père de famille : pas de coupon sans 3 matchs assez sûrs', () => {
  const c = buildPdfCoupon([entry('A', 'B', 1.3, 1.3, NOW + 3 * H)], NOW);
  assert.equal(c.none, true);
});

test('père de famille : un seul coupon par jour, publié à partir de 9 h', () => {
  const h = [];
  assert.equal(addTodayIfDue(h, { day: '2026-12-05' }, Date.parse('2026-12-05T08:00:00Z')), false);
  assert.equal(addTodayIfDue(h, { day: '2026-12-05' }, NOW), true);
  assert.equal(addTodayIfDue(h, { day: '2026-12-05', other: 1 }, NOW + H), false);
  assert.equal(h.length, 1);
});

test('père de famille : statut et bilan', () => {
  const leg = (status) => ({ status, odds: 1.25 });
  const won = { day: '2026-12-01', legs: [leg('won'), leg('won'), leg('void')] };
  const lost = { day: '2026-12-02', legs: [leg('won'), leg('lost'), leg(undefined)] };
  const pend = { day: '2026-12-03', legs: [leg('won'), leg(undefined), leg(undefined)] };
  assert.equal(couponStatus(won), 'won');
  assert.equal(couponStatus(lost), 'lost');
  assert.equal(couponStatus(pend), 'pending');
  for (const c of [won, lost, pend]) c.status = couponStatus(c);
  const s = pdfStats([won, lost, pend, { day: '2026-12-04', none: true }]);
  assert.equal(s.played, 2); assert.equal(s.won, 1); assert.equal(s.lost, 1);
  assert.equal(s.profit, Math.round(1000 * 1.25 * 1.25 - 2000));
});

import { twelveOk, legOptions } from '../www/js/pdf.js';
test('père de famille : « pas de nul » seulement sur un match ouvert, 1 seul par coupon', () => {
  assert.equal(twelveOk({ lh: 1.1, la: 0.9, matrix: scoreMatrix(1.1, 0.9) }), false);  // match fermé
  assert.equal(twelveOk({ lh: 1.6, la: 1.4, matrix: scoreMatrix(1.6, 1.4) }), true);
  const closed = entry('X', 'Y', 1.2, 1.0, NOW + 3 * H);
  assert.ok(!legOptions(closed).some(l => l.marketId === '12'));
  const open = []; for (let i = 0; i < 5; i++) open.push(entry('O' + i, 'P' + i, 1.75, 1.55, NOW + (2 + i) * H));
  const c = buildPdfCoupon(open, NOW);
  if (!c.none) assert.ok(c.legs.filter(l => l.marketId === '12').length <= 1);
});
