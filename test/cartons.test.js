import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardGrid, pTotalOver, pMoreOrEq, cardPick, teamFouls, bookedPlayers, settleCard } from '../www/js/cartons.js';

test('rubrique cartons', () => {
  const g = cardGrid(2.4, 1.8);
  assert.ok(Math.abs(g.reduce((s, x) => s + x[2], 0) - 1) < 1e-9);
  assert.ok(pTotalOver(g, 2.5) > pTotalOver(g, 4.5));
  assert.ok(pMoreOrEq(g, 'h') > pMoreOrEq(g, 'a'));
  const l = cardPick(2.4, 1.8, 'Getafe', 'Celta', 'lignes'); assert.match(l.label, /\+ de \d,5 cartons/); assert.ok(l.p >= 0.72);
  const t = cardPick(2.4, 1.8, 'Getafe', 'Celta', 'equipe'); assert.equal(t.label, 'Getafe prend plus de cartons ou autant');
  assert.ok(cardPick(2.4, 1.8, 'G', 'C', 'sur').p >= Math.max(l.p, t.p) - 1e-9);
  assert.equal(teamFouls([{ home: 'A', away: 'B', hf: 12, af: 10 }, { home: 'B', away: 'A', hf: 9, af: 14 }, { home: 'A', away: 'C', hf: 13, af: 8 }], 'A'), 13);
  assert.equal(bookedPlayers([{ n: 'X', yc: 6, ap: 12, min: 1000 }, { n: 'Y', yc: 1, ap: 12, min: 1000 }, { n: 'Z', yc: 3, ap: 2, min: 150 }])[0].name, 'X');
  assert.equal(settleCard('CK_O3.5', 2, 2), 'won'); assert.equal(settleCard('CK_HGE', 2, 2), 'won'); assert.equal(settleCard('CK_AGE', 3, 1), 'lost');
});
