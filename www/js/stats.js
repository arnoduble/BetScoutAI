// Classements, forme, confrontations directes, backtest du modele.
import { fitModel, predict } from './model.js';
import { computeMarkets } from './markets.js';

const DAY = 86400000;

/** Classement a partir des resultats (depuis une date donnee). */
export function standings(results, since = 0) {
  const t = {};
  const row = (n) => (t[n] ??= { team: n, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] });
  results.filter(m => m.date >= since).forEach(m => {
    const h = row(m.home), a = row(m.away);
    h.p++; a.p++; h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.pts += 3; h.form.push('V'); a.form.push('D'); }
    else if (m.hg < m.ag) { a.w++; h.l++; a.pts += 3; h.form.push('D'); a.form.push('V'); }
    else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('N'); a.form.push('N'); }
  });
  return Object.values(t)
    .map(r => ({ ...r, gd: r.gf - r.ga, form: r.form.slice(-5) }))
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team));
}

/** Debut de la saison en cours = premier match apres la plus longue pause estivale. */
export function seasonStart(results) {
  if (!results.length) return 0;
  const sorted = results.map(r => r.date).sort((a, b) => a - b);
  let best = 0, start = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > best && gap > 30 * DAY) { best = gap; start = sorted[i]; }
  }
  return start;
}

/** Derniers matchs d'une equipe. */
export function teamForm(results, team, n = 6, venue = null) {
  return results
    .filter(m => (venue !== 'away' && m.home === team) || (venue !== 'home' && m.away === team))
    .slice(-n)
    .map(m => {
      const isHome = m.home === team;
      // hockey : score final (prolongation incluse)
      const H = m.fh ?? m.hg, A = m.fa ?? m.ag;
      const gf = isHome ? H : A, ga = isHome ? A : H;
      return { ...m, opp: isHome ? m.away : m.home, isHome, gf, ga, res: gf > ga ? 'V' : gf < ga ? 'D' : 'N' };
    })
    .reverse();
}

/** Statistiques de buts sur les N derniers matchs. */
export function teamTrends(results, team, n = 10, line = 2.5) {
  const f = teamForm(results, team, n);
  if (!f.length) return null;
  const k = f.length;
  return {
    n: k,
    gf: f.reduce((s, m) => s + m.gf, 0) / k,
    ga: f.reduce((s, m) => s + m.ga, 0) / k,
    over25: f.filter(m => m.gf + m.ga > line).length / k,
    btts: f.filter(m => m.gf > 0 && m.ga > 0).length / k,
    cs: f.filter(m => m.ga === 0).length / k,
    fts: f.filter(m => m.gf === 0).length / k,
    pts: f.reduce((s, m) => s + (m.res === 'V' ? 3 : m.res === 'N' ? 1 : 0), 0) / k,
  };
}

export function headToHead(results, a, b, n = 8) {
  return results.filter(m => (m.home === a && m.away === b) || (m.home === b && m.away === a)).slice(-n).reverse();
}

/**
 * Backtest "walk-forward" : pour chaque semaine de la saison, le modele est
 * reajuste uniquement avec les matchs anterieurs, puis on predit la semaine.
 */
