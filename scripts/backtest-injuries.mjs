// Test : les absences (blesses / suspendus, API-Football) ameliorent-elles les pronostics 1X2 ?
// Lance par GitHub Actions (workflow « Test blesses ») : les donnees API restent sur GitHub, seuls les chiffres sont affiches.
// Usage : node scripts/backtest-injuries.mjs <dossier des fichiers inj/<ligue>-<saison>.json>
import fs from 'node:fs';
import path from 'node:path';
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; }, key(i) { return Object.keys(this._d)[i]; }, get length() { return Object.keys(this._d).length; } };
const { parseCSV, normalizeRow } = await import('../www/js/data.js');
const { fitModelShots, predict, lineupAdjust } = await import('../www/js/model.js');
const { sameClub } = await import('../www/js/euro.js');

const dir = process.argv[2] || 'inj';
const LEAGUES = { 39: 'E0', 140: 'SP1', 135: 'I1', 78: 'D1', 61: 'F1' };
const FD_SEASONS = { 2021: '2122', 2022: '2223', 2023: '2324', 2024: '2425' };
const DAY = 864e5;

async function csv(code, s) {
  const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${code}.csv`);
  if (!r.ok) throw new Error(`${code} ${s} : HTTP ${r.status}`);
  return parseCSV(await r.text()).map(normalizeRow).filter(m => m && Number.isFinite(m.hg));
}
const brier = (p, m) => { const o = [m.hg > m.ag, m.hg === m.ag, m.hg < m.ag].map(Number); return (p.h - o[0]) ** 2 + (p.d - o[1]) ** 2 + (p.a - o[2]) ** 2; };

const rows = []; // une ligne par match teste : probas de base + absences
let matched = 0, total = 0;
for (const [lid, code] of Object.entries(LEAGUES)) {
  let res = [];
  for (const s of Object.values(FD_SEASONS)) { try { res.push(...await csv(code, s)); } catch (e) { console.log('!', e.message); } }
  res.sort((a, b) => a.date - b.date);
  // absences par equipe et par match (type « Missing Fixture » = absent ; « Questionable » = incertain)
  const byTeam = {}; // nomAPI -> [{ ts, out:Set, q:Set }]
  for (const season of [2022, 2023, 2024]) {
    const f = path.join(dir, `${lid}-${season}.json`);
    if (!fs.existsSync(f)) { console.log('! manque', f); continue; }
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    const fx = {};
    for (const x of j.response || []) {
      const k = `${x.team.name}|${x.fixture.id}`;
      const e = fx[k] ||= { team: x.team.name, ts: x.fixture.timestamp * 1000, out: new Set(), q: new Set() };
      (/questionable/i.test(x.player.type || '') ? e.q : e.out).add(x.player.id || x.player.name);
    }
    for (const e of Object.values(fx)) (byTeam[e.team] ||= []).push(e);
  }
  for (const list of Object.values(byTeam)) {
    list.sort((a, b) => a.ts - b.ts);
    list.forEach((e, i) => { const prev = list[i - 1]; e.fresh = [...e.out].filter(p => !prev || !prev.out.has(p)).length; });
  }
  const teamsAPI = Object.keys(byTeam);
  const nameMap = {};
  const apiName = (fd) => (fd in nameMap ? nameMap[fd] : (nameMap[fd] = teamsAPI.find(t => sameClub(t, fd)) || null));
  const absences = (fdTeam, date) => {
    const t = apiName(fdTeam); if (!t) return null;
    const e = byTeam[t].find(x => Math.abs(x.ts - date) < 1.5 * DAY);
    return e ? { out: e.out.size, q: e.q.size, fresh: e.fresh } : { out: 0, q: 0, fresh: 0 }; // equipe connue, aucun absent signale
  };
  // walk-forward : refit chaque semaine, matchs des saisons 2022-23 a 2024-25
  const start = Date.UTC(2022, 7, 1);
  let model = null, wk = 0;
  for (const m of res) {
    if (m.date < start) continue;
    if (!model || m.date - wk > 7 * DAY) { wk = m.date; model = fitModelShots(res.filter(r => r.date < wk - 3600e3), { halfLife: 180, refDate: wk }); }
    if ((model.games[m.home] ?? 0) < 6 || (model.games[m.away] ?? 0) < 6 || !m.odds?.h) continue;
    total++;
    const ah = absences(m.home, m.date), aa = absences(m.away, m.date);
    if (!ah || !aa) continue;
    matched++;
    rows.push({ code, m, model, ah, aa, test: m.date >= Date.UTC(2024, 7, 1) });
  }
}
console.log(`Matchs testes : ${matched} avec donnees d'absences sur ${total} (${(100 * matched / Math.max(1, total)).toFixed(0)} %)`);
const moy = (k) => (rows.reduce((s, r) => s + r.ah[k] + r.aa[k], 0) / (2 * rows.length)).toFixed(2);
console.log(`Absents moyens par equipe et par match : ${moy('out')} (dont nouveaux ${moy('fresh')}), incertains ${moy('q')}`);

// variantes : c = effet de chaque absent sur l'attaque (part retiree), selon le compteur choisi
const evalSet = (sel, feat, c, mw) => {
  let b = 0, n = 0;
  for (const r of rows) {
    if (!sel(r)) continue;
    let model = r.model;
    if (c > 0) model = lineupAdjust(model, r.m.home, r.m.away, Math.min(0.6, c * r.ah[feat]), Math.min(0.6, c * r.aa[feat]), 1);
    const p = predict(model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: mw, odds: r.m.odds }).final;
    b += brier(p, r.m); n++;
  }
  return b / n;
};
const grid = [0, 0.01, 0.02, 0.03, 0.05, 0.08];
for (const mw of [0, 0.3, 0.7]) {
  console.log(`\nPoids des cotes ${mw * 100} % — Brier 1X2 (plus bas = mieux)`);
  for (const feat of ['fresh', 'out']) {
    const train = grid.map(c => ({ c, b: evalSet(r => !r.test, feat, c, mw) }));
    const best = train.reduce((a, b) => (b.b < a.b ? b : a));
    const base = evalSet(r => r.test, feat, 0, mw), withI = evalSet(r => r.test, feat, best.c, mw);
    console.log(`  ${feat === 'fresh' ? 'nouveaux absents' : 'tous les absents'} : reglage ${best.c} (entrainement ${train[0].b.toFixed(4)} -> ${best.b.toFixed(4)}) | saison 2024-25 jamais vue : ${base.toFixed(4)} -> ${withI.toFixed(4)} (${withI < base ? 'MIEUX' : withI > base ? 'moins bien' : 'pareil'})`);
  }
}
