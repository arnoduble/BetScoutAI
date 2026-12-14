import { test } from 'node:test';
import assert from 'node:assert/strict';
import { robotLegs, robotCycle, robotState, robotStake, robotSettle, fairWin, ROBOT_START } from '../www/js/robot.js';

const NOW = Date.parse('2026-12-14T09:17:00Z');
const H = 3600000;
// candidat au format de picks.candidates() : gros favori a domicile, cote moyenne avec 5 % de marge
const cand = (key, { league = 'E0', fairH = 0.8, p = null, id = '1', date = NOW + 5 * H, estimated = false } = {}) => {
  const d = (1 - fairH) * 0.6, a = 1 - fairH - d, m = 1.05;
  const odds = { h: 1 / (fairH * m), d: 1 / (d * m), a: 1 / (a * m) };
  const o = id === '1' ? odds.h : id === '2' ? odds.a : odds.d;
  return { key, league, fixture: { home: key + 'H', away: key + 'A', date, odds }, pred: {}, market: { id, label: id === '1' ? 'Victoire ' + key + 'H' : 'Nul', p: p ?? fairH + 0.06 }, odds: o, estimated, strat: [] };
};

test('robot : chance juste calculée sans la marge du bookmaker', () => {
  assert.ok(Math.abs(fairWin({ h: 1.25, d: 6, a: 12 }, '1') - 0.762) < 0.01);
  assert.equal(fairWin({ h: 1.25 }, '1'), null);
});

test('robot : seulement des gros favoris avec avantage, championnats fiables, cotes réelles, 45 min à 48 h', () => {
  const legs = robotLegs([
    cand('ok'),
    cand('petit', { fairH: 0.65, p: 0.75 }),            // pas un gros favori
    cand('sansav', { p: 0.78 }),                        // chance x cote < 1,01
    cand('roumanie', { league: 'ROU' }),                // championnat non fiable
    cand('estimee', { estimated: true }),               // cote estimee
    cand('nul', { id: 'X' }),                           // jamais de nul
    cand('bientot', { date: NOW + 20 * 60000 }),        // commence trop tot
    cand('loin', { date: NOW + 60 * H }),               // au-dela de 48 h
  ], NOW);
  assert.deepEqual(legs.map(l => l.key), ['ok']);
  assert.ok(legs[0].ev >= 0.01 && legs[0].fair >= 0.75);
});

test('robot : mise = quart de Kelly, plafond 2 %, rien si pas d avantage', () => {
  const st = { balance: 100000, inPlay: 0, drawdown: 0 };
  assert.equal(robotStake(0.8, 1.2, st), 0);                 // EV negatif
  const s = robotStake(0.86, 1.25, st);
  assert.ok(s > 0 && s <= 2000 && s % 50 === 0);
  assert.equal(robotStake(0.86, 1.25, { ...st, inPlay: 5000 }), 0); // deja 5 % en jeu
  assert.ok(robotStake(0.86, 1.25, { ...st, drawdown: 0.3 }) <= s / 2 + 50);
});

test('robot : un passage publie au plus 2 coupons, un match une seule fois, et note les passages vides', () => {
  const hist = {};
  const added = robotCycle(hist, [cand('a', { fairH: 0.84, p: 0.9 }), cand('b', { fairH: 0.83, p: 0.89 }), cand('c', { fairH: 0.8, p: 0.86 })], NOW);
  assert.ok(added.length >= 1 && added.length <= 2);
  const keys = added.flatMap(c => c.legs.map(l => l.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(added.every(c => c.legs.length <= 2 && c.stake >= 200 && c.status === 'pending'));
  // passage suivant : les matchs deja joues ne reviennent pas
  const again = robotCycle(hist, [cand('a', { fairH: 0.84, p: 0.9 })], NOW + 3 * H);
  assert.equal(again.length, 0);
  assert.match(hist.log.at(-1).msg, /Aucun pari/);
});

test('robot : réglage, bankroll et pause après -10 % dans la journée', () => {
  const hist = { start: ROBOT_START, coupons: [
    { t: NOW - 5 * H, legs: [{ odds: 1.3, status: 'won' }], odds: 1.3, stake: 2000, status: 'pending' },
    { t: NOW - 5 * H, legs: [{ odds: 1.2, status: 'lost' }, { odds: 1.2 }], odds: 1.44, stake: 2000, status: 'pending' },
  ] };
  assert.ok(robotSettle(hist, NOW));
  let st = robotState(hist, NOW);
  assert.equal(st.balance, 100000 + 600 - 2000);
  assert.equal(st.paused, false);
  hist.coupons.push({ t: NOW - 2 * H, legs: [{ odds: 1.2, status: 'lost' }], odds: 1.2, stake: 9000, status: 'lost', settledAt: NOW - H });
  st = robotState(hist, NOW);
  assert.equal(st.paused, true);
  assert.equal(robotCycle(hist, [cand('z', { fairH: 0.84, p: 0.9 })], NOW).length, 0);
  assert.match(hist.log.at(-1).msg, /Pause/);
});

import { requinLegs, requinCoupon } from '../www/js/robot.js';
const rq = (key, id, p, { league = 'E0', favH = true, odds = 1.15, estimated = true } = {}) => ({ key, league, fixture: { home: key + 'H', away: key + 'A', date: NOW + 6 * H, odds: {} },
  pred: { final: favH ? { h: 0.6, d: 0.25, a: 0.15 } : { h: 0.15, d: 0.25, a: 0.6 } }, market: { id, label: id, p }, odds, estimated, strat: [] });

test('robot Requin : petites cotes du côté du favori, cote 1,15 minimum, une par match', () => {
  assert.equal(requinLegs([rq('x', '1X', 0.9, { odds: 1.03 })], NOW).length, 0); // cote trop basse
  const legs = requinLegs([rq('a', 'H_O0.5', 0.88), rq('a', '1X', 0.9), rq('b', 'A_O0.5', 0.86), rq('c', 'U4.5', 0.97), rq('d', 'H_U2.5', 0.84, { league: 'ROU' }), rq('e', 'WH_H', 0.8)], NOW);
  assert.deepEqual(legs.map(l => l.key + ':' + l.marketId), ['a:1X', 'e:WH_H']); // b : outsider, c : trop sûr (cote ~1,0), d : championnat non fiable
});

test('robot Requin : coupon de 3 à 5 sélections, 40 %+ en tout, mise 1 %', () => {
  const legs = ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => ({ key: k, league: ['E0', 'SP1', 'I1', 'D1', 'F1', 'P1'][i], date: NOW + (i + 2) * H, marketId: '1X', p: 0.86, odds: 1.12 }));
  const c = requinCoupon(legs);
  assert.ok(c.legs.length >= 3 && c.legs.length <= 5 && c.p >= 0.4);
  assert.equal(requinCoupon(legs.slice(0, 2)), null);
  const hist = {};
  const added = robotCycle(hist, [], NOW, legs);
  assert.equal(added.length, 1);
  assert.equal(added[0].mode, 'requin');
  assert.equal(added[0].stake, 1000);
  assert.match(hist.log.at(-1).msg, /Requin/);
});
