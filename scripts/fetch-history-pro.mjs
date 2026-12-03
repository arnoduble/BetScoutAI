// Historique detaille des matchs (API-Football, plan payant) pour les tests de l'IA :
// buteurs, passeurs, minutes jouees, notes, xG, tirs, corners, cartons, absences.
// Garde un format compact, en cache sur GitHub Actions : rien n'est publie.
// ~20 requetes par championnat et par saison (20 matchs par requete).
// Usage : APISPORTS_KEY=... node scripts/fetch-history-pro.mjs <dossier>
import fs from 'node:fs';
import path from 'node:path';

const KEY = process.env.APISPORTS_KEY;
const BASE = 'https://v3.football.api-sports.io';
const dir = process.argv[2] || 'hist';
const LEAGUES = (process.env.LEAGUES || '39,140,135,78,61').split(',').map(Number);
const SEASONS = (process.env.SEASONS || '2022,2023,2024,2025').split(',').map(Number);
const pause = (ms) => new Promise(r => setTimeout(r, ms));

let used = 0;
async function api(q) {
  for (let tries = 0; tries < 4; tries++) {
    const r = await fetch(BASE + q, { headers: { 'x-apisports-key': KEY } });
    used++;
    if (r.status === 429) { await pause(5000); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
    if (errs?.length) { if (/rate|too many/i.test(errs.join(' '))) { await pause(5000); continue; } throw new Error(errs.join(' ; ')); }
    await pause(250);
    return j;
  }
  throw new Error('trop de tentatives');
}
const num = (v) => (v == null || v === '' ? null : parseFloat(String(v).replace('%', '')));

function compact(f) {
  const H = f.teams.home.id, A = f.teams.away.id;
  const stat = {};
  for (const t of f.statistics || []) {
    const g = (k) => num(t.statistics.find(x => x.type === k)?.value);
    stat[t.team.id] = { xg: g('expected_goals'), sh: g('Total Shots'), sot: g('Shots on Goal'), co: g('Corner Kicks'), yc: g('Yellow Cards'), rc: g('Red Cards'), poss: g('Ball Possession'), fo: g('Fouls') };
  }
  const players = {};
  for (const t of f.players || []) {
    players[t.team.id] = t.players.map(p => {
      const s = p.statistics?.[0] || {};
      return { id: p.player.id, n: p.player.name, pos: s.games?.position || null, min: s.games?.minutes || 0, sub: !!s.games?.substitute,
        rat: num(s.games?.rating), g: s.goals?.total || 0, a: s.goals?.assists || 0, sh: s.shots?.total || 0, pen: s.penalty?.scored || 0, yc: s.cards?.yellow || 0, rc: s.cards?.red || 0 };
    });
  }
  const events = (f.events || []).filter(e => e.type === 'Goal' || e.type === 'Card').map(e => ({
    t: e.type === 'Goal' ? 'G' : 'C', team: e.team?.id, p: e.player?.id, a: e.assist?.id || null, d: e.detail, m: e.time?.elapsed }));
  return {
    id: f.fixture.id, ts: f.fixture.timestamp * 1000, ref: f.fixture.referee || null,
    home: { id: H, n: f.teams.home.name }, away: { id: A, n: f.teams.away.name },
    hg: f.goals.home, ag: f.goals.away, hthg: f.score?.halftime?.home, htag: f.score?.halftime?.away,
    stat, players, events,
    xi: Object.fromEntries((f.lineups || []).map(l => [l.team.id, (l.startXI || []).map(x => x.player.id)])),
  };
}

async function main() {
  if (!KEY) { console.log('pas de cle'); return; }
  const st = (await api('/status')).response;
  console.log(`plan ${st?.subscription?.plan}, requetes aujourd'hui ${st?.requests?.current} / ${st?.requests?.limit_day}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const L of LEAGUES) for (const S of SEASONS) {
    const file = path.join(dir, `${L}-${S}.json`);
    if (fs.existsSync(file)) { console.log(`${L}-${S} deja en cache`); continue; }
    try {
      const list = (await api(`/fixtures?league=${L}&season=${S}&status=FT-AET-PEN`)).response || [];
      const ids = list.map(x => x.fixture.id);
      const out = [];
      for (let i = 0; i < ids.length; i += 20) {
        const j = await api(`/fixtures?ids=${ids.slice(i, i + 20).join('-')}`);
        for (const f of j.response || []) out.push(compact(f));
      }
      out.sort((a, b) => a.ts - b.ts);
      // absences de la saison (1 requete)
      let inj = [];
      try { inj = ((await api(`/injuries?league=${L}&season=${S}`)).response || []).map(x => ({ team: x.team.id, p: x.player.id, n: x.player.name, f: x.fixture.id, q: /questionable/i.test(x.player.type || '') ? 1 : 0 })); } catch (e) { console.log(`  absences ${L}-${S} : ${e.message}`); }
      fs.writeFileSync(file, JSON.stringify({ fixtures: out, injuries: inj }));
      const xg = out.filter(f => Object.values(f.stat).some(s => s.xg != null)).length;
      console.log(`${L}-${S} : ${out.length} matchs (${xg} avec xG), ${inj.length} absences, ${(fs.statSync(file).size / 1e6).toFixed(1)} Mo`);
    } catch (e) { console.log(`${L}-${S} : echec ${e.message}`); }
  }
  console.log(`requetes utilisees : ${used}`);
}
main().catch(e => console.log('erreur', e.message));
