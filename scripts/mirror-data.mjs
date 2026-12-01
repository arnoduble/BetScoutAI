// Copie les fichiers de football-data.co.uk dans le site web (GitHub Pages).
// Un navigateur ne peut pas lire ce site directement (pas d'autorisation CORS) :
// la version web lit donc cette copie, mise a jour toutes les 3 heures par GitHub Actions.
// Usage : node scripts/mirror-data.mjs <dossier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { LEAGUES, seasonCode } from '../www/js/data.js';

const out = process.argv[2] || 'site/data/fd';
const FD = 'https://football-data.co.uk';
const DAY = 86400000;
const cur = seasonCode().fd, prev = seasonCode(new Date(), -1).fd;

const files = ['fixtures.csv', 'new_league_fixtures.csv'];
for (const l of LEAGUES) {
  if (l.cup || l.sport) continue; // coupes d'Europe, hockey, basket, tennis : autres sources
  if (l.extra) files.push(`new/${l.code}.csv`);
  else files.push(`mmz4281/${cur}/${l.code}.csv`, `mmz4281/${prev}/${l.code}.csv`);
}

// garde seulement ~500 jours pour les fichiers "toutes saisons" (plus legers)
function trim(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const head = lines[0].replace(/^﻿/, '').split(',');
  const di = head.indexOf('Date');
  if (di < 0) return text;
  const since = Date.now() - 500 * DAY;
  const keep = lines.slice(1).filter(l => {
    const m = (l.split(',')[di] || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (!m) return false;
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return Date.UTC(y, +m[2] - 1, +m[1]) >= since;
  });
  return [lines[0], ...keep].join('\n') + '\n';
}

let ok = 0, fail = 0;
for (const f of files) {
  try {
    const res = await fetch(`${FD}/${f}`, { headers: { 'User-Agent': 'IA-PronoBet-mirror' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let text = await res.text();
    if (text.length < 20 || /^\s*<(!doctype|html)/i.test(text)) throw new Error('contenu invalide');
    if (f.startsWith('new/')) text = trim(text);
    const dest = path.join(out, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
    ok++;
  } catch (e) { fail++; console.warn(`! ${f} : ${e.message}`); }
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'updated.json'), JSON.stringify({ t: Date.now(), ok, fail }));
console.log(`miroir : ${ok} fichiers copies, ${fail} echecs`);
