// Construit l'historique tennis (12 derniers mois, simples ATP et WTA) a partir d'ESPN
// et le publie avec le site : data/tennis/atp.json et data/tennis/wta.json.
// Incremental : reprend la version deja publiee et ne relit que les 3 dernieres semaines.
// Usage : node scripts/mirror-tennis.mjs <dossier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { normalizeTennisEvents, packTennis } from '../www/js/tennis.js';

const out = process.argv[2] || 'site/data/tennis';
const PUBLISHED = 'https://arnoduble.github.io/BetScoutAI/data/tennis/';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/tennis';
const DAY = 86400000, KEEP = 380 * DAY;
const ymd = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'IA-PronoBet-mirror' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

fs.mkdirSync(out, { recursive: true });
for (const tour of ['atp', 'wta']) {
  const code = tour.toUpperCase();
  const byId = new Map();
  let weeks = 56;
  try {
    const prev = await getJson(PUBLISHED + `${tour}.json`);
    if (prev?.matches?.length && Date.now() - prev.t < 20 * DAY) {
      prev.matches.forEach(a => byId.set(a[0], a));
      weeks = 3;
    }
  } catch { /* premiere construction */ }
  // un tableau ESPN par semaine (chaque appel renvoie les tournois en cours cette semaine-la)
  let ok = 0, fail = 0;
  for (let w = 0; w <= weeks; w++) {
    const day = Date.now() - w * 7 * DAY;
    for (const src of ['atp', 'wta']) {
      try {
        const json = await getJson(`${ESPN}/${src}/scoreboard?dates=${ymd(day)}`);
        normalizeTennisEvents(json, tour, code).filter(m => m.status).forEach(m => byId.set(m.id, packTennis(m)));
        ok++;
      } catch { fail++; }
    }
  }
  const since = Date.now() - KEEP;
  const matches = [...byId.values()].filter(a => a[1] >= since).sort((a, b) => a[1] - b[1]);
  fs.writeFileSync(path.join(out, `${tour}.json`), JSON.stringify({ t: Date.now(), matches }));
  console.log(`${tour} : ${matches.length} matchs (${ok} pages lues, ${fail} echecs, ${weeks} semaines)`);
}
