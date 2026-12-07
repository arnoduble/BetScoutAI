// Refaçonnage d'un coupon collé dans le chat (format « Copie mon pari ! » de Betclic / BetBot).
// Pour chaque match : on garde le marché le plus probable parmi double chance, BTTS et plus/moins de buts,
// avec une cote d'au moins 1,25. Aucun marché ne passe : le match est retiré.
import { computeMarkets } from './markets.js';
import { bookOdds } from './picks.js';
import { findFixture } from './chat.js';

export const RECOUPON_MARKETS = ['1X', 'X2', '12', 'BTTS_Y', 'BTTS_N', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'U4.5'];
export const RECOUPON_MIN_ODDS = 1.25;
export const RECOUPON_MIN_P = 0.65; // en dessous, le match est jugé trop incertain

/** Paris « du côté du favori » seulement : double chance, victoire et « victoire ou les 2 marquent » de l'outsider sont écartés. */
const SIDE = { '1': 'H', '1X': 'H', W1_BTTS: 'H', '2': 'A', 'X2': 'A', W2_BTTS: 'A' };
export function favSideOk(id, all) {
  const side = SIDE[id];
  if (!side) return true;
  const ph = all.find(m => m.id === '1')?.p ?? 0, pa = all.find(m => m.id === '2')?.p ?? 0;
  return side === (ph >= pa ? 'H' : 'A');
}

const num = (s) => parseFloat(String(s).replace(',', '.'));

/** Lit les lignes « 1. Equipe A - Equipe B (date) » puis « Marché : Choix @ cote ». Renvoie null si ce n'est pas un coupon. */
export function parseCouponText(text) {
  const lines = String(text || '').split(/\r?\n/);
  const legs = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*\d{1,2}\s*[.)]\s*(.+?)\s+[-–]\s+(.+?)\s*(?:\(([^)]*)\))?\s*$/);
    if (!m) continue;
    const next = lines[i + 1] || '';
    const pm = next.match(/^\s*(.*?)\s*:\s*(.+?)\s*@\s*([\d.,]+)\s*$/);
    legs.push({ home: m[1].trim(), away: m[2].trim(), when: (m[3] || '').trim(), market: pm ? pm[1] : '', pick: pm ? pm[2] : '', odds: pm ? num(pm[3]) : null });
  }
  if (legs.length >= 2) return legs;
  if (legs.length === 1 && /copie mon pari|simple|combin/i.test(text)) return legs;
  return null;
}

/** Cherche le match du coupon parmi les matchs à venir : les deux équipes doivent correspondre. */
export function matchLeg(leg, entries) {
  const ok = (name, f) => findFixture(name, [f]) || findFixture(name, [f], { fuzzy: true });
  // date du coupon (jj/mm) quand elle est lisible : le match doit tomber a un jour pres
  const dm = String(leg.when || '').match(/(\d{1,2})\/(\d{1,2})/);
  const near = (t) => { if (!dm) return true; const d = new Date(t); return [-1, 0, 1].some(k => { const x = new Date(d.getTime() + k * 86400000); return x.getUTCDate() === +dm[1] && x.getUTCMonth() + 1 === +dm[2]; }); };
  const found = entries.filter(e => ok(leg.home, e.fixture) && ok(leg.away, e.fixture) && near(e.fixture.date));
  found.sort((a, b) => a.fixture.date - b.fixture.date);
  return found[0] || null;
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
/** Marché du choix d'origine (1, X, 2) pour afficher sa probabilité. */
function originalId(leg) {
  const p = norm(leg.pick);
  if (!p) return null;
  if (/^(nul|match nul|draw|x)$/.test(p)) return 'X';
  if (p === norm(leg.home)) return '1';
  if (p === norm(leg.away)) return '2';
  return null;
}

/** Refait une ligne : { status: 'ok' | 'drop', cand, origP, alts } */
export function rebuildLeg(leg, entry, { minOdds = RECOUPON_MIN_ODDS, minP = RECOUPON_MIN_P } = {}) {
  const all = computeMarkets(entry.pred, entry.fixture.odds || {});
  const oid = originalId(leg);
  const origP = oid ? all.find(m => m.id === oid)?.p ?? null : null;
  const open = (entry.pred?.lh || 0) + (entry.pred?.la || 0) >= 2.6 && (entry.pred?.matrix?.[0]?.[0] ?? 1) < 0.08;
  const options = all.filter(m => RECOUPON_MARKETS.includes(m.id) && favSideOk(m.id, all) && (m.id !== '12' || open)).map(m => ({ market: m, ...bookOdds(m) }))
    .filter(o => o.odds >= minOdds).sort((a, b) => b.market.p - a.market.p);
  const best = options[0];
  if (!best || best.market.p < minP) return { status: 'drop', origP, best: best || null };
  const cand = { key: entry.key, league: entry.league, fixture: entry.fixture, market: { id: best.market.id, label: best.market.label, p: best.market.p }, odds: best.odds, estimated: best.estimated };
  return { status: 'ok', cand, origP };
}

/** Refait tout le coupon. entries = matchs à venir [{ league, fixture, pred, key }] */
export function rebuildCoupon(legs, entries, opts) {
  const kept = [], dropped = [], missing = [];
  for (const leg of legs) {
    const e = matchLeg(leg, entries);
    if (!e) { missing.push(leg); continue; }
    const r = rebuildLeg(leg, e, opts);
    if (r.status === 'ok') kept.push({ leg, ...r }); else dropped.push({ leg, entry: e, ...r });
  }
  const p = kept.reduce((a, k) => a * k.cand.market.p, 1);
  const odds = kept.reduce((a, k) => a * k.cand.odds, 1);
  const origOdds = legs.reduce((a, l) => a * (l.odds || 1), 1);
  return { kept, dropped, missing, p: kept.length ? p : 0, odds: kept.length ? odds : 0, origOdds };
}
