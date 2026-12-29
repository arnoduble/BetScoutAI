// Coupon du père de famille : un seul coupon par jour, le même pour tous les utilisateurs.
// Il est calculé chaque matin par la tâche automatique du site (scripts/pdf-coupon.mjs),
// enregistré avant le premier match dans un historique public, puis réglé avec les scores officiels.
import { computeMarkets } from './markets.js';
import { bookOdds, disagreement } from './picks.js';
import { isClosed } from './ouverture.js';
import { stratAdjust, SAFE_LEAGUES, lisible } from './strategy.js';
import { RECOUPON_MARKETS, favSideOk } from './recoupon.js';

// Formule 2 (depuis le 7/12/2026, choix de Dublé) : cote totale ~1,40 avec des matchs « sans surprise ».
// 2 paris de preference (moins de marge du bookmaker), 3 au plus ; chaque pari >= 78 % et cote reelle du bookmaker ;
// l'IA et le bookmaker doivent etre d'accord (ecart <= 6 points) : pas de match ou l'un des deux voit autre chose.
export const PDF_FORMULA = 'cote ~1,35, vrais favoris, championnats fiables';
export const PDF_LEGS = 2;             // nombre de paris vise (3 au plus si 2 ne suffisent pas)
export const PDF_MAX_LEGS = 3;
export const PDF_MIN_ODDS = 1.12;      // cote minimum par pari
export const PDF_MIN_P = 0.80;         // chance minimum par pari (test : 2 paris a 80 %+ -> coupon gagne ~76 %)
export const PDF_TARGET = [1.25, 1.50]; // cote totale visee
export const PDF_MAX_GAP = 0.06;       // ecart maximum IA / bookmaker sur le pari
// Bilan au 29/12 : le pere de famille de BetBot (resultats seulement) 7 coupons sur 8, celui de BotBet avec des
// « Plus de 1,5 buts » 6 sur 9 (2 coupons perdus a cause des buts). On ne garde que les resultats.
export const PDF_MARKETS = ['1X', 'X2', '12', '1', '2'];
export const PDF_HOUR_UTC = 9;           // 9 h à Abidjan (UTC+0)
export const PDF_LEAD = 30 * 60000;      // pas de match qui commence dans moins de 30 min
export const PDF_STAKE = 1000;           // mise fictive de l'historique (F CFA)

export const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

/** « Pas de nul » seulement sur un match ouvert : au moins 2,6 buts attendus et moins de 8 % de 0-0
 * (sur un match ferme, le nul est le grand risque : 0-0 Ceuta - Albacete le 6/12). */
export function twelveOk(pred) {
  const g = (pred?.lh || 0) + (pred?.la || 0), z = pred?.matrix?.[0]?.[0] ?? 1;
  return g >= 2.6 && z < 0.08;
}
export const PDF_MAX_12 = 1;   // au plus 1 « pas de nul » par coupon : pas 3 fois le meme risque (le nul)

/** Paris possibles d'un match, du plus probable au moins probable (cote >= 1,25, chance >= 70 %). */
export function legOptions(e) {
  if (disagreement(e.pred)) return []; // match a surprise : l'IA seule et le bookmaker ne voient pas la meme chose
  const all = computeMarkets(e.pred, e.fixture.odds || {}), closed = isClosed(e.pred, e.fixture.odds || {});
  return all.filter(m => PDF_MARKETS.includes(m.id) && favSideOk(m.id, all) && (m.id !== '12' || twelveOk(e.pred)) && !(closed && (m.id === '1' || m.id === '2')))
    .map(m => { const st = stratAdjust(m, e.pred, e.fixture.odds || {}, e.league); return st ? { m: { ...m, p: st.p }, strat: st.tags, ...bookOdds(m) } : null; }).filter(Boolean)
    // « sans surprise » : cote reelle du bookmaker, et l'IA d'accord avec elle
    .filter(o => !o.estimated && o.odds >= PDF_MIN_ODDS && o.m.p >= PDF_MIN_P && Math.abs(o.m.p - 1 / o.odds / 1.05) <= PDF_MAX_GAP)
    .sort((a, b) => b.m.p - a.m.p)
    .map(o => ({ key: e.key, league: e.league, home: e.fixture.home, away: e.fixture.away, date: e.fixture.date, marketId: o.m.id, label: o.m.label, p: o.m.p, odds: Math.round(o.odds * 100) / 100, estimated: !!o.estimated, ...(o.strat?.length ? { why: o.strat.join(' · ') } : {}) }));
}
export const bestLeg = (e) => legOptions(e)[0] || null;