export function backtest(results, settings = {}, { maxMatches = 220, valueEdge = 0.05, fitExtra = {}, predictFn = null, afterFit = null, overId = 'O2.5', bttsId = 'BTTS_Y', fitFn = null } = {}) {
  // on garde au moins 80 matchs d'historique avant le premier match teste
  const test = results.slice(Math.max(80, results.length - maxMatches));
  if (test.length < 10) return null;

  const stats = {
    n: 0, correct: 0, brier: 0, logloss: 0,
    mktN: 0, mktCorrect: 0, mktBrier: 0,
    ouN: 0, ouCorrect: 0, bttsCorrect: 0,
    bets: 0, staked: 0, ret: 0, wins: 0,
    safeN: 0, safeWin: 0,
    calib: Array.from({ length: 10 }, () => ({ n: 0, p: 0, hit: 0 })),
    curve: [],
  };
  let weekStart = test[0].date, model = null;
  for (const m of test) {
    if (!model || m.date - weekStart > 6 * DAY) {
      weekStart = m.date;
      model = (fitFn || fitModel)(results.filter(r => r.date < weekStart - 3600000), { halfLife: settings.halfLife, refDate: weekStart, ...fitExtra });
      afterFit?.(model, results.filter(r => r.date < weekStart - 3600000));
    }
    if ((model.games[m.home] ?? 0) < 3 || (model.games[m.away] ?? 0) < 3) continue;
    const odds = m.odds && m.odds.h ? m.odds : null;
    const pred = predictFn ? predictFn(model, m) : predict(model, m.home, m.away, { eloWeight: settings.eloWeight, marketWeight: settings.marketWeight, odds });
    const f = pred.final;
    const outcome = m.hg > m.ag ? 'h' : m.hg === m.ag ? 'd' : 'a';
    const pick = f.h >= f.d && f.h >= f.a ? 'h' : f.a >= f.d ? 'a' : 'd';
    stats.n++;
    if (pick === outcome) stats.correct++;
    stats.brier += ['h', 'd', 'a'].reduce((s, k) => s + (f[k] - (k === outcome ? 1 : 0)) ** 2, 0);
    stats.logloss -= Math.log(Math.max(1e-6, f[outcome]));
    ['h', 'd', 'a'].forEach(k => {
      const b = stats.calib[Math.min(9, Math.floor(f[k] * 10))];
      b.n++; b.p += f[k]; if (k === outcome) b.hit++;
    });
    if (pred.market) {
      const mk = pred.market;
      const mp = mk.h >= mk.d && mk.h >= mk.a ? 'h' : mk.a >= mk.d ? 'a' : 'd';
      stats.mktN++; if (mp === outcome) stats.mktCorrect++;
      stats.mktBrier += ['h', 'd', 'a'].reduce((s, k) => s + (mk[k] - (k === outcome ? 1 : 0)) ** 2, 0);
    }
    const mk = computeMarkets(pred, {});
    const pO = mk.find(x => x.id === overId).p, pB = mk.find(x => x.id === bttsId).p;
    stats.ouN++;
    const line = parseFloat(overId.replace(/^\D+/, '')) || 2.5;
    const tot = Number.isFinite(m.fh) ? m.fh + m.fa : m.hg + m.ag;
    if ((pO >= 0.5) === (tot > line)) stats.ouCorrect++;
    if ((pB >= 0.5) === (m.hg > 0 && m.ag > 0)) stats.bttsCorrect++;
    // selection "sure" : double chance du favori
    const dc = f.h >= f.a ? { p: f.h + f.d, win: outcome !== 'a' } : { p: f.a + f.d, win: outcome !== 'h' };
    if (dc.p >= 0.75) { stats.safeN++; if (dc.win) stats.safeWin++; }
    // value bets (mise fixe 1 unite)
    if (odds) {
      for (const k of ['h', 'd', 'a']) {
        const o = odds[k];
        if (o > 1 && f[k] * o - 1 >= valueEdge && o <= 8) {
          stats.bets++; stats.staked++;
          if (k === outcome) { stats.ret += o; stats.wins++; }
          stats.curve.push(stats.ret - stats.staked);
        }
      }
    }
  }
  if (!stats.n) return null;
  return {
    ...stats,
    accuracy: stats.correct / stats.n,
    brier: stats.brier / stats.n,
    logloss: stats.logloss / stats.n,
    mktAccuracy: stats.mktN ? stats.mktCorrect / stats.mktN : null,
    mktBrier: stats.mktN ? stats.mktBrier / stats.mktN : null,
    ouAccuracy: stats.ouCorrect / stats.ouN,
    bttsAccuracy: stats.bttsCorrect / stats.ouN,
    safeRate: stats.safeN ? stats.safeWin / stats.safeN : null,
    roi: stats.staked ? (stats.ret - stats.staked) / stats.staked : null,
  };
}
