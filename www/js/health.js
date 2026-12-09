// 🩺 Sante de l'IA : controle qualite automatique a partir du journal (pronostics enregistres AVANT les matchs).
// Pour chaque famille de paris, on compare ce qui etait annonce (probabilite moyenne) a ce qui est arrive.
// Une alerte n'est levee que si l'ecart ne peut pas etre du hasard : au moins 100 cas ET ecart >= 2 fois la marge d'erreur.
// Correction automatique prudente : seulement vers le bas (l'IA etait trop confiante), plafonnee a 10 points ;
// si l'ecart depasse 10 points, la famille est retiree des coupons automatiques jusqu'a ce qu'elle redevienne fiable.
export const HEALTH_MIN_N = 100, HEALTH_Z = 2, HEALTH_MAX_CORR = 0.10;
const outcome = (j) => (j.s[0] > j.s[1] ? '1' : j.s[0] < j.s[1] ? '2' : 'X');
const EV_LABEL = { tot: 'Total de buts', btts: 'Les 2 équipes marquent', ct: 'Corners', kt: 'Cartons', sh: 'Tirs' };
const MC_LABEL = { sur: 'MyCombi IA Sûr', equilibre: 'MyCombi IA Équilibré', audacieux: 'MyCombi IA Audacieux' };

/** Pari de l'IA sur un match : 1N2 sec si un resultat depasse 50 %, sinon double chance. */
function pick(j) {
  const [h, d, a] = j.p, m = Math.max(h, d, a), o = outcome(j);
  if (m > 0.5) { const k = m === h ? '1' : m === a ? '2' : 'X'; return { fam: '1n2', p: m, ok: k === o }; }
  return h >= a ? { fam: 'dc', p: h + d, ok: o !== '2' } : { fam: 'dc', p: a + d, ok: o !== '1' };
}

export function groupStat(key, label, rows) {
  const n = rows.length;
  if (!n) return null;
  const ann = rows.reduce((s, r) => s + r.p, 0) / n, obs = rows.filter(r => r.ok).length / n;
  const se = Math.sqrt(rows.reduce((s, r) => s + r.p * (1 - r.p), 0)) / n || 0.01;
  const z = (obs - ann) / se;
  let status = n < HEALTH_MIN_N ? 'wait' : z <= -HEALTH_Z ? 'bad' : z >= HEALTH_Z ? 'good' : 'ok';
  const gap = obs - ann, corr = status === 'bad' ? Math.max(-HEALTH_MAX_CORR, gap) : 0;
  const excluded = status === 'bad' && gap < -HEALTH_MAX_CORR;
  return { key, label, n, ann: +ann.toFixed(3), obs: +obs.toFixed(3), z: +z.toFixed(2), status, corr: +corr.toFixed(3), excluded };
}

/** Rapport complet a partir des lignes du journal dont le score est connu. */
export function healthReport(done, leagueName = (c) => c) {
  const out = [];
  const picks = done.filter(j => Array.isArray(j.s) && j.p).map(j => ({ ...pick(j), lg: j.lg }));
  out.push(groupStat('1n2', 'Pronostic 1N2 (favori à plus de 50 %)', picks.filter(x => x.fam === '1n2')));
  out.push(groupStat('dc', 'Double chance', picks.filter(x => x.fam === 'dc')));
  const ev = done.filter(j => j.ev && typeof j.ev.ok === 'boolean');
  for (const f of Object.keys(EV_LABEL)) out.push(groupStat('ev:' + f, EV_LABEL[f], ev.filter(j => j.ev.f === f).map(j => ({ p: j.ev.p, ok: j.ev.ok }))));
  for (const k of Object.keys(MC_LABEL)) out.push(groupStat('mc:' + k, MC_LABEL[k], done.map(j => j.mc?.[k]).filter(c => c && typeof c.ok === 'boolean').map(c => ({ p: c.p, ok: c.ok }))));
  const lgs = [...new Set(picks.map(x => x.lg))];
  for (const lg of lgs) out.push(groupStat('lg:' + lg, leagueName(lg), picks.filter(x => x.lg === lg)));
  const groups = out.filter(Boolean);
  return { updated: new Date().toISOString(), cases: picks.length, groups,
    alerts: groups.filter(g => g.status === 'bad').map(g => g.key) };
}

// ---- application dans l'appli (coupons automatiques) ----
let H = null;
export function setHealth(h) { H = h && Array.isArray(h.groups) ? Object.fromEntries(h.groups.map(g => [g.key, g])) : null; }
/** Famille de sante d'un marche de coupon (picks.js). */
export function marketFam(id) {
  if (id === '1' || id === '2' || id === 'N') return '1n2';
  if (id === '1X' || id === 'X2' || id === '12') return 'dc';
  if (/^[OU]\d/.test(id)) return 'ev:tot';
  if (/^BTTS/.test(id)) return 'ev:btts';
  return null;
}
/** Probabilite corrigee, ou null si la famille (ou le championnat) est retiree des coupons. */
export function healthAdjust(p, fam, league = null) {
  if (!H) return p;
  const g = fam && H[fam], l = league && H['lg:' + league];
  if (g?.excluded || l?.excluded) return null;
  return Math.max(0.01, p + (g?.corr || 0) + (l?.corr || 0));
}
export const healthOn = () => !!H;
