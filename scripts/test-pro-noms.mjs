// Audit des noms : chaque club de nos championnats (football-data) doit etre reconnu dans les resultats API-Football.
import { sameClub, canon } from '../www/js/euro.js';
const IDS = { E0: 39, E1: 40, E2: 41, E3: 42, SP1: 140, SP2: 141, I1: 135, I2: 136, D1: 78, D2: 79, F1: 61, F2: 62, N1: 88, B1: 144, P1: 94, T1: 203, G1: 197, SC0: 179, SC1: 180,
  AUT: 218, SWZ: 207, DNK: 119, POL: 106, ROU: 283, NOR: 103, SWE: 113, BRA: 71, ARG: 128, MEX: 262, USA: 253, JPN: 98 };
const EXTRA = new Set(['AUT', 'SWZ', 'DNK', 'POL', 'ROU', 'NOR', 'SWE', 'BRA', 'ARG', 'MEX', 'USA', 'JPN']);
const api = (q) => fetch(`https://v3.football.api-sports.io/${q}`, { headers: { 'x-apisports-key': process.env.APISPORTS_KEY } }).then(r => r.json());
const out = [];
for (const [code, id] of Object.entries(IDS)) {
  let csv = '';
  try { csv = await (await fetch(EXTRA.has(code) ? `https://football-data.co.uk/new/${code}.csv` : `https://football-data.co.uk/mmz4281/2627/${code}.csv`)).text(); } catch { }
  const rows = csv.replace(/^﻿/, '').trim().split(/\r?\n/), head = rows[0].split(',');
  const hi = head.indexOf(EXTRA.has(code) ? 'Home' : 'HomeTeam'), si = head.indexOf('Season');
  let ours = new Set();
  for (const r of rows.slice(1)) { const c = r.split(','); if (EXTRA.has(code) && si >= 0 && !/2026/.test(c[si])) continue; if (c[hi]) ours.add(c[hi]); }
  let apiT = [];
  for (const season of [2026, 2025]) { const j = await api(`teams?league=${id}&season=${season}`); apiT = (j.response || []).map(x => x.team.name); if (apiT.length) break; }
  const miss = [...ours].filter(t => !apiT.some(a => sameClub(a, t)));
  if (miss.length) out.push(`${code} : ${miss.map(t => `${t} [${canon(t)}] ?= ${apiT.filter(a => !([...ours].some(o => sameClub(a, o)))).map(a => `${a} [${canon(a)}]`).join(' / ')}`).join(' || ')}`);
  console.log(`${code} : ${ours.size} clubs chez nous, ${apiT.length} chez API-Football, ${miss.length} non reconnus`);
}
console.log('NON RECONNUS'); for (const l of out) console.log(l);
