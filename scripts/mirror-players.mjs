// Statistiques des joueurs pour le modele « buteur » (API-Football, plan payant seulement).
// Une fois par jour : buts, titularisations, minutes et poste de chaque joueur des championnats qui jouent bientot.
// Usage : APISPORTS_KEY=... node scripts/mirror-players.mjs <dossier fd> <fichier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { parseCSV, normalizeRow, extraCode } from '../www/js/data.js';

const KEY = process.env.APISPORTS_KEY;
const BASE = 'https://v3.football.api-sports.io';
const fdDir = process.argv[2] || 'site/data/fd';
const out = process.argv[3] || 'site/data/players.json';
const PUBLISHED = 'https://arnoduble.github.io/BetScoutAI/data/players.json';
const CODES = {
  E0: 39, E1: 40, E2: 41, E3: 42, SP1: 140, SP2: 141, I1: 135, I2: 136, D1: 78, D2: 79, F1: 61, F2: 62, N1: 88, B1: 144, P1: 94,
  T1: 203, G1: 197, SC0: 179, SC1: 180, AUT: 218, SWZ: 207, DNK: 119, POL: 106, ROU: 283, NOR: 103, SWE: 113, BRA: 71, ARG: 128, MEX: 262, USA: 253, JPN: 98,
};
const CALENDAR_YEAR = new Set(['NOR', 'SWE', 'BRA', 'ARG', 'USA', 'JPN']); // saisons sur l'annee civile
const pause = (ms) => new Promise(r => setTimeout(r, ms));
let used = 0;
async function api(q) {
  for (let t = 0; t < 4; t++) {
    const r = await fetch(BASE + q, { headers: { 'x-apisports-key': KEY } }); used++;
    if (r.status === 429) { await pause(4000); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
    if (errs?.length) { if (/rate|many/i.test(errs.join(' '))) { await pause(4000); continue; } throw new Error(errs.join(' ; ')); }
    await pause(220);
    return j;
  }
  throw new Error('trop de tentatives');
}

async function main() {
  const prev = await fetch(PUBLISHED).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const keep = () => { if (prev) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(prev)); } };
  if (!KEY) return keep();
  const st = (await api('/status')).response;
  if (/free/i.test(st?.subscription?.plan || 'free') || (st?.requests?.limit_day ?? 0) < 1000) { console.log('Joueurs : plan gratuit, etape ignoree'); return keep(); }
  // championnats qui jouent dans les 4 prochains jours
  const soon = new Set();
  const read = (f) => { try { return parseCSV(fs.readFileSync(path.join(fdDir, f), 'utf8')); } catch { return []; } };
  const horizon = Date.now() + 4 * 86400000;
  read('fixtures.csv').forEach(r => { const m = normalizeRow(r); if (m?.div && m.date < horizon) soon.add(m.div); });
  read('new_league_fixtures.csv').forEach(r => { const m = normalizeRow(r); const c = extraCode(r.Country); if (m && c && m.date < horizon) soon.add(c); });
  // deja recupere depuis moins de 20 h : on le garde ; on n'ajoute que les championnats nouveaux
  const fresh = prev && Date.now() - prev.t < 20 * 3600000;
  const leagues = {};
  for (const [c, v] of Object.entries(prev?.leagues || {})) if (fresh || soon.has(c)) leagues[c] = v;
  const now = new Date();
  for (const code of soon) {
    const lid = CODES[code]; if (!lid) continue;
    if (fresh && leagues[code] && Object.keys(leagues[code].teams).length) continue;
    const season = CALENDAR_YEAR.has(code) ? now.getUTCFullYear() : (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
    const teams = {};
    try {
      for (let page = 1, total = 1; page <= total && page <= 40; page++) {
        const j = await api(`/players?league=${lid}&season=${season}&page=${page}`);
        total = j.paging?.total || 1;
        for (const x of j.response || []) {
          const s = (x.statistics || []).find(t => t.league?.id === lid) || x.statistics?.[0];
          if (!s?.team?.name || !(s.games?.appearences > 0)) continue;
          (teams[s.team.name] ||= []).push({
            n: x.player.name, f: x.player.firstname || '', l: x.player.lastname || '', pos: (s.games.position || 'M')[0],
            g: s.goals?.total || 0, a: s.goals?.assists || 0, st: s.games.lineups || 0, ap: s.games.appearences || 0, min: s.games.minutes || 0,
            yc: s.cards?.yellow || 0, rc: (s.cards?.red || 0) + (s.cards?.yellowred || 0), fc: s.fouls?.committed || 0,
          });
        }
      }
      leagues[code] = { season, teams };
      console.log(`Joueurs ${code} (${season}) : ${Object.keys(teams).length} equipes`);
    } catch (e) { console.log(`Joueurs ${code} : ${e.message}`); if (prev?.leagues?.[code]) leagues[code] = prev.leagues[code]; }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ t: fresh ? prev.t : Date.now(), leagues }));
  console.log(`Joueurs : ${Object.keys(leagues).length} championnats, ${used} requetes, ${(fs.statSync(out).size / 1e6).toFixed(1)} Mo`);
}
main().catch(e => console.log('Joueurs : erreur', e.message));
