// 🤖 Robot BotBet : bankroll virtuelle de 100 000 F gérée seule, toutes les 3 h, par la tâche du site.
// Il choisit lui-même les paris, le nombre de sélections et la mise, avec des règles fixes et publiques.
//
// Règle de jeu, issue du test sur 48 495 matchs (2019-2026, vraies cotes, scripts/test-pro-robot.mjs) :
//  - aux cotes moyennes, AUCUN pari simple n'a été rentable ; le moins mauvais : la victoire des gros favoris
//    (chance juste 75 %+) dans les championnats fiables (-0,4 à -0,9 %, +1,7 à +1,9 % avec la meilleure cote) ;
//  - outsiders (-13 %) et nuls (-3 %) perdent : jamais joués.
//  => le robot ne joue que la victoire des gros favoris, et seulement si BotBet y voit un avantage (chance x cote >= 1,01).
//     Il ne joue rien quand rien ne passe : ne pas parier fait partie de la stratégie.
import { couponStatus, paidOdds } from './pdf.js';
import { SAFE_LEAGUES } from './strategy.js';

export const ROBOT_START = 100000;      // bankroll de départ (F CFA, virtuelle)
export const ROBOT_MARKETS = ['1', '2']; // victoire du favori uniquement
export const ROBOT_MIN_FAIR = 0.75;     // chance juste d'après les cotes du marché (sans la marge)
export const ROBOT_MIN_EDGE = 0.01;     // chance BotBet x cote >= 1,01
export const ROBOT_MIN_ODDS = 1.10;    // cote minimum de chaque sélection (choix de Dublé, déc. 2026)
export const ROBOT_ODDS = [ROBOT_MIN_ODDS, 1.45]; // cote d'une sélection
export const ROBOT_MAX_LEGS = 2;        // simple ou combiné de 2
export const ROBOT_MAX_PER_CYCLE = 2;   // coupons par passage (toutes les 3 h)
export const ROBOT_MAX_PER_DAY = 6;
export const ROBOT_KELLY = 0.25;        // quart de Kelly
export const ROBOT_MAX_STAKE = 0.02;    // 2 % de la bankroll par coupon au plus
export const ROBOT_MAX_EXPOSURE = 0.05; // 5 % de la bankroll en jeu en même temps au plus
export const ROBOT_MIN_STAKE = 200;     // en dessous, pas de pari
export const ROBOT_DAY_STOP = 0.10;     // -10 % dans la journée : pause jusqu'au lendemain
export const ROBOT_DD_HALF = 0.25;      // -25 % depuis le sommet : mises divisées par 2
export const ROBOT_LEAD = 45 * 60000;   // pas de match qui commence dans moins de 45 min
export const ROBOT_AHEAD = 48 * 3600000; // matchs des 48 prochaines heures
// 🦈 Mode Requin (choix de Dublé : il accepte le risque) : les petites cotes des coupons longs (type fifi007), mais en 3 à 5 sélections.
// Marchés calibrés sur 48 482 matchs (scripts/test-pro-requin.mjs, corrections dans strategy.js). Cotes souvent estimées
// (le bookmaker ne les publie pas dans nos données) : la mise est fixe, 1 % de la bankroll, sans critère de Kelly.
export const REQUIN_MARKETS = ['1X', 'X2', 'H_O0.5', 'A_O0.5', 'H_O1.5', 'A_O1.5', 'O1.5', 'U3.5', 'U4.5', 'H_U2.5', 'A_U2.5', 'H_U3.5', 'A_U3.5', 'WH_H', 'WH_A', 'DNB1', 'DNB2', '1', '2'];
export const REQUIN_P = [0.72, 0.93];   // chance de chaque sélection ; la cote doit aussi valoir 1,10 ou plus
export const REQUIN_LEGS = [3, 5];
export const REQUIN_MIN_TOTAL = 0.30;   // chance que tout le coupon passe
export const REQUIN_STAKE = 0.01;       // 1 % de la bankroll
export const REQUIN_PER_DAY = 3;
const FAV_SIDE = { '1X': 'H', X2: 'A', 'H_O0.5': 'H', 'A_O0.5': 'A', 'H_O1.5': 'H', 'A_O1.5': 'A', WH_H: 'H', WH_A: 'A', DNB1: 'H', DNB2: 'A', '1': 'H', '2': 'A' };

