// Blesses et suspendus des prochains matchs (API-Football / API-Sports).
// La cle est un secret GitHub (APISPORTS_KEY) : elle n'apparait jamais dans le site ni dans l'appli.
// Le site publie seulement le resultat (data/injuries.json), que l'appli lit.
// Quota gratuit : 100 requetes par jour ; ce script en utilise 3 par passage (toutes les 3 h -> ~24 par jour).
// Le plan gratuit ne donne que la veille, le jour meme et le lendemain.
// Usage : APISPORTS_KEY=... node scripts/mirror-apisports.mjs site/data/injuries.json
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2] || 'site/data/injuries.json';
const KEY = process.env.APISPORTS_KEY;
const BASE = 'https://v3.football.api-sports.io';
const PUBLISHED = 'https://arnoduble.github.io/BetScoutAI/data/injuries.json';

// identifiants API-Football -> codes de l'appli
export const API_LEAGUES = {
  39: 'E0', 40: 'E1', 41: 'E2', 42: 'E3', 140: 'SP1', 141: 'SP2', 135: 'I1', 136: 'I2', 78: 'D1', 79: 'D2',
  61: 'F1', 62: 'F2', 88: 'N1', 144: 'B1', 94: 'P1', 203: 'T1', 197: 'G1', 179: 'SC0', 180: 'SC1',
  2: 'UCL', 3: 'UEL', 848: 'UECL', 218: 'AUT', 207: 'SWZ', 119: 'DNK', 106: 'POL', 283: 'ROU', 103: 'NOR',
  113: 'SWE', 71: 'BRA', 128: 'ARG', 262: 'MEX', 253: 'USA', 98: 'JPN',
};

async function api(pathQ) {
  const r = await fetch(BASE + pathQ, { headers: { 'x-apisports-key': KEY } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
  if (errs?.length) throw new Error(errs.join(' ; '));
  return j;
}
const pause = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!KEY) { console.log('API-Football : pas de cle APISPORTS_KEY, etape ignoree'); return; }
  // 1) etat de l'abonnement (jamais la cle)
  let pro = false;
  try {
    const st = (await api('/status')).response;
    const sub = st?.subscription || {}, req = st?.requests || {};
    console.log(`API-Football : plan ${sub.plan ?? '?'}, actif ${sub.active ?? '?'}, fin ${sub.end ?? '?'}, requetes aujourd'hui ${req.current ?? '?'} / ${req.limit_day ?? '?'}`);
    pro = !!sub.plan && !/free/i.test(sub.plan) && (req.limit_day ?? 0) > 1000;
    if (req.limit_day && req.current >= req.limit_day - 4) { console.log('API-Football : quota du jour presque atteint, on garde les donnees precedentes'); return keepPrevious(); }
  } catch (e) { console.log(`API-Football : statut indisponible (${e.message})`); }

  // historique de 3 semaines (deja publie) : l'appli compare avec les absents du match precedent
  // de chaque equipe pour reperer les NOUVEAUX absents (ceux qui comptent, d'apres le test)
  const fixtures = {};
  try {
    const r = await fetch(PUBLISHED);
    if (r.ok) for (const [id, f] of Object.entries((await r.json()).fixtures || {})) if (f.ts > Date.now() - 21 * 86400000) fixtures[id] = f;
  } catch { /* premiere publication */ }
  const kept = Object.keys(fixtures).length;

  // 2) blesses et suspendus : aujourd'hui et demain en gratuit, 7 jours avec un plan payant (1 requete par jour)
  let n = 0;
  const seen = new Set();
  for (let d = 0; d < (pro ? 7 : 2); d++) {
    const day = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    try {
      const j = await api(`/injuries?date=${day}`);
      for (const x of j.response || []) {
        const code = API_LEAGUES[x.league?.id];
        if (!code || !x.fixture?.id || !x.team?.name || !x.player?.name) continue;
        if (!seen.has(x.fixture.id)) { seen.add(x.fixture.id); fixtures[x.fixture.id] = { code, ts: (x.fixture.timestamp || 0) * 1000, teams: {} }; } // donnees fraiches
        const f = fixtures[x.fixture.id];
        (f.teams[x.team.name] ||= []).push({ n: x.player.name, t: /questionable/i.test(x.player.type || '') ? 'Q' : 'A', r: x.player.reason || '' });
        n++;
      }
      console.log(`API-Football : ${day} -> ${(j.response || []).length} absences`);
    } catch (e) { console.log(`API-Football : blesses du ${day} indisponibles (${e.message})`); }
    await pause(pro ? 400 : 7000); // plan gratuit : 10 requetes par minute
  }

  // 3) une seule fois sur demande : acces aux saisons passees (pour tester l'effet des absences sur les resultats)
  if (process.env.PROBE) {
    for (const season of [2025, 2024, 2023]) {
      try { const j = await api(`/injuries?league=39&season=${season}`); console.log(`API-Football : saison ${season} accessible (${(j.response || []).length} absences Premier League)`); }
      catch (e) { console.log(`API-Football : saison ${season} non accessible (${e.message})`); }
      await pause(7000);
    }
  }

  if (!n && !kept) return keepPrevious();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ t: Date.now(), fixtures }));
  console.log(`API-Football : ${n} absences recuperees, ${Object.keys(fixtures).length} matchs publies (historique de 3 semaines compris)`);
}

// garde la derniere version publiee si rien de neuf (quota atteint, panne)
async function keepPrevious() {
  try {
    const r = await fetch(PUBLISHED);
    if (r.ok) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, await r.text()); console.log('API-Football : donnees precedentes conservees'); }
  } catch { /* rien */ }
}

main().catch(e => { console.log(`API-Football : erreur ${e.message}`); });
