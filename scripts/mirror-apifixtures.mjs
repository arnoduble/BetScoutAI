// Matchs des 7 prochains jours via API-Football (plan Pro), pour combler les trous de football-data.co.uk
// (qui publie souvent les matchs du week-end seulement le jeudi soir ou le vendredi).
// Les noms d'equipes sont ramenes aux noms football-data pour que le modele les reconnaisse.
// Cotes 1N2 et +/- 2,5 buts de Bet365 quand elles existent deja.
// Usage : APISPORTS_KEY=... node scripts/mirror-apifixtures.mjs <dossier fd> <fichier de sortie>
import fs from 'node:fs';
import path from 'node:path';
import { parseCSV, normalizeRow, extraCode, seasonCode } from '../www/js/data.js';
import { canon, similarity } from '../www/js/euro.js';

const KEY = process.env.APISPORTS_KEY;
const BASE = 'https://v3.football.api-sports.io';
const fdDir = process.argv[2] || 'site/data/fd';
const out = process.argv[3] || 'site/data/apifx.json';
const PUBLISHED = 'https://arnoduble.github.io/BetScoutAI/data/apifx.json';
const DAY = 86400000;
const CODES = {
  E0: 39, E1: 40, E2: 41, E3: 42, SP1: 140, SP2: 141, I1: 135, I2: 136, D1: 78, D2: 79, F1: 61, F2: 62, N1: 88, B1: 144, P1: 94,
  T1: 203, G1: 197, SC0: 179, SC1: 180, AUT: 218, SWZ: 207, DNK: 119, POL: 106, ROU: 283, NOR: 103, SWE: 113, BRA: 71, ARG: 128, MEX: 262, USA: 253, JPN: 98,
};
const CALENDAR_YEAR = new Set(['NOR', 'SWE', 'BRA', 'ARG', 'USA', 'JPN']);
const EXTRA = new Set(['AUT', 'SWZ', 'DNK', 'POL', 'ROU', 'NOR', 'SWE', 'BRA', 'ARG', 'MEX', 'USA', 'JPN']);
const BET365 = 8;
// paris compares : [id appli, id du pari API-Football, valeur]
const MARKETS = [['1', 1, 'Home'], ['X', 1, 'Draw'], ['2', 1, 'Away'], ['1X', 12, 'Home/Draw'], ['12', 12, 'Home/Away'], ['X2', 12, 'Draw/Away'],
  ['O0.5', 5, 'Over 0.5'], ['O1.5', 5, 'Over 1.5'], ['U1.5', 5, 'Under 1.5'], ['O2.5', 5, 'Over 2.5'], ['U2.5', 5, 'Under 2.5'], ['O3.5', 5, 'Over 3.5'], ['U3.5', 5, 'Under 3.5'], ['U4.5', 5, 'Under 4.5'],
  ['BTTS_Y', 8, 'Yes'], ['BTTS_N', 8, 'No']];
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
    await pause(150);
    return j;
  }
  throw new Error('trop de tentatives');
}

const read = (f) => { try { return parseCSV(fs.readFileSync(path.join(fdDir, f), 'utf8')); } catch { return []; } };

/** Noms football-data connus pour un championnat (saison en cours + precedente + matchs a venir). */
function fdTeams(code, isExtra) {
  const names = new Set();
  const add = (rows) => rows.forEach(r => { const m = normalizeRow(r); if (m) { names.add(m.home); names.add(m.away); } });
  if (isExtra) {
    add(read(`new/${code}.csv`));
    add(read('new_league_fixtures.csv').filter(r => extraCode(r.Country) === code));
  } else {
    add(read(`mmz4281/${seasonCode().fd}/${code}.csv`));
    add(read(`mmz4281/${seasonCode(new Date(), -1).fd}/${code}.csv`));
    add(read('fixtures.csv').filter(r => r.Div === code));
  }
  return [...names];
}

