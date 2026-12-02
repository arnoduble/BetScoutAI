// Garde la premiere cote vue pour chaque match a venir (« cote d'ouverture »).
// Lance toutes les 3 heures par GitHub Actions apres mirror-data.mjs : en comparant
// avec la cote du moment, l'appli voit si la cote du favori monte (signal de match piege).
// Usage : node scripts/mirror-odds-open.mjs <dossier fd> <fichier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { parseCSV, normalizeRow, extraCode } from '../www/js/data.js';

const dir = process.argv[2] || 'site/data/fd';
const outFile = process.argv[3] || 'site/data/odds-open.json';
const PUBLISHED = 'https://arnoduble.github.io/BetScoutAI/data/odds-open.json';
const key = (code, m) => `${code}|${m.home}|${m.away}|${new Date(m.date).toISOString().slice(0, 10)}`;

let prev = {};
try {
  const r = await fetch(PUBLISHED, { headers: { 'User-Agent': 'IA-PronoBet-mirror' } });
  if (r.ok) prev = (await r.json()).m || {};
} catch { /* premiere publication */ }

const now = Date.now(), list = [];
const read = (f) => { try { return parseCSV(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return []; } };
read('fixtures.csv').forEach(r => { const m = normalizeRow(r); if (m?.div) list.push([m.div, m]); });
read('new_league_fixtures.csv').forEach(r => { const m = normalizeRow(r); const c = extraCode(r.Country); if (m && c) list.push([c, m]); });

const out = {};
for (const [k, v] of Object.entries(prev)) if (v.d0 > now - 2 * 86400000) out[k] = v; // matchs passes : on oublie
let added = 0;
for (const [code, m] of list) {
  if (!(m.odds?.h > 1 && m.odds?.a > 1) || !Number.isFinite(m.date)) continue;
  const k = key(code, m);
  if (!out[k]) { out[k] = { h: m.odds.h, d: m.odds.d, a: m.odds.a, t: now, d0: m.date }; added++; }
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ t: now, m: out }));
console.log(`cotes d'ouverture : ${Object.keys(out).length} matchs (${added} nouveaux)`);
