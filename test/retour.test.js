import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstLeg, retourInfo, adjustModel } from '../www/js/retour.js';

test('match retour : score de l’aller et correction de l’IA seule', () => {
  const D = 86400000, t = Date.parse('2027-02-25T20:00:00Z');
  const results = [{ home: 'Lille', away: 'Dortmund', hg: 2, ag: 1, date: t - 7 * D }, { home: 'Lille', away: 'Dortmund', hg: 0, ag: 0, date: t - 300 * D }];
  const leg = firstLeg(results, { home: 'Dortmund', away: 'Lille', date: t });
  assert.equal(leg.lead, -1);
  const info = retourInfo(leg);
  assert.ok(info.effect); assert.match(info.sit, /menée d'1 but/);
  const m = adjustModel({ h: 0.45, d: 0.25, a: 0.30 }, info);
  assert.ok(m.h > 0.45 && Math.abs(m.h + m.d + m.a - 1) < 1e-9);
  assert.equal(retourInfo({ hg: 0, ag: 3, lead: 3 }).effect, null);
  assert.equal(firstLeg(results, { home: 'Lille', away: 'Dortmund', date: t }), null);
});
