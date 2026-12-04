import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCouponText, rebuildCoupon, matchLeg } from '../www/js/recoupon.js';
import { scoreMatrix } from '../www/js/model.js';

const COUPON = `Salzburg, Roma, Cardiff, Aston Villa,... @510,26 : Copie mon pari !

Combiné (12) :
1. Altach - Salzburg (Ven. 04/12 18:30)
   Résultat du match (t. rég) : Salzburg @ 1,75
2. Bologna - Roma (Ven. 04/12 19:45)
   Résultat du match (t. rég) : Roma @ 1,70
3. Cardiff - Lincoln (Sam. 05/12 15:00)
   Résultat du match (t. rég) : Cardiff @ 1,67
11. Ath Madrid - Betis (Dim. 06/12 20:00)
   Résultat du match (t. rég) : Ath Madrid @ 1,62
— BetBot`;

const pred = (home, away, lh, la) => ({ home, away, lh, la, matrix: scoreMatrix(lh, la) });
const entry = (league, home, away, lh, la, date) => ({ league, key: `${league}|${home}|${away}`, fixture: { home, away, date, odds: {} }, pred: pred(home, away, lh, la) });

test('coupon collé : lecture des matchs, choix et cotes', () => {
  const legs = parseCouponText(COUPON);
  assert.equal(legs.length, 4);
  assert.deepEqual(legs[0], { home: 'Altach', away: 'Salzburg', when: 'Ven. 04/12 18:30', market: 'Résultat du match (t. rég)', pick: 'Salzburg', odds: 1.75 });
  assert.equal(legs[3].home, 'Ath Madrid');
  assert.equal(legs[3].odds, 1.62);
  assert.equal(parseCouponText('Fais moi un coupon de 5 matchs'), null);
  assert.equal(parseCouponText('1. Arsenal - Chelsea'), null); // une seule ligne sans contexte de coupon
});

test('coupon collé : refait avec cote >= 1,25, retire les incertains et les introuvables', () => {
  const t = Date.now() + 86400000;
  const entries = [
    entry('AUT', 'Altach', 'Salzburg', 0.8, 2.0, t),
    entry('I1', 'Bologna', 'Roma', 1.3, 1.25, t),
    entry('SP1', 'Ath Madrid', 'Betis', 1.9, 0.7, t),
    entry('SP1', 'Real Madrid', 'Getafe', 2.2, 0.5, t),
  ];
  assert.equal(matchLeg({ home: 'Ath Madrid', away: 'Betis' }, entries).fixture.home, 'Ath Madrid');
  const r = rebuildCoupon(parseCouponText(COUPON), entries);
  assert.equal(r.missing.length, 1); // Cardiff - Lincoln absent
  assert.equal(r.kept.length + r.dropped.length, 3);
  for (const k of r.kept) {
    assert.ok(k.cand.odds >= 1.25);
    assert.ok(k.cand.market.p >= 0.65);
    assert.ok(['1X', 'X2', '12', 'BTTS_Y', 'BTTS_N', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'U4.5'].includes(k.cand.market.id));
  }
  assert.ok(r.kept.find(k => k.leg.home === 'Altach').origP > 0.5);
  assert.ok(r.p > 0 && r.p <= 1);
  assert.ok(Math.abs(r.origOdds - 1.75 * 1.70 * 1.67 * 1.62) < 1e-9);
});