/** Coupon du jour : la combinaison de 2 paris (3 au plus) la plus sure dont la cote totale tombe dans PDF_TARGET.
 * Renvoie { day, none: true } si aucune combinaison ne convient : pas de coupon plutot qu'un mauvais coupon. */
export function buildPdfCoupon(entries, now = Date.now()) {
  const day = dayKey(now), end = Date.parse(day + 'T23:59:59Z');
  const best = entries
    .filter(e => !e.pred?.sport && SAFE_LEAGUES.has(e.league) && lisible(e.pred) && e.fixture.date > now + PDF_LEAD && e.fixture.date <= end)
    .map(e => legOptions(e)[0]).filter(Boolean)
    .sort((a, b) => b.p - a.p).slice(0, 14);
  const createdAt = new Date(now).toISOString();
  let top = null;
  const consider = (legs) => {
    if (legs.filter(l => l.marketId === '12').length > PDF_MAX_12) return;
    if (new Set(legs.map(l => l.league)).size < legs.length) return; // championnats differents
    const odds = legs.reduce((x, l) => x * l.odds, 1), p = legs.reduce((x, l) => x * l.p, 1);
    if (odds < PDF_TARGET[0] || odds > PDF_TARGET[1]) return;
    if (!top || p > top.p) top = { legs, odds, p };
  };
  for (let a = 0; a < best.length; a++) for (let b = a + 1; b < best.length; b++) consider([best[a], best[b]]);
  if (!top) for (let a = 0; a < best.length; a++) for (let b = a + 1; b < best.length; b++) for (let c = b + 1; c < best.length; c++) consider([best[a], best[b], best[c]]);
  if (!top) return { day, createdAt, none: true, candidates: best.length, formula: PDF_FORMULA };
  const legs = [...top.legs].sort((x, y) => x.date - y.date);
  return { day, createdAt, legs, odds: Math.round(top.odds * 100) / 100, p: top.p, status: 'pending', formula: PDF_FORMULA };
}

/** Statut d'un coupon à partir de ses lignes ('won' | 'lost' | 'void' | 'pending'). */
export function couponStatus(c) {
  if (c.none) return 'none';
  const st = c.legs.map(l => l.status);
  if (st.includes('lost')) return 'lost';
  if (st.every(s => s === 'won' || s === 'void')) return st.every(s => s === 'void') ? 'void' : 'won';
  return 'pending';
}

/** Cote réellement payée (les lignes remboursées comptent 1). */
export const paidOdds = (c) => c.legs.reduce((x, l) => x * (l.status === 'void' ? 1 : l.odds), 1);

/** Bilan de l'historique : mise fictive de 1 000 F par coupon publié. */
export function pdfStats(history, stake = PDF_STAKE) {
  const done = history.filter(c => !c.none && ['won', 'lost', 'void'].includes(c.status));
  const won = done.filter(c => c.status === 'won').length, lost = done.filter(c => c.status === 'lost').length;
  const staked = done.filter(c => c.status !== 'void').length * stake;
  const back = done.reduce((s, c) => s + (c.status === 'won' ? stake * paidOdds(c) : c.status === 'void' ? 0 : 0), 0);
  let streak = 0;
  for (const c of [...done].sort((a, b) => b.day.localeCompare(a.day))) { if (c.status === 'won') streak++; else if (c.status === 'lost') break; }
  return { played: done.length, won, lost, rate: won + lost ? won / (won + lost) : null, staked, profit: Math.round(back - staked), streak };
}

/** Met à jour l'historique : réglages + coupon du jour (une seule fois par jour, jamais modifié ensuite). */
export function addTodayIfDue(history, coupon, now = Date.now()) {
  const day = dayKey(now);
  if (new Date(now).getUTCHours() < PDF_HOUR_UTC) return false;
  if (history.some(c => c.day === day)) return false;
  history.push(coupon);
  return true;
}
