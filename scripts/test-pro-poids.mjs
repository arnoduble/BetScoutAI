// Test : meilleurs poids des cotes du marche et du classement Elo (reglages par defaut de l'appli).
// Choix sur 2022-23 a 2024-25, verification sur 2025-26 jamais vue. Brier 1X2 (plus bas = mieux).
import { matchedRows, brier } from './pro-lib.mjs';
const { predict } = await import('../www/js/model.js');
const rows = await matchedRows(process.argv[2] || 'hist');
const evalSet = (sel, ew, mw) => { let b = 0, n = 0; for (const r of rows) { if (!sel(r)) continue; b += brier(predict(r.model, r.m.home, r.m.away, { eloWeight: ew, marketWeight: mw, odds: r.m.odds }).final, r.m); n++; } return b / n; };
const res = [];
for (const mw of [0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) for (const ew of [0, 0.1, 0.2, 0.3]) res.push({ mw, ew, train: evalSet(r => !r.test, ew, mw), test: evalSet(r => r.test, ew, mw) });
const best = res.reduce((a, b) => (b.train < a.train ? b : a));
const cur = res.find(x => x.mw === 0.3 && x.ew === 0.2);
console.log(`Reglage actuel (marche 30 %, Elo 20 %) : entrainement ${cur.train.toFixed(4)} | 2025-26 ${cur.test.toFixed(4)}`);
console.log(`Meilleur sur l'entrainement : marche ${best.mw * 100} %, Elo ${best.ew * 100} % -> 2025-26 ${best.test.toFixed(4)} (${(best.test - cur.test).toFixed(4)})`);
for (const x of res.filter(x => x.ew === best.ew)) console.log(`  marche ${String(x.mw * 100).padStart(3)} % (Elo ${x.ew * 100} %) : entrainement ${x.train.toFixed(4)} | 2025-26 ${x.test.toFixed(4)}`);
