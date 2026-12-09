// 🟨 Rubrique cartons : cartons attendus par equipe (modele teste : 49,4 % annonces / 49,5 % reels sur 6 484 cas),
// paris « + de X cartons » et « equipe la plus sanctionnee (ou egalite) », fautes et joueurs les plus avertis.
const nb = (k, m, r = 8) => { let lg = 0; for (let i = 0; i < k; i++) lg += Math.log(r + i) - Math.log(i + 1); return Math.exp(lg + r * Math.log(r / (r + m)) + k * Math.log(m / (r + m))); };
const fr = (x) => String(x).replace('.', ',');

/** Loi des cartons (domicile x exterieur), loi binomiale negative comme le moteur MyCombi. */
export function cardGrid(kh, ka) {
  const g = []; let s = 0;
  for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) { const p = nb(i, kh) * nb(j, ka); g.push([i, j, p]); s += p; }
  return g.map(([i, j, p]) => [i, j, p / s]);
}
export const pTotalOver = (g, line) => g.reduce((s, [i, j, p]) => s + (i + j > line ? p : 0), 0);
/** P(l'equipe prend au moins autant de cartons que l'autre) : « victoire cartons ou nul ». */
export const pMoreOrEq = (g, side) => g.reduce((s, [i, j, p]) => s + ((side === 'h' ? i >= j : j >= i) ? p : 0), 0);

/**
 * Paris cartons d'un match. mode : 'lignes' (+ de X cartons), 'equipe' (equipe la plus sanctionnee ou egalite), 'sur' (le plus probable des deux).
 * minP : probabilite minimale pour une ligne. Renvoie { id, label, p } ou null.
 */
export function cardPick(kh, ka, H, A, mode = 'sur', minP = 0.72) {
  const g = cardGrid(kh, ka), out = [];
  if (mode !== 'equipe') {
    for (const l of [7.5, 6.5, 5.5, 4.5, 3.5, 2.5, 1.5]) { const p = pTotalOver(g, l); if (p >= minP) { out.push({ id: `CK_O${l}`, label: `+ de ${fr(l)} cartons`, p }); break; } }
  }
  if (mode !== 'lignes') {
    const side = kh >= ka ? 'h' : 'a', p = pMoreOrEq(g, side);
    out.push({ id: side === 'h' ? 'CK_HGE' : 'CK_AGE', label: `${side === 'h' ? H : A} prend plus de cartons ou autant`, p, side });
  }
  return out.sort((a, b) => b.p - a.p)[0] || null;
}

/** Moyenne de fautes commises par une equipe sur ses derniers matchs (football-data HF/AF). */
export function teamFouls(results, team, n = 10) {
  const l = results.filter(r => (r.home === team && Number.isFinite(r.hf)) || (r.away === team && Number.isFinite(r.af))).slice(-n);
  if (l.length < 3) return null;
  return l.reduce((s, r) => s + (r.home === team ? r.hf : r.af), 0) / l.length;
}

/** Joueurs les plus avertis d'une equipe (cartons par 90 minutes, 5 matchs au moins). */
export function bookedPlayers(list, max = 2) {
  if (!list) return [];
  return list.filter(p => (p.yc || 0) + (p.rc || 0) > 0 && (p.ap || 0) >= 5 && (p.min || 0) >= 300)
    .map(p => ({ name: p.n, yc: p.yc || 0, rc: p.rc || 0, fc: p.fc || 0, per90: ((p.yc || 0) + (p.rc || 0)) / (p.min / 90) }))
    .sort((a, b) => b.per90 - a.per90).slice(0, max);
}

/** Reglement d'un pari cartons (cartons jaunes + rouges de chaque equipe). */
export function settleCard(id, hc, ac) {
  if (!Number.isFinite(hc) || !Number.isFinite(ac)) return null;
  const m = String(id).match(/^CK_O([\d.]+)$/);
  if (m) return hc + ac > parseFloat(m[1]) ? 'won' : 'lost';
  if (id === 'CK_HGE') return hc >= ac ? 'won' : 'lost';
  if (id === 'CK_AGE') return ac >= hc ? 'won' : 'lost';
  return null;
}
