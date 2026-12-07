import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameClub } from '../www/js/euro.js';

test('noms API-Football reconnus (reglement des coupons)', () => {
  for (const [a, b] of [['Stade Brestois 29', 'Brest'], ['Vitória SC', 'Guimaraes'], ['Hamburger SV', 'Hamburg'], ['Kasımpaşa', 'Kasimpasa'], ['Sheffield Utd', 'Sheffield United'],
    ['Widzew Łódź', 'Widzew Lodz'], ['Atlanta United FC', 'Atlanta Utd'], ['Atletico Paranaense', 'Athletico-PR'], ["Queen's Park", 'Queens Park'], ['Rennes', 'Rennes']]) assert.ok(sameClub(a, b), `${a} / ${b}`);
  assert.ok(!sameClub('Brest', 'Rennes'));
});
