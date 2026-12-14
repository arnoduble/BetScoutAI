// Calcul de tous les marchés de paris a partir de la matrice des scores.
import { scoreMatrix } from './model.js';
import { computeHockeyMarkets, settleHockey, hockeyMainTip } from './hockey.js';
import { computeBasketMarkets, settleBasket, basketMainTip } from './basket.js';
import { computeTennisMarkets, settleTennis, tennisMainTip } from './tennis.js';
import { settleLeg } from './mycombi.js';

const sumWhere = (M, f) => {
  let s = 0;
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) if (f(i, j)) s += M[i][j];
  return s;
};

export const WH_CORR = 0.03;

/** Definitions des marchés : predicat sur le score final (i = buts dom., j = buts ext.). */
export function marketDefs(H, A) {
  const d = [];
  const add = (id, group, label, f, extra = {}) => d.push({ id, group, label, f, ...extra });
  add('1', '1X2', `Victoire ${H}`, (i, j) => i > j, { odd: 'h' });
  add('X', '1X2', 'Match nul', (i, j) => i === j, { odd: 'd' });
  add('2', '1X2', `Victoire ${A}`, (i, j) => i < j, { odd: 'a' });
  add('1X', 'Double chance', `${H} ou nul`, (i, j) => i >= j, { odd: 'hd' });
  add('X2', 'Double chance', `${A} ou nul`, (i, j) => i <= j, { odd: 'ad' });
  add('12', 'Double chance', `${H} ou ${A} (pas de nul)`, (i, j) => i !== j, { odd: 'ha' });
  add('DNB1', 'Remboursé si nul', `${H} (nul remboursé)`, (i, j) => i > j, { voidIf: (i, j) => i === j });
  add('DNB2', 'Remboursé si nul', `${A} (nul remboursé)`, (i, j) => i < j, { voidIf: (i, j) => i === j });
  for (const l of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]) {
    add(`O${l}`, 'Total buts', `Plus de ${l} buts`, (i, j) => i + j > l, l === 2.5 ? { odd: 'o25' } : {});
    add(`U${l}`, 'Total buts', `Moins de ${l} buts`, (i, j) => i + j < l, l === 2.5 ? { odd: 'u25' } : {});
  }
  add('BTTS_Y', 'Les deux marquent', 'Les deux équipes marquent : Oui', (i, j) => i > 0 && j > 0);
  add('BTTS_N', 'Les deux marquent', 'Les deux équipes marquent : Non', (i, j) => !(i > 0 && j > 0));
  add('BTTS_O25', 'Combinés', 'Les deux marquent + Plus de 2.5', (i, j) => i > 0 && j > 0 && i + j > 2);
  add('1_O15', 'Combinés', `${H} gagne + Plus de 1.5`, (i, j) => i > j && i + j > 1);
  add('2_O15', 'Combinés', `${A} gagne + Plus de 1.5`, (i, j) => i < j && i + j > 1);
  // « victoire OU les deux marquent » : passe si le favori gagne, ou si le challenger marque et que le favori marque aussi
  add('W1_BTTS', 'Combinés', `${H} gagne ou les 2 marquent`, (i, j) => i > j || (i > 0 && j > 0));
  add('W2_BTTS', 'Combinés', `${A} gagne ou les 2 marquent`, (i, j) => i < j || (i > 0 && j > 0));
  add('1X_U35', 'Combinés', `${H} ou nul + Moins de 3.5`, (i, j) => i >= j && i + j < 4);
  add('X2_U35', 'Combinés', `${A} ou nul + Moins de 3.5`, (i, j) => i <= j && i + j < 4);
  add('1X_O15', 'Combinés', `${H} ou nul + Plus de 1.5`, (i, j) => i >= j && i + j > 1);
  add('X2_O15', 'Combinés', `${A} ou nul + Plus de 1.5`, (i, j) => i <= j && i + j > 1);
  for (const l of [0.5, 1.5, 2.5]) {
    add(`H_O${l}`, 'Buts par équipe', `${H} plus de ${l} buts`, (i) => i > l);
    add(`A_O${l}`, 'Buts par équipe', `${A} plus de ${l} buts`, (i, j) => j > l);
  }
  // moins de buts pour une equipe (« Total de buts - Lyon : - de 2,5 ») : paris type coupons longs a petites cotes
  for (const l of [1.5, 2.5, 3.5]) {
    add(`H_U${l}`, 'Buts par équipe', `${H} moins de ${l} buts`, (i) => i < l);
    add(`A_U${l}`, 'Buts par équipe', `${A} moins de ${l} buts`, (i, j) => j < l);
  }
  add('CS_H', 'Clean sheet', `${H} ne prend pas de but`, (i, j) => j === 0);
  add('CS_A', 'Clean sheet', `${A} ne prend pas de but`, (i) => i === 0);
  add('WTN_H', 'Clean sheet', `${H} gagne sans encaisser`, (i, j) => i > 0 && j === 0);
  add('WTN_A', 'Clean sheet', `${A} gagne sans encaisser`, (i, j) => j > 0 && i === 0);
  add('AH1-1', 'Handicap', `${H} -1 (gagne par 2 buts ou +)`, (i, j) => i - j >= 2);
  add('AH2+1', 'Handicap', `${A} +1 (ne perd pas de 2 ou +)`, (i, j) => i - j <= 1);
  add('AH2-1', 'Handicap', `${A} -1 (gagne par 2 buts ou +)`, (i, j) => j - i >= 2);
  add('AH1+1', 'Handicap', `${H} +1 (ne perd pas de 2 ou +)`, (i, j) => j - i <= 1);
  // mi-temps : environ 45 % des buts en 1re période
  add('HT1', 'Mi-temps', `${H} mène à la pause`, (i, j) => i > j, { ht: true });
  add('HTX', 'Mi-temps', 'Nul à la pause', (i, j) => i === j, { ht: true });
  add('HT2', 'Mi-temps', `${A} mène à la pause`, (i, j) => i < j, { ht: true });
  add('HT_O0.5', 'Mi-temps', 'Plus de 0.5 but en 1re MT', (i, j) => i + j > 0, { ht: true });
  add('HT_U1.5', 'Mi-temps', 'Moins de 1.5 but en 1re MT', (i, j) => i + j < 2, { ht: true });
  // gagne au moins une des deux mi-temps (test 2019-2026, 41 977 matchs : le modele sous-estime de 2 a 4 points -> +3 points)
  add('WH_H', 'Mi-temps', `${H} gagne au moins une mi-temps`, null, { wh: 'h' });
  add('WH_A', 'Mi-temps', `${A} gagne au moins une mi-temps`, null, { wh: 'a' });
  return d;
}

