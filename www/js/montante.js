// 📈 Montante du père de famille : 10 000 F misés sur le coupon du jour, tout le gain remis le lendemain,
// retour à 10 000 F après chaque échec. Option : encaisser après N paliers gagnés (objectif).
// Calculée sur l'historique public réel du coupon (data/botbet-pdf-history.json).
export const MONTANTE_BASE = 10000;
export const MONTANTE_GOALS = [0, 2, 3, 5, 7, 10]; // 0 = sans objectif (on remet tout jusqu'à l'échec)

/** Découpe l'historique en montantes. hist : coupons du père de famille ({ day, odds, status, none? }). */
export function montanteRuns(hist, { base = MONTANTE_BASE, goal = 0 } = {}) {
  const cs = [...(hist || [])].filter(c => !c.none && c.odds > 1).sort((a, b) => String(a.day).localeCompare(String(b.day)));
  const runs = [];
  let run = null, bank = 0;
  const open = (day) => (run = { start: day, steps: [], end: 'running', paliers: 0, amount: base });
  for (const c of cs) {
    if (!run) open(c.day);
    const st = c.status || 'pending', stake = run.amount;
    if (st === 'won') { run.amount = Math.round(stake * c.odds); run.paliers++; }
    run.steps.push({ day: c.day, odds: c.odds, status: st, stake, after: st === 'won' ? run.amount : st === 'lost' ? 0 : stake });
    if (st === 'lost') { run.end = 'lost'; run.amount = 0; run.last = c.day; bank -= base; runs.push(run); run = null; }
    else if (st === 'won' && goal && run.paliers >= goal) { run.end = 'cashed'; run.last = c.day; bank += run.amount - base; runs.push(run); run = null; }
  }
  if (run) runs.push(run);
  const done = runs.filter(r => r.end !== 'running'), settled = cs.filter(c => ['won', 'lost'].includes(c.status));
  const won = settled.filter(c => c.status === 'won').length;
  const best = runs.reduce((m, r) => Math.max(m, ...r.steps.map(s => s.after)), base);
  return {
    runs, current: runs.find(r => r.end === 'running') || null,
    stats: { coupons: settled.length, won, lost: settled.length - won, rate: settled.length ? won / settled.length : null,
      finished: done.length, cashed: done.filter(r => r.end === 'cashed').length,
      avgDays: done.length ? done.reduce((a, r) => a + r.steps.length, 0) / done.length : null,
      avgPaliers: done.length ? done.reduce((a, r) => a + r.paliers, 0) / done.length : null,
      maxPaliers: Math.max(0, ...runs.map(r => r.paliers)), best, bank },
  };
}

// Simulation 2019-2026 (scripts/test-pro-montante.mjs) : regle exacte du coupon, 14 championnats fiables, vraies cotes.
export const MONTANTE_SIM = {
  coupons: 985, rate: 0.727, odds: 1.32, avgRun: 2.66, medRun: 2, record: 19,
  reach: { 1: 0.71, 2: 0.543, 3: 0.39, 4: 0.309, 5: 0.216, 7: 0.10, 10: 0.03 },
  goals: { 2: { cashed: 0.534, days: 1.7, perRun: -723 }, 3: { cashed: 0.382, days: 2.3, perRun: -1245 }, 5: { cashed: 0.199, days: 2.9, perRun: -2052 },
    7: { cashed: 0.10, days: 3.3, perRun: -3077 }, 10: { cashed: 0.029, days: 3.6, perRun: -5509 }, 0: { cashed: 0, days: 3.7, perRun: -10000 } },
};
