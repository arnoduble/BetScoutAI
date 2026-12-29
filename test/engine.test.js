import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitModel, predict, scoreMatrix, impliedProbs } from '../www/js/model.js';
import { computeMarkets, settle, kelly, topScores } from '../www/js/markets.js';
import { parseCSV, normalizeRow, parseDate, seasonCode } from '../www/js/data.js';
import { standings, backtest } from '../www/js/stats.js';
import { buildCoupon, candidates, PROFILES } from '../www/js/picks.js';

// championnat synthetique : equipes de niveaux connus, scores tires d'un Poisson
function synthLeague(seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pois = (l) => { let k = 0, p = Math.exp(-l), c = p; const u = rnd(); while (u > c && k < 10) { k++; p *= l / k; c += p; } return k; };
  const teams = ['Fort', 'Bon', 'Moyen1', 'Moyen2', 'Faible1', 'Faible2'];
  const str = { Fort: 1.8, Bon: 1.3, Moyen1: 1, Moyen2: 1, Faible1: 0.7, Faible2: 0.6 };
  const out = []; let d = Date.UTC(2025, 7, 1);
  for (let r = 0; r < 12; r++) for (const h of teams) for (const a of teams) {
    if (h === a) continue;
    d += 3600000 * 20;
    out.push({ date: d, home: h, away: a, hg: pois(1.4 * 1.15 * str[h] / str[a]), ag: pois(1.4 / 1.15 * str[a] / str[h]), hthg: 0, htag: 0, odds: {} });
  }
  return out;
}

test('la matrice des scores somme a 1', () => {
  const M = scoreMatrix(1.6, 1.1, -0.08);
  const s = M.flat().reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(s - 1) < 1e-9);
});

test('le modele retrouve la hierarchie des equipes', () => {
  const m = fitModel(synthLeague());
  const r = (t) => m.att[t] / m.def[t];
  assert.ok(r('Fort') > r('Moyen1') && r('Moyen1') > r('Faible2'));
  assert.ok(m.home > 1, 'avantage domicile positif');
  const p = predict(m, 'Fort', 'Faible2', { marketWeight: 0 });
  assert.ok(p.final.h > 0.6);
  const sum = p.final.h + p.final.d + p.final.a;
  assert.ok(Math.abs(sum - 1) < 1e-6);
});

test('les marches sont coherents', () => {
  const m = fitModel(synthLeague());
  const p = predict(m, 'Bon', 'Moyen2', {});
  const mk = Object.fromEntries(computeMarkets(p).map(x => [x.id, x.p]));
  assert.ok(Math.abs(mk['1'] + mk.X + mk['2'] - 1) < 1e-9);
  assert.ok(Math.abs(mk['O2.5'] + mk['U2.5'] - 1) < 1e-9);
  assert.ok(Math.abs(mk['1X'] - (mk['1'] + mk.X)) < 1e-9);
  assert.ok(mk['O1.5'] > mk['O2.5'] && mk['O2.5'] > mk['O3.5']);
  assert.equal(topScores(p, 3).length, 3);
});

test('les cotes du marche influencent la prediction finale', () => {
  const m = fitModel(synthLeague());
  const a = predict(m, 'Moyen1', 'Moyen2', { marketWeight: 0 });
  const b = predict(m, 'Moyen1', 'Moyen2', { marketWeight: 0.5, odds: { h: 1.5, d: 4, a: 7 } });
  assert.ok(b.final.h > a.final.h);
  const ip = impliedProbs(2, 3.5, 4);
  assert.ok(Math.abs(ip.h + ip.d + ip.a - 1) < 1e-9 && ip.margin > 0);
});

test('reglement des paris', () => {
  const r = { hg: 2, ag: 1, hthg: 0, htag: 1 };
  assert.equal(settle('1', r), 'won');
  assert.equal(settle('X2', r), 'lost');
  assert.equal(settle('O2.5', r), 'won');
  assert.equal(settle('BTTS_Y', r), 'won');
  assert.equal(settle('HT2', r), 'won');
  assert.equal(settle('DNB1', { hg: 1, ag: 1 }), 'void');
  assert.equal(settle('AH1-1', r), 'lost');
});

test('Kelly', () => {
  assert.equal(kelly(0.4, 2, 1), 0);
  assert.ok(Math.abs(kelly(0.6, 2, 1) - 0.2) < 1e-9);
});

test('lecture CSV football-data', () => {
  const csv = '﻿Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,HTHG,HTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\r\nF1,"15/08/2025",20:45,Rennes,Marseille,1,0,0,0,3.1,3.4,2.2,1.9,1.9\r\nF1,22/08/25,,Lens,Lyon,,,,,2.5,3.3,2.8,,\r\n';
  const rows = parseCSV(csv).map(normalizeRow);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].home, 'Rennes');
  assert.equal(rows[0].hg, 1);
  assert.equal(rows[0].odds.h, 3.1);
  assert.equal(rows[0].date, Date.UTC(2025, 7, 15, 20, 45));
  assert.equal(rows[1].hg, null);
  assert.equal(rows[1].date, parseDate('22/08/2025'));
  assert.deepEqual(seasonCode(new Date(Date.UTC(2026, 10, 25))), { fd: '2627', of: '2026-27' });
  assert.deepEqual(seasonCode(new Date(Date.UTC(2027, 2, 1))), { fd: '2627', of: '2026-27' });
});

test('classement et backtest', () => {
  const lg = synthLeague();
  const st = standings(lg);
  assert.equal(st.length, 6);
  assert.equal(st[0].p, 120);
  const bt = backtest(lg, { halfLife: 180, eloWeight: 0.2, marketWeight: 0 });
  assert.ok(bt.n > 50);
  assert.ok(bt.accuracy > 0.4, `precision ${bt.accuracy}`);
});

test('coupons automatiques', () => {
  const lg = synthLeague();
  const m = fitModel(lg);
  const fixtures = [['Fort', 'Faible1'], ['Bon', 'Faible2'], ['Fort', 'Moyen2'], ['Moyen1', 'Faible2'], ['Bon', 'Moyen1']];
  const LG = ['F1', 'E0', 'SP1', 'I1', 'D1'];
  const entries = fixtures.map(([h, a], i) => ({ league: LG[i], key: `k${i}`, fixture: { home: h, away: a, date: Date.now(), odds: {} }, pred: predict(m, h, a, {}) }));
  // sans vraie cote du bookmaker : pas de coupon Safe
  assert.equal(buildCoupon(candidates(entries), PROFILES.find(p => p.id === 'safe')), null);
  // profil Standard : selections sures, un pari par match
  const std = buildCoupon(candidates(entries), PROFILES.find(p => p.id === 'standard'));
  assert.ok(std && std.picks.length >= 1);
  assert.ok(std.picks.every(p => p.market.p >= 0.68));
  assert.equal(new Set(std.picks.map(p => p.key)).size, std.picks.length);
  // championnat non fiable : jamais dans le Safe
  entries.forEach(e => { e.league = 'ROU'; });
  assert.equal(buildCoupon(candidates(entries), PROFILES.find(p => p.id === 'safe')), null);
});

test('coupons : moins de buts et BTTS Non retirés, profils gardés', async () => {
  const { BANNED_COUPON_MARKETS, SHOWN_PROFILES } = await import('../www/js/picks.js');
  for (const m of ['U2.5', 'U3.5', 'U4.5', 'BTTS_N']) assert.ok(BANNED_COUPON_MARKETS.has(m));
  assert.deepEqual(SHOWN_PROFILES, ['sur70', 'safe']);
});