/** Sélections du mode Requin (une par match, la plus probable), championnats fiables, 45 min à 48 h. c = candidat de picks.candidates() */
export function requinLegs(cands, now = Date.now(), ahead = ROBOT_AHEAD) {
  const best = new Map();
  for (const c of cands) {
    const f = c.fixture, id = c.market?.id, p = c.market?.p;
    if (!f || c.pred?.sport || !REQUIN_MARKETS.includes(id) || !SAFE_LEAGUES.has(c.league)) continue;
    if (!(f.date > now + ROBOT_LEAD && f.date <= now + ahead) || !(p >= REQUIN_P[0] && p <= REQUIN_P[1]) || !(c.odds >= ROBOT_MIN_ODDS)) continue;
    // cote du cote du favori seulement (« le favori marque », « double chance du favori »...) : jamais l'outsider
    const fin = c.pred?.final || {}, favH = (fin.h ?? 0) >= (fin.a ?? 0);
    if (FAV_SIDE[id] && FAV_SIDE[id] !== (favH ? 'H' : 'A')) continue;
    const leg = { key: c.key, league: c.league, home: f.home, away: f.away, date: f.date, marketId: id, label: c.market.label,
      p: Math.round(p * 1000) / 1000, odds: r2(c.odds), ...(c.estimated ? { estimated: true } : {}), ...(c.strat?.length ? { why: c.strat.join(' · ') } : {}) };
    const cur = best.get(c.key);
    if (!cur || leg.p > cur.p) best.set(c.key, leg);
  }
  return [...best.values()].sort((a, b) => b.p - a.p);
}

/** Coupon Requin : 3 à 5 sélections de matchs et championnats variés, tant que la chance totale reste >= 30 %. null sinon. */
export function requinCoupon(legs) {
  const pick = [], lgs = new Map();
  let p = 1;
  for (const l of legs) {
    if (pick.length >= REQUIN_LEGS[1]) break;
    if ((lgs.get(l.league) || 0) >= 2) continue; // 2 sélections au plus par championnat
    if (p * l.p < REQUIN_MIN_TOTAL) break;
    pick.push(l); p *= l.p; lgs.set(l.league, (lgs.get(l.league) || 0) + 1);
  }
  if (pick.length < REQUIN_LEGS[0]) return null;
  const odds = r2(pick.reduce((x, l) => x * l.odds, 1));
  return { legs: [...pick].sort((a, b) => a.date - b.date), odds, p: Math.round(p * 1000) / 1000, estimated: pick.some(l => l.estimated) };
}

export const ROBOT_RULES = [
  'Victoire des gros favoris seulement (75 % de chances ou plus d\'après le marché), championnats fiables',
  'Cote de 1,10 minimum par sélection ; pari seulement si BotBet voit un avantage d\'au moins 1 %',
  'Simple ou combiné de 2, jamais de nul, d\'outsider ni de score exact',
  'Mise : quart de Kelly, 2 % de la bankroll au plus, 5 % en jeu en même temps au plus',
  '🦈 Mode Requin : 1 coupon de 3 à 5 petites cotes (favori marque, double chance, moins de buts, gagne une mi-temps…), cote 1,10 minimum chacune, 30 %+ en tout, mise 1 %, 3 par jour au plus',
  '-10 % dans la journée : pause jusqu\'au lendemain · -25 % depuis le sommet : mises divisées par 2',
];

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const r2 = (x) => Math.round(x * 100) / 100;

/** Chance juste (sans marge) de la victoire domicile / extérieur d'après les cotes 1N2. */
export function fairWin(odds, side) {
  if (!(odds?.h > 1 && odds?.d > 1 && odds?.a > 1)) return null;
  const t = 1 / odds.h + 1 / odds.d + 1 / odds.a;
  return (side === '1' ? 1 / odds.h : 1 / odds.a) / t;
}

/** Sélections que le robot accepte, de la plus avantageuse à la moins avantageuse. c = candidat de picks.candidates(). */
export function robotLegs(cands, now = Date.now()) {
  const best = new Map();
  for (const c of cands) {
    const f = c.fixture, id = c.market?.id;
    if (!f || c.pred?.sport || !ROBOT_MARKETS.includes(id) || c.estimated || !SAFE_LEAGUES.has(c.league)) continue;
    if (!(f.date > now + ROBOT_LEAD && f.date <= now + ROBOT_AHEAD)) continue;
    const fair = fairWin(f.odds, id);
    if (fair == null || fair < ROBOT_MIN_FAIR) continue;
    if (!(c.odds >= ROBOT_ODDS[0] && c.odds <= ROBOT_ODDS[1])) continue;
    const ev = c.market.p * c.odds - 1;
    if (ev < ROBOT_MIN_EDGE) continue;
    const leg = { key: c.key, league: c.league, home: f.home, away: f.away, date: f.date, marketId: id, label: c.market.label,
      p: r2(c.market.p * 100) / 100, fair: Math.round(fair * 1000) / 1000, odds: r2(c.odds), ev: Math.round(ev * 1000) / 1000,
      ...(c.strat?.length ? { why: c.strat.join(' · ') } : {}) };
    const cur = best.get(c.key);
    if (!cur || leg.ev > cur.ev) best.set(c.key, leg);
  }
  return [...best.values()].sort((a, b) => b.ev - a.ev);
}

