import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specialKind, cornerProb, saferCornerLine, findScorer, verdict, pOver } from '../www/js/special.js';

test('coupons corners et buteurs', () => {
  assert.equal(specialKind({ market: 'Nombre total de corners', pick: '+ de 9,5' }), 'corner');
  assert.equal(specialKind({ market: 'Buteur (t. rég)', pick: 'Kylian Mbappé' }), 'scorer');
  assert.equal(specialKind({ market: 'Les 2 équipes marquent', pick: 'Oui' }), null);
  assert.equal(specialKind({ market: 'Résultat du match', pick: 'Arsenal' }), null);
  const c = cornerProb({ market: 'Corners', pick: '+ de 9,5', home: 'Arsenal', away: 'Chelsea' }, { ch: 6, ca: 4.5 }, () => false);
  assert.ok(Math.abs(c.p - pOver(10.5, 9.5)) < 1e-9 && c.over && !c.side);
  const s = saferCornerLine(c, 0.75); assert.ok(s.line < 9.5 && s.p >= 0.75);
  const sc = { home: [{ name: 'Bukayo Saka', p: 0.38 }], away: [{ name: 'Cole Palmer', p: 0.35 }] };
  assert.equal(findScorer('Cole Palmer marque', sc).name, 'Cole Palmer');
  assert.equal(findScorer('Haaland', sc), null);
  assert.equal(verdict(0.80, 1.20, 0.7).k, 'ok');
  assert.equal(verdict(0.38, 3.2, 0.4).k, 'value');
  assert.equal(verdict(0.25, 2.5, 0.4).k, 'risk');
});
