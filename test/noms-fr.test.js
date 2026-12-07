import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findFixture } from '../www/js/chat.js';

const D = Date.parse('2026-12-10T20:00:00Z');
const fx = [['Napoli', 'Juventus'], ['Sevilla', 'Valencia'], ['Bayern Munich', 'Koln'], ['Rangers', 'Celtic'], ['Marseille', 'Lens'], ['Sp Lisbon', 'Benfica'], ['Arsenal', 'Chelsea']]
  .map(([home, away], i) => ({ home, away, date: D + i }));
const pick = (q, o) => { const f = findFixture(q, fx, o); return f && f.home; };

test('noms en francais et fautes de frappe reconnus', () => {
  assert.equal(pick('naples'), 'Napoli');
  assert.equal(pick('naple'), 'Napoli');
  assert.equal(pick('séville valence'), 'Sevilla');
  assert.equal(pick('munich cologne'), 'Bayern Munich');
  assert.equal(pick('glasgow rangers'), 'Rangers');
  assert.equal(pick('sporting lisbonne'), 'Sp Lisbon');
  assert.equal(pick('marseil', { fuzzy: true }), 'Marseille');
  assert.equal(pick('arsnal chelse', { fuzzy: true }), 'Arsenal');
  assert.equal(pick('bonjour comment ca va'), null);
});
