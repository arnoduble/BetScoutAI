// Quels evenements arrivent le plus souvent pour un profil de cotes donne ?
// Profil des captures : favori entre 1,85 et 2,30 / nul 3,30 a 3,70 / outsider 2,90 a 3,90 (cotes moyennes du marche).
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const sets = { 'Favori à DOMICILE (comme Hambourg - Schalke)': [], 'Favori à l\'EXTÉRIEUR (comme Palace - Man United, Elche - Séville)': [] };
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { hg: ix('FTHG'), ag: ix('FTAG'), hh: ix('HTHG'), ha: ix('HTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), o: pick('Avg>2.5', 'BbAv>2.5') };
  for (const ln of L.slice(1)) {
    const c = ln.split(','); if (c[I.hg] === '' || !Number.isFinite(+c[I.hg]) || c[I.hh] === '' || !Number.isFinite(+c[I.hh])) continue;
    const H = num(c[I.H]), D = num(c[I.D]), A = num(c[I.A]); if (!H || !D || !A || D < 3.3 || D > 3.7) continue;
    const m = { hg: +c[I.hg], ag: +c[I.ag], hh: +c[I.hh], ha: +c[I.ha] };
    if (H >= 1.85 && H <= 2.30 && A >= 2.9 && A <= 3.9) sets['Favori à DOMICILE (comme Hambourg - Schalke)'].push({ ...m, f: 'H' });
    else if (A >= 1.85 && A <= 2.30 && H >= 2.9 && H <= 3.9) sets['Favori à l\'EXTÉRIEUR (comme Palace - Man United, Elche - Séville)'].push({ ...m, f: 'A' });
  }
}
const EV = {
  'Plus de 0,5 but': m => m.hg + m.ag >= 1, 'Plus de 1,5 but': m => m.hg + m.ag >= 2, 'Plus de 2,5 buts': m => m.hg + m.ag >= 3,
  'Moins de 3,5 buts': m => m.hg + m.ag <= 3, 'Moins de 4,5 buts': m => m.hg + m.ag <= 4,
  'Favori ou nul': m => (m.f === 'H' ? m.hg >= m.ag : m.ag >= m.hg), 'Pas de nul (12)': m => m.hg !== m.ag, 'Victoire du favori': m => (m.f === 'H' ? m.hg > m.ag : m.ag > m.hg),
  'Outsider ou nul': m => (m.f === 'H' ? m.ag >= m.hg : m.hg >= m.ag),
  'Le favori marque': m => (m.f === 'H' ? m.hg : m.ag) > 0, "L'outsider marque": m => (m.f === 'H' ? m.ag : m.hg) > 0, 'Les 2 équipes marquent': m => m.hg > 0 && m.ag > 0,
  'Au moins 1 but en 1re mi-temps': m => m.hh + m.ha > 0, 'Au moins 1 but en 2e mi-temps': m => m.hg + m.ag - m.hh - m.ha > 0,
  '2e mi-temps avec plus de buts que la 1re': m => m.hg + m.ag - m.hh - m.ha > m.hh + m.ha,
  'Le favori gagne au moins une mi-temps': m => { const f1 = m.f === 'H' ? m.hh - m.ha : m.ha - m.hh, f2 = m.f === 'H' ? (m.hg - m.hh) - (m.ag - m.ha) : (m.ag - m.ha) - (m.hg - m.hh); return f1 > 0 || f2 > 0; },
  "Le favori ne perd pas la 2e mi-temps": m => (m.f === 'H' ? (m.hg - m.hh) - (m.ag - m.ha) : (m.ag - m.ha) - (m.hg - m.hh)) >= 0,
  'Favori ou nul + moins de 4,5 buts': m => (m.f === 'H' ? m.hg >= m.ag : m.ag >= m.hg) && m.hg + m.ag <= 4,
  'Plus de 1,5 but + moins de 4,5 buts': m => m.hg + m.ag >= 2 && m.hg + m.ag <= 4,
};
for (const [name, l] of Object.entries(sets)) {
  console.log(`\n=== ${name} : ${l.length} matchs (2019-2026, 20 championnats) ===`);
  Object.entries(EV).map(([k, f]) => [k, l.filter(f).length / l.length]).sort((a, b) => b[1] - a[1])
    .forEach(([k, p]) => console.log(`${(100 * p).toFixed(1).padStart(5)} %  ${k}  (cote juste ~${(1 / p).toFixed(2)})`));
}
