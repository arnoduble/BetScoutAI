// Diagnostic : pourquoi le relais renvoie 0 resultat ?
const R = 'https://duble-relais.bleehuiarnaud.workers.dev';
for (const d of ['2026-12-06', '2026-12-05']) {
  const r = await fetch(`${R}/results?date=${d}`); const t = await r.text();
  console.log(`relais ${d} : HTTP ${r.status} ${t.slice(0, 400)}`);
  const j = await (await fetch(`https://v3.football.api-sports.io/fixtures?date=${d}&status=FT-AET-PEN`, { headers: { 'x-apisports-key': process.env.APISPORTS_KEY } })).json();
  console.log(`direct ${d} : ${j.results} matchs, erreurs ${JSON.stringify(j.errors)}`);
  for (const x of j.response || []) if (/Rennes|Famalic|Estoril/.test(x.teams.home.name)) console.log('  ', x.league.id, x.teams.home.name, x.goals.home, '-', x.goals.away, x.teams.away.name);
}
const h = await (await fetch(`${R}/health`)).text(); console.log('health', h);
