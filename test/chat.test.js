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

test('assistant : guide de l appli, prenom, coupon parametre, fautes de frappe', () => {
  assert.equal(parseQuery('comment utiliser l\'appli ?').intent, 'guide');
  assert.equal(parseQuery('que sais-tu faire').intent, 'guide');
  assert.equal(parseQuery('comment créer mon coupon').intent, 'glossary');
  assert.equal(glossaryFor(norm('comment on fait les sous-coupons')).title, '🛠️ Créer mon coupon');
  assert.equal(glossaryFor(norm('c est quoi nul probable')).title.startsWith('Risque de match nul'), true);
  assert.equal(glossaryFor(norm('comment partager sur betclic')).title.startsWith('Partager'), true);
  const n = parseQuery('Je m\'appelle arnaud'); assert.equal(n.intent, 'name'); assert.equal(n.name, 'Arnaud');
  const c = parseQuery('fais moi un coupon de 30 matchs en 1N2 cote minimum 1,6 avec sous-coupons');
  assert.equal(c.intent, 'coupon'); assert.equal(c.n, 30); assert.equal(c.minOdds, 1.6); assert.equal(c.markets, '1n2'); assert.equal(c.subs, true); assert.equal(c.target, null);
  assert.equal(parseQuery('coupon de 45 matchs').n, 30);
  const fx = [{ home: 'Arsenal', away: 'Chelsea', date: 1 }];
  assert.equal(findFixture('arsnal', fx), null);
  assert.equal(findFixture('arsnal', fx, { fuzzy: true }).home, 'Arsenal');
});

test('assistant : tailles de coupon de 1 (simple) a 30', () => {
  assert.equal(parseQuery('combiné de 25').n, 25);
  assert.equal(parseQuery('un combiné de 30').intent, 'coupon');
  assert.equal(parseQuery('un combiné de 30').n, 30);
  const s = parseQuery('je veux un pari simple'); assert.equal(s.intent, 'coupon'); assert.equal(s.n, 1);
  assert.equal(parseQuery('Donne-moi une sélection de 30 sélections').n, 30);
  const big = parseQuery('coupon de 40 matchs'); assert.equal(big.n, 30); assert.equal(big.nAsked, 40);
  assert.equal(parseQuery('coupon cote 2,5').n, null);
});

test('assistant : cote visee en grands nombres', () => {
  for (const [t, v] of [['dublé je veux une sélection avec la cote de 30 000', 30000], ['coupon cote 30000', 30000], ['cote totale de 30.000', 30000], ['cote 30k', 30000], ['cote de 10 mille', 10000], ['cote 1 million', 1000000], ['cote 1000 milliards', 1e12], ['cote de 2 millions', 2000000], ['coupon cote 2,5', 2.5], ['cote 3.5', 3.5], ['combiné cote 1500 en 12 matchs', 1500]]) {
    const q = parseQuery(t); assert.equal(q.target, v, t); assert.equal(q.intent, 'coupon', t);
  }
  assert.equal(parseQuery('combiné cote 1500 en 12 matchs').n, 12);
  assert.equal(parseQuery('c est quoi une cote').intent, 'glossary');
});

import { parseAnswer } from '../www/js/chat.js';
test('assistant : nombre n importe ou, questions, reponses courtes', () => {
  const m = parseQuery('coupon mixte de 30'); assert.equal(m.n, 30);
  assert.equal(parseQuery('coupon 12 hockey').n, 12);
  assert.equal(parseQuery('coupon cote 2,5').n, null);
  assert.equal(parseQuery('fais moi un coupon').ask, true);
  assert.equal(parseQuery('je veux un combiné').ask, true);
  assert.equal(parseQuery('aide-moi à faire un coupon').ask, true);
  assert.equal(parseQuery('combiné de 5').ask, false);
  assert.equal(parseAnswer('Oui').yes, true); assert.equal(parseAnswer('non merci').no, true);
  assert.equal(parseAnswer('30 000').num, 30000); assert.equal(parseAnswer('15').num, 15); assert.equal(parseAnswer('2,5').num, 2.5);
});

test('assistant : buteur, passeur, joueur decisif', () => {
  assert.equal(parseQuery('qui va marquer ce soir').playerMode, 'g');
  assert.equal(parseQuery('les meilleurs passeurs').playerMode, 'a');
  assert.equal(parseQuery('qui fait une passe décisive').playerMode, 'a');
  assert.equal(parseQuery('les joueurs décisifs du week-end').playerMode, 'd');
  assert.equal(parseQuery('coupon de 3 joueurs décisifs').intent, 'buteurs');
});
