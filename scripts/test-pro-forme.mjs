// Test : series, classement, motivation de fin de saison, et paris mi-temps (« but en 1re mi-temps », « gagne une mi-temps »).
// football-data.co.uk, 20 championnats, 2019-20 a 2025-26. Toujours compare A COTE EGALE : resultat reel - probabilite du marche (sans marge).
const LG = ['E0', 'E1', 'E2', 'E3', 'SP1', 'SP2', 'I1', 'I2', 'D1', 'D2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1', 'SC0', 'SC1', 'SC2'];
const SEASONS = ['1920', '2021', '2122', '2223', '2324', '2425', '2526'];
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) && v > 1 ? v : null; };
const P = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
const lamFromO25 = (p) => { let lo = 0.3, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; (1 - P(0, m) - P(1, m) - P(2, m) < p) ? lo = m : hi = m; } return (lo + hi) / 2; };
// buts attendus domicile / exterieur qui reproduisent la proba marche de victoire domicile (total fixe)
function split(lam, pH, pA) {
  let best = [lam / 2, lam / 2], err = 9;
  for (let s = 0.15; s <= 0.85; s += 0.01) { const lh = lam * s, la = lam - lh; let h = 0, a = 0; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { const q = P(i, lh) * P(j, la); if (i > j) h += q; else if (j > i) a += q; } const e = (h - pH) ** 2 + (a - pA) ** 2; if (e < err) { err = e; best = [lh, la]; } }
  return best;
}
const out = { streak: {}, rank: {}, motiv: {}, ht: [], half: [] };
const add = (grp, k, p, ok) => ((grp[k] ||= []).push({ p, ok }));
let n = 0;
for (const lg of LG) for (const s of SEASONS) {
  let txt = ''; try { const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${lg}.csv`); if (!r.ok) continue; txt = await r.text(); } catch { continue; }
  const L = txt.replace(/^﻿/, '').trim().split(/\r?\n/), h = L[0].split(','), ix = (x) => h.indexOf(x), pick = (...x) => x.map(ix).find(i => i >= 0);
  const I = { ht: ix('HomeTeam'), at: ix('AwayTeam'), hg: ix('FTHG'), ag: ix('FTAG'), hh: ix('HTHG'), ha: ix('HTAG'), H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), o: pick('Avg>2.5', 'BbAv>2.5'), u: pick('Avg<2.5', 'BbAv<2.5') };
  const rows = L.slice(1).map(l => l.split(',')).filter(c => c[I.ht] && c[I.hg] !== '' && Number.isFinite(+c[I.hg]));
  const teams = [...new Set(rows.flatMap(c => [c[I.ht], c[I.at]]))], NT = teams.length, rounds = 2 * (NT - 1);
  const T = Object.fromEntries(teams.map(t => [t, { pts: 0, gp: 0, gd: 0, form: [] }]));
  for (const c of rows) {
    const H = c[I.ht], A = c[I.at], hg = +c[I.hg], ag = +c[I.ag];
    const oH = num(c[I.H]), oD = num(c[I.D]), oA = num(c[I.A]);
    if (oH && oD && oA && T[H].gp >= 5 && T[A].gp >= 5) {
      n++;
      const s3 = 1 / oH + 1 / oD + 1 / oA, pH = 1 / oH / s3, pD = 1 / oD / s3, pA = 1 / oA / s3;
      const table = teams.map(t => [t, T[t].pts, T[t].gd]).sort((a, b) => b[1] - a[1] || b[2] - a[2]), rk = (t) => table.findIndex(x => x[0] === t) + 1;
      const rel = table[NT - 4]?.[1] ?? 0, safeLine = (t) => T[t].pts - rel; // points d'avance sur la 1re place de relegation (approx. 3 relegues)
      const res = hg > ag ? 'H' : hg < ag ? 'A' : 'D';
      for (const [t, side, pw] of [[H, 'H', pH], [A, 'A', pA]]) {
        const f = T[t].form, w = f.slice(-4).every(x => x === 'W') && f.length >= 4, l = f.slice(-4).every(x => x === 'L') && f.length >= 4;
        if (w) add(out.streak, `4 victoires de suite (${side === 'H' ? 'domicile' : 'extérieur'})`, pw, res === side);
        if (l) add(out.streak, `4 défaites de suite (${side === 'H' ? 'domicile' : 'extérieur'})`, pw, res === side);
        const r = rk(t);
        if (r <= 2) add(out.rank, 'Équipe classée 1re ou 2e', pw, res === side);
        if (r >= NT - 2) add(out.rank, 'Équipe dans les 3 derniers', pw, res === side);
        // motivation : 8 dernieres journees, l'equipe lutte pour le maintien (moins de 4 points d'avance) contre un adversaire sans enjeu (milieu de tableau, loin du haut et du bas)
        const opp = t === H ? A : H, ro = rk(opp);
        if (T[t].gp >= rounds - 8) {
          const danger = safeLine(t) <= 3 && r > 3, oppNothing = safeLine(opp) >= 9 && ro > 6 && T[table[5]?.[0]]?.pts - T[opp].pts >= 6;
          if (danger && oppNothing) add(out.motiv, `Fin de saison : joue le maintien contre une équipe sans enjeu`, pw, res === side);
          if (danger && !oppNothing) add(out.motiv, `Fin de saison : joue le maintien (autres cas)`, pw, res === side);
          if (oppNothing && !danger && safeLine(t) >= 9 && ro > 6 && r > 6) add(out.motiv, `Fin de saison : deux équipes sans enjeu (victoire de cette équipe)`, pw, res === side);
        }
      }
      // mi-temps
      const o = num(c[I.o]), u = num(c[I.u]), hh = +c[I.hh], ha = +c[I.ha];
      if (o && u && c[I.hh] !== '' && Number.isFinite(hh)) {
        const lam = lamFromO25((1 / o) / (1 / o + 1 / u)), [lh, la] = split(lam, pH, pA);
        out.ht.push({ p: 1 - Math.exp(-0.45 * lam), ok: hh + ha > 0 });
        // le favori gagne au moins une des deux mi-temps (1re : 45 %, 2e : 55 % des buts)
        const fav = pH >= pA ? 'H' : 'A', lf = fav === 'H' ? lh : la, lo = fav === 'H' ? la : lh;
        const winHalf = (k) => { let p = 0; for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) p += P(i, lf * k) * P(j, lo * k); return p; };
        const p1 = winHalf(0.45), p2 = winHalf(0.55);
        const g2h = hg - hh, g2a = ag - ha, w1 = fav === 'H' ? hh > ha : ha > hh, w2 = fav === 'H' ? g2h > g2a : g2a > g2h;
        out.half.push({ p: 1 - (1 - p1) * (1 - p2), ok: w1 || w2, pf: Math.max(pH, pA) });
      }
    }
    const rH = hg > ag ? 'W' : hg < ag ? 'L' : 'D', rA = hg < ag ? 'W' : hg > ag ? 'L' : 'D';
    for (const [t, r, gf, ga] of [[H, rH, hg, ag], [A, rA, ag, hg]]) { T[t].gp++; T[t].gd += gf - ga; T[t].pts += r === 'W' ? 3 : r === 'D' ? 1 : 0; T[t].form.push(r); }
  }
}
console.log(`Matchs testés : ${n}`);
const pc = (x) => (100 * x).toFixed(1) + ' %';
const sum = (name, l) => { if (!l?.length) return console.log(`${name} : aucun`); const ann = l.reduce((s, x) => s + x.p, 0) / l.length, obs = l.filter(x => x.ok).length / l.length, se = Math.sqrt(l.reduce((s, x) => s + x.p * (1 - x.p), 0)) / l.length;
  console.log(`${name.padEnd(62)} n=${String(l.length).padStart(6)} | marché ${pc(ann)} | réel ${pc(obs)} | écart ${((obs - ann) * 100).toFixed(1)} pts (±${(2 * se * 100).toFixed(1)})`); };
console.log('\n=== SÉRIES (victoire de l\'équipe, à cote égale) ==='); for (const [k, l] of Object.entries(out.streak)) sum(k, l);
console.log('\n=== CLASSEMENT ==='); for (const [k, l] of Object.entries(out.rank)) sum(k, l);
console.log('\n=== MOTIVATION (8 dernières journées) ==='); for (const [k, l] of Object.entries(out.motiv)) sum(k, l);
console.log('\n=== MI-TEMPS (modèle de l\'appli sur les buts attendus du marché) ===');
sum('Au moins 1 but en 1re mi-temps', out.ht);
for (const [a, b] of [[0.6, 0.7], [0.7, 0.75], [0.75, 0.8], [0.8, 1]]) sum(`   modèle ${a * 100}-${b * 100} %`, out.ht.filter(x => x.p >= a && x.p < b));
sum('Le favori gagne au moins une mi-temps', out.half);
for (const [a, b] of [[0.6, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 1]]) sum(`   modèle ${a * 100}-${b * 100} %`, out.half.filter(x => x.p >= a && x.p < b));
