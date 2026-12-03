// Test 2 : vrais xG (API-Football) contre l'estimation actuelle « pression offensive » (tirs, tirs cadres, corners).
// Les niveaux d'attaque / defense sont calcules sur un melange buts + xG. Verification sur 2025-26 (jamais vue).
import { matchedRows, apiLeague, brier, DAY } from './pro-lib.mjs';
const { fitModel, fitModelShots, predict } = await import('../www/js/model.js');
const { sameClub } = await import('../www/js/euro.js');
const dir = process.argv[2] || 'hist';

// xG de chaque match football-data (par championnat)
const xgCache = {};
function xgFor(code, lid, r) {
  const c = xgCache[code] ||= { fx: apiLeague(dir, lid).fx, names: {} };
  const teams = c.teamsList ||= [...new Set(c.fx.flatMap(f => [f.home.n, f.away.n]))];
  const nm = (fd) => (fd in c.names ? c.names[fd] : (c.names[fd] = teams.find(t => sameClub(t, fd)) || null));
  const h = nm(r.home), a = nm(r.away);
  if (!h || !a) return null;
  const f = c.fx.find(x => Math.abs(x.ts - r.date) < 1.5 * DAY && x.home.n === h && x.away.n === a);
  const xh = f?.stat[f.home.id]?.xg, xa = f?.stat[f.away.id]?.xg;
  return xh != null && xa != null ? { xh, xa } : null;
}
const LID = { E0: 39, SP1: 140, I1: 135, D1: 78, F1: 61 };
const VARIANTS = {
  actuel: null,
  'xG 50 % + buts 50 %': 0.5,
  'xG 70 % + buts 30 %': 0.7,
  'xG 100 %': 1,
};
let withXg = 0, total = 0;
const results = {};
for (const [name, w] of Object.entries(VARIANTS)) {
  const fit = (res, wk, { code }) => {
    if (w == null) return fitModelShots(res, { halfLife: 180, refDate: wk });
    const mixed = res.map(r => {
      const x = xgFor(code, LID[code], r);
      if (w === 0.5 && name.startsWith('xG 50')) { total++; if (x) withXg++; }
      return x ? { ...r, hg: (1 - w) * r.hg + w * x.xh, ag: (1 - w) * r.ag + w * x.xa } : r;
    });
    const base = fitModel(res, { halfLife: 180, refDate: wk });
    const m = fitModel(mixed, { halfLife: 180, refDate: wk });
    m.rho = base.rho; m.elo = base.elo; m.games = base.games;
    return m;
  };
  const rows = await matchedRows(dir, { fit });
  results[name] = {};
  for (const mw of [0, 0.3, 0.7]) {
    const t = rows.filter(r => r.test);
    results[name][mw] = t.reduce((s, r) => s + brier(predict(r.model, r.m.home, r.m.away, { eloWeight: 0.2, marketWeight: mw, odds: r.m.odds }).final, r.m), 0) / t.length;
  }
  console.log(`${name} : fait (${rows.filter(r => r.test).length} matchs 2025-26)`);
}
console.log(`\nMatchs de l'historique avec xG : ${(100 * withXg / Math.max(1, total)).toFixed(0)} %`);
console.log('\nBrier 1X2 sur 2025-26 (plus bas = mieux)');
for (const mw of [0, 0.3, 0.7]) console.log(`  cotes ${mw * 100} % : ` + Object.entries(results).map(([k, v]) => `${k} ${v[mw].toFixed(4)}`).join(' | '));
