// Outils communs des tests « Pro » : charge l'historique detaille API-Football (cache GitHub),
// les resultats + cotes football-data, associe les matchs et calcule les pronostics walk-forward.
import fs from 'node:fs';
import path from 'node:path';
globalThis.localStorage ||= { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; }, key(i) { return Object.keys(this._d)[i]; }, get length() { return Object.keys(this._d).length; } };
const { parseCSV, normalizeRow } = await import('../www/js/data.js');
const { fitModelShots } = await import('../www/js/model.js');
const { sameClub } = await import('../www/js/euro.js');

export const LEAGUES = { 39: 'E0', 140: 'SP1', 135: 'I1', 78: 'D1', 61: 'F1' };
export const DAY = 864e5;
export const TEST_FROM = Date.UTC(2025, 6, 1); // saison 2025-26 : jamais vue pendant les reglages
const FD = ['2122', '2223', '2324', '2425', '2526'];

export const brier = (p, m) => { const o = [m.hg > m.ag, m.hg === m.ag, m.hg < m.ag].map(Number); return (p.h - o[0]) ** 2 + (p.d - o[1]) ** 2 + (p.a - o[2]) ** 2; };

async function csv(code, s) {
  const r = await fetch(`https://football-data.co.uk/mmz4281/${s}/${code}.csv`);
  if (!r.ok) return [];
  return parseCSV(await r.text()).map(normalizeRow).filter(m => m && Number.isFinite(m.hg));
}

/** Historique API d'un championnat (toutes saisons en cache) */
export function apiLeague(dir, lid) {
  const fx = [], inj = [];
  for (const f of fs.readdirSync(dir).filter(f => f.startsWith(lid + '-'))) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    fx.push(...j.fixtures); inj.push(...j.injuries);
  }
  fx.sort((a, b) => a.ts - b.ts);
  return { fx, inj };
}

/**
 * Pour chaque championnat : matchs football-data (avec cotes) associes au match API,
 * avec le modele de l'IA ajuste chaque semaine sur le passe (fit = fonction (resultats, date) -> modele).
 */
export async function matchedRows(dir, { fit = (res, wk) => fitModelShots(res, { halfLife: 180, refDate: wk }), from = Date.UTC(2022, 7, 1) } = {}) {
  const rows = [];
  for (const [lid, code] of Object.entries(LEAGUES)) {
    const { fx, inj } = apiLeague(dir, lid);
    if (!fx.length) { console.log(`! pas d'historique ${code}`); continue; }
    const res = [];
    for (const s of FD) res.push(...await csv(code, s));
    res.sort((a, b) => a.date - b.date);
    // association football-data <-> API (date a 1,5 jour pres + memes clubs)
    const names = {}, apiTeams = [...new Set(fx.flatMap(f => [f.home.n, f.away.n]))];
    const nm = (fd) => (fd in names ? names[fd] : (names[fd] = apiTeams.find(t => sameClub(t, fd)) || null));
    let model = null, wk = 0, ok = 0, n = 0;
    for (const m of res) {
      if (m.date < from) continue;
      const h = nm(m.home), a = nm(m.away);
      const f = h && a ? fx.find(x => Math.abs(x.ts - m.date) < 1.5 * DAY && x.home.n === h && x.away.n === a) : null;
      n++;
      if (!f) continue;
      ok++;
      if (!model || m.date - wk > 7 * DAY) { wk = m.date; model = fit(res.filter(r => r.date < wk - 3600e3), wk, { fx, code }); }
      if ((model.games[m.home] ?? 0) < 6 || (model.games[m.away] ?? 0) < 6 || !m.odds?.h) continue;
      rows.push({ code, lid, m, f, model, test: m.date >= TEST_FROM, fx, inj, res });
    }
    console.log(`${code} : ${ok} / ${n} matchs associes a l'historique API`);
  }
  return rows;
}

/** Matchs API d'une equipe avant une date (plus recent en dernier) */
export function teamHistory(fx, teamId, before, max = 20) {
  const out = [];
  for (let i = fx.length - 1; i >= 0 && out.length < max; i--) {
    const f = fx[i];
    if (f.ts >= before) continue;
    if (f.home.id === teamId || f.away.id === teamId) out.push(f);
  }
  return out.reverse();
}
