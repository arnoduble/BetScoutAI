import { test } from 'node:test';
import assert from 'node:assert/strict';
import { americanToDecimal, normalizeEspnEvent } from '../www/js/data.js';
import { canon, matchClubs } from '../www/js/euro.js';

test('cotes americaines -> decimales', () => {
  assert.equal(americanToDecimal('+160'), 2.6);
  assert.ok(Math.abs(americanToDecimal('-125') - 1.8) < 1e-9);
  assert.equal(americanToDecimal(null), null);
});

test('evenement ESPN', () => {
  const ev = { id: '1', date: '2026-12-08T20:00Z', status: { type: { state: 'post', completed: true } }, season: { slug: 'league-phase' },
    competitions: [{ competitors: [{ homeAway: 'home', score: '2', team: { displayName: 'AS Roma' } }, { homeAway: 'away', score: '1', team: { displayName: 'Sporting CP' } }],
      odds: [{ overUnder: 2.5, moneyline: { home: { close: { odds: '-120' } }, away: { close: { odds: '+300' } }, draw: { close: { odds: '+260' } } },
        total: { over: { close: { odds: '-110' } }, under: { close: { odds: '-110' } } } }] }] };
  const m = normalizeEspnEvent(ev, 'UCL');
  assert.equal(m.home, 'AS Roma'); assert.equal(m.hg, 2); assert.equal(m.ag, 1);
  assert.equal(m.odds.a, 4); assert.ok(m.odds.o25 > 1.9);
  ev.status.type = { state: 'pre', completed: false };
  assert.equal(normalizeEspnEvent(ev, 'UCL').hg, null);
});

test('correspondance des noms de clubs', () => {
  assert.equal(canon('Man City'), canon('Manchester City'));
  assert.equal(canon('Paris SG'), canon('Paris Saint-Germain'));
  assert.equal(canon('Sp Lisbon'), canon('Sporting CP'));
  assert.equal(canon('Ath Madrid'), canon('Atlético Madrid'));
  assert.equal(canon("Nott'm Forest"), canon('Nottingham Forest'));
  assert.equal(canon('Inter'), canon('Internazionale'));
  assert.equal(canon('Milan'), canon('AC Milan'));
  const mk = (teams) => ({ teams, games: Object.fromEntries(teams.map(t => [t, 10])), att: Object.fromEntries(teams.map(t => [t, 1])), def: Object.fromEntries(teams.map(t => [t, 1])), elo: {} });
  const links = matchClubs(['AEK Athens', 'AEK Larnaca', 'Real Madrid', 'Real Betis', 'Feyenoord Rotterdam'],
    { G1: mk(['AEK', 'PAOK']), SP1: mk(['Real Madrid', 'Betis']), N1: mk(['Feyenoord']) });
  assert.equal(links['AEK Athens'].team, 'AEK');
  assert.equal(links['AEK Larnaca'], undefined);
  assert.equal(links['Real Betis'].team, 'Betis');
  assert.equal(links['Feyenoord Rotterdam'].team, 'Feyenoord');
});
