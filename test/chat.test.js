import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, findFixture, glossaryFor, periodRange, parseSport, norm } from '../www/js/chat.js';

test('assistant : comprend les demandes courantes', () => {
  assert.equal(parseQuery('Quels sont les paris les plus sûrs aujourd\'hui ?').intent, 'safe');
  const c = parseQuery('Fais moi un coupon de 5 matchs cote 3');
  assert.equal(c.intent, 'coupon'); assert.equal(c.n, 5); assert.equal(c.target, 3);
  assert.equal(parseQuery('donne moi un combiné cote de 2,5').target, 2.5);
  assert.equal(parseQuery('les matchs pièges').intent, 'traps');
  assert.equal(parseQuery('match truqué ?').intent, 'traps');
  assert.equal(parseQuery('BTTS ce week-end').intent, 'btts');
  assert.equal(parseQuery('c\'est quoi une montante').intent, 'glossary');
  assert.equal(parseQuery('Bonjour').intent, 'hello');
  assert.equal(parseQuery('Comment tu t\'appelles ?').intent, 'about');
  assert.equal(parseQuery('le lien de la chaîne WhatsApp').intent, 'whatsapp');
  assert.equal(parseQuery('+1.5 buts demain').intent, 'o15');
  assert.equal(parseQuery('moins de 4,5 buts').intent, 'u45');
  assert.equal(parseQuery('quels matchs nuls ?').intent, 'draws');
  assert.equal(glossaryFor(norm('c est quoi le btts')).title.startsWith('BTTS'), true);
  assert.equal(parseSport(norm('pronos NBA')), 'basket');
});

test('assistant : retrouve le match cite', () => {
  const fx = [
    { home: 'Chelsea', away: 'Crystal Palace', date: 2 }, { home: 'Man City', away: 'Leeds', date: 1 },
    { home: 'Real Madrid', away: 'Getafe', date: 3 }, { home: 'Paris SG', away: 'Lyon', date: 4 }, { home: 'Inter', away: 'Lazio', date: 5 },
  ];
  assert.equal(findFixture('analyse Chelsea Crystal Palace', fx).home, 'Chelsea');
  assert.equal(findFixture('que penses-tu de manchester city ?', fx).home, 'Man City');
  assert.equal(findFixture('pronostic du PSG', fx).home, 'Paris SG');
  assert.equal(findFixture('real madrid ce soir', fx).home, 'Real Madrid');
  assert.equal(findFixture('inter lazio', fx).home, 'Inter');
  assert.equal(findFixture('les plus sûrs aujourd hui', fx), null);
  assert.equal(findFixture('Les paris les plus sûrs aujourd\'hui', fx), null);
  assert.equal(findFixture('pronostic du Barça', [...fx, { home: 'Barcelona', away: 'Ath Madrid', date: 6 }]).home, 'Barcelona');
  assert.equal(findFixture('analyse paris saint germain', fx).home, 'Paris SG');
});

test('assistant : periodes', () => {
  const now = new Date(2026, 11, 2, 10).getTime();
  const t = periodRange('demain', now);
  assert.equal(new Date(t.from).getDate(), 3);
  assert.equal(periodRange('les plus surs', now), null);
  const we = periodRange('ce week end', now);
  assert.equal(new Date(we.from).getDay(), 6);
});