// noms API-Football trop differents de football-data
const API_ALIAS = {
  'Olympique Lyonnais': 'Lyon', 'Stade Brestois 29': 'Brest', 'Stade Rennais': 'Rennes', 'Saint Etienne': 'St Etienne', 'Wolves': 'Wolves',
  'Wolverhampton Wanderers': 'Wolves', 'Bayern München': 'Bayern Munich', 'Bayern Munchen': 'Bayern Munich', 'Borussia Mönchengladbach': "M'gladbach",
  'Borussia Monchengladbach': "M'gladbach", '1. FC Köln': 'FC Koln', '1.FC Köln': 'FC Koln', 'Eintracht Frankfurt': 'Ein Frankfurt', 'Bayer Leverkusen': 'Leverkusen',
  'FSV Mainz 05': 'Mainz', 'AS Roma': 'Roma', 'AC Milan': 'Milan', 'Hellas Verona': 'Verona', 'Sheffield Utd': 'Sheffield United', 'Sheffield Wednesday': 'Sheffield Weds',
  'Queens Park Rangers': 'QPR', 'West Bromwich Albion': 'West Brom', 'Paris Saint Germain': 'Paris SG', 'Athletic Club': 'Ath Bilbao', 'Atletico Madrid': 'Ath Madrid', 'Vitória SC': 'Guimaraes', 'Vitoria SC': 'Guimaraes', 'Universitatea Cluj': 'U. Cluj', 'CFR 1907 Cluj': 'CFR Cluj', 'Austria Lustenau': 'A. Lustenau', 'WSG Wattens': 'Tirol', 'Ham-Kam': 'Ham-Kam', 'HamKam': 'Ham-Kam', 'WSG Tirol': 'Tirol', 'Austria Klagenfurt': 'A. Klagenfurt',
};
/** Nom API -> nom football-data (meilleure ressemblance, un seul nom API par club). */
function mapper(teams) {
  const idx = teams.map(t => ({ t, c: canon(t) }));
  const memo = {};
  return (apiName) => {
    if (apiName in memo) return memo[apiName];
    const al = API_ALIAS[apiName];
    if (al && teams.includes(al)) return (memo[apiName] = al);
    const plain = apiName.replace(/ı/g, 'i').replace(/[łŁ]/g, 'l').replace(/\b(II|B)$/, '').trim();
    if (/\b(II|B)$/.test(apiName.trim())) {
      // equipe reserve (Real Sociedad II -> Sociedad B) : on cherche parmi les equipes « B »
      const base = mapper(teams.filter(t => / B$/.test(t)).map(t => t.replace(/ B$/, '')))(plain);
      if (base) return (memo[apiName] = `${base} B`);
    }
    const c = canon(plain);
    let best = null;
    for (const d of idx) { const s = d.c === c ? 2 : similarity(c, d.c); if (s >= 0.6 && (!best || s > best.s)) best = { ...d, s }; }
    if (!best) {
      // second essai : un mot commence par l'autre (Hamburger -> Hamburg, Goztepe -> Goztep), un seul club possible
      const words = c.split(' ').filter(w => w.length >= 4);
      const hits = idx.filter(d => d.c.split(' ').some(v => v.length >= 4 && words.some(w => w.startsWith(v) || v.startsWith(w))));
      if (hits.length === 1) best = hits[0];
    }
    return (memo[apiName] = best?.t || null);
  };
}

