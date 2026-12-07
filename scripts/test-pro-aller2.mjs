// Test 2 : effet du score du match aller A NIVEAU D'EQUIPES EGAL (coupes d'Europe 2020-21 a 2025-26).
// La force des clubs vient d'un classement Elo calcule sur tous leurs matchs europeens precedents.
// Les « attendus » (victoire, nul, buts selon l'ecart Elo) sont appris sur les matchs SANS score aller
// (phase de groupes / ligue et matchs aller), puis compares a ce qui se passe vraiment aux matchs retour.
// Usage : node scripts/test-pro-aller2.mjs
const KEY = process.env.APISPORTS_KEY;
if (!KEY) { console.log('APISPORTS_KEY manquante'); process.exit(1); }
const COMPS = [2, 3, 848], SEASONS = [2020, 2021, 2022, 2023, 2024, 2025];
const api = async (q) => (await (await fetch(`https://v3.football.api-sports.io/${q}`, { headers: { 'x-apisports-key': KEY } })).json()).response || [];

const all = [];
for (const lid of COMPS) for (const s of SEASONS) {
  for (const f of await api(`fixtures?league=${lid}&season=${s}`)) {
    if (!['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short)) continue;
    const hg = f.score?.fulltime?.home ?? f.goals.home, ag = f.score?.fulltime?.away ?? f.goals.away;
    if (hg == null || ag == null) continue;
    all.push({ id: f.fixture.id, ts: f.fixture.timestamp, h: f.teams.home.id, a: f.teams.away.id, hg, ag, round: f.league.round || '', comp: lid, season: s });
  }
  process.stdout.write('.');
}
all.sort((x, y) => x.ts - y.ts);
// role de chaque match : 'leg2' (retour, avec l'ecart de l'aller), sinon match « neutre »
const ko = all.filter(m => !/group|league stage|regular/i.test(m.round)); // tours de qualification compris (aller-retour)
const pairs = {};
for (const m of ko) (pairs[[m.h, m.a].sort().join('-') + '|' + m.round + '|' + m.season + '|' + m.comp] ||= []).push(m);
const lead = new Map();
for (const l of Object.values(pairs)) {
  if (l.length !== 2) continue;
  l.sort((x, y) => x.ts - y.ts);
  const [a, b] = l;
  lead.set(b.id, a.h === b.h ? a.hg - a.ag : a.ag - a.hg); // ecart de l'aller pour l'equipe qui recoit au retour
}
// Elo (avant chaque match), avantage du terrain 70 points
const elo = {}, E = (t) => elo[t] ?? 1500;
const rows = [];
for (const m of all) {
  const d = E(m.h) + 70 - E(m.a), exp = 1 / (1 + 10 ** (-d / 400));
  rows.push({ ...m, d, lead: lead.get(m.id) });
  const res = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
  const k = 24 * (1 + Math.log(1 + Math.abs(m.hg - m.ag)));
  elo[m.h] = E(m.h) + k * (res - exp); elo[m.a] = E(m.a) - k * (res - exp);
}
const usable = rows.filter(r => r.ts > all[0].ts + 365 * 86400); // 1re saison = rodage de l'Elo
const bin = (d) => Math.max(-6, Math.min(6, Math.round(d / 50)));
// attendus selon l'ecart Elo, appris sur les matchs sans score aller
const ref = {};
for (const r of usable.filter(r => r.lead == null)) { const b = (ref[bin(r.d)] ||= { n: 0, w: 0, dr: 0, g: 0, o25: 0 }); b.n++; b.w += r.hg > r.ag; b.dr += r.hg === r.ag; b.g += r.hg + r.ag; b.o25 += r.hg + r.ag > 2; }
const expOf = (r, k) => { const b = ref[bin(r.d)]; return b ? b[k] / b.n : null; };
console.log(`\n${usable.length} matchs utilisables, dont ${usable.filter(r => r.lead != null).length} matchs retour`);
const groups = [['mène de 2+ buts', r => r.lead >= 2], ['mène d\'1 but', r => r.lead === 1], ['égalité', r => r.lead === 0], ['menée d\'1 but', r => r.lead === -1], ['menée de 2+ buts', r => r.lead <= -2], ['TOUS les matchs retour', r => r.lead != null]];
console.log('Matchs retour, situation de l\'équipe qui reçoit | réel contre attendu à niveau égal (Elo)');
for (const [lab, f] of groups) {
  const l = usable.filter(r => r.lead != null && f(r)).filter(r => ref[bin(r.d)]);
  if (l.length < 20) continue;
  const s = (k, real) => { const a = l.reduce((x, r) => x + real(r), 0) / l.length, e = l.reduce((x, r) => x + expOf(r, k), 0) / l.length; return `${(a * (k === 'g' ? 1 : 100)).toFixed(k === 'g' ? 2 : 1)}${k === 'g' ? '' : ' %'} (attendu ${(e * (k === 'g' ? 1 : 100)).toFixed(k === 'g' ? 2 : 1)})`; };
  const se = (p) => (Math.sqrt(p * (1 - p) / l.length) * 100).toFixed(1);
  console.log(`${lab} [${l.length}] : victoire domicile ${s('w', r => r.hg > r.ag)} | nul ${s('dr', r => r.hg === r.ag)} ±${se(0.22)} | buts ${s('g', r => r.hg + r.ag)} | + de 2,5 ${s('o25', r => r.hg + r.ag > 2)}`);
}
// controle : les matchs aller doivent coller aux attendus (sinon l'Elo est mal calibre)
const legs1 = usable.filter(r => r.lead == null && !/group|league stage|regular/i.test(r.round) && ref[bin(r.d)]);
const ctl = (k, real) => `${(legs1.reduce((x, r) => x + real(r), 0) / legs1.length * 100).toFixed(1)} % (attendu ${(legs1.reduce((x, r) => x + expOf(r, k), 0) / legs1.length * 100).toFixed(1)})`;
console.log(`CONTRÔLE matchs aller [${legs1.length}] : victoire domicile ${ctl('w', r => r.hg > r.ag)} | nul ${ctl('dr', r => r.hg === r.ag)}`);
