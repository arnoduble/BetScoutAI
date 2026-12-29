// Coupons du week-end (Safe, Standard, Ambitieux, Millionnaire) : les mêmes pour tous les utilisateurs.
// Calculés le vendredi à partir de 18 h (Abidjan = UTC) par la tâche automatique du site, pour les matchs
// du samedi et du dimanche, enregistrés dans l'historique public et réglés avec les scores officiels.
import { candidates, buildCoupon, PROFILES, SHOWN_PROFILES } from './picks.js';
import { couponStatus, paidOdds } from './pdf.js';

export const WE_HOUR_UTC = 18;     // vendredi 18 h
export const WE_STAKE = 1000;
export const WE_MAX_USE = 2;   // un meme match dans 2 coupons du week-end au plus
const DAY = 86400000;

/** Week-end visé à l'instant t : du vendredi 18 h au samedi 12 h, c'est le week-end en cours. Renvoie null sinon. */
export function weekendWindow(t, force = false) {
  const d = new Date(t), dow = d.getUTCDay(), h = d.getUTCHours();
  // force : publication manuelle en retard (samedi apres-midi ou dimanche), seulement les matchs pas encore commences
  if (force && (dow === 6 || dow === 0)) {
    const sat = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (dow === 0 ? 1 : 0));
    return { key: new Date(sat).toISOString().slice(0, 10), from: sat, to: sat + 2 * DAY - 1 };
  }
  const ok = (dow === 5 && h >= WE_HOUR_UTC) || (dow === 6 && h < 12);
  if (!ok) return null;
  const sat = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (dow === 5 ? 1 : 0)));
  const from = sat.getTime(), to = from + 2 * DAY - 1;
  return { key: sat.toISOString().slice(0, 10), from, to };
}

const legOf = (c) => ({ key: c.key, league: c.league, home: c.fixture.home, away: c.fixture.away, date: c.fixture.date, marketId: c.market.id, label: c.market.label, p: c.market.p, odds: Math.round(c.odds * 100) / 100, estimated: !!c.estimated, ...(c.strat?.length ? { why: c.strat.join(' · ') } : {}) });

/** Les 4 coupons du week-end (football uniquement). */
export function buildWeekendCoupons(entries, now = Date.now(), force = false) {
  const w = weekendWindow(now, force);
  if (!w) return null;
  const ents = entries.filter(e => !e.pred?.sport && e.fixture.date > now + 30 * 60000 && e.fixture.date >= w.from && e.fixture.date <= w.to);
  const cands = candidates(ents);
  // variete : un meme match dans 2 coupons au plus (avant, un match rate faisait tomber les 5 coupons)
  const used = new Map();
  const coupons = PROFILES.filter(pr => SHOWN_PROFILES.includes(pr.id)).map(pr => {
    const cp = buildCoupon(cands.filter(c => (used.get(c.key) || 0) < WE_MAX_USE), pr);
    if (!cp) return { profile: pr.id, none: true };
    cp.picks.forEach(c => used.set(c.key, (used.get(c.key) || 0) + 1));
    const legs = cp.picks.map(legOf).sort((a, b) => a.date - b.date);
    return { profile: pr.id, legs, odds: Math.round(legs.reduce((x, l) => x * l.odds, 1) * 100) / 100, p: legs.reduce((x, l) => x * l.p, 1), status: 'pending' };
  });
  return { weekend: w.key, createdAt: new Date(now).toISOString(), coupons };
}

/** Ajoute le week-end s'il n'existe pas encore (jamais modifié ensuite). */
export function addWeekendIfDue(history, built) {
  if (!built || history.some(h => h.weekend === built.weekend)) return false;
  history.push(built);
  return true;
}

/** Bilan d'un profil sur tout l'historique (mise fictive de 1 000 F par coupon publié). */
export function weekendStats(history, profile, stake = WE_STAKE) {
  const done = history.map(h => h.coupons.find(c => c.profile === profile)).filter(c => c && !c.none && ['won', 'lost', 'void'].includes(c.status));
  const won = done.filter(c => c.status === 'won').length, lost = done.filter(c => c.status === 'lost').length;
  const staked = done.filter(c => c.status !== 'void').length * stake;
  const back = done.reduce((s, c) => s + (c.status === 'won' ? stake * paidOdds(c) : 0), 0);
  return { played: done.length, won, lost, rate: won + lost ? won / (won + lost) : null, profit: Math.round(back - staked) };
}

export { couponStatus };
