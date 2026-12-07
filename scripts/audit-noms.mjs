// Audit hebdomadaire des noms : chaque club de nos championnats (football-data) doit etre reconnu dans les resultats API-Football.
// Un club non reconnu = coupons non regles. La tache echoue (alerte GitHub par e-mail) et le rapport
// donne les deux noms a ramener a une meme forme dans www/js/euro.js (ALIAS).
import fs from 'node:fs';
import { sameClub, canon } from '../www/js/euro.js';
const IDS = { E0: 39, E1: 40, E2: 41, E3: 42, SP1: 140, SP2: 141, I1: 135, I2: 136, D1: 78, D2: 79, F1: 61, F2: 62, N1: 88, B1: 144, P1: 94, T1: 203, G1: 197, SC0: 179, SC1: 180,
  AUT: 218, SWZ: 207, DNK: 119, POL: 106, ROU: 283, NOR: 103, SWE: 113, BRA: 71, ARG: 128, MEX: 262, USA: 253, JPN: 98 };
const EXTRA = new Set(['AUT', 'SWZ', 'DNK', 'POL', 'ROU', 'NOR', 'SWE', 'BRA', 'ARG', 'MEX', 'USA', 'JPN']);
const api = (q) => fetch(`https://v3.football.api-sports.io/${q}`, { headers: { 'x-apisports-key': process.env.APISPORTS_KEY } }).then(r => r.json());
const yy = (d = new Date()) => { const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return String(y % 100).padStart(2, '0') + String((y + 1) % 100).padStart(2, '0'); };
const out = [];
for (const [code, id] of Object.entries(IDS)) {
  let csv = '';
  try { csv = await (await fetch(EXTRA.has(code) ? `https://football-data.co.uk/new/${code}.csv` : `https://football-data.co.uk/mmz4281/${yy()}/${code}.csv`)).text(); } catch { /* source indisponible */ }
  const rows = csv.replace(/^﻿/, '').trim().split(/\r?\n/), head = (rows[0] || '').split(',');
  const hi = head.indexOf(EXTRA.has(code) ? 'Home' : 'HomeTeam'), si = head.indexOf('Season');
  const data = rows.slice(1).map(r => r.split(','));
  const last = si >= 0 ? data.map(c => c[si]).filter(Boolean).sort().pop() : null; // saison en cours seulement
  const ours = new Set(hi < 0 ? [] : data.filter(c => !EXTRA.has(code) || !last || c[si] === last).map(c => c[hi]).filter(Boolean));
  const apiT = [];
  for (const season of [2026, 2025]) { const j = await api(`teams?league=${id}&season=${season}`); apiT.push(...(j.response || []).map(x => x.team.name)); }
  const miss = [...ours].filter(t => !apiT.some(a => sameClub(a, t)));
  if (miss.length && apiT.length) {
    const free = [...new Set(apiT)].filter(a => ![...ours].some(o => sameClub(a, o)));
    out.push(`${code} : ${miss.map(t => `${t} [${canon(t)}]`).join(', ')} — candidats API-Football : ${free.map(a => `${a} [${canon(a)}]`).join(', ')}`);
  }
  console.log(`${code} : ${ours.size} clubs chez nous, ${new Set(apiT).size} chez API-Football, ${miss.length} non reconnus`);
}
const report = out.length
  ? `## ⚠️ ${out.length} championnat(s) avec des clubs non reconnus\n\nAjouter dans www/js/euro.js (ALIAS) une ligne qui ramene les deux noms [canon] a une meme forme.\n\n` + out.map(l => '- ' + l).join('\n')
  : '## ✅ Tous les clubs sont reconnus';
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (out.length) process.exit(1);
