import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitModel } from '../www/js/model.js';
import { predictHockey, computeHockeyMarkets, settleHockey, buildHockeyEngine, calibrateTies, hockeyStandings, normalizeHockeyEvent } from '../www/js/hockey.js';
import { jointProb, autoCombi } from '../www/js/mycombi.js';

function league() {
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pois = (l) => { let k = 0, p = Math.exp(-l), c = p; const u = rnd(); while (u > c && k < 12) { k++; p *= l / k; c += p; } return k; };
  const teams = ['A', 'B', 'C', 'D', 'E', 'F'], str = { A: 1.4, B: 1.2, C: 1, D: 1, E: 0.85, F: 0.75 };
  const out = []; let d = Date.UTC(2025, 9, 1);
  for (let r = 0; r < 14; r++) for (const h of teams) for (const a of teams) {
    if (h === a) continue;
    d += 3600000 * 20;
    const hg = pois(3.1 * str[h] / str[a]), ag = pois(2.9 * str[a] / str[h]);
    const tie = hg === ag;
    out.push({ date: d, home: h, away: a, hg, ag, fh: hg + (tie && rnd() < 0.5 ? 1 : 0), fa: ag, p1h: 0, p1a: 0, ot: tie ? 'OT' : null });
    if (tie && out.at(-1).fh === hg) out.at(-1).fa = ag + 1;
  }
  return out;
}

test('prediction hockey coherente', () => {
  const res = league();
  const m = fitModel(res);
  calibrateTies(m, res);
  const p = predictHockey(m, 'A', 'F', { odds: { mlh: 1.5, mla: 2.7, line: 5.5, over: 1.9, under: 1.9 } });
  assert.ok(Math.abs(p.final.h + p.final.d + p.final.a - 1) < 1e-9);
  assert.ok(Math.abs(p.ml.h + p.ml.a - 1) < 1e-9);
  assert.ok(p.ml.h > 0.55);
  const mk = Object.fromEntries(computeHockeyMarkets(p, { mlh: 1.5, mla: 2.7, line: 5.5, over: 1.9, under: 1.9 }).map(x => [x.id, x]));
  assert.ok(Math.abs(mk.HK_ML1.p - p.ml.h) < 1e-3);
  assert.ok(Math.abs(mk['HK_O5.5'].p + mk['HK_U5.5'].p - 1) < 1e-9);
  assert.equal(mk.HK_ML1.odds, 1.5);
  assert.equal(mk['HK_O5.5'].odds, 1.9);
  assert.equal(mk['HK_O6.5'].odds, null);
});

test('MyCombi hockey : probabilite jointe', () => {
  const res = league();
  const p = predictHockey(fitModel(res), 'A', 'E', {});
  const e = buildHockeyEngine(p);
  const both = jointProb(e, ['HK_ML1', 'HK_O5.5']);
  assert.ok(both > 0 && both < jointProb(e, ['HK_ML1']));
  assert.ok(jointProb(e, ['HK_ML1', 'HK_ML2']) < 1e-12);
  const cb = autoCombi(e, 0.4, 6);
  assert.ok(!cb || cb.p >= 0.4);
});

test('reglement hockey (prolongation, handicap, periode)', () => {
  const r = { hg: 2, ag: 2, fh: 3, fa: 2, p1h: 1, p1a: 0, ot: 'OT' };
  assert.equal(settleHockey('HK_X', r), 'won');
  assert.equal(settleHockey('HK_ML1', r), 'won');
  assert.equal(settleHockey('HK_PL1-', r), 'lost');
  assert.equal(settleHockey('HK_PL2+', r), 'won');
  assert.equal(settleHockey('HK_O4.5', r), 'won');
  assert.equal(settleHockey('HK_RO4.5', r), 'lost');
  assert.equal(settleHockey('HK_P11', r), 'won');
});

test('classement NHL et evenement ESPN', () => {
  const st = hockeyStandings([{ date: 1, home: 'A', away: 'B', hg: 2, ag: 2, fh: 2, fa: 3, ot: 'SO' }]);
  assert.equal(st.find(x => x.team === 'B').pts, 2);
  assert.equal(st.find(x => x.team === 'A').pts, 1);
  const ev = { id: '1', date: '2026-11-30T18:00Z', status: { type: { completed: true, detail: 'Final/OT' } }, competitions: [{ competitors: [
    { homeAway: 'home', score: '3', team: { displayName: 'Home' }, linescores: [{ value: 1 }, { value: 1 }, { value: 0 }, { value: 1 }] },
    { homeAway: 'away', score: '2', team: { displayName: 'Away' }, linescores: [{ value: 0 }, { value: 2 }, { value: 0 }, { value: 0 }] }] }] };
  const m = normalizeHockeyEvent(ev, 'NHL');
  assert.deepEqual([m.hg, m.ag, m.fh, m.fa, m.p1h, m.ot], [2, 2, 3, 2, 1, 'OT']);
});
