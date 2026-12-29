import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdfCoupon, couponStatus, pdfStats, addTodayIfDue, PDF_LEGS } from '../www/js/pdf.js';
import { scoreMatrix } from '../www/js/model.js';

const NOW = Date.parse('2026-12-05T09:17:00Z');
const H = 3600000;
const entry = (home, away, lh, la, date) => ({ league: 'E0', key: home + away, fixture: { home, away, date, odds: {} }, pred: { home, away, lh, la, matrix: scoreMatrix(lh, la) } });

test('père de famille (cote ~1,35) : 2 à 3 paris sûrs, vraies cotes, IA d accord avec le bookmaker', () => {
  const real = (home, away, lh, la, date) => { const e = entry(home, away, lh, la, date); const m = e.pred.matrix; let h = 0, d = 0, a = 0;
    m.forEach((r, i) => r.forEach((v, j) => { if (i > j) h += v; else if (i === j) d += v; else a += v; }));
    e.fixture.odds = { h: 1 / (h * 1.05), d: 1 / (d * 1.05), a: 1 / (a * 1.05) }; e.pred.final = { h, d, a }; return e; };
  const entries = [real('A', 'B', 2.6, 0.5, NOW + 3 * H), real('C', 'D', 2.4, 0.6, NOW + 5 * H), real('E', 'F', 2.2, 0.6, NOW + 8 * H),
    real('G', 'H', 2.5, 0.5, NOW + 10 * H), real('I', 'J', 2.5, 0.5, NOW + 20 * H), entry('K', 'L', 2.6, 0.4, NOW + 4 * H), real('M', 'N', 2.8, 0.4, NOW + 6 * H)];
  ['E0', 'SP1', 'I1', 'D1', 'F1', 'P1', 'ROU'].forEach((lg, i) => { entries[i].league = lg; });
  const c = buildPdfCoupon(entries, NOW);
  assert.ok(!c.none, 'un coupon doit sortir');
  assert.ok(c.legs.length >= 2 && c.legs.length <= 3);
  assert.ok(c.odds >= 1.25 && c.odds <= 1.5);
  for (const l of c.legs) { assert.ok(l.p >= 0.8); assert.ok(l.odds >= 1.12); assert.equal(l.estimated, false); assert.ok(!['I', 'K', 'M'].includes(l.home)); }
  assert.equal(new Set(c.legs.map(l => l.league)).size, c.legs.length);
  assert.equal(c.formula, 'cote ~1,35, vrais favoris, championnats fiables');
  for (const l of c.legs) { const e = entries.find(x => x.fixture.home === l.home); assert.ok(Math.max(e.pred.final.h, e.pred.final.a) >= 0.6); }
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

test('père de famille : seulement des paris sur le résultat, jamais sur les buts', async () => {
  const { PDF_MARKETS } = await import('../www/js/pdf.js');
  assert.deepEqual([...PDF_MARKETS].sort(), ['1', '12', '1X', '2', 'X2']);
});
