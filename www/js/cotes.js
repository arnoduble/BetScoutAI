// 🔎 Détecteur de cotes trompeuses : la cote d'un bookmaker comparée à la vraie chance calculée par BotBet.
// Sert pour les coupons envoyés en capture ou collés dans le chat (format « Marché : Choix @ cote »).
//  - chance x cote >= 1,03 : 💰 cote généreuse (le bookmaker paie plus que la vraie chance)
//  - entre 0,95 et 1,03     : ✅ cote juste (marge normale du bookmaker)
//  - moins de 0,95          : ⚠️ cote piège (il paie trop peu pour le risque)
// Cote minimum à exiger : 1,03 / chance (3 % de sécurité pour l'erreur de BotBet).
import { computeMarkets } from './markets.js';
import { stratAdjust } from './strategy.js';

export const SAFETY = 1.03, TRAP = 0.95;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !['fc', 'afc', 'cf', 'sc', 'ac', 'club', 'real', 'the', 'des', 'les'].includes(w));
/** 'H', 'A' ou null : de quelle équipe du coupon parle ce texte ? */
export function sideOf(txt, leg) {
  const t = norm(txt);
  if (!t) return null;
  const score = (name) => { const w = words(name); return w.filter(x => t.includes(x)).length / (w.length || 1); };
  const h = score(leg.home), a = score(leg.away);
  if (h === a) return t.includes(norm(leg.home)) ? 'H' : t.includes(norm(leg.away)) ? 'A' : null;
  return h > a ? 'H' : 'A';
}
const sumM = (M, f) => { let s = 0; M.forEach((r, i) => r.forEach((v, j) => { if (f(i, j)) s += v; })); return s; };

/** Le pari du coupon traduit en marché BotBet : { id, label, p } ou null si BotBet ne sait pas le lire. */
export function legMarket(leg, pred, odds = {}, league = null) {
  if (!pred?.matrix) return null;
  const mk = norm(leg.market), pk = norm(leg.pick), all = computeMarkets(pred, {});
  // probabilite corrigee par les effets mesures (gros favori, petites cotes du favori...) quand la strategie l'autorise
  const byId = (id) => { const m = all.find(x => x.id === id); if (!m) return null; const st = stratAdjust(m, pred, odds, league);
    return { id, label: m.label, p: st ? st.p : m.p, ...(st?.tags?.length ? { why: st.tags.join(' · ') } : {}) }; };
  const nul = /\b(nul|x|draw)\b/.test(pk);
  // plus / moins de N buts (match ou équipe) : « + de 1,5 », « plus de 2.5 », « - de 3,5 », « moins de 4,5 »
  const ln = pk.match(/^(\+|-|plus|moins|over|under)\s*(?:de\s*)?(\d+(?:[.,]5)?)/) || pk.match(/(plus|moins|over|under) de (\d+(?:[.,]5)?)/);
  if (ln && /but|total|goal/.test(mk + ' ' + pk) && !/mi.?temps|1re|2e|corner|carton|tir/.test(mk)) {
    const over = /^(\+|plus|over)/.test(ln[1]), l = parseFloat(ln[2].replace(',', '.'));
    const suffix = mk.split(/\s-\s/).slice(1).join(' - ');
    const side = suffix ? sideOf(suffix, leg) : null;
    const f = side === 'H' ? (over ? (i) => i > l : (i) => i < l) : side === 'A' ? (over ? (i, j) => j > l : (i, j) => j < l) : (over ? (i, j) => i + j > l : (i, j) => i + j < l);
    const id = side ? `${side}_${over ? 'O' : 'U'}${l}` : `${over ? 'O' : 'U'}${l}`;
    const name = side === 'H' ? leg.home : side === 'A' ? leg.away : '';
    return byId(id) || { id, label: `${name ? name + ' : ' : ''}${over ? 'plus' : 'moins'} de ${String(l).replace('.', ',')} buts`, p: sumM(pred.matrix, f) };
  }
  if (/mi.?temps/.test(mk + ' ' + pk) && /gagne|remporte|au moins une/.test(mk + ' ' + pk)) {
    const side = sideOf(pk, leg) || sideOf(mk, leg);
    return side ? byId(side === 'H' ? 'WH_H' : 'WH_A') : null;
  }
  if (/double chance/.test(mk)) {
    const h = sideOf(pk.replace(/\b(nul|ou|x)\b/g, ' '), leg);
    if (nul && h) return byId(h === 'H' ? '1X' : 'X2');
    if (/^1x$/.test(pk)) return byId('1X');
    if (/^x2$/.test(pk)) return byId('X2');
    if (/^12$/.test(pk) || !nul) return byId('12');
    return null;
  }
  if (/rembours|draw no bet|dnb/.test(mk)) { const s = sideOf(pk, leg); return s ? byId(s === 'H' ? 'DNB1' : 'DNB2') : null; }
  if (/deux equipes|2 equipes|btts|les deux marquent/.test(mk)) return /oui|yes/.test(pk) ? byId('BTTS_Y') : /non|no/.test(pk) ? byId('BTTS_N') : null;
  if (/resultat|1x2|1n2|vainqueur|gagnant|match/.test(mk) || !mk) {
    if (/^(nul|match nul|x|draw)$/.test(pk)) return byId('X');
    const s = sideOf(pk, leg);
    return s ? byId(s === 'H' ? '1' : '2') : null;
  }
  return null;
}

/** Verdict d'une cote : { k: 'value' | 'fair' | 'trap', r, fair, min } */
export function oddsVerdict(p, odds) {
  const fair = 1 / p, min = SAFETY / p;
  if (!(odds > 1)) return { k: null, fair, min };
  const r = p * odds;
  return { k: r >= SAFETY ? 'value' : r >= TRAP ? 'fair' : 'trap', r, fair, min };
}
