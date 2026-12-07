// Test : le score du match aller change-t-il le match retour ? (coupes d'Europe, 2020-21 à 2025-26)
// Données : API-Football (clé de la tâche). Pour chaque double confrontation : écart au match aller,
// puis au retour : buts, nuls, victoires de l'équipe menée / qui mène, comparés aux matchs aller.
// Usage : node scripts/test-pro-aller.mjs
const KEY = process.env.APISPORTS_KEY;
if (!KEY) { console.log('APISPORTS_KEY manquante'); process.exit(1); }
const COMPS = { 2: 'Ligue des champions', 3: 'Europa League', 848: 'Conference League' };
const SEASONS = [2020, 2021, 2022, 2023, 2024, 2025];
const api = async (q) => (await (await fetch(`https://v3.football.api-sports.io/${q}`, { headers: { 'x-apisports-key': KEY } })).json()).response || [];

const ties = [];
for (const [lid, name] of Object.entries(COMPS)) for (const s of SEASONS) {
  const fx = (await api(`fixtures?league=${lid}&season=${s}`)).filter(f => ['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short));
  // doubles confrontations : meme paire d'equipes dans le meme tour (hors phase de groupes / ligue)
  const ko = fx.filter(f => !/group|league stage|regular/i.test(f.league?.round || ''));
  const byPair = {};
  for (const f of ko) { const k = [f.teams.home.id, f.teams.away.id].sort().join('-') + '|' + f.league.round; (byPair[k] ||= []).push(f); }
  for (const list of Object.values(byPair)) {
    if (list.length !== 2) continue;
    list.sort((a, b) => a.fixture.timestamp - b.fixture.timestamp);
    const [l1, l2] = list;
    const ft = (f) => [f.score?.fulltime?.home ?? f.goals.home, f.score?.fulltime?.away ?? f.goals.away]; // 90 minutes
    const a = ft(l1), b = ft(l2);
    if (a.some(x => x == null) || b.some(x => x == null)) continue;
    // ecart au match aller du point de vue de l'equipe qui recoit au retour
    const r2home = l2.teams.home.id, aggLead = l1.teams.home.id === r2home ? a[0] - a[1] : a[1] - a[0];
    ties.push({ comp: name, round: l2.league.round, lead: aggLead, l1: a, l2: b });
  }
  process.stdout.write('.');
}
console.log(`\n${ties.length} doubles confrontations`);
const g = (m) => m[0] + m[1];
const avg = (l, f) => l.reduce((s, x) => s + f(x), 0) / l.length;
const pc = (l, f) => (l.filter(f).length / l.length * 100).toFixed(1) + ' %';
console.log(`Matchs ALLER (référence) : buts ${avg(ties, t => g(t.l1)).toFixed(2)} | nuls ${pc(ties, t => t.l1[0] === t.l1[1])} | 0-0 ${pc(ties, t => g(t.l1) === 0)} | + de 2,5 ${pc(ties, t => g(t.l1) > 2)}`);
console.log(`Matchs RETOUR (tous)       : buts ${avg(ties, t => g(t.l2)).toFixed(2)} | nuls ${pc(ties, t => t.l2[0] === t.l2[1])} | 0-0 ${pc(ties, t => g(t.l2) === 0)} | + de 2,5 ${pc(ties, t => g(t.l2) > 2)}`);
const groups = [['retour : l\'équipe qui reçoit mène de 2 buts ou plus', t => t.lead >= 2], ['retour : l\'équipe qui reçoit mène d\'1 but', t => t.lead === 1],
  ['retour : égalité après l\'aller', t => t.lead === 0], ['retour : l\'équipe qui reçoit est menée d\'1 but', t => t.lead === -1], ['retour : l\'équipe qui reçoit est menée de 2 buts ou plus', t => t.lead <= -2]];
for (const [lab, f] of groups) {
  const l = ties.filter(f);
  if (!l.length) continue;
  console.log(`${lab} (${l.length}) : buts ${avg(l, t => g(t.l2)).toFixed(2)} | victoire de l'équipe qui reçoit ${pc(l, t => t.l2[0] > t.l2[1])} | nul ${pc(l, t => t.l2[0] === t.l2[1])} | victoire visiteur ${pc(l, t => t.l2[0] < t.l2[1])} | + de 2,5 ${pc(l, t => g(t.l2) > 2)} | BTTS ${pc(l, t => t.l2[0] > 0 && t.l2[1] > 0)}`);
}
// meme analyse pour les matchs aller « equivalents » : equipe qui recoit au retour = equipe exterieure a l'aller -> reference sans enjeu de score
console.log('Comparaison utile : au match aller, l\'équipe qui recevra au retour a gagné ' + pc(ties, t => t.l1[1] > t.l1[0]) + ', nul ' + pc(ties, t => t.l1[0] === t.l1[1]));