/**
 * Renvoie la liste des marchés : { id, group, label, p, odds }
 * odds = cote réelle bookmaker si disponible, sinon null.
 */
export function computeMarkets(pred, odds = {}) {
  if (pred.sport === 'hockey') return computeHockeyMarkets(pred, odds, pred.engine);
  if (pred.sport === 'basket') return computeBasketMarkets(pred, odds);
  if (pred.sport === 'tennis') return computeTennisMarkets(pred, odds);
  const HT = scoreMatrix(pred.lh * 0.45, pred.la * 0.45, 0), H2 = scoreMatrix(pred.lh * 0.55, pred.la * 0.55, 0);
  const pFT = sumWhere(pred.matrix, (i, j) => i === j);
  return marketDefs(pred.home, pred.away).map(m => {
    if (m.wh) { const w = m.wh === 'h' ? (i, j) => i > j : (i, j) => j > i;
      const p = Math.min(0.97, 1 - (1 - sumWhere(HT, w)) * (1 - sumWhere(H2, w)) + WH_CORR);
      return { id: m.id, group: m.group, label: m.label, p, odds: null }; }
    const M = m.ht ? HT : pred.matrix;
    let p = sumWhere(M, m.f);
    if (m.voidIf) p = p / (1 - pFT);
    // comparateur : meilleure cote du marche (tous bookmakers) quand elle est connue
    const b = odds?.best?.[m.id];
    return { id: m.id, group: m.group, label: m.label, p, odds: b ? b[0] : realOdds(m.odd, odds), ...(b ? { book: b[1] } : {}) };
  });
}

function realOdds(k, o) {
  if (!k || !o) return null;
  if (k === 'hd') return dcOdds(o.h, o.d);
  if (k === 'ad') return dcOdds(o.a, o.d);
  if (k === 'ha') return dcOdds(o.h, o.a);
  return o[k] > 1 ? o[k] : null;
}