/** Gain ou perte d'un coupon réglé. */
export function robotProfit(c) {
  if (c.status === 'won') return Math.round(c.stake * (paidOdds(c) - 1));
  if (c.status === 'lost') return -c.stake;
  return 0;
}

/** État de la bankroll : solde, sommet, baisse, argent en jeu, résultat du jour, pause. */
export function robotState(hist, now = Date.now()) {
  const start = hist.start || ROBOT_START, coupons = hist.coupons || [];
  const done = coupons.filter(c => ['won', 'lost', 'void'].includes(c.status)).sort((a, b) => (a.settledAt || a.t) - (b.settledAt || b.t));
  let bal = start, peak = start;
  const curve = [start];
  for (const c of done) { bal += robotProfit(c); peak = Math.max(peak, bal); curve.push(bal); }
  const pending = coupons.filter(c => c.status === 'pending');
  const inPlay = pending.reduce((s, c) => s + c.stake, 0);
  const today = dayOf(now);
  const dayDone = done.filter(c => dayOf(c.settledAt || c.t) === today);
  const dayProfit = dayDone.reduce((s, c) => s + robotProfit(c), 0);
  const dayStart = bal - dayProfit;
  const paused = dayProfit <= -ROBOT_DAY_STOP * dayStart;
  const dd = peak > 0 ? (peak - bal) / peak : 0;
  const won = done.filter(c => c.status === 'won').length, lost = done.filter(c => c.status === 'lost').length;
  const staked = done.filter(c => c.status !== 'void').reduce((s, c) => s + c.stake, 0);
  let streak = 0;
  for (const c of [...done].reverse()) { if (c.status === 'won') streak++; else if (c.status === 'lost') break; }
  return { start, balance: Math.round(bal), peak: Math.round(peak), drawdown: dd, inPlay, available: Math.round(bal - inPlay), dayProfit, paused,
    played: done.length, won, lost, staked, profit: Math.round(bal - start), roi: staked ? (bal - start) / staked : null, streak, curve, pending: pending.length,
    todayCount: coupons.filter(c => dayOf(c.t) === today).length };
}

/** Mise conseillée : quart de Kelly sur la bankroll, plafonds, arrondi à 50 F. 0 = pas de pari. */
export function robotStake(p, odds, st) {
  if (!(odds > 1) || p * odds - 1 <= 0) return 0;
  const f = ROBOT_KELLY * (p * odds - 1) / (odds - 1);
  let amount = Math.min(f, ROBOT_MAX_STAKE) * st.balance;
  if (st.drawdown >= ROBOT_DD_HALF) amount /= 2;
  const stake = Math.floor(Math.min(amount, ROBOT_MAX_EXPOSURE * st.balance - st.inPlay) / 50) * 50;
  return stake >= ROBOT_MIN_STAKE ? stake : 0;
}

export const ROBOT_EVERY = 150 * 60000; // un passage toutes les 2 h 30 au plus (la tâche tourne toutes les 3 h)

/** Un passage du robot : ajoute 0, 1 ou 2 coupons à l'historique et note la décision. Renvoie les coupons ajoutés.
 * cands : candidats de picks.candidates() ou sélections déjà filtrées par robotLegs(). */
