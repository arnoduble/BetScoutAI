import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montanteRuns } from '../www/js/montante.js';

const H = [
  { day: '2026-12-04', none: true }, { day: '2026-12-05', odds: 1.97, status: 'won' }, { day: '2026-12-06', odds: 1.98, status: 'lost' },
  { day: '2026-12-07', odds: 1.36, status: 'won' }, { day: '2026-12-08', odds: 1.35, status: 'lost' }, { day: '2026-12-09', odds: 1.38, status: 'won' },
  { day: '2026-12-10', none: true }, { day: '2026-12-11', odds: 1.33, status: 'lost' }, { day: '2026-12-12', odds: 1.43, status: 'won' },
  { day: '2026-12-13', odds: 1.27, status: 'won' }, { day: '2026-12-14', odds: 1.29, status: 'won' }, { day: '2026-12-15', odds: 1.3, status: 'pending' },
];

test('montante sans objectif : on remet tout, retour à 10 000 F après chaque échec', () => {
  const m = montanteRuns(H);
  assert.equal(m.runs.length, 4);
  assert.deepEqual(m.runs.map(r => r.end), ['lost', 'lost', 'lost', 'running']);
  assert.equal(m.current.paliers, 3);
  assert.equal(m.current.amount, Math.round(Math.round(Math.round(10000 * 1.43) * 1.27) * 1.29));
  assert.equal(m.current.steps.at(-1).status, 'pending');
  assert.equal(m.stats.bank, -30000);
  assert.equal(m.stats.rate, 6 / 9);
  assert.equal(m.stats.avgDays, 2);
});

test('montante avec objectif 2 paliers : on encaisse puis on repart', () => {
  const m = montanteRuns(H, { goal: 2 });
  const cashed = m.runs.filter(r => r.end === 'cashed');
  assert.equal(cashed.length, 1);
  assert.equal(cashed[0].amount, Math.round(Math.round(10000 * 1.43) * 1.27));
  assert.equal(m.current.paliers, 1); // 14/12 gagne, 15/12 en cours
  assert.equal(m.stats.bank, -30000 + cashed[0].amount - 10000);
});