async function main() {
  const prev = await fetch(PUBLISHED).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const keep = () => { if (prev) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(prev)); } };
  if (!KEY) { console.log('Matchs API : pas de cle'); return keep(); }
  const st = (await api('/status')).response;
  if (/free/i.test(st?.subscription?.plan || 'free') || (st?.requests?.limit_day ?? 0) < 1000) { console.log('Matchs API : plan gratuit, etape ignoree'); return keep(); }

  // matchs deja connus de football-data (pour ne rien doubler)
  const known = [];
  read('fixtures.csv').forEach(r => { const m = normalizeRow(r); if (m?.div) known.push(m); });
  read('new_league_fixtures.csv').forEach(r => { const m = normalizeRow(r); if (m) { m.div = extraCode(r.Country); known.push(m); } });
  const isKnown = (div, home, away, ts) => known.some(k => k.div === div && k.home === home && k.away === away && Math.abs(k.date - ts) < 2 * DAY);

  const now = new Date();
  const from = now.toISOString().slice(0, 10), to = new Date(now.getTime() + 7 * DAY).toISOString().slice(0, 10);
  const matches = [], report = [], compare = [];
  for (const [code, lid] of Object.entries(CODES)) {
    const isExtra = EXTRA.has(code);
    const season = CALENDAR_YEAR.has(code) ? now.getUTCFullYear() : (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
    try {
      const fx = (await api(`/fixtures?league=${lid}&season=${season}&from=${from}&to=${to}`)).response || [];
      const todo = fx.filter(f => ['NS', 'TBD'].includes(f.fixture?.status?.short));
      if (!todo.length) { report.push(`${code} 0`); continue; }
      const map = mapper(fdTeams(code, isExtra));
      // cotes de TOUS les bookmakers (comparateur) : Bet365 garde pour le modele, meilleure cote par pari pour l'appli
      const odds = {}, cmp = {};
      try {
        for (let page = 1, total = 1; page <= total && page <= 8; page++) {
          const j = await api(`/odds?league=${lid}&season=${season}&page=${page}`);
          total = j.paging?.total || 1;
          for (const o of j.response || []) {
            const best = {}, books = {};
            for (const bk of o.bookmakers || []) {
              const bets = bk.bets || [];
              const v = (id, name) => { const x = +bets.find(b => b.id === id)?.values?.find(y => String(y.value) === name)?.odd; return x > 1 ? x : null; };
              const row = {};
              for (const [mk, id, name] of MARKETS) { const x = v(id, name); if (x) { row[mk] = x; if (!best[mk] || x > best[mk][0]) best[mk] = [x, bk.name]; } }
              if (row['1'] && row['X'] && row['2']) books[bk.name] = [row['1'], row['X'], row['2']];
              if (bk.id === BET365) odds[o.fixture.id] = { h: row['1'] || null, d: row['X'] || null, a: row['2'] || null, o25: row['O2.5'] || null, u25: row['U2.5'] || null };
            }
            if (Object.keys(best).length) cmp[o.fixture.id] = { best, books, n: (o.bookmakers || []).length };
          }
        }
      } catch (e) { console.log(`Cotes ${code} : ${e.message}`); }
      let added = 0, missing = 0, dup = 0;
      for (const f of todo) {
        const home = map(f.teams.home.name), away = map(f.teams.away.name);
        if (!home || !away || home === away) { missing++; console.log(`  ${code} nom inconnu : ${f.teams.home.name} - ${f.teams.away.name}`); continue; }
        const ts = f.fixture.timestamp * 1000;
        if (cmp[f.fixture.id]) compare.push({ div: code, date: ts, home, away, ...cmp[f.fixture.id] });
        if (isKnown(code, home, away, ts)) { dup++; continue; }
        matches.push({ div: code, date: ts, home, away, odds: odds[f.fixture.id] || {}, id: f.fixture.id });
        added++;
      }
      report.push(`${code} +${added}${dup ? ` (=${dup})` : ''}${missing ? ` (?${missing})` : ''}`);
    } catch (e) { report.push(`${code} erreur`); console.log(`Matchs ${code} : ${e.message}`); }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ t: Date.now(), matches }));
  // comparateur de cotes : meilleure cote de chaque pari parmi tous les bookmakers
  fs.writeFileSync(path.join(path.dirname(out), 'odds-compare.json'), JSON.stringify({ t: Date.now(), matches: compare }));
  console.log(`Comparateur de cotes : ${compare.length} matchs`);
  console.log(`Matchs API : ${matches.length} ajoutes, ${used} requetes\n${report.join(' | ')}`);
}
main().catch(e => { console.log('Matchs API : erreur', e.message); });