/** Resultat d'un pari : 'won' | 'lost' | 'void' | null (données manquantes). */
export function settle(marketId, r) {
  if (String(marketId).startsWith('CK')) { const v = settleLeg(marketId, r); return v == null ? null : v ? 'won' : 'lost'; }
  if (String(marketId).startsWith('HK_')) return settleHockey(marketId, r);
  if (String(marketId).startsWith('BK_')) return settleBasket(marketId, r);
  if (String(marketId).startsWith('TN_')) return settleTennis(marketId, r);
  const def = marketDefs('', '').find(m => m.id === marketId);
  if (!def) return null;
  if (def.wh) {
    if (![r.hg, r.ag, r.hthg, r.htag].every(Number.isFinite)) return null;
    const d1 = r.hthg - r.htag, d2 = (r.hg - r.hthg) - (r.ag - r.htag), s1 = def.wh === 'h' ? d1 : -d1, s2 = def.wh === 'h' ? d2 : -d2;
    return s1 > 0 || s2 > 0 ? 'won' : 'lost';
  }
  let i = r.hg, j = r.ag;
  if (def.ht) { i = r.hthg; j = r.htag; }
  if (!Number.isFinite(i) || !Number.isFinite(j)) return null;
  if (def.voidIf && def.voidIf(i, j)) return 'void';
  return def.f(i, j) ? 'won' : 'lost';
}

function dcOdds(o1, o2) {
  if (!(o1 > 1 && o2 > 1)) return null;
  return 1 / (1 / o1 + 1 / o2);
}

/** Score le plus probable DANS le resultat prevu (le 1-1 sort souvent en tete car le nul tient sur peu de scores). */
export function likelyScore(pred) {
  const f = pred.final || {}, res = f.h >= f.d && f.h >= f.a ? 'h' : f.a >= f.d ? 'a' : 'd';
  const ok = res === 'h' ? (i, j) => i > j : res === 'a' ? (i, j) => i < j : (i, j) => i === j;
  const s = topScores(pred, 30).find(x => ok(x.i, x.j));
  return s ? { ...s, res } : null;
}

/** Scores exacts les plus probables. */
export function topScores(pred, n = 8) {
  const list = [];
  pred.matrix.forEach((row, i) => row.forEach((p, j) => list.push({ score: `${i}-${j}`, i, j, p })));
  return list.sort((a, b) => b.p - a.p).slice(0, n);
}

/** Cote juste (sans marge). */
export const fairOdds = (p) => (p > 0 ? 1 / p : Infinity);

/** Espérance de gain pour 1 unite misee. */
export const expectedValue = (p, odds) => p * odds - 1;

/** Fraction de Kelly (0 si pas de valeur). */
export function kelly(p, odds, fraction = 0.25) {
  const b = odds - 1;
  if (b <= 0) return 0;
  const f = (b * p - (1 - p)) / b;
  return Math.max(0, f * fraction);
}

/**
 * Indice de confiance 0-100 : nettete du favori, volume de données,
 * accord modèle/marche.
 */
export function confidence(pred) {
  const f = pred.final;
  const tip = mainTip(pred);
  const top = Math.max(f.h, f.d, f.a);
  // nettete du favori 1X2 + solidite du pronostic principal
  const sharp = (top - 0.33) / 0.5;
  const tipS = (tip.p - 0.5) / 0.45;
  let c = 15 + 80 * Math.max(0, 0.55 * sharp + 0.45 * tipS);
  const g = Math.min(pred.gamesHome, pred.gamesAway);
  c *= Math.min(1, 0.55 + g / 40);
  if (pred.market) {
    const dist = Math.abs(pred.model.h - pred.market.h) + Math.abs(pred.model.a - pred.market.a);
    c *= 1 - Math.min(0.35, dist);
  }
  return Math.round(Math.max(5, Math.min(97, c)));
}

/** Verdict principal : marche 1X2/DC le plus pertinent. */
export function mainTip(pred) {
  if (pred.sport === 'hockey') return hockeyMainTip(pred);
  if (pred.sport === 'basket') return basketMainTip(pred);
  if (pred.sport === 'tennis') return tennisMainTip(pred);
  const { h, d, a } = pred.final;
  if (h >= 0.55) return { code: '1', text: `Victoire ${pred.home}`, p: h };
  if (a >= 0.55) return { code: '2', text: `Victoire ${pred.away}`, p: a };
  if (h + d >= 0.7 && h > a) return { code: '1X', text: `${pred.home} ou nul`, p: h + d };
  if (a + d >= 0.7 && a > h) return { code: 'X2', text: `${pred.away} ou nul`, p: a + d };
  return { code: '12', text: 'Pas de nul', p: h + a };
}
