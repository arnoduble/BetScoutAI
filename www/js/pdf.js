// Coupon du père de famille : un seul coupon par jour, le même pour tous les utilisateurs.
// Il est calculé chaque matin par la tâche automatique du site (scripts/pdf-coupon.mjs),
// enregistré avant le premier match dans un historique public, puis réglé avec les scores officiels.
import { computeMarkets } from './markets.js';
import { bookOdds } from './picks.js';
import { RECOUPON_MARKETS, favSideOk } from './recoupon.js';

export const PDF_LEGS = 3;
export const PDF_MIN_ODDS = 1.25;
export const PDF_MIN_P = 0.70;
export const PDF_HOUR_UTC = 9;           // 9 h à Abidjan (UTC+0)
export const PDF_LEAD = 30 * 60000;      // pas de match qui commence dans moins de 30 min
export const PDF_STAKE = 1000;           // mise fictive de l'historique (F CFA)

export const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

/** Meilleur pari d'un match : le plus probable parmi double chance, BTTS, plus/moins de buts, cote >= 1,25. */
export function bestLeg(e) {
  const all = computeMarkets(e.pred, e.fixture.odds || {});
  const opts = all.filter(m => RECOUPON_MARKETS.includes(m.id) && favSideOk(m.id, all))
    .map(m => ({ m, ...bookOdds(m) })).filter(o => o.odds >= PDF_MIN_ODDS).sort((a, b) => b.m.p - a.m.p);
  const o = opts[0];
  if (!o) return null;
  return { key: e.key, league: e.league, home: e.fixture.home, away: e.fixture.away, date: e.fixture.date, marketId: o.m.id, label: o.m.label, p: o.m.p, odds: Math.round(o.odds * 100) / 100, estimated: !!o.estimated };
}

/** Coupon du jour à partir des matchs à venir. Renvoie { day, none: true } s'il n'y a pas 3 matchs assez sûrs. */
export function buildPdfCoupon(entries, now = Date.now()) {
  const day = dayKey(now), end = Date.parse(day + 'T23:59:59Z');
  const legs = entries
    .filter(e => !e.pred?.sport && e.fixture.date > now + PDF_LEAD && e.fixture.date <= end)
    .map(bestLeg).filter(l => l && l.p >= PDF_MIN_P)
    .sort((a, b) => b.p - a.p);
  const seen = new Set(), pick = [];
  for (const l of legs) {
    const k = l.home + '|' + l.away;
    if (seen.has(k)) continue;
    seen.add(k); pick.push(l);
    if (pick.length === PDF_LEGS) break;
  }
  const createdAt = new Date(now).toISOString();
  if (pick.length < PDF_LEGS) return { day, createdAt, none: true, candidates: legs.length };
  pick.sort((a, b) => a.date - b.date);
  const odds = Math.round(pick.reduce((x, l) => x * l.odds, 1) * 100) / 100;
  const p = pick.reduce((x, l) => x * l.p, 1);
  return { day, createdAt, legs: pick, odds, p, status: 'pending' };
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
