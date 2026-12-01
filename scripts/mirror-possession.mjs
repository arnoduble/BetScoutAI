// Possession moyenne recente de chaque equipe (football), calculee depuis ESPN
// et publiee avec le site : data/poss.json  ->  { t, leagues: { F1: { "Paris SG": 8.4, ... } } }
// La note = possession moyenne - 50 (en points), ponderee dans le temps (demi-vie 120 jours)
// et ramenee vers 0 pour les equipes avec peu de matchs.
// Les noms ESPN sont convertis en noms football-data (ceux de l'appli) a partir des fichiers copies.
// Usage : node scripts/mirror-possession.mjs <dossier des fichiers football-data copies> <fichier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { LEAGUES, ESPN_SLUG, parseCSV, seasonCode } from '../www/js/data.js';
import { canon, similarity } from '../www/js/euro.js';

const fdDir = process.argv[2] || 'site/data/fd';
const out = process.argv[3] || 'site/data/poss.json';
const DAY = 86400000, HALF = 120, SHRINK = 3;
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const now = Date.now(), y = new Date().getUTCFullYear();

function fdTeams(code) {
  const lg = LEAGUES.find(l => l.code === code);
  const files = lg.extra ? [`new/${code}.csv`] : [`mmz4281/${seasonCode().fd}/${code}.csv`, `mmz4281/${seasonCode(new Date(), -1).fd}/${code}.csv`];
  const names = new Set();
  for (const f of files) {
    try { parseCSV(fs.readFileSync(path.join(fdDir, f), 'utf8')).forEach(r => { [r.HomeTeam ?? r.Home, r.AwayTeam ?? r.Away].forEach(n => n && names.add(n)); }); } catch { /* fichier absent */ }
  }
  return [...names];
}

const result = { t: now, leagues: {} };
let okL = 0;
for (const lg of LEAGUES) {
  const slug = ESPN_SLUG[lg.code];
  if (!slug || lg.cup || lg.sport) continue;
  const acc = {};
  for (const yr of [y - 1, y]) {
    try {
      const r = await fetch(`${ESPN}/${slug}/scoreboard?dates=${yr}&limit=1000`, { headers: { 'User-Agent': 'IA-PronoBet-mirror' } });
      if (!r.ok) continue;
      const j = await r.json();
      for (const e of j.events || []) {
        if (!e.status?.type?.completed) continue;
        const c = e.competitions?.[0];
        const h = c?.competitors?.find(x => x.homeAway === 'home'), a = c?.competitors?.find(x => x.homeAway === 'away');
        const ph = parseFloat(h?.statistics?.find(s => s.name === 'possessionPct')?.displayValue);
        if (!h || !a || !Number.isFinite(ph)) continue;
        const w = Math.exp(-Math.log(2) / HALF * Math.max(0, (now - Date.parse(e.date)) / DAY));
        const H = (acc[h.team.displayName] ??= { n: 0, w: 0 }), A = (acc[a.team.displayName] ??= { n: 0, w: 0 });
        H.n += w * (ph - 50); H.w += w; A.n += w * (50 - ph); A.w += w;
      }
    } catch { /* annee indisponible */ }
  }
  const fd = fdTeams(lg.code);
  const map = {};
  // correspondance la plus exacte (un nom exact passe avant un nom qui en contient un autre)
  for (const [name, v] of Object.entries(acc)) {
    let best = null;
    for (const t of fd) { const sc = similarity(canon(t), canon(name)); if (sc >= 0.6 && (!best || sc > best.sc)) best = { t, sc }; }
    if (best && (!map[best.t] || best.sc > map[best.t].sc)) map[best.t] = { sc: best.sc, v: Math.round(v.n / (v.w + SHRINK) * 10) / 10 };
  }
  for (const k of Object.keys(map)) map[k] = map[k].v;
  if (Object.keys(map).length >= 6) { result.leagues[lg.code] = map; okL++; }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(result));
console.log(`possession : ${okL} championnats, ${Object.values(result.leagues).reduce((s, l) => s + Object.keys(l).length, 0)} equipes`);
