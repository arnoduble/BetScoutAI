import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legMarket, oddsVerdict, sideOf } from '../www/js/cotes.js';
import { scoreMatrix } from '../www/js/model.js';
import { parseCouponText } from '../www/js/recoupon.js';

const pred = { home: 'Olympique Lyonnais', away: 'Union St Gilloise', lh: 1.6, la: 1.0, matrix: scoreMatrix(1.6, 1.0) };
const legs = parseCouponText(`Copie mon pari !
1. Lyon - Union Saint-Gilloise (10/12 20:00)
   Total de buts (t. rég) - Lyon : - de 2,5 @ 1,19
2. Lyon - Union Saint-Gilloise (10/12 20:00)
   Nombre total de buts (t. rég) : + de 1,5 @ 1,22
3. Lyon - Union Saint-Gilloise (10/12 20:00)
   Double chance (t. rég) : Nul ou Union Saint-Gilloise @ 1,90
4. Lyon - Union Saint-Gilloise (10/12 20:00)
   Gagne au moins une mi-temps : Lyon @ 1,45
5. Lyon - Union Saint-Gilloise (10/12 20:00)
   Résultat du match (t. rég) : Lyon @ 1,95
6. Lyon - Union Saint-Gilloise (10/12 20:00)
   Total de buts (t. rég) - Union Saint-Gilloise : + de 0,5 @ 1,40
7. Lyon - Union Saint-Gilloise (10/12 20:00)
   Nombre total de buts (t. rég) : - de 6,5 @ 1,01`);

test('cotes : chaque pari du coupon est traduit en marché BotBet', () => {
  const ids = legs.map(l => legMarket(l, pred)?.id);
  assert.deepEqual(ids, ['H_U2.5', 'O1.5', 'X2', 'WH_H', '1', 'A_O0.5', 'U6.5']);
  assert.ok(legMarket(legs[6], pred).p > 0.97);
  assert.equal(sideOf('Union Saint-Gilloise', legs[0]), 'A');
});

test('cotes : verdict piège / juste / généreuse et cote minimum à exiger', () => {
  assert.equal(oddsVerdict(0.8, 1.3).k, 'value');
  assert.equal(oddsVerdict(0.8, 1.22).k, 'fair');
  assert.equal(oddsVerdict(0.8, 1.13).k, 'trap');
  assert.ok(Math.abs(oddsVerdict(0.8, 1.2).min - 1.2875) < 1e-9);
});