export function robotCycle(hist, cands, now = Date.now(), requin = []) {
  hist.start ||= ROBOT_START; hist.coupons ||= []; hist.log ||= [];
  const note = (msg) => { hist.log.push({ t: now, msg }); if (hist.log.length > 60) hist.log.splice(0, hist.log.length - 60); };
  const st = robotState(hist, now);
  if (st.paused) { note(`Pause : ${st.dayProfit} F aujourd'hui (limite -10 %). Reprise demain.`); return []; }
  if (st.todayCount >= ROBOT_MAX_PER_DAY) { note(`Déjà ${st.todayCount} coupons aujourd'hui : maximum atteint.`); return []; }
  const used = new Set(hist.coupons.filter(c => c.status === 'pending').flatMap(c => c.legs.map(l => l.key)));
  let legs = (cands.length && cands[0].fixture ? robotLegs(cands, now) : cands).filter(l => !used.has(l.key));
  const added = [], why = [];
  if (!legs.length) why.push('pas de gros favori avec un avantage');
  while (legs.length && added.length < ROBOT_MAX_PER_CYCLE && st.todayCount + added.length < ROBOT_MAX_PER_DAY) {
    // combiné de 2 si les deux sélections ont un avantage et que le combiné garde 60 %+ de chances, sinon simple
    const a = legs[0], b = legs.find(l => l !== a);
    let pick = [a];
    if (ROBOT_MAX_LEGS >= 2 && b && a.p * b.p >= 0.6) pick = [a, b];
    const odds = r2(pick.reduce((x, l) => x * l.odds, 1)), p = pick.reduce((x, l) => x * l.p, 1);
    const stake = robotStake(p, odds, st);
    if (!stake) { why.push(`avantage trop petit (${Math.round((p * odds - 1) * 1000) / 10} %)`); break; }
    const c = { id: `R${now.toString(36)}${added.length}`, t: now, legs: [...pick].sort((x, y) => x.date - y.date), odds, p: Math.round(p * 1000) / 1000,
      ev: Math.round((p * odds - 1) * 1000) / 1000, stake, status: 'pending' };
    hist.coupons.push(c); added.push(c);
    st.inPlay += stake;
    const keys = new Set(pick.map(l => l.key));
    legs = legs.filter(l => !keys.has(l.key));
  }
  // 🦈 mode Requin : 1 coupon de petites cotes par passage
  const today = dayOf(now), rqToday = hist.coupons.filter(c => c.mode === 'requin' && dayOf(c.t) === today).length;
  const usedNow = new Set([...used, ...added.flatMap(c => c.legs.map(l => l.key))]);
  const rq = requin.length && rqToday < REQUIN_PER_DAY && st.todayCount + added.length < ROBOT_MAX_PER_DAY ? requinCoupon(requin.filter(l => !usedNow.has(l.key))) : null;
  if (rq) {
    let stake = Math.floor(REQUIN_STAKE * st.balance / 50) * 50;
    if (st.drawdown >= ROBOT_DD_HALF) stake = Math.floor(stake / 100) * 50;
    stake = Math.min(stake, Math.floor((ROBOT_MAX_EXPOSURE * st.balance - st.inPlay) / 50) * 50);
    if (stake >= ROBOT_MIN_STAKE) {
      const c = { id: `Q${now.toString(36)}`, t: now, mode: 'requin', ...rq, ev: Math.round((rq.p * rq.odds - 1) * 1000) / 1000, stake, status: 'pending' };
      hist.coupons.push(c); added.push(c); st.inPlay += stake;
    } else why.push('trop d\'argent déjà en jeu pour le mode Requin');
  } else if (requin.length && rqToday >= REQUIN_PER_DAY) why.push(`déjà ${REQUIN_PER_DAY} coupons Requin aujourd'hui`);
  else if (requin.length || !legs.length) why.push('pas assez de petites cotes sûres pour un coupon Requin');
  if (added.length) note(`${added.length} coupon${added.length > 1 ? 's' : ''} : ` + added.map(c => `${c.mode === 'requin' ? `🦈 Requin de ${c.legs.length}` : c.legs.length === 1 ? 'simple' : 'combiné de 2'} @${c.odds}, mise ${c.stake} F`).join(' ; '));
  else note(`Aucun pari : ${why.join(', ') || 'rien de bon'} dans les 48 heures. Je garde l'argent.`);
  return added;
}

/** Met à jour le statut des coupons dont les lignes viennent d'être réglées. Renvoie true si quelque chose change. */
export function robotSettle(hist, now = Date.now()) {
  let changed = false;
  for (const c of hist.coupons || []) {
    if (c.status !== 'pending') continue;
    const st = couponStatus(c);
    if (st !== 'pending') { c.status = st; c.settledAt = now; c.profit = robotProfit(c); changed = true; }
  }
  return changed;
}

/** Le robot doit-il passer maintenant ? (dernier passage il y a plus de 2 h 30) */
export const robotDue = (hist, now = Date.now()) => !(hist.log || []).length || now - hist.log.at(-1).t >= ROBOT_EVERY;
