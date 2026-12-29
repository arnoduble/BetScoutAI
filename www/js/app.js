import { LEAGUES, leagueByCode, loadLeague, loadFixtures, clearCache, diagnose, netLog, espnResults, loadPossession, espnLineup, loadOddsOpen, loadOddsCompare, loadInjuries, loadPlayers, espnLive, ESPN_SLUG } from './data.js';
import { fitModel, fitModelShots, predict, possAdjust, lineupAdjust } from './model.js';
import { computeMarkets, topScores, likelyScore, confidence, mainTip, kelly, settle, fairOdds, marketDefs } from './markets.js';
import { standings, seasonStart, teamForm, teamTrends, headToHead, backtest } from './stats.js';
import { candidates, safest, valueBets, PROFILES, SHOWN_PROFILES, buildCoupon, bookOdds, tipsterPicks, buildC10, C10_MIXES, targetCoupon, subCoupons, subCouponsKeep, prudentP, drawRisk, disagreement } from './picks.js';
import { store, matchKey, DEFAULT_SETTINGS } from './store.js';
import { euroPriors, DOMESTIC_FOR_CUPS, sameClub } from './euro.js';
import { predictHockey, calibrateTies, buildHockeyEngine, hockeyStandings, hockeyMarketName } from './hockey.js';
import { fitBasket, predictBasket, buildBasketEngine, basketStandings, basketMarketName, backtestBasket } from './basket.js';
import { fitTennis, predictTennis, buildTennisEngine, tennisRanking, tennisMarketName, backtestTennis } from './tennis.js';
import { systemStats, systemReturn, montanteCoupon, montantePlan } from './systems.js';
import { parseQuery, parseSport, periodRange, glossaryFor, findFixture, GLOSSARY, GUIDE, parseAnswer, norm } from './chat.js';
import { parseCouponText, rebuildCoupon, RECOUPON_MIN_ODDS, favSideOk } from './recoupon.js';
import { buildPdfCoupon, pdfStats, couponStatus, paidOdds, PDF_STAKE, PDF_LEGS, PDF_MIN_P, PDF_MIN_ODDS, PDF_MAX_LEGS } from './pdf.js';
import { buildWeekendCoupons, weekendStats, WE_STAKE } from './weekend.js';
import { ruleFor, regleCoupons } from './regle.js';
import { APP_BUILD, APP_NAME, APP_FILE, APP_VERSION_FILE, HIST_PREFIX } from './version.js';
import { firstLeg, retourInfo, adjustModel } from './retour.js';
import { matchType, balanced, BALANCED_EVENTS } from './ouverture.js';
import { shareCouponImage } from './share-img.js';
import { setHealth } from './health.js';
import { cardPick, teamFouls, bookedPlayers } from './cartons.js';
import { setAntiDraw } from './strategy.js';
import { specialKind, cornerProb, saferCornerLine, findScorer, verdict } from './special.js';
import { matchLeg } from './recoupon.js';
import { journalSnapshot } from './journal.js';
import { robotLegs, robotState, robotProfit, ROBOT_RULES, ROBOT_START, requinLegs, requinCoupon } from './robot.js';
import { legMarket, oddsVerdict } from './cotes.js';
import { MONTANTE_BASE, MONTANTE_GOALS, MONTANTE_SIM, montanteRuns } from './montante.js';
import { LONG_FAMILIES, LONG_STYLES, LONG_TARGETS, longLegs, longCoupons, chanceFor, legsFor } from './longcoupon.js';
import { buildGrille, buildWeekendGrille, buildFixedGrille, grilleStats, GR_DRAW_MIN } from './grille.js';
import { bestEvents, EVENT_FAMS, shotModel, expectedShots, SHOT_LEAGUES } from './event.js';
import * as PREM from './premium.js';
import { cardModel, expectedCards, cornerModel, expectedCorners, buildEngine, jointProb, legProbs, autoCombi, COMBI_PROFILES, COMBI_MARGIN, settleCombi, settleLeg, legLabel } from './mycombi.js';

const DAY = 86400000;
const $view = document.getElementById('view');
const state = {
  leagues: {},            // code -> { data, model }
  league: null,
  sub: 'matchs',
  top: null, topTab: 'tipster', topRange: 3,
  analyse: { league: null, home: '', away: '', odds: {} },
  selMap: {},             // id -> sélection affichee (pour le bouton +)
};

// ---------- coupon : 30 selections au plus ----------
const MAX_SEL = 30;
{
  const add = store.addToCoupon.bind(store), save = store.saveCoupon.bind(store);
  store.addToCoupon = (sel) => {
    const c = store.coupon;
    if (c.length >= MAX_SEL && !c.some(x => x.matchKey === sel.matchKey)) { toast(`Ton coupon est plein : ${MAX_SEL} sélections au plus`); return c; }
    return add(sel);
  };
  store.saveCoupon = (c) => {
    if (c.length > MAX_SEL) { toast(`Coupon limité à ${MAX_SEL} sélections : les ${c.length - MAX_SEL} dernières ne sont pas ajoutées`); c = [...c].sort((x, y) => x.date - y.date).slice(0, MAX_SEL); }
    return save(c);
  };
}

// ---------- sport (football / hockey) ----------
// hockey mis en test (29/12) : pas de suivi des résultats de ses coupons
const SPORTS = [['foot', '⚽', 'Football'], ['basket', '🏀', 'Basket'], ['tennis', '🎾', 'Tennis']];
const sport = () => (SPORTS.some(([k]) => k === store.settings.sport) ? store.settings.sport : 'foot');
const sportLeagues = () => LEAGUES.filter(l => (l.sport || 'foot') === sport());
const sportOf = (L) => L?.data?.league?.sport || 'foot';
const isHockey = (L) => sportOf(L) === 'hockey';
const isTwoWay = (L) => ['basket', 'tennis'].includes(sportOf(L)); // pas de match nul
const DEFAULT_LEAGUE = { hockey: 'NHL', basket: 'NBA', tennis: 'ATP' };
// Top IA : un sport ou "Mixte" (tous les sports dans les memes coupons)
const topSport = () => (store.settings.topSport === 'mixte' ? 'mixte' : sport());
function renderSportBar(show, onTop = false) {
  const bar = document.getElementById('sportbar');
  if (!bar) return;
  bar.hidden = !show;
  if (!show) return;
  const cur = onTop ? topSport() : sport();
  const list = onTop ? [['mixte', '🔀', 'Mixte'], ...SPORTS] : SPORTS;
  bar.innerHTML = list.map(([k, i, l]) => `<button class="sp ${cur === k ? 'on' : ''}" data-sport="${k}"><span>${i}</span>${l}</button>`).join('');
  bar.querySelectorAll('[data-sport]').forEach(b => b.onclick = () => {
    if (b.dataset.sport === cur) return;
    const k = b.dataset.sport;
    store.saveSettings(k === 'mixte' ? { ...store.settings, topSport: 'mixte' } : { ...store.settings, sport: k, topSport: k });
    state.league = null; state.top = null; state.topReset = Date.now(); state.analyse = { league: null, home: '', away: '', odds: {} }; state.sub = 'matchs';
    route();
  });
}

// ---------- utilitaires ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
const fmtOdds = (o) => (o && Number.isFinite(o) ? o.toFixed(2).replace('.', ',') : '-');
const curLabel = () => (store.settings.currency === 'FCFA' ? 'F' : store.settings.currency);
const money = (v) => {
  const dec = store.settings.currency === 'FCFA' ? 0 : 2;
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0)} ${curLabel()}`;
};
const dFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const tFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const sFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' });
const dayLabel = (t) => {
  const d = new Date(t), today = new Date();
  const diff = Math.round((new Date(d.toDateString()) - new Date(today.toDateString())) / DAY);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Demain';
  return dFmt.format(d);
};
const short = (name) => String(name).replace(/ (FC|CF|AFC|SC|AC|SCO|OSC)$/, '').replace(/^(FC|AC|AS|SC|SV|VfL|VfB|TSG|RC|OGC|AJ|RCD|CA|CD|UD|SD) /, '');

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}
const loader = (msg = 'Chargement...') => `<div class="loader"><div class="spin"></div><div>${esc(msg)}</div></div>`;
const tick = () => new Promise(r => setTimeout(r, 0));

function confRing(c) {
  const r = 18, C = 2 * Math.PI * r;
  const col = c >= 65 ? 'var(--accent)' : c >= 45 ? 'var(--amber)' : 'var(--red)';
  return `<div class="conf" title="Indice de confiance"><svg width="44" height="44"><circle cx="22" cy="22" r="${r}" stroke="var(--line)" stroke-width="4" fill="none"/>
  <circle cx="22" cy="22" r="${r}" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="${C * c / 100} ${C}"/></svg><span>${c}</span></div>`;
}
const bar = (f) => `<div class="bar"><i class="h" style="width:${f.h * 100}%"></i><i class="d" style="width:${f.d * 100}%"></i><i class="a" style="width:${f.a * 100}%"></i></div>`;
const formBadges = (arr) => `<span class="form">${arr.map(r => `<i class="${r}">${r}</i>`).join('')}</span>`;

// ---------- données + modèle ----------
// Comparateur de cotes : chaque match recoit la meilleure cote de chaque pari (et les cotes 1N2 de chaque bookmaker)
async function attachBestOdds(code, fixtures) {
  const list = (await loadOddsCompare()).filter(m => m.div === code);
  if (!list.length) return;
  for (const f of fixtures) {
    const m = list.find(x => Math.abs(x.date - f.date) < DAY && sameClub(x.home, f.home) && sameClub(x.away, f.away));
    if (m) { f.odds = { ...(f.odds || {}), best: m.best, books: m.books, nBooks: m.n }; }
  }
}
async function getLeague(code, force = false) {
  const cached = state.leagues[code];
  if (cached && !force) return cached;
  const data = await loadLeague(code, { force });
  const L = { code, data, fitExtra: {} };
  await attachBestOdds(code, data.fixtures).catch(() => {});
  if (data.league.cup) {
    // coupes d'Europe : niveau de depart = niveau national x force du championnat
    const dom = await domesticModels();
    const teams = [...new Set([...data.results, ...data.fixtures].flatMap(m => [m.home, m.away]))];
    const pr = euroPriors(teams, dom);
    L.links = pr.links;
    L.fitExtra = { prior: 6, priorRatings: pr.priorRatings, eloInit: pr.eloInit };
  }
  const sp = data.league.sport || 'foot';
  L.model = sp === 'basket' ? fitBasket(data.results, { refDate: Date.now() })
    : sp === 'tennis' ? fitTennis(data.results, { refDate: Date.now() })
    : sp === 'foot' && !data.league.cup ? fitModelShots(data.results, { halfLife: store.settings.halfLife, refDate: Date.now() })
    : fitModel(data.results, { halfLife: store.settings.halfLife, refDate: Date.now(), ...L.fitExtra });
  if (data.league.cup) {
    // corners en coupe d'Europe : ratios de corners du championnat national de chaque club
    const att = {}, def = {};
    for (const [t, l] of Object.entries(L.links || {})) {
      const cm = state.leagues[l.code]?.corners;
      if (cm?.att[l.team]) { att[t] = cm.att[l.team]; def[t] = cm.def[l.team]; }
    }
    L.corners = Object.keys(att).length ? { Lh: 5.3, La: 4.5, att, def } : null;
    // cartons en coupe d'Europe : tendances du championnat national de chaque club
    const katt = {}, kdef = {};
    for (const [t, l] of Object.entries(L.links || {})) { const k = state.leagues[l.code]?.cards; if (k?.att[l.team]) { katt[t] = k.att[l.team]; kdef[t] = k.def[l.team]; } }
    L.cardsCup = Object.keys(katt).length ? { Lh: 2.0, La: 2.2, red: 0.15, att: katt, def: kdef, ref: {} } : null;
  } else L.corners = sp === 'foot' ? cornerModel(data.results) : null;
  L.cards = sp === 'foot' && !data.league.cup ? cardModel(data.results) : null;
  // possession moyenne recente des equipes (football)
  if (sp === 'foot' && !data.league.cup) { try { L.poss = (await loadPossession())?.leagues?.[code] || null; } catch { L.poss = null; } }
  if (sp === 'foot') { try { L.oddsOpen = await loadOddsOpen(); } catch { L.oddsOpen = {}; } recordOpenOdds(code, data.fixtures); }
  if (sp === 'foot') { try { L.inj = await loadInjuries(); } catch { L.inj = {}; } }
  if (sp === 'foot') { try { const P = await loadPlayers();
    // coupes d'Europe : chaque club garde les stats de sa saison dans son championnat
    L.players = data.league.cup ? Object.assign({}, ...Object.values(P || {}).map(x => x?.teams || {})) : P?.[code]?.teams || null;
    if (L.players && !Object.keys(L.players).length) L.players = null; } catch { L.players = null; } }
  if (data.league.sport === 'hockey') calibrateTies(L.model, data.results);
  state.leagues[code] = L;
  return L;
}

let domesticPromise = null;
async function domesticModels() {
  domesticPromise ||= (async () => {
    const codes = [...DOMESTIC_FOR_CUPS], out = {};
    const worker = async () => {
      while (codes.length) {
        const c = codes.shift();
        try { out[c] = (await getLeague(c)).model; } catch { /* championnat indisponible */ }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return out;
  })();
  const res = await domesticPromise;
  if (!Object.keys(res).length) domesticPromise = null; // reessayer plus tard
  return res;
}

function predictFixture(L, f) {
  const s = store.settings;
  // 90 % de cotes teste pour le football seulement : les autres sports gardent 30 % tant qu'ils n'ont pas ete testes
  const mwOther = s.marketWeight >= 0.9 ? 0.3 : s.marketWeight; // hockey, basket, tennis : reglage propre (non teste a 100 %)
  if (isHockey(L)) return predictHockey(L.model, f.home, f.away, { eloWeight: s.eloWeight, marketWeight: mwOther, odds: f.odds });
  if (sportOf(L) === 'basket') return predictBasket(L.model, f.home, f.away, { eloWeight: s.eloWeight, marketWeight: mwOther, odds: f.odds });
  if (sportOf(L) === 'tennis') return predictTennis(L.model, f.home, f.away, { marketWeight: mwOther, odds: f.odds, bestOf: f.bestOf });
  const odds = f.odds && f.odds.h ? f.odds : null;
  // football : la possession moyenne ajuste les forces d'attaque / defense avant le calcul
  let model = L.poss ? possAdjust(L.model, f.home, f.away, L.poss) : L.model;
  const lu = state.lineups?.[matchKey(L.code, f)];
  if (lu?.published) model = lineupAdjust(model, f.home, f.away, lu.home.miss, lu.away.miss);
  else { // composition pas encore connue : nouveaux blesses / suspendus (API-Football)
    const inj = injuriesFor(L, f);
    if (inj && (inj.freshH || inj.freshA)) model = lineupAdjust(model, f.home, f.away, Math.min(0.6, INJ_EFFECT * inj.freshH), Math.min(0.6, INJ_EFFECT * inj.freshA), 1);
  }
  const pr = predict(model, f.home, f.away, { eloWeight: s.eloWeight, marketWeight: s.marketWeight, odds, neutral: f.neutral });
  // coupes : match retour -> effet du score de l'aller sur l'IA seule (le pronostic final reste celui des cotes)
  if (L.cup && L.data?.results) { const info = retourInfo(firstLeg(L.data.results, f)); if (info) { pr.retour = info; pr.model = adjustModel(pr.model, info); } }
  return pr;
}

function refitAll() {
  const s = store.settings;
  Object.values(state.leagues).forEach(L => { if (isTwoWay(L)) return; const fit = sportOf(L) === 'foot' && !L.data.league.cup ? fitModelShots : fitModel; L.model = fit(L.data.results, { halfLife: s.halfLife, refDate: Date.now(), ...L.fitExtra }); if (isHockey(L)) calibrateTies(L.model, L.data.results); });
  state.top = null; state.topReset = Date.now();
}

// ---------- routeur ----------
const routes = { premium: viewPremium, matchs: viewMatchs, match: viewMatch, top: viewTop, analyse: viewAnalyse, coupon: viewCoupon, suivi: viewSuivi, chat: viewChat, pdf: viewPdf, weekend: viewWeekend, regle: viewRegle,  cartons: viewCartons, buts: viewButs, long: viewLong, montante: viewMontante, resultats: viewResults, bilan: viewBilan };
async function route() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'chat').split('/').map(decodeURIComponent);
  const name = routes[parts[0]] ? parts[0] : 'chat'; // BetBot est la page d'accueil
  const tab = name === 'match' ? 'matchs' : (name === 'pdf' || name === 'weekend' || name === 'regle' || name === 'desaccord' || name === 'cartons' || name === 'buts' || name === 'long' || name === 'montante' || name === 'bilan') ? 'top' : name;
  renderSportBar(['matchs', 'top', 'analyse'].includes(name), name === 'top');
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  window.scrollTo(0, 0);
  hideCombiBar();
  document.body.classList.remove('has-slip');
  document.body.classList.toggle('on-chat', name === 'chat');
  if (name !== 'chat') stopSpeak();
  try { await routes[name](...parts.slice(1)); setTimeout(() => updateLive().catch(() => {}), 50); }
  catch (e) { console.error(e); $view.innerHTML = errorBox(e); }
  updateBadge();
}
const errorBox = (e) => `<div class="empty"><div class="big">📡</div><p><b>Impossible de charger les données</b></p><p class="small">${esc(e.message || e || 'erreur inconnue')}</p>
  <div class="grid2"><button class="btn" onclick="location.reload()">Réessayer</button><button class="btn secondary" onclick="window.__diag()">Diagnostic</button></div></div>`;
window.addEventListener('hashchange', route);

function updateBadge() {
  const n = store.coupon.length, b = document.getElementById('coupon-badge');
  b.textContent = n; b.hidden = !n;
}

// ---------- MATCHS ----------
function leagueChips(active, onAttr = 'data-league') {
  const favs = store.settings.favorites;
  const pool = sportLeagues();
  const list = [...favs.map(leagueByCode).filter(l => l && pool.includes(l)), ...pool.filter(l => !favs.includes(l.code))];
  const all = onAttr === 'data-league' ? `<button class="chip ${active === 'ALL' ? 'on' : ''}" data-league="ALL">🌍 Tous les matchs</button>` : '';
  return `<div class="chips">${all}${list.map(l => `<button class="chip ${l.code === active ? 'on' : ''}" ${onAttr}="${l.code}">${l.flag} ${esc(l.name)}</button>`).join('')}</div>`;
}

// ---------- Recherche d'un match (texte ou voix) dans tous les championnats suivis ----------
function bindMatchSearch() {
  const inp = document.getElementById('msearch'), out = document.getElementById('msearch-res'), mic = document.getElementById('msearch-mic');
  if (!inp) return;
  let t = null;
  const run = async () => {
    const q = inp.value.trim();
    if (q.length < 3) { out.innerHTML = ''; return; }
    out.innerHTML = loader('Recherche…');
    const top = await ensureTop(null, 'mixte').catch(() => null);
    if (inp.value.trim() !== q) return;
    const all = (top?.entries || []).filter(e => e.fixture.date > Date.now() - 2 * 3600000);
    const words = q.toLowerCase().split(/\s+|-/).filter(w => w.length >= 3);
    // classement : d'abord les matchs ou tous les mots trouvent une equipe, puis les autres
    const score = (e) => words.filter(w => findFixture(w, [e.fixture], { fuzzy: true })).length;
    const hit = all.map(e => ({ e, n: score(e) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n || a.e.fixture.date - b.e.fixture.date).slice(0, 12).map(x => x.e);
    const partial = words.length > 1 && hit.length && score(hit[0]) < words.length;
    out.innerHTML = hit.length ? `${partial ? `<div class="small muted" style="margin-bottom:4px">Pas de match « ${esc(q)} » à venir. Voici les matchs des équipes trouvées :</div>` : ''}<div class="card">${hit.map(e => { const lg = leagueByCode(e.league) || {}; const fp = e.pred.final;
        return `<div class="sel" data-open="${esc(e.league + '§' + e.key)}" style="cursor:pointer"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag || ''} ${esc(lg.name || e.league)} · ${esc(dayLabel(e.fixture.date))} ${tFmt.format(new Date(e.fixture.date))}</div><div class="ellipsis"><b>${esc(e.fixture.home)}</b> - <b>${esc(e.fixture.away)}</b></div></div>${fp ? `<div class="small" style="text-align:right;flex:none">1 ${pct(fp.h)}<br>N ${pct(fp.d)} · 2 ${pct(fp.a)}</div>` : ''}</div>`; }).join('')}</div>`
      : `<div class="card small">Aucun match à venir trouvé pour « ${esc(q)} » dans tes championnats. Vérifie l'orthographe, ou ajoute le championnat dans ⚙️ Réglages.</div>`;
    out.querySelectorAll('[data-open]').forEach(d => d.onclick = () => { const [code, k] = d.dataset.open.split('§'); const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k); if (idx >= 0) location.hash = `#/match/${code}/${idx}`; });
  };
  inp.oninput = () => { clearTimeout(t); t = setTimeout(run, 350); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(t); run(); inp.blur(); } };
  mic.onclick = async () => {
    try { const said = await listenVoice(on => { mic.textContent = on ? '⏺️' : '🎤'; }); if (said) { inp.value = said.replace(/^(cherche|trouve|le match|match)\s+/i, ''); run(); } }
    catch (e) { toast(e.message || 'Micro indisponible'); }
  };
}
async function viewMatchs() {
  // a l'ouverture : premier championnat national (les coupes sont plus longues a charger)
  const code = state.league ||= DEFAULT_LEAGUE[sport()] || (store.settings.favorites.find(c => !leagueByCode(c)?.cup && !leagueByCode(c)?.sport) || 'F1');
  if (code === 'ALL') return viewAllMatches();
  const lg = leagueByCode(code);
  $view.innerHTML = `<div class="row" style="gap:6px;margin-bottom:8px"><input id="msearch" class="grow" type="search" placeholder="🔎 Chercher un match ou une équipe" autocomplete="off" enterkeyhint="search"><button class="btn secondary" id="msearch-mic" aria-label="Chercher à la voix">🎤</button></div><div id="msearch-res"></div><a href="#/resultats" class="card pdf-banner" style="margin-top:0">📋 <b>Résultats</b><span class="small muted"> · tous les scores d'hier et d'aujourd'hui, en direct</span> ›</a>` + leagueChips(code) + `<div class="seg">${['matchs', 'classement', 'performance'].map(t => `<button data-sub="${t}" class="${state.sub === t ? 'on' : ''}">${{ matchs: 'Matchs', classement: 'Classement', performance: 'Fiabilité IA' }[t]}</button>`).join('')}</div><div id="sub">${loader(lg.cup && !state.leagues[code] ? `Chargement ${lg.name} et calibrage avec les championnats nationaux (1re fois : jusqu'à 30 s)...` : `Chargement ${lg.name}...`)}</div>`;
  $view.querySelector('.chip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  $view.querySelectorAll('[data-league]').forEach(b => b.onclick = () => { state.league = b.dataset.league; viewMatchs(); });
  bindMatchSearch();
  $view.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { state.sub = b.dataset.sub; viewMatchs(); });
  const sub = document.getElementById('sub');
  let L;
  try { L = await getLeague(code); } catch (e) { sub.innerHTML = errorBox(e); return; }
  if (state.league !== code) return;
  const info = `<div class="row between small muted" style="margin-bottom:6px"><span>${L.data.results.length} matchs analysés · ${esc(L.data.source)}</span><button class="btn sm secondary" id="refresh">↻ Actualiser</button></div>`
    + (L.data.stale ? '<div class="warn">Hors ligne : données en cache affichées.</div>' : '');
  if (state.sub === 'matchs') {
    sub.innerHTML = info + renderFixtures(L); bindOddsButtons(sub, L); updateLive().catch(() => {});
    // compositions des matchs qui commencent dans les 2 heures
    if (sportOf(L) === 'foot') {
      const soon = L.data.fixtures.filter(x => x.date - Date.now() < 2 * 3600000 && x.date - Date.now() > -30 * 60000).slice(0, 8);
      Promise.all(soon.map(x => loadLineup(L, x))).then(ch => {
        if (ch.some(Boolean) && state.league === code && state.sub === 'matchs' && document.getElementById('sub') === sub) { sub.innerHTML = info + renderFixtures(L); bindOddsButtons(sub, L); document.getElementById('refresh')?.addEventListener('click', () => viewMatchs()); }
      }).catch(() => {});
    }
  }
  else if (state.sub === 'classement') sub.innerHTML = info + renderStandings(L);
  else { sub.innerHTML = info + loader('Backtest du modèle sur les matchs passes...'); await tick(); sub.innerHTML = info + renderPerformance(L); drawCurve(); }
  document.getElementById('refresh').onclick = async () => {
    sub.innerHTML = loader('Actualisation...');
    try { await getLeague(code, true); state.top = null; state.topReset = Date.now(); viewMatchs(); toast('Données à jour'); } catch (e) { sub.innerHTML = errorBox(e); }
  };
}

// ---------- TOUS LES MATCHS : tous les championnats, classes par la cote du favori ----------
/** Favori d'un match : la plus petite cote entre les deux equipes (cote estimee ~ si le bookmaker n'en donne pas). */
function favoriteOf(e) {
  const o = e.fixture.odds || {}, p = e.pred.final || {}, two = p.d == null || ['basket', 'tennis'].includes(e.pred.sport);
  const oh = two ? (o.mlh || o.h) : o.h, oa = two ? (o.mla || o.a) : o.a;
  const pH = p.h ?? e.pred.ml?.h, pA = p.a ?? e.pred.ml?.a;
  if (oh > 1 && oa > 1) return oh <= oa ? { side: 'h', team: e.fixture.home, odds: oh, p: pH, real: true } : { side: 'a', team: e.fixture.away, odds: oa, p: pA, real: true };
  if (!(pH > 0) || !(pA > 0)) return null;
  return pH >= pA ? { side: 'h', team: e.fixture.home, odds: 0.93 / pH, p: pH, real: false } : { side: 'a', team: e.fixture.away, odds: 0.93 / pA, p: pA, real: false };
}
async function viewAllMatches() {
  const range = state.allRange ||= 2, sort = state.allSort ||= 'asc';
  $view.innerHTML = leagueChips('ALL') + `<div class="chips">${[[1, "Aujourd'hui"], [2, '48 h'], [3, '3 jours'], [7, '7 jours']].map(([d, l]) => `<button class="chip ${range === d ? 'on' : ''}" data-arange="${d}">${l}</button>`).join('')}</div>
    <div class="seg">${[['asc', 'Cote favori ↑'], ['desc', 'Cote favori ↓'], ['time', 'Heure']].map(([k, l]) => `<button data-asort="${k}" class="${sort === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="sub">${loader('Chargement de tous les championnats...')}</div>`;
  $view.querySelector('.chip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  $view.querySelectorAll('[data-league]').forEach(b => b.onclick = () => { state.league = b.dataset.league; viewMatchs(); });
  $view.querySelectorAll('[data-arange]').forEach(b => b.onclick = () => { state.allRange = +b.dataset.arange; viewAllMatches(); });
  $view.querySelectorAll('[data-asort]').forEach(b => b.onclick = () => { state.allSort = b.dataset.asort; viewAllMatches(); });
  const sub = document.getElementById('sub');
  let top;
  try { top = await ensureTop((d) => { const el = document.getElementById('sub'); if (el?.querySelector('.loader')) el.innerHTML = loader(`Chargement des championnats... ${d}`); }, sport()); }
  catch (e) { sub.innerHTML = errorBox(e); return; }
  if (state.league !== 'ALL' || document.getElementById('sub') !== sub) return;
  const end = range === 1 ? new Date().setHours(23, 59, 59, 999) : Date.now() + range * DAY;
  const rows = top.entries.filter(e => e.fixture.date > Date.now() - 5 * 60000 && e.fixture.date <= end)
    .map(e => ({ e, fav: favoriteOf(e) })).filter(x => x.fav);
  // cotes estimees (~) a la fin : seules les vraies cotes du bookmaker sont classees
  rows.sort(sort === 'time' ? (a, b) => a.e.fixture.date - b.e.fixture.date
    : (a, b) => (b.fav.real - a.fav.real) || (sort === 'desc' ? b.fav.odds - a.fav.odds : a.fav.odds - b.fav.odds) || a.e.fixture.date - b.e.fixture.date);
  if (!rows.length) { sub.innerHTML = '<div class="empty"><div class="big">🗓️</div><p>Aucun match sur cette période.</p><p class="small">Élargis la période (7 jours).</p></div>'; return; }
  const nL = new Set(rows.map(x => x.e.league)).size;
  sub.innerHTML = `<p class="small muted">${rows.length} matchs dans ${nL} championnat${nL > 1 ? 's' : ''}. Favori = l'équipe à la plus petite cote ; ~ = cote estimée par l'IA (pas encore de cote du bookmaker).</p>
    <div class="card allm">${rows.map(({ e, fav }) => { const lg = leagueByCode(e.league), f = e.fixture;
      const pr = fav.p, col = pr >= 0.65 ? 'var(--accent)' : pr >= 0.5 ? 'var(--amber)' : 'var(--red)';
      return `<div class="arow" data-open="${esc(e.league + '§' + e.key)}">
        <div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg?.flag || ''} ${esc(lg?.name || e.league)} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div>
          <div class="ellipsis"><span class="${fav.side === 'h' ? 'fav' : ''}">${esc(short(f.home))}</span> - <span class="${fav.side === 'a' ? 'fav' : ''}">${esc(short(f.away))}</span></div>
          <div class="small" data-lock="${esc(e.key)}"><span>IA : <b style="color:${col}">${pct(pr)}</b> pour ${esc(short(fav.team))}</span></div></div>
        <div class="afav"><span class="small muted ellipsis">${esc(short(fav.team))}</span><span class="odd">${fav.real ? '' : '~'}${fmtOdds(fav.odds)}</span></div></div>`; }).join('')}</div>`;
  sub.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

function renderFixtures(L) {
  const fx = L.data.fixtures;
  if (!fx.length) {
    return `<div class="empty"><div class="big">🗓️</div><p>Aucun match programmé dans les prochains jours pour ce championnat.</p>
      <a class="btn" href="#/analyse">Analyser un match manuellement</a></div>`;
  }
  const lg = leagueByCode(L.code);
  const coupon = store.coupon;
  const days = [];
  fx.forEach((f, idx) => {
    const d = dFmtShort.format(new Date(f.date)).replace(/^\w/, c => c.toUpperCase());
    if (!days.length || days[days.length - 1].d !== d) days.push({ d, items: [] });
    days[days.length - 1].items.push([f, idx]);
  });
  return days.map(day => `<div class="daybox"><div class="dayhead">${esc(day.d)}</div>${day.items.map(([f, idx]) => {
    const p = predictFixture(L, f), tip = mainTip(p), c = confidence(p);
    const key = matchKey(L.code, f);
    const sel = coupon.find(x => x.matchKey === key);
    const probs = [p.final.h, p.final.d, p.final.a];
    const top = Math.max(...probs);
    const hk = isHockey(L), two = isTwoWay(L), sp = sportOf(L);
    const real = hk ? [] : two ? [f.odds?.mlh, null, f.odds?.mla] : [f.odds?.h, f.odds?.d, f.odds?.a];
    const ids = hk ? ['HK_1', 'HK_X', 'HK_2'] : sp === 'basket' ? ['BK_ML1', null, 'BK_ML2'] : sp === 'tennis' ? ['TN_W1', null, 'TN_W2'] : ['1', 'X', '2'];
    const btn = (k, label, i) => {
      const pr = probs[i], o = real[i] > 1 ? real[i] : Math.max(1.01, 0.93 / pr);
      const col = pr === top ? 'g' : pr >= 0.25 ? 'o' : 'r';
      return `<div class="obw"><button class="ob ${sel?.marketId === k ? 'on' : ''}" data-pick="${L.code}|${idx}|${k}"><span>${esc(label)}</span><b>${real[i] > 1 ? '' : '~'}${fmtOdds(o)}</b></button>
        <div class="pbar" data-lock="${esc(key)}" title="Probabilité IA"><i class="${col}" style="width:${Math.max(3, pr * 100)}%"></i></div></div>`;
    };
    return `<div class="ev">
      <div class="ev-top"><span class="ev-lg">${sp === 'foot' ? BALL : ''}<span>${lg.flag}</span> ${esc(sp === 'tennis' ? `${f.tournament || lg.name}${f.round ? ' • ' + f.round : ''}` : lg.name)}</span><a class="ev-ia" href="#/match/${L.code}/${idx}">${ROBOT} Analyse IA ›</a></div>
      <a class="ev-teams" href="#/match/${L.code}/${idx}"><span class="h">${esc(f.home)}</span><span class="t">${f.date <= Date.now() ? '<span class="live">En cours</span>' : tFmt.format(new Date(f.date))}</span><span class="a">${esc(f.away)}</span></a>${liveSlot(L.code, f)}
      <div class="ev-odds ${two ? 'two' : ''}">${btn(ids[0], short(f.home), 0)}${two ? '' : btn(ids[1], 'Nul', 1)}${btn(ids[2], short(f.away), 2)}</div>${hk ? '<div class="small muted center" style="margin-top:4px">Temps réglementaire (60 min)</div>' : ''}
      ${(() => { const lu = state.lineups[key]; if (!lu?.published) return ''; const out = [...lu.home.rows.filter(r => r.status === 'out' && r.goals >= 3).map(r => `${r.name} (${esc(short(f.home))})`), ...lu.away.rows.filter(r => r.status === 'out' && r.goals >= 3).map(r => `${r.name} (${esc(short(f.away))})`)];
        return out.length ? `<div class="small center" style="margin-top:6px;color:var(--red)">⚠️ Buteur absent du onze : ${esc(out.join(', '))}</div>` : '<div class="small center muted" style="margin-top:6px">✅ Compositions publiées : meilleurs buteurs titulaires</div>'; })()}
      ${(() => { const t = sp === 'foot' ? trapInfo(L, f, p) : null; return t ? `<div class="small center" style="margin-top:6px;color:${t.level > 1 ? 'var(--red)' : 'var(--amber)'};font-weight:700">⚠️ Match piège : ${esc(t.reasons[0].split(' : ')[0].split('.')[0])}</div>` : ''; })()}
      ${(() => { const b = sp === 'foot' ? bttsRule(p) : null; return b?.ok ? `<div class="small center" style="margin-top:6px;color:var(--accent)">💡 BTTS Oui ${pct(b.pB)} plus sûr que la victoire de ${esc(short(b.fav))} (${pct(b.pFav)})</div>` : ''; })()}
      ${(() => { const inj = sp === 'foot' ? injuriesFor(L, f) : null; const nh = inj?.home.filter(x => x.t === 'A').length || 0, na = inj?.away.filter(x => x.t === 'A').length || 0; return nh + na >= 2 ? `<div class="small center" style="margin-top:6px;color:var(--amber)">🚑 Absents : ${esc(short(f.home))} ${nh} · ${esc(short(f.away))} ${na}</div>` : ''; })()}
      ${(() => { const mt = sp === 'foot' ? matchType(p, f.odds || {}) : null; return mt ? `<div class="small center" style="margin-top:6px"><span class="disagree-flag">${mt.type === 'ferme' ? `🔒 Match fermé · nul ${pct(mt.pD)}` : `🔓 Match ouvert · +2,5 buts ${pct(mt.pO)}`}</span></div>` : ''; })()}
      ${sp === 'foot' && balanced(f.odds) ? `<div class="small center" style="margin-top:6px"><span class="disagree-flag">⚖️ Match équilibré : pas de victoire sèche</span></div>` : ''}
      ${sp === 'foot' && aggroBadge(L, f) ? `<div class="small center" style="margin-top:6px">${aggroBadge(L, f)}</div>` : ''}
      ${p.retour ? `<div class="small center" style="margin-top:6px"><span class="disagree-flag">🔁 Retour · aller : ${esc(short(f.away))} ${p.retour.hg}-${p.retour.ag} ${esc(short(f.home))}${p.retour.effect ? ' · ' + esc(p.retour.effect.txt.split(' (')[0]) : ''}</span></div>` : ''}
      ${(() => { const dg = sp === 'foot' ? disagreement(p) : null; return dg ? `<div class="small center" style="margin-top:6px"><span class="disagree-flag">⚖️ IA ≠ bookmaker sur « ${dg.side === 'N' ? 'Nul' : esc(short(dg.side === '1' ? f.home : f.away))} » : ${pct(dg.ia[{ '1': 'h', N: 'd', '2': 'a' }[dg.side]])} contre ${pct(dg.bk[{ '1': 'h', N: 'd', '2': 'a' }[dg.side]])}</span></div>` : ''; })()}
      ${sp === 'foot' && p.final?.d >= 0.28 ? `<div class="small center" style="margin-top:6px"><span class="draw-flag">🟰 Fort risque de match nul : ${pct(p.final.d)}</span></div>` : ''}
      ${sp === 'foot' && p.matrix?.[0]?.[0] >= 0.1 ? `<div class="small center" style="margin-top:6px;color:var(--red)">⚠️ Match fermé : risque de 0-0 ${pct(p.matrix[0][0])}</div>` : ''}
      <a class="ev-tip" data-lock="${esc(matchKey(L.code, f))}" href="#/match/${L.code}/${idx}"><span class="pill ${c >= 65 ? 'green' : c >= 45 ? 'amber' : 'red'}">${c}</span><span class="grow ellipsis">IA : <b>${esc(tip.text)}</b></span><b>${pct(tip.p)}</b></a>
    </div>`;
  }).join('')}</div>`).join('') + '<p class="small muted center">Barre sous chaque cote = probabilité calculée par l\'IA (vert : issue la plus probable, orange : possible, rouge : peu probable). ~ = cote estimée.</p>';
}

function renderStandings(L) {
  if (sportOf(L) === 'tennis') {
    const rk = tennisRanking(L.model, L.data.results);
    if (!rk.length) return '<div class="empty">Pas encore de classement.</div>';
    return `<div class="card" style="padding:6px 8px;overflow-x:auto"><table><tr><th>#</th><th class="l">Joueur</th><th>Matchs</th><th>Elo IA</th><th>Forme</th></tr>
      ${rk.map((r, i) => `<tr><td>${i + 1}</td><td class="l ellipsis" style="max-width:150px">${esc(r.team)}</td><td>${r.p}</td><td><b>${Math.round(r.elo)}</b></td><td>${formBadges(r.form.slice(-3))}</td></tr>`).join('')}
      </table><p class="small muted">Classement Elo calculé par l'IA sur les 12 derniers mois (joueurs actifs ces 6 derniers mois). Ce n'est pas le classement officiel.</p></div>`;
  }
  if (sportOf(L) === 'basket') {
    const rows = basketStandings(L.data.results, seasonStart(L.data.results));
    if (!rows.length) return '<div class="empty">Pas encore de classement.</div>';
    return `<div class="card" style="padding:6px 8px;overflow-x:auto"><table><tr><th>#</th><th class="l">Équipe</th><th>V</th><th>D</th><th>%</th><th>Diff</th><th>Forme</th></tr>
      ${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l ellipsis" style="max-width:130px">${esc(short(r.team))}</td><td><b>${r.w}</b></td><td>${r.l}</td><td>${(r.pct * 100).toFixed(0)}</td><td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td>${formBadges(r.form.slice(-3))}</td></tr>`).join('')}
      </table><p class="small muted">Saison régulière, toutes conférences confondues.</p></div>`;
  }
  const since = seasonStart(L.data.results);
  const rows = isHockey(L) ? hockeyStandings(L.data.results, since) : standings(L.data.results, since);
  if (!rows.length) return '<div class="empty">Pas encore de classement.</div>';
  const m = L.model;
  return `<div class="card" style="padding:6px 8px;overflow-x:auto"><table>
    <tr><th>#</th><th class="l">Équipe</th><th>J</th>${isHockey(L) ? '<th>V</th><th>DP</th>' : ''}<th>Diff</th><th>Pts</th><th>Forme</th><th>Elo</th></tr>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l ellipsis" style="max-width:130px">${esc(short(r.team))}</td><td>${r.p}</td>${isHockey(L) ? `<td>${r.w}</td><td>${r.otl}</td>` : ''}<td>${r.gd > 0 ? '+' : ''}${r.gd}</td><td><b>${r.pts}</b></td><td>${formBadges(r.form.slice(-3))}</td><td class="muted">${Math.round(m.elo[r.team] ?? 1500)}</td></tr>`).join('')}
  </table></div>
  <h3>Puissance offensive / défensive (modèle)</h3>
  <div class="card" style="padding:6px 8px"><table><tr><th class="l">Équipe</th><th>Attaque</th><th>Défense</th><th>Indice</th></tr>
  ${[...m.teams].filter(t => rows.some(r => r.team === t)).sort((a, b) => (m.att[b] / m.def[b]) - (m.att[a] / m.def[a])).map(t => `<tr><td class="l ellipsis" style="max-width:150px">${esc(short(t))}</td><td>${(m.att[t] * 100).toFixed(0)}</td><td>${(100 / m.def[t]).toFixed(0)}</td><td><b>${(m.att[t] / m.def[t] * 100).toFixed(0)}</b></td></tr>`).join('')}
  </table><p class="small muted">100 = moyenne du championnat. Défense > 100 = encaisse moins que la moyenne.</p></div>`;
}

let curveData = [];
function renderPerformance(L) {
  const s = store.settings;
  if (isTwoWay(L)) {
    const bt = sportOf(L) === 'basket' ? backtestBasket(L.data.results, s) : backtestTennis(L.data.results);
    if (!bt) return '<div class="empty">Pas assez de matchs pour évaluer le modèle.</div>';
    const calib = bt.calib.filter(b => b.n >= 10).map(b => `<tr><td>${pct(b.p / b.n)}</td><td>${pct(b.hit / b.n)}</td><td class="muted">${b.n}</td></tr>`).join('');
    return `<div class="card"><p class="small muted" style="margin-top:0">Test sur les ${bt.n} derniers matchs : avant chaque match, l'IA ne connaissait que les résultats précédents. Aucun biais du futur.</p>
      <div class="grid3"><div class="stat"><b>${pct(bt.accuracy, 1)}</b><span>Vainqueur juste</span></div>
      <div class="stat"><b>${bt.brier.toFixed(3)}</b><span>Brier (bas=mieux)</span></div>
      <div class="stat"><b>${bt.totMAE != null ? bt.totMAE.toFixed(1) : bt.logloss.toFixed(3)}</b><span>${bt.totMAE != null ? 'Écart moyen total (pts)' : 'Log-loss'}</span></div></div></div>
      <h3>Calibration</h3><div class="card"><table><tr><th>Proba annoncée</th><th>Réalisé</th><th>Nb</th></tr>${calib}</table>
      <p class="small muted">Un modèle bien calibré a des valeurs proches dans les deux colonnes.</p></div>`;
  }
  const hk = isHockey(L);
  const bt = backtest(L.data.results, s, hk ? {
    valueEdge: s.valueEdge, overId: 'HK_O5.5', bttsId: 'HK_BTTS_Y', afterFit: calibrateTies,
    predictFn: (model, m) => predictHockey(model, m.home, m.away, { eloWeight: s.eloWeight, marketWeight: s.marketWeight }),
  } : { valueEdge: s.valueEdge, fitExtra: L.fitExtra, fitFn: L.data.league.cup ? null : fitModelShots });
  if (!bt) return '<div class="empty">Pas assez de matchs pour evaluer le modèle.</div>';
  curveData = bt.curve;
  const calib = bt.calib.filter(b => b.n >= 5).map(b => `<tr><td>${pct(b.p / b.n)}</td><td>${pct(b.hit / b.n)}</td><td class="muted">${b.n}</td></tr>`).join('');
  return `<div class="card"><p class="small muted" style="margin-top:0">Test "walk-forward" sur les ${bt.n} derniers matchs : a chaque journée, l'IA est réentraînée uniquement avec le passe puis prédit les matchs suivants. Aucun biais du futur.</p>
    <div class="grid3">
      <div class="stat"><b>${pct(bt.accuracy, 1)}</b><span>1X2 juste</span></div>
      <div class="stat"><b>${bt.safeRate != null ? pct(bt.safeRate, 1) : '-'}</b><span>Double ch. ≥75%</span></div>
      <div class="stat"><b>${pct(bt.ouAccuracy, 1)}</b><span>+/- ${hk ? '5.5' : '2.5'} juste</span></div>
      <div class="stat"><b>${pct(bt.bttsAccuracy, 1)}</b><span>BTTS juste</span></div>
      <div class="stat"><b>${bt.brier.toFixed(3)}</b><span>Brier (bas=mieux)</span></div>
      <div class="stat"><b>${bt.mktBrier != null ? bt.mktBrier.toFixed(3) : '-'}</b><span>Brier bookmaker</span></div>
    </div></div>
    <h3>Value bets simulés (mise fixe)</h3>
    <div class="card">${bt.bets ? `<div class="grid3"><div class="stat"><b>${bt.bets}</b><span>Paris</span></div><div class="stat"><b>${pct(bt.wins / bt.bets)}</b><span>Gagnés</span></div>
      <div class="stat"><b style="color:${bt.roi >= 0 ? 'var(--accent)' : 'var(--red)'}">${bt.roi >= 0 ? '+' : ''}${pct(bt.roi, 1)}</b><span>ROI</span></div></div>
      <canvas id="curve" height="140" class="mt"></canvas>` : '<p class="muted">Pas de cotes historiques disponibles pour ce championnat.</p>'}</div>
    <h3>Calibration</h3>
    <div class="card"><table><tr><th>Proba annoncée</th><th>Réalisé</th><th>Nb</th></tr>${calib}</table>
    <p class="small muted">Un modèle bien calibré a des valeurs proches dans les deux colonnes.</p></div>`;
}

function drawCurve(id = 'curve', data = curveData, color = '#10a04c') {
  const cv = document.getElementById(id);
  if (!cv || data.length < 2) return;
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight || 140;
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  const pts = [0, ...data], min = Math.min(...pts), max = Math.max(...pts), rg = (max - min) || 1;
  const X = i => 4 + i / (pts.length - 1) * (w - 8), Y = v => h - 8 - (v - min) / rg * (h - 16);
  ctx.strokeStyle = '#e4e6eb'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(w, Y(0)); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = pts[pts.length - 1] >= 0 ? color : '#e5263a'; ctx.lineWidth = 2; ctx.beginPath();
  pts.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.stroke();
}

// ---------- DETAIL MATCH ----------
// ---------- ATTAQUANTS CLES ----------
state.lineups = {};
/** Charge meilleurs buteurs + composition (si publiee) d'un match de football. true si l'info a change. */
async function loadLineup(L, f) {
  if (sportOf(L) !== 'foot' || L.data.league.cup === undefined && false) return false;
  const key = matchKey(L.code, f);
  const prev = state.lineups[key];
  if (prev && Date.now() - prev.t < 8 * 60000) return false;
  let info = null;
  try { info = await espnLineup(L.code, f, sameClub); } catch { /* hors ligne */ }
  if (!info) { state.lineups[key] = { t: Date.now(), none: true }; return false; }
  const since = seasonStart(L.data.results);
  const teamGoals = (team) => L.data.results.filter(r => r.date >= since && (r.home === team || r.away === team)).reduce((s, r) => s + (r.home === team ? r.hg : r.ag), 0);
  const side = (x, team) => {
    const tg = teamGoals(team);
    const rows = x.scorers.slice(0, 3).map(sc => {
      const starter = x.starters.includes(sc.name);
      return { ...sc, status: !info.published ? 'wait' : starter ? 'in' : 'out', share: tg ? sc.goals / tg : 0 };
    });
    // meme regle que le test : buteurs a 3 buts ou plus, equipe a 8 buts ou plus
    const miss = info.published && tg >= 8 ? rows.filter(r => r.status === 'out' && r.goals >= 3).reduce((s, r) => s + r.share, 0) : 0;
    return { rows, miss: Math.min(0.8, miss), starters: info.published ? x.starters : null };
  };
  const res = { t: Date.now(), published: info.published, home: side(info.home, f.home), away: side(info.away, f.away) };
  state.lineups[key] = res;
  return !prev || prev.published !== res.published || prev.home?.miss !== res.home.miss || prev.away?.miss !== res.away.miss || !!prev.none;
}

/** Blesses / suspendus d'un match (API-Football) : { home, away, freshH, freshA } ou null.
 *  « nouveaux » absents = absents de ce match qui ne l'etaient pas au match precedent de l'equipe (historique 3 semaines). */
function injuriesFor(L, f) {
  if (!L?.inj) return null;
  const all = Object.values(L.inj);
  for (const x of all) {
    if (x.code !== L.code || Math.abs(x.ts - f.date) > 18 * 3600000) continue;
    const names = Object.keys(x.teams);
    const h = names.find(n => sameClub(n, f.home)), a = names.find(n => sameClub(n, f.away));
    if (!h && !a) continue;
    const fresh = (team) => {
      if (!team) return 0;
      const out = x.teams[team].filter(p => p.t === 'A');
      const prev = all.filter(y => y !== x && y.ts < x.ts - 6 * 3600000 && x.ts - y.ts < 12 * 86400000 && y.teams[team]).sort((u, v) => v.ts - u.ts)[0];
      // match precedent inconnu : on compte tous les absents avec l'effet teste pour « tous les absents » (0,02 au lieu de 0,05)
      if (!prev) return out.length * 0.4;
      const before = new Set(prev.teams[team].filter(p => p.t === 'A').map(p => p.n));
      return out.filter(p => !before.has(p.n)).length;
    };
    const freshH = fresh(h), freshA = fresh(a);
    return { home: h ? x.teams[h] : [], away: a ? x.teams[a] : [], freshH, freshA, okH: Number.isInteger(freshH), okA: Number.isInteger(freshA) };
  }
  return null;
}
// Teste sur 5 029 matchs (5 grands championnats, 2022-23 a 2024-25) : chaque nouvel absent retire 5 %
// a la force offensive de son equipe (sans changer le total de buts). Brier 1X2 saison 2024-25 : 0,5811 -> 0,5804.
const INJ_EFFECT = 0.05;
function renderInjuries(L, f) {
  const inj = injuriesFor(L, f);
  if (!inj) return '';
  const col = (list, team) => `<div class="card"><b class="small">${esc(short(team))}</b>${list.length ? list.map(x => `<div class="row small" style="padding:4px 0;gap:6px"><span>${x.t === 'Q' ? '❓' : '🚑'}</span><span class="grow ellipsis">${esc(x.n)}</span><span class="muted ellipsis" style="max-width:45%">${esc(x.r || (x.t === 'Q' ? 'incertain' : 'absent'))}</span></div>`).join('') : '<p class="small muted">Aucun absent signalé</p>'}</div>`;
  return `<h3>🚑 Blessés et suspendus</h3><div class="grid2">${col(inj.home, f.home)}${col(inj.away, f.away)}</div>
    <p class="small muted">🚑 absent · ❓ incertain · source API-Football, mise à jour toutes les 3 h.${inj.freshH || inj.freshA ? ` <b>Nouveaux absents</b> (absents ce match-ci mais pas au précédent) : ${esc(short(f.home))} ${inj.okH ? inj.freshH : '? (match précédent pas encore connu)'}, ${esc(short(f.away))} ${inj.okA ? inj.freshA : '? (match précédent pas encore connu)'}.` : ''} L'IA en tient compte tant que la composition officielle n'est pas publiée : chaque nouvel absent retire 5 % à l'attaque de son équipe (testé sur 5 029 matchs : pronostics 1X2 plus justes).</p>`;
}

function renderLineup(L, f) {
  if (sportOf(L) !== 'foot') return '';
  const lu = state.lineups[matchKey(L.code, f)];
  const icon = { in: '✅ titulaire', out: '❌ absent du onze', wait: '⏳' };
  const col = (x, team) => `<div class="card"><b class="small">${esc(short(team))}</b>${x.rows.length ? x.rows.map(r => `<div class="row small" style="padding:4px 0"><span class="grow ellipsis">${esc(r.name)}</span><span class="muted">${r.goals} but${r.goals > 1 ? 's' : ''}</span><span style="margin-left:6px">${icon[r.status]}</span></div>`).join('') : '<p class="small muted">Aucun buteur connu</p>'}
    ${x.miss > 0 ? `<div class="small" style="color:var(--red)">-${Math.round(x.miss * 50)} % de force offensive appliqué</div>` : ''}</div>`;
  return `<h3>⚽ Attaquants clés</h3>
    ${!lu ? ''
      : lu.none ? '<div class="card small muted">Meilleurs buteurs indisponibles pour ce match.</div>'
      : `<div class="grid2">${col(lu.home, f.home)}${col(lu.away, f.away)}</div>
        <p class="small muted">${lu.published ? 'Composition officielle publiée : l\'IA en tient compte (test sur 1 489 matchs : meilleurs pronostics 1X2).' : 'Composition pas encore publiée (environ 1 h avant le match). Reviens plus tard : l\'IA ajustera son pronostic si un buteur est absent.'}</p>`}`;
}

async function viewMatch(code, idx) {
  $view.innerHTML = loader();
  const L = await getLeague(code);
  const f = L.data.fixtures[+idx];
  if (!f) { location.hash = '#/matchs'; return; }
  $view.innerHTML = `<button class="back" onclick="history.back()">‹ Retour</button>` + renderDetail(L, f);
  const mk = matchKey(code, f);
  $view.querySelectorAll('.hero .bar, .hero .probs, .hero .verdict, .mk, .combi-card').forEach(el => { el.dataset.lock = mk; });
  bindDetail();
  // meilleurs buteurs / composition : chargement puis nouvel affichage si quelque chose a change
  const here = location.hash;
  if (sportOf(L) === 'foot') {
    const changed = await loadLineup(L, f);
    if (location.hash === here && (changed || !document.querySelector('.lineup-done'))) {
      const y = window.scrollY;
      $view.innerHTML = `<button class="back" onclick="history.back()">‹ Retour</button>` + renderDetail(L, f);
      bindDetail(); window.scrollTo(0, y);
    }
  }
}

/** Fiche match basket / tennis (deux issues, pas de match nul). */
function renderSimpleDetail(L, f) {
  const p = predictFixture(L, f);
  const mks = computeMarkets(p, f.odds || {});
  const tip = mainTip(p), c = confidence(p);
  const key = matchKey(L.code, f);
  const inCoupon = store.coupon.find(x => x.matchKey === key);
  const lg = leagueByCode(L.code), sp = sportOf(L), s = store.settings;
  state.selMap = {};
  mks.forEach(m => {
    const { odds, estimated } = bookOdds(m);
    state.selMap[m.id] = { matchKey: key, league: L.code, home: f.home, away: f.away, date: f.date, marketId: m.id, label: m.label, p: m.p, odds, estimated };
  });
  const values = mks.filter(m => m.odds && m.p * m.odds - 1 >= s.valueEdge);
  const groups = {};
  mks.forEach(m => (groups[m.group] ||= []).push(m));
  const res = L.data.results;
  const fh = teamForm(res, f.home, 6), fa = teamForm(res, f.away, 6), h2h = headToHead(res, f.home, f.away, 6);
  const fl = (arr) => arr.map(m => `<div class="row small" style="padding:3px 0"><span class="form"><i class="${m.res}">${m.res}</i></span><span class="muted">${sFmt.format(new Date(m.date))}</span><span class="grow ellipsis">${sp === 'tennis' ? '' : m.isHome ? 'vs ' : '@ '}${esc(short(m.opp))}</span><b>${m.gf}-${m.ga}</b></div>`).join('') || '<p class="muted small">Aucune donnée</p>';
  const big = sp === 'basket'
    ? [p.lh.toFixed(0), p.la.toFixed(0), 'points attendus']
    : [pct(p.ml.h), pct(p.ml.a), 'chance de gagner'];
  const srcRow = (name, o) => o ? `<tr><td class="l">${name}</td><td>${pct(o.h)}</td><td>${pct(o.a)}</td></tr>` : '';
  return `
  <div class="hero">
    <div class="small muted center">${lg.flag} ${esc(sp === 'tennis' ? `${f.tournament || lg.name}${f.round ? ' · ' + f.round : ''}` : lg.name)} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div>
    <div class="vs mt">
      <div><div class="tname">${esc(f.home)}</div><div class="small muted">Elo ${Math.round(p.eloHome)}</div><div class="xg">${big[0]}</div><div class="small muted">${big[2]}</div></div>
      <div class="muted">VS</div>
      <div><div class="tname">${esc(f.away)}</div><div class="small muted">Elo ${Math.round(p.eloAway)}</div><div class="xg">${big[1]}</div><div class="small muted">${big[2]}</div></div>
    </div>
    ${bar({ h: p.ml.h, d: 0, a: p.ml.a })}
    <div class="probs" style="grid-template-columns:1fr 1fr"><span>${esc(short(f.home))} <b>${pct(p.ml.h, 1)}</b></span><span>${esc(short(f.away))} <b>${pct(p.ml.a, 1)}</b></span></div>
    <div class="verdict">${confRing(c)}<div class="grow"><div class="small muted">Pronostic IA</div><b>${esc(tip.text)}</b> <span class="muted">(${pct(tip.p)})</span>
      <div class="small muted">${sp === 'basket' ? `Écart attendu : <b style="color:var(--text)">${p.mu > 0 ? esc(short(f.home)) : esc(short(f.away))} de ${Math.abs(p.mu).toFixed(1)} pts</b> · total ${p.tot.toFixed(0)} pts`
        : `${p.bestOf === 5 ? '3' : '2'} sets gagnants · ${esc(short(f.home))} gagne un set à ${pct(p.pSet)}`}</div></div></div>
    ${!p.known ? '<div class="warn mt">Peu de matchs connus pour un des deux : prédiction moins fiable.</div>' : ''}
    ${inCoupon ? `<div class="small mt center">🎫 Dans ton coupon : <b>${esc(inCoupon.label)}</b></div>` : ''}
  </div>
  ${!p.sport ? renderCompare(f, p) + renderBalanced(f) + renderAggro(L, f) + renderOuverture(f, p) + renderRetour(f, p) + renderDisagree(f, p) + renderBestEvent(L, f, p) : ''}
  ${values.length ? `<h3>💰 Value bets détectés</h3><div class="card">${values.map(m => mkRow(m, inCoupon)).join('')}</div>` : ''}
  <h3>Probabilités par source</h3>
  <div class="card"><table><tr><th class="l">Source</th><th>${esc(short(f.home))}</th><th>${esc(short(f.away))}</th></tr>
    ${srcRow(sp === 'basket' ? 'Notes attaque / défense' : 'Classement Elo', p.model)}${sp === 'basket' ? srcRow('Classement Elo', p.elo) : ''}${srcRow('Marché (sans marge)', p.market)}
    <tr class="hl"><td class="l"><b>Final IA</b></td><td><b>${pct(p.ml.h)}</b></td><td><b>${pct(p.ml.a)}</b></td></tr></table>
    ${f.odds?.mlh ? `<p class="small muted">Cotes DraftKings : ${fmtOdds(f.odds.mlh)} / ${fmtOdds(f.odds.mla)}${Number.isFinite(f.odds.spread) ? ` · handicap ${String(f.odds.spread).replace('.', ',')} : ${fmtOdds(f.odds.sph)} / ${fmtOdds(f.odds.spa)}` : ''}${f.odds.line ? ` · total ${String(f.odds.line).replace('.', ',')} : + ${fmtOdds(f.odds.over)} / - ${fmtOdds(f.odds.under)}` : ''}</p>`
      : `<p class="small muted">${sp === 'tennis' ? 'Pas de cotes fournies pour le tennis : tape celles de ton bookmaker dans Analyse ou corrige-les dans le coupon.' : 'Cotes pas encore publiées (le jour du match). Cotes estimées affichées avec ~.'}</p>`}</div>
  ${renderCombi(L, f, p)}
  <h3>Tous les marchés</h3>
  ${Object.entries(groups).map(([g, list]) => `<div class="card"><div class="small muted" style="font-weight:600;margin-bottom:2px">${esc(g)}</div>${list.map(m => mkRow(m, inCoupon)).join('')}</div>`).join('')}
  <h3>Forme récente</h3>
  <div class="grid2"><div class="card"><b class="small">${esc(short(f.home))}</b>${fl(fh)}</div><div class="card"><b class="small">${esc(short(f.away))}</b>${fl(fa)}</div></div>
  <h3>Confrontations directes</h3>
  <div class="card">${h2h.length ? h2h.map(m => `<div class="row small" style="padding:4px 0"><span class="muted">${new Date(m.date).toLocaleDateString('fr-FR')}</span><span class="grow ellipsis">${esc(short(m.home))} - ${esc(short(m.away))}</span><b>${m.hg}-${m.ag}</b></div>`).join('') : '<p class="muted small">Aucune confrontation récente dans la base.</p>'}</div>
  <p class="small muted center">${sp === 'tennis' ? 'Scores en sets. ' : ''}Probabilités issues d'un modèle statistique. Aucun pronostic n'est garanti. Joue de façon responsable.</p>`;
}

function renderDetail(L, f) {
  if (isTwoWay(L)) return renderSimpleDetail(L, f);
  const p = predictFixture(L, f);
  const mks = computeMarkets(p, f.odds || {});
  // cartons (football) : marches ajoutes a la fiche
  let cardInfo = null;
  if (p.sport !== 'hockey') {
    const eng0 = combiEngine(L, f, p);
    if (eng0.km) {
      cardInfo = eng0.cards;
      const sp1 = legProbs(eng0);
      eng0.defs.filter(d => d.id.startsWith('CK')).forEach(d => mks.push({ id: d.id, group: 'Cartons', label: d.label, p: sp1[d.id], odds: null }));
    }
  }
  const tip = mainTip(p), c = confidence(p);
  const key = matchKey(L.code, f);
  const inCoupon = store.coupon.find(x => x.matchKey === key);
  const lg = leagueByCode(L.code);
  const s = store.settings;
  state.selMap = {};
  mks.forEach(m => {
    const { odds, estimated } = bookOdds(m);
    state.selMap[m.id] = { matchKey: key, league: L.code, home: f.home, away: f.away, date: f.date, marketId: m.id, label: m.label, p: m.p, odds, estimated };
  });

  const res = L.data.results;
  const fh = teamForm(res, f.home, 6), fa = teamForm(res, f.away, 6);
  // forme selon le lieu : l'equipe qui recoit a domicile, l'equipe qui se deplace a l'exterieur
  const fhH = teamForm(res, f.home, 5, 'home'), faA = teamForm(res, f.away, 5, 'away');
  const ppg = (l) => (l.length ? (l.reduce((s, m) => s + (m.res === 'V' ? 3 : m.res === 'N' ? 1 : 0), 0) / l.length).toFixed(1) : '-');
  const tl = p.sport === 'hockey' ? 5.5 : 2.5;
  const th = teamTrends(res, f.home, 10, tl), ta = teamTrends(res, f.away, 10, tl);
  const h2h = headToHead(res, f.home, f.away, 6);
  const table = standings(res, seasonStart(res));
  const pos = (t) => {
    if (L.links) { const l = L.links[t]; return l ? `${leagueByCode(l.code)?.flag ?? ''} ${esc(leagueByCode(l.code)?.name ?? '')}` : 'Hors base'; }
    const i = table.findIndex(r => r.team === t); return i >= 0 ? `${i + 1}e` : '-';
  };

  // value bets du match
  const values = mks.filter(m => m.odds && m.p * m.odds - 1 >= s.valueEdge);
  const groups = {};
  mks.forEach(m => (groups[m.group] ||= []).push(m));

  const ts = topScores(p, 6);
  const M = p.matrix;
  const maxP = Math.max(...M.slice(0, 6).flatMap(r => r.slice(0, 6)));
  let heat = '<div class="hd"></div>' + [0, 1, 2, 3, 4, 5].map(j => `<div class="hd">${j}</div>`).join('');
  for (let i = 0; i <= 5; i++) {
    heat += `<div class="hd">${i}</div>`;
    for (let j = 0; j <= 5; j++) heat += `<div style="background:rgba(31,200,176,${(M[i][j] / maxP * 0.85).toFixed(2)})">${(M[i][j] * 100).toFixed(1)}</div>`;
  }

  const pBlock = (name, o) => o ? `<tr><td class="l">${name}</td><td>${pct(o.h)}</td><td>${pct(o.d)}</td><td>${pct(o.a)}</td></tr>` : '';
  const formList = (arr) => arr.map(m => `<div class="row small" style="padding:3px 0"><span class="form"><i class="${m.res}">${m.res}</i></span><span class="muted">${sFmt.format(new Date(m.date))}</span><span class="grow ellipsis">${m.isHome ? 'vs' : '@'} ${esc(short(m.opp))}</span><b>${m.gf}-${m.ga}</b></div>`).join('') || '<p class="muted small">Aucune donnée</p>';
  const trendRow = (lbl, a, b) => `<tr><td class="l">${lbl}</td><td>${a}</td><td>${b}</td></tr>`;

  return `
  <div class="hero">
    <div class="small muted center">${lg.flag} ${esc(lg.name)} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div>
    ${liveSlot(L.code, f, true)}
    <div class="vs mt">
      <div><div class="tname">${esc(f.home)}</div><div class="small muted">${pos(f.home)} · Elo ${Math.round(p.eloHome)}</div><div class="xg">${p.lh.toFixed(2)}</div><div class="small muted">buts attendus</div></div>
      <div class="muted">VS</div>
      <div><div class="tname">${esc(f.away)}</div><div class="small muted">${pos(f.away)} · Elo ${Math.round(p.eloAway)}</div><div class="xg">${p.la.toFixed(2)}</div><div class="small muted">buts attendus</div></div>
    </div>
    ${bar(p.final)}
    <div class="probs"><span>1 <b>${pct(p.final.h, 1)}</b></span><span>N <b>${pct(p.final.d, 1)}</b></span><span>2 <b>${pct(p.final.a, 1)}</b></span></div>
    <div class="verdict">${confRing(c)}<div class="grow"><div class="small muted">Pronostic IA</div><b>${esc(tip.text)}</b> <span class="muted">(${pct(tip.p)})</span>
      ${(() => { const ls = p.sport === 'hockey' ? null : likelyScore(p);
        return ls ? `<div class="small muted">Score le plus probable ${ls.res === 'd' ? 'si match nul' : 'si ' + esc(short(ls.res === 'h' ? f.home : f.away)) + ' gagne'} : <b style="color:var(--text)">${ls.score}</b> (${pct(ls.p, 1)})</div>
          <div class="small muted">Scores les plus fréquents : ${ts.slice(0, 3).map(x => `${x.score} ${pct(x.p)}`).join(' · ')} <span title="un score exact est un pari risqué">· ⚠️ un score exact passe ~1 fois sur 9</span></div>`
          : `<div class="small muted">Score le plus probable${p.sport === 'hockey' ? ' (60 min)' : ''} : <b style="color:var(--text)">${ts[0].score}</b> (${pct(ts[0].p, 1)})</div>`; })()}
      ${p.sport !== 'hockey' ? `<div class="small muted">Risque de 0-0 : <b style="color:${M[0][0] >= 0.1 ? 'var(--red)' : M[0][0] < 0.04 ? 'var(--accent)' : 'var(--text)'}">${pct(M[0][0], 1)}</b>${M[0][0] >= 0.1 ? ' · match très fermé' : M[0][0] < 0.04 ? ' · match ouvert' : ''}</div>` : ''}
      ${L.poss && (L.poss[f.home] != null || L.poss[f.away] != null) ? `<div class="small muted">Possession moyenne : <b style="color:var(--text)">${Math.round(50 + (L.poss[f.home] ?? 0))} %</b> - <b style="color:var(--text)">${Math.round(50 + (L.poss[f.away] ?? 0))} %</b></div>` : ''}
      ${(() => { const t = trapInfo(L, f, p); return t ? `<div class="warn" style="margin-top:6px"><b>⚠️ Match piège${t.level > 1 ? ' (risque fort)' : ''}</b>${t.reasons.map(r => `<div class="small" style="margin-top:4px">${esc(r)}</div>`).join('')}<div class="small" style="margin-top:4px">Les paris sur la victoire de ${esc(t.fav)} sont retirés des coupons IA.</div></div>` : ''; })()}
      ${(() => { const b = bttsRule(p); return b?.ok ? `<div class="small" style="color:var(--accent);margin-top:4px">💡 Conseil IA : match ouvert et favori incertain. <b>Les 2 équipes marquent : Oui</b> (${pct(b.pB)}) est plus sûr que la victoire de ${esc(short(b.fav))} (${pct(b.pFav)}).</div>` : ''; })()}
      ${cardInfo ? `<div class="small muted">Cartons attendus : <b style="color:var(--text)">${(cardInfo.kh + cardInfo.ka).toFixed(1)}</b> (${cardInfo.kh.toFixed(1)} - ${cardInfo.ka.toFixed(1)}) · rouge ${pct(cardInfo.pRed)}</div>` : ''}</div></div>
    ${!p.known ? '<div class="warn mt">Une des équipes a peu de matchs dans la base : prediction moins fiable.</div>' : ''}
    ${inCoupon ? `<div class="small mt center">🎫 Dans ton coupon : <b>${esc(inCoupon.label)}</b></div>` : ''}
  </div>

  ${!p.sport ? renderCompare(f, p) + renderBalanced(f) + renderAggro(L, f) + renderOuverture(f, p) + renderRetour(f, p) + renderDisagree(f, p) + renderBestEvent(L, f, p) : ''}
  ${values.length ? `<h3>💰 Value bets détectés</h3><div class="card">${values.map(m => mkRow(m, inCoupon)).join('')}</div>` : ''}

  <div class="lineup-done" hidden></div>${renderInjuries(L, f)}${renderScorers(L, f, p)}${renderLineup(L, f)}
  ${renderCombi(L, f, p)}

  <h3>Probabilités par source</h3>
  <div class="card"><table><tr><th class="l">Source</th><th>1</th><th>N</th><th>2</th></tr>
    ${pBlock('Modèle Poisson', p.model)}${pBlock('Classement Elo', p.elo)}${p.sport === 'hockey' ? '' : pBlock('Marché (sans marge)', p.market)}
    <tr class="hl"><td class="l"><b>Final IA</b></td><td><b>${pct(p.final.h)}</b></td><td><b>${pct(p.final.d)}</b></td><td><b>${pct(p.final.a)}</b></td></tr></table>
    ${p.sport === 'hockey' ? `<p class="small muted">Tableau ci-dessus : temps réglementaire (60 min). Vainqueur prolongation incluse : <b>${esc(short(f.home))} ${pct(p.ml.h)}</b> · <b>${esc(short(f.away))} ${pct(p.ml.a)}</b>${p.market ? ` (marché ${pct(p.market.h)} · ${pct(p.market.a)})` : ''}.</p>
      ${f.odds?.mlh ? `<p class="small muted">Cotes DraftKings : vainqueur ${fmtOdds(f.odds.mlh)} / ${fmtOdds(f.odds.mla)}${f.odds.line ? ` · total ${String(f.odds.line).replace('.', ',')} : + ${fmtOdds(f.odds.over)} / - ${fmtOdds(f.odds.under)}` : ''}${f.odds.plh ? ` · handicap 1,5 : ${fmtOdds(f.odds.plh)} / ${fmtOdds(f.odds.pla)}` : ''}</p>` : '<p class="small muted">Cotes pas encore publiées (elles arrivent le jour du match). Cotes estimées affichées avec ~.</p>'}`
    : f.odds?.h ? `<p class="small muted">Cotes moyennes : 1 @ ${fmtOdds(f.odds.h)} · N @ ${fmtOdds(f.odds.d)} · 2 @ ${fmtOdds(f.odds.a)}${f.odds.o25 ? ` · +2.5 @ ${fmtOdds(f.odds.o25)} · -2.5 @ ${fmtOdds(f.odds.u25)}` : ''}</p>` : '<p class="small muted">Pas de cotes disponibles pour ce match (cotes estimées affichées avec ~).</p>'}
  </div>

  <h3>Scores exacts</h3>
  <div class="small muted" style="margin:-4px 0 6px">Le nul tient sur peu de scores (0-0, 1-1, 2-2) : le 1-1 sort souvent en tête même quand une équipe est favorite. Aucun score ne dépasse ~15 % : petite mise seulement.</div>
  <div class="card"><div class="grid3">${ts.map(x => `<div class="stat center"><b>${x.score}</b><span>${pct(x.p, 1)} · ~${fmtOdds(fairOdds(x.p))}</span></div>`).join('')}</div>
    <div class="heat mt">${heat}</div><p class="small muted">Lignes : buts ${esc(short(f.home))} · Colonnes : buts ${esc(short(f.away))} (en %)</p></div>

  <h3>Tous les marchés</h3>
  ${Object.entries(groups).map(([g, list]) => `<div class="card"><div class="small muted" style="font-weight:600;margin-bottom:2px">${esc(g)}</div>${list.map(m => mkRow(m, inCoupon)).join('')}</div>`).join('')}

  <h3>Forme récente</h3>
  <div class="grid2"><div class="card"><b class="small">${esc(short(f.home))}</b>${formList(fh)}</div><div class="card"><b class="small">${esc(short(f.away))}</b>${formList(fa)}</div></div>
  <h3>À domicile / à l'extérieur</h3>
  <div class="grid2"><div class="card"><b class="small">${esc(short(f.home))} à domicile</b><div class="small muted">${ppg(fhH)} pt / match</div>${formList(fhH)}</div>
    <div class="card"><b class="small">${esc(short(f.away))} à l'extérieur</b><div class="small muted">${ppg(faA)} pt / match</div>${formList(faA)}</div></div>
  <p class="small muted">L'avantage du terrain est déjà compté dans le calcul (environ +10 % de buts pour l'équipe qui reçoit). Un avantage propre à chaque équipe a été testé sur 3 292 matchs : il n'améliorait pas les pronostics.</p>

  ${th && ta ? `<h3>Tendances (10 derniers matchs)</h3>
  <div class="card"><table><tr><th class="l"></th><th>${esc(short(f.home))}</th><th>${esc(short(f.away))}</th></tr>
    ${trendRow('Points / match', th.pts.toFixed(2), ta.pts.toFixed(2))}
    ${trendRow('Buts marqués / match', th.gf.toFixed(2), ta.gf.toFixed(2))}
    ${trendRow('Buts encaissés / match', th.ga.toFixed(2), ta.ga.toFixed(2))}
    ${trendRow(p.sport === 'hockey' ? 'Plus de 5.5 buts' : 'Plus de 2.5 buts', pct(th.over25), pct(ta.over25))}
    ${trendRow('Les deux marquent', pct(th.btts), pct(ta.btts))}
    ${trendRow('Clean sheet', pct(th.cs), pct(ta.cs))}
    ${trendRow('Ne marque pas', pct(th.fts), pct(ta.fts))}
  </table></div>` : ''}

  <h3>Confrontations directes</h3>
  <div class="card">${h2h.length ? h2h.map(m => `<div class="row small" style="padding:4px 0"><span class="muted">${new Date(m.date).toLocaleDateString('fr-FR')}</span><span class="grow ellipsis">${esc(short(m.home))} - ${esc(short(m.away))}</span><b>${m.hg}-${m.ag}</b></div>`).join('') : '<p class="muted small">Aucune confrontation récente dans la base.</p>'}</div>
  <p class="small muted center">Probabilités issues d'un modèle statistique. Aucun pronostic n'est garanti. Joue de facon responsable.</p>`;
}

function mkRow(m, inCoupon) {
  const { odds, estimated } = bookOdds(m);
  const ev = m.p * odds - 1;
  const on = inCoupon && inCoupon.marketId === m.id;
  const valueTag = !estimated && ev >= store.settings.valueEdge ? ` <span class="pill green">+${pct(ev)}</span>` : '';
  return `<div class="mk"><div><div class="ellipsis">${esc(m.label)}${valueTag}</div><div class="pb"><i style="width:${m.p * 100}%"></i></div></div>
    <div class="p">${pct(m.p)}</div><div class="o ${estimated ? 'muted' : ''}">${estimated ? '~' : ''}${fmtOdds(odds)}</div>
    <button class="add ${on ? 'on' : ''}" data-add="${esc(m.id)}" aria-label="Ajouter au coupon">${on ? '✓' : '+'}</button></div>`;
}

/** Touche une cote : ajoute (ou retire) le pari 1 / N / 2 dans le coupon. */
function bindOddsButtons(root, L) {
  root.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
    const [, idx, k] = b.dataset.pick.split('|');
    const f = L.data.fixtures[+idx];
    const p = predictFixture(L, f);
    const mk = computeMarkets(p, f.odds || {}).find(m => m.id === k);
    const { odds, estimated } = bookOdds(mk);
    const key = matchKey(L.code, f);
    const cur = store.coupon.find(x => x.matchKey === key);
    if (cur && cur.marketId === k) { store.removeFromCoupon(key); toast('Retiré du coupon'); }
    else { store.addToCoupon({ matchKey: key, league: L.code, home: f.home, away: f.away, date: f.date, marketId: k, label: mk.label, p: mk.p, odds, estimated }); toast('Ajouté au coupon ✓'); }
    root.querySelectorAll(`[data-pick^="${L.code}|${idx}|"]`).forEach(x => x.classList.toggle('on', store.coupon.some(c => c.matchKey === key && c.marketId === x.dataset.pick.split('|')[2])));
    updateBadge();
  });
}

// Match ferme / ouvert sur la page du match
// 💰 Comparateur de cotes sur la page du match : meilleure cote par pari et cotes 1N2 de chaque bookmaker
function renderCompare(f, p) {
  const o = f.odds || {}; if (!o.best) return '';
  const fair = (q) => q > 0 ? 1 / q : null;
  const mks = computeMarkets(p, o).filter(m => m.book && ['1', 'X', '2', '1X', 'X2', '12', 'O1.5', 'O2.5', 'U2.5', 'U3.5', 'BTTS_Y', 'BTTS_N'].includes(m.id));
  const books = Object.entries(o.books || {}).sort((a, b) => a[0].localeCompare(b[0]));
  const bestOf = (i) => Math.max(...books.map(([, v]) => v[i]));
  return `<h3>💰 Comparateur de cotes <span class="small muted">· ${o.nBooks || books.length} bookmakers</span></h3><div class="card small">
    ${mks.map(m => { const ev = m.p * m.odds - 1, fo = fair(m.p);
      return `<div class="row between" style="padding:3px 0"><span>${esc(m.label)}</span><span><b>${fmtOdds(m.odds)}</b> <span class="muted">${esc(m.book)}</span> · ${ev > 0.02 ? `<b style="color:var(--accent)">valeur +${Math.round(ev * 100)} %</b>` : `<span class="muted">juste ${fmtOdds(fo)}</span>`}</span></div>`; }).join('')}
    ${books.length > 1 ? `<details style="margin-top:6px"><summary><b>Cotes 1 / N / 2 par bookmaker</b></summary><table style="width:100%">${books.map(([n, v]) => `<tr><td>${esc(n)}</td>${v.map((x, i) => `<td style="text-align:right;${x === bestOf(i) ? 'color:var(--accent);font-weight:800' : ''}">${fmtOdds(x)}</td>`).join('')}</tr>`).join('')}</table></details>` : ''}
    <div class="muted" style="margin-top:6px">« Valeur » = la cote dépasse la vraie probabilité calculée par l'IA : c'est le seul type de pari qui rapporte sur la durée. Vérifie que ton bookmaker affiche la même cote avant de jouer.</div></div>`;
}
// Match equilibre sur la page du match : ce qui arrive le plus souvent pour ce profil de cotes
function renderBalanced(f) {
  const b = balanced(f.odds); if (!b) return '';
  const fav = b.fav === 'h' ? f.home : f.away;
  return `<h3>⚖️ Match équilibré</h3><div class="card small">Profil de cotes testé sur <b>8 761 matchs</b> (2019-2026) : favori (${esc(fav)}) entre 1,85 et 2,30. Ce qui arrive le plus souvent :
    <div style="margin-top:6px">${BALANCED_EVENTS.map(([l, p, c]) => `<div class="row between" style="padding:2px 0"><span>${p >= 70 ? '✅' : '❌'} ${esc(l.replace('Le favori', fav))}</span><span><b>${p} %</b> <span class="muted">· cote juste ${fmtOdds(c)}</span></span></div>`).join('')}</div>
    <div style="margin-top:6px">👉 <b>Règle</b> : pas de victoire sèche, ni « les 2 marquent », ni « +2,5 buts » dans un coupon sûr. Joue un pari ✅ seulement si la cote de ton bookmaker est <b>au moins égale à la cote juste</b>.</div></div>`;
}
// Equipe(s) agressive(s) sur la page du match
function renderAggro(L, f) {
  const km = L?.cards || L?.cardsCup, t = [f.home, f.away].map(x => [x, aggressive(L, x)]).filter(x => x[1]);
  if (!t.length) return '';
  return `<h3>🟨 Équipe${t.length > 1 ? 's' : ''} agressive${t.length > 1 ? 's' : ''}</h3><div class="card small">${t.map(([x, a]) => `<b>${esc(x)}</b> prend beaucoup de cartons cette saison${L.cup ? ' (dans son championnat)' : ''}.`).join('<br>')}
    <div style="margin-top:4px">📊 Testé sur 1 626 matchs (2025-26) : les équipes avec ce badge ont pris en moyenne <b>12 % de cartons de plus</b> (2,30 contre 2,05 par match). Effet réel mais modeste.</div><div class="muted" style="margin-top:4px">👉 Bon terrain pour un pari cartons (« + de cartons », « ${esc(short(t[0][0]))} prend plus de cartons »). Demande à BetBot « coupon cartons ».</div></div>`;
}
function renderOuverture(f, p) {
  const mt = matchType(p, f.odds || {});
  if (!mt) return '';
  const z = mt.p00 != null ? ` · 0-0 ${pct(mt.p00)}` : '';
  return mt.type === 'ferme'
    ? `<h3>🔒 Match fermé</h3><div class="card"><div>Peu de buts attendus : +2,5 buts ${pct(mt.pO)} · nul ${pct(mt.pD)}${z}</div>
      <div class="small" style="margin-top:6px">📊 Sur 5 044 matchs de ce type (2019-2026) : 2,2 buts par match, 12 % de 0-0 et <b>33,5 % de nuls alors que les cotes en annonçaient 31,3 %</b>. Le nul y est sous-estimé.</div>
      <div class="small" style="margin-top:6px">👉 Pas de victoire sèche ici : plutôt la double chance du favori ou moins de 3,5 buts. Les coupons de l'IA appliquent cette règle.</div></div>`
    : `<h3>🔓 Match ouvert</h3><div class="card"><div>Beaucoup de buts attendus : +2,5 buts ${pct(mt.pO)} · nul ${pct(mt.pD)}${z}</div>
      <div class="small" style="margin-top:6px">📊 Sur 4 848 matchs de ce type (2019-2026) : 3,3 à 3,6 buts par match, 2 à 4 % de 0-0, 14 à 21 % de nuls.</div>
      <div class="small" style="margin-top:6px">👉 Bon terrain pour « pas de nul » et « plus de buts ». Attention : « les 2 marquent » ne dépasse pas ~57 % même ici, souvent une seule équipe marque beaucoup.</div></div>`;
}
// Match retour : score de l'aller et effet mesure
function renderRetour(f, p) {
  const r = p.retour;
  if (!r) return '';
  return `<h3>🔁 Match retour</h3><div class="card"><div>Match aller (${esc(dayLabel(r.date))}) : <b>${esc(f.away)} ${r.hg} - ${r.ag} ${esc(f.home)}</b></div>
    <div class="small" style="margin-top:4px">${esc(f.home)} reçoit et ${esc(r.sit)}.</div>
    ${r.effect ? `<div class="small" style="margin-top:6px">📊 Dans cette situation, l'équipe qui reçoit ${esc(r.effect.txt)}. L'IA seule en tient compte ; si le bookmaker non, le badge ⚖️ s'allume.</div>`
      : `<div class="small muted" style="margin-top:6px">Dans cette situation, notre test n'a pas trouvé d'effet net du score de l'aller : pas de correction.</div>`}</div>`;
}
// Desaccord IA / bookmaker sur la page du match
function renderDisagree(f, p) {
  const dg = disagreement(p);
  if (!dg) return '';
  const row = (n, k) => `<tr><td>${n}</td><td align="center"><b>${pct(dg.ia[k])}</b></td><td align="center">${pct(dg.bk[k])}</td></tr>`;
  return `<h3>⚖️ L'IA n'est pas d'accord avec le bookmaker</h3><div class="card"><table class="small" style="width:100%;border-collapse:collapse"><tr><th align="left"></th><th>IA seule</th><th>Bookmaker</th></tr>${row(esc(short(f.home)), 'h')}${row('Nul', 'd')}${row(esc(short(f.away)), 'a')}</table>
    <div class="small" style="margin-top:6px">Écart de <b>${Math.round(Math.abs(dg.gap) * 100)} points</b> sur « ${dg.side === 'N' ? 'Nul' : esc(dg.side === '1' ? f.home : f.away)} » : ${dg.gap > 0 ? "l'IA y croit plus que le bookmaker" : "l'IA y croit moins que le bookmaker"}.</div>
    <div class="small muted" style="margin-top:4px">Le pronostic de l'appli s'appuie à 90 % sur les cotes. Un désaccord peut être une bonne affaire… ou une info que l'IA n'a pas (blessé, rotation). Match exclu du coupon du père de famille. Qui a raison sur ces matchs : voir 📊 Bilan de l'IA.</div></div>`;
}
// Tirs attendus (5 grands championnats seulement : modele teste uniquement la)
const shotCache = new Map();
function shotsFor(L, f) {
  if (!SHOT_LEAGUES.includes(L.code) || !L.data?.results?.length) return null;
  const k = L.code + '|' + L.data.results.length;
  if (!shotCache.has(k)) shotCache.set(k, shotModel(L.data.results));
  return expectedShots(shotCache.get(k), f.home, f.away);
}
// « Evenement le plus probable » hors 1N2 : buts, les 2 marquent, corners, cartons (cote estimee >= 1,25)
function renderBestEvent(L, f, p) {
  let ev;
  try { ev = bestEvents(combiEngine(L, f, p), f.odds || {}, shotsFor(L, f)); } catch { return ''; }
  if (!ev.length) return '';
  const top = ev[0], seen = new Set([top.fam]), more = ev.filter(e => !seen.has(e.fam) && seen.add(e.fam)).slice(0, 3);
  const line = (e, big) => `<div class="row" style="justify-content:space-between;margin:3px 0"><span>${big ? '<b>' : ''}${esc(e.label)}${big ? '</b>' : ''} <span class="small muted">· ${esc(EVENT_FAMS[e.fam])}</span></span><span><b>${pct(e.p)}</b> <span class="odd">${e.estimated ? '~' : ''}${fmtOdds(e.odds)}</span></span></div>`;
  return `<h3>🔎 Événement le plus probable</h3><div class="card">${line(top, true)}${more.length ? `<div class="small muted" style="margin-top:6px">Autres types de paris :</div>${more.map(e => line(e)).join('')}` : ''}
    <div class="small muted" style="margin-top:6px">Hors 1N2 et double chance : le pari le plus probable parmi buts, les deux marquent, corners, cartons et tirs (5 grands championnats), avec une cote estimée d'au moins 1,25. Suivi dans 📊 Bilan de l'IA.</div></div>`;
}

// ---------- MYCOMBI (plusieurs paris sur le meme match) ----------
const engines = new Map();
function combiEngine(L, f, pred) {
  const k = matchKey(L.code, f) + '|' + (pred.lh ?? pred.ml?.h ?? 0).toFixed(3) + '|' + (pred.la ?? pred.bestOf ?? 0).toFixed(3);
  if (!engines.has(k)) {
    if (engines.size > 300) engines.clear();
    engines.set(k, pred.sport === 'hockey' ? buildHockeyEngine(pred) : pred.sport === 'basket' ? buildBasketEngine(pred, f.odds || {}) : pred.sport === 'tennis' ? buildTennisEngine(pred) : buildEngine(pred, expectedCorners(L.corners, f.home, f.away), expectedCards(L.cards || L.cardsCup, f.home, f.away)));
  }
  return engines.get(k);
}

function combiSelection(league, f, legs, p) {
  return {
    matchKey: matchKey(league, f), league, home: f.home, away: f.away, date: f.date, marketId: 'MC', legs,
    label: `MyCombi (${legs.length}) : ` + legs.map(id => legLabel(id, short(f.home), short(f.away))).join(' + '),
    p, odds: Math.max(1.05, COMBI_MARGIN / p), estimated: true,
  };
}

const combiLegsHtml = (legs, H, A) => `<div class="legs">${legs.map(id => `<div class="leg"><i>+</i><span>${esc(legLabel(id, short(H), short(A)))}</span></div>`).join('')}</div>`;

function combiCard(league, f, cb, title, addKey, showMatch = false) {
  const lg = leagueByCode(league);
  return `<div class="card combi">
    ${showMatch ? `<div class="small muted ellipsis" data-open="${esc(league + '§' + matchKey(league, f))}">⚽ ${lg.flag} ${esc(f.home)} - ${esc(f.away)} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div>` : ''}
    <div class="row between combi-head"><span class="mc-logo">MyCombi</span><span class="small muted">${esc(title)}</span><span class="odd">~${fmtOdds(Math.max(1.05, COMBI_MARGIN / cb.p))}</span></div>
    ${combiLegsHtml(cb.legs, f.home, f.away)}
    <div class="row between small mt"><span>Proba IA <b>${pct(cb.p, 1)}</b> · cote juste ${fmtOdds(cb.fair)}</span><span class="muted">sans corrélation : ${pct(cb.naive, 1)}</span></div>
    <button class="btn block mt" data-mcadd="${esc(addKey)}">Ajouter au coupon</button></div>`;
}

function renderCombi(L, f, pred) {
  const eng = combiEngine(L, f, pred);
  const single = legProbs(eng);
  const key = matchKey(L.code, f);
  const cur = store.coupon.find(x => x.matchKey === key && x.marketId === 'MC');
  state.mc = { L, f, pred, eng, single, legs: cur ? [...cur.legs] : [], auto: {} };
  const autos = COMBI_PROFILES.slice(0, 1).map(pr => {
    const cb = autoCombi(eng, pr.minP, pr.maxLegs);
    if (!cb) return '';
    state.mc.auto[pr.id] = cb;
    return combiCard(L.code, f, cb, `IA ${pr.name}`, pr.id);
  }).join('');
  const groups = {};
  eng.defs.forEach(d => (groups[d.group] ||= []).push(d));
  return `<h3>🎯 MyCombi IA · même match</h3>
    <p class="small muted">Plusieurs paris sur ce match dans un seul pari. L'IA calcule la probabilité que TOUT passe en tenant compte des liens entre les événements.${pred.sport === 'hockey' ? ' Prolongation et 1re période prises en compte.' : pred.sport === 'basket' ? ' Vainqueur, handicap et total de points combinés.' : pred.sport === 'tennis' ? ' Sets, 1er set et vainqueur combinés.' : eng.corners ? ` Corners attendus : ${eng.corners.ch.toFixed(1)} - ${eng.corners.ca.toFixed(1)}.` : ' Corners indisponibles pour ce match.'}</p>
    ${autos || '<div class="card small muted">Pas de MyCombi fiable proposé pour ce match.</div>'}
    <div class="card"><b>Construire mon MyCombi</b><p class="small muted">Touche les événements à combiner.</p>
      ${Object.entries(groups).map(([g, list]) => `<div class="small muted" style="font-weight:700;margin-top:10px">${esc(g)}</div>
        <div class="legpick">${list.map(d => `<button class="lp ${state.mc.legs.includes(d.id) ? 'on' : ''}" data-leg="${d.id}"><span>${esc(legLabel(d.id, short(f.home), short(f.away)))}</span><b>${pct(single[d.id])}</b></button>`).join('')}</div>`).join('')}
      <div id="mc-sum" class="mt"></div></div>`;
}

function updateCombiSummary() {
  const mc = state.mc, box = document.getElementById('mc-sum');
  if (!mc || !box) return;
  const n = mc.legs.length;
  if (!n) { box.innerHTML = '<p class="small muted">Aucun événement choisi.</p>'; hideCombiBar(); return; }
  const p = jointProb(mc.eng, mc.legs);
  const naive = mc.legs.reduce((x, id) => x * mc.single[id], 1);
  const est = Math.max(1.05, COMBI_MARGIN / p);
  box.innerHTML = `<div class="grid3"><div class="stat"><b>${pct(p, 1)}</b><span>Proba IA</span></div><div class="stat"><b>${p > 0 ? fmtOdds(1 / p) : '-'}</b><span>Cote juste</span></div><div class="stat"><b>~${fmtOdds(est)}</b><span>Cote estimée</span></div></div>
    ${p < 0.005 ? '<div class="warn mt">Événements presque incompatibles : ce MyCombi a très peu de chances de passer.</div>' : ''}
    <p class="small muted">Sans tenir compte des liens entre événements on aurait ${pct(naive, 1)}.</p>
    <div class="field"><label>Cote MyCombi de ton bookmaker (optionnel)</label><input id="mc-odds" inputmode="decimal" placeholder="ex. 5,90"></div>
    <div id="mc-ev" class="small"></div>
    <div class="grid2 mt"><button class="btn secondary" id="mc-clear">Effacer</button><button class="btn" data-mcadd="custom">Ajouter au coupon</button></div>`;
  const inp = document.getElementById('mc-odds');
  inp.oninput = () => {
    const o = parseFloat(inp.value.replace(',', '.'));
    const ev = document.getElementById('mc-ev');
    if (!(o > 1)) { ev.textContent = ''; return; }
    const v = p * o - 1;
    ev.innerHTML = v >= 0 ? `<span class="pill green">Value +${pct(v)}</span> la cote du bookmaker est supérieure à la cote juste.` : `<span class="pill red">${pct(v)}</span> la cote du bookmaker est inférieure à la cote juste.`;
  };
  document.getElementById('mc-clear').onclick = () => { mc.legs = []; document.querySelectorAll('[data-leg]').forEach(b => b.classList.remove('on')); updateCombiSummary(); };
  bindCombiAdd(box);
  showCombiBar(n, est);
}

function showCombiBar(n, odds) {
  const bar = document.getElementById('mcbar');
  bar.querySelector('.t').textContent = state.mc.legs.map(id => legLabel(id, short(state.mc.f.home), short(state.mc.f.away))).join(', ');
  bar.querySelector('.s').textContent = `MyCombi (${n})`;
  bar.querySelector('.o').textContent = fmtOdds(odds);
  bar.hidden = false;
  document.body.classList.add('has-mcbar');
}
function hideCombiBar() { const b = document.getElementById('mcbar'); if (b) b.hidden = true; document.body.classList.remove('has-mcbar'); }

function bindCombiAdd(root) {
  root.querySelectorAll('[data-mcadd]').forEach(b => b.onclick = () => {
    const mc = state.mc; if (!mc) return;
    const k = b.dataset.mcadd;
    const legs = k === 'custom' ? mc.legs : mc.auto[k]?.legs;
    if (!legs?.length) return;
    if (legs.length < 2) { toast('Choisis au moins 2 événements'); return; }
    const sel = combiSelection(mc.L.code, mc.f, [...legs], jointProb(mc.eng, legs));
    const o = parseFloat(document.getElementById('mc-odds')?.value?.replace(',', '.'));
    if (k === 'custom' && o > 1) { sel.odds = o; sel.estimated = false; }
    store.addToCoupon(sel); updateBadge(); toast('MyCombi ajouté au coupon ✓');
  });
}

function bindDetail(root = $view) {
  root.querySelectorAll('[data-leg]').forEach(b => b.onclick = () => {
    const mc = state.mc; if (!mc) return;
    const id = b.dataset.leg, def = mc.eng.byId[id];
    if (mc.legs.includes(id)) mc.legs = mc.legs.filter(x => x !== id);
    else {
      // une seule selection par famille (ex. un seul "total de buts")
      mc.legs = mc.legs.filter(x => mc.eng.byId[x].fam !== def.fam);
      mc.legs.push(id);
    }
    root.querySelectorAll('[data-leg]').forEach(x => x.classList.toggle('on', mc.legs.includes(x.dataset.leg)));
    updateCombiSummary();
  });
  bindCombiAdd(root);
  if (state.mc?.legs.length) updateCombiSummary(); else { const box = document.getElementById('mc-sum'); if (box) box.innerHTML = '<p class="small muted">Aucun événement choisi.</p>'; }

  root.querySelectorAll('[data-add]').forEach(b => b.onclick = (e) => {
    e.preventDefault();
    const sel = state.selMap[b.dataset.add];
    if (!sel) return;
    const cur = store.coupon.find(x => x.matchKey === sel.matchKey);
    if (cur && cur.marketId === sel.marketId) { store.removeFromCoupon(sel.matchKey); toast('Retiré du coupon'); }
    else { store.addToCoupon(sel); toast(cur ? 'Sélection remplacée dans le coupon' : 'Ajouté au coupon ✓'); }
    root.querySelectorAll('[data-add]').forEach(x => {
      const on = store.coupon.some(c => c.matchKey === sel.matchKey && c.marketId === x.dataset.add);
      x.classList.toggle('on', on); x.textContent = on ? '✓' : '+';
    });
    updateBadge();
  });
  root.querySelectorAll('[data-pm]').forEach(b => b.onclick = async () => { state.pMode = b.dataset.pm; const y = window.scrollY; await route(); window.scrollTo(0, y); });
  root.querySelectorAll('[data-sc]').forEach(b => b.onclick = (e) => {
    e.preventDefault();
    const sel = state.scSel?.[+b.dataset.sc]; if (!sel) return;
    store.addToCoupon(sel); updateBadge(); b.textContent = '✓'; b.classList.add('on'); toast('Ajouté au coupon ✓');
  });
}

// ---------- TOP IA ----------
/** Analyse les matchs a venir de tous les championnats suivis (resultat garde 30 min). */
function ensureTop(onProgress, ts = topSport()) {
  const pend = state.topPending ||= {};
  if (onProgress) ((state.topProg ||= {})[ts] ||= new Set()).add(onProgress);
  if (!pend[ts]) {
    pend[ts] = ensureTopNow((d) => state.topProg?.[ts]?.forEach(f => { try { f(d); } catch { /* */ } }), ts)
      .finally(() => { delete pend[ts]; state.topProg && (state.topProg[ts] = new Set()); });
  }
  return pend[ts];
}
async function ensureTopNow(onProgress, ts) {
  if (state.top && state.top.sport === ts && Date.now() - state.top.t < 30 * 60000) return state.top;
  // autre sport deja calcule (par l'assistant par exemple)
  const other = state.topBySport?.[ts];
  if (other && other.t >= (state.topReset || 0) && Date.now() - other.t < 30 * 60000) { if (ts === topSport()) state.top = other; return other; }
  const SPORT_CODES = { hockey: ['NHL'], basket: ['NBA'], tennis: ['ATP', 'WTA'] };
  const footCodes = store.settings.favorites.filter(c => !leagueByCode(c)?.sport);
  let codes = new Set(ts === 'mixte' ? [...footCodes, 'NBA', 'ATP', 'WTA'] : SPORT_CODES[ts] || footCodes);
  if (ts === 'foot' || ts === 'mixte') { try { (await loadFixtures()).forEach(f => { if (f.div && leagueByCode(f.div)) codes.add(f.div); }); } catch { /* hors ligne */ } }
  codes = [...codes];
  const entries = [], failed = [];
  let done = 0;
  const worker = async () => {
    while (codes.length) {
      const code = codes.shift();
      try {
        const L = await getLeague(code);
        L.data.fixtures.forEach(f => { const pred = predictFixture(L, f); entries.push({ league: code, fixture: f, pred, key: matchKey(code, f), trap: trapInfo(L, f, pred) }); });
      } catch { failed.push(code); }
      onProgress?.(++done);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const res = { t: Date.now(), entries, failed, sport: ts };
  (state.topBySport ||= {})[ts] = res;
  if (ts === topSport()) state.top = res;
  return res;
}

async function viewTop() {
  const ranges = [[1, "Aujourd'hui"], [2, '48 h'], [3, '3 jours'], [7, '7 jours']];
  $view.innerHTML = `<h2 class="row" style="gap:8px"><span class="robot-big">${ROBOT}</span> Sélections de l'IA</h2>
    <a href="#/bilan" class="card pdf-banner">📊 <b>Bilan de l'IA</b><span class="small muted"> · ses pronostics enregistrés avant match, comparés aux vrais résultats</span> ›</a>
    <a href="#/long" class="card pdf-banner">🎰 <b>Coupons à grosse cote</b><span class="small muted"> · cote 10 à 5 000 en petites cotes, avec la vraie chance affichée</span> ›</a>
    <a href="#/buts" class="card pdf-banner">⚽ <b>Plus / moins de buts</b><span class="small muted"> · la ligne la plus probable de chaque match, 1 à 30 sélections</span> ›</a>
    <a href="#/cartons" class="card pdf-banner">🟨 <b>Coupons cartons</b><span class="small muted"> · de 1 à 30 sélections, cartons attendus, fautes, joueurs les plus avertis</span> ›</a>
    <a href="#/regle" class="card pdf-banner">🧭 <b>Double chance ou pas de nul ?</b><span class="small muted"> · la bonne protection pour chaque match</span> ›</a>
    <a href="#/weekend" class="card pdf-banner">🗓️ <b>Coupons du week-end</b><span class="small muted"> · Sûr 70 % et Safe, avec l'historique</span> ›</a>
    <a href="#/pdf" class="card pdf-banner">👨‍👧 <b>Coupon du père de famille</b><span class="small muted"> · le coupon du jour pour tous, avec l'historique des résultats</span> ›</a>
    <a href="#/montante" class="card pdf-banner">📈 <b>Montante du père de famille</b><span class="small muted"> · 10 000 F remis jour après jour, durée et réussite des montantes</span> ›</a>
    <div class="chips">${ranges.map(([d, l]) => `<button class="chip ${state.topRange === d ? 'on' : ''}" data-range="${d}">${l}</button>`).join('')}</div>
    <div class="seg scroll">${[['createur', '🛠️ Créer mon coupon'], ['1n2', '1N2'], ['tipster', `${ROBOT} Tipster IA`], ['c10', 'C10'], ['btts', 'BTTS'], ['pieges', '⚠️ Pièges'], ['coupons', 'Coupons IA'], ['synthese', 'Synthèse'], ['montante', 'Montante'], ['mycombi', 'MyCombi'], ['safe', 'Plus sûrs'], ['value', 'Value']].map(([k, l]) => `<button data-tt="${k}" class="${state.topTab === k ? 'on' : ''}">${l}${PREMIUM_TABS.has(k) && !PREM.isPremium() ? ' 🔒' : ''}</button>`).join('')}</div>
    <div id="topc">${loader('Analyse de tous les championnats...')}</div>`;
  $view.querySelectorAll('[data-range]').forEach(b => b.onclick = () => { state.topRange = +b.dataset.range; viewTop(); });
  $view.querySelectorAll('[data-tt]').forEach(b => b.onclick = () => { state.topTab = b.dataset.tt; viewTop(); });
  const box = document.getElementById('topc');
  const token = state.topToken = (state.topToken || 0) + 1;

  await ensureTop((done) => { const el = document.getElementById('topc'); if (el && el.querySelector('.loader')) el.innerHTML = loader(`Analyse des championnats... ${done}`); });
  if (!document.getElementById('topc')) return;
  const horizon = Date.now() + state.topRange * DAY;
  const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
  const limit = state.topRange === 1 ? endOfToday.getTime() : horizon;
  const entries = state.top.entries.filter(e => e.fixture.date > Date.now() + 5 * 60000 && e.fixture.date <= limit); // jamais un match deja commence
  if (!entries.length) {
    box.innerHTML = `<div class="empty"><div class="big">😴</div><p>Aucun match trouvé sur cette période dans tes championnats.</p><p class="small">Élargis la période ou ajoute des championnats dans les réglages ⚙️.</p></div>`;
    return;
  }
  // MyCombi : calcul par petits paquets pour ne jamais figer l'ecran (sinon Android ferme l'appli)
  if (state.topTab === 'coupons' || state.topTab === 'mycombi') {
    const profs = [COMBI_PROFILES[0]];
    const ok = await warmCombis(entries, profs, (d, n) => { if (state.topToken === token && box.querySelector('.loader')) box.innerHTML = loader(`Calcul des MyCombi... ${Math.round(100 * d / n)} %`); }, () => state.topToken !== token);
    if (!ok) return;
  }
  if (state.topToken !== token) return;
  await new Promise(r => setTimeout(r));
  const cands = candidates(entries);
  const s = store.settings;
  if (PREMIUM_TABS.has(state.topTab) && !PREM.isPremium()) { box.innerHTML = paywallCard(TOP_TAB_NAMES[state.topTab]); bindPaywall(box); return; }
  let html = `<p class="small muted">${entries.length} matchs analysés dans ${new Set(entries.map(e => e.league)).size} championnats.</p>`;

  if (state.topTab === 'coupons') {
    PROFILES.filter(pr => SHOWN_PROFILES.includes(pr.id)).forEach(pr => {
      const cp = buildCoupon(cands, topSport() === 'mixte' ? { ...pr, mixed: true } : pr);
      if (!cp) { html += `<div class="card"><b>${pr.icon} ${pr.name}</b><p class="muted small">Pas assez de sélections fiables pour ce profil.</p></div>`; return; }
      state['cp_' + pr.id] = cp;
      html += `<div class="card coupon-card" style="border-left-color:${{ sur70: 'var(--accent)', safe: 'var(--accent)', standard: 'var(--blue)', ambitieux: 'var(--amber)', millionnaire: 'var(--violet)' }[pr.id]}">
        <div class="row between"><div><b>${pr.icon} Coupon ${pr.name}</b><div class="small muted">${pr.desc}</div></div>
        <div style="text-align:right"><span class="odd">${fmtOdds(cp.odds)}</span><div class="small muted">proba ${pct(cp.p, 1)}</div></div></div>
        ${cp.picks.map(selRow).join('')}
        <button class="btn block mt" data-usecp="${pr.id}">Utiliser ce coupon</button></div>`;
    });
    // coupon de MyCombi "surs" sur plusieurs matchs
    const sure = topCombis(entries, COMBI_PROFILES[0]).slice(0, 3);
    if (sure.length >= 2) {
      state.cp_mycombi = sure.map(x => combiSelection(x.e.league, x.e.fixture, x.cb.legs, x.cb.p));
      const odds = state.cp_mycombi.reduce((a, x) => a * x.odds, 1), pp = state.cp_mycombi.reduce((a, x) => a * x.p, 1);
      html += `<div class="card coupon-card" style="border-left-color:var(--accent)">
        <div class="row between"><div><b>🎯 Coupon MyCombi</b><div class="small muted">${sure.length} MyCombi « Sûr » sur des matchs différents</div></div>
        <div style="text-align:right"><span class="odd">~${fmtOdds(odds)}</span><div class="small muted">proba ${pct(pp, 1)}</div></div></div>
        ${sure.map(x => `<div class="sel" data-open="${esc(x.e.league + '§' + x.e.key)}"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${leagueByCode(x.e.league).flag} ${esc(short(x.e.fixture.home))} - ${esc(short(x.e.fixture.away))}</div>${combiLegsHtml(x.cb.legs, x.e.fixture.home, x.e.fixture.away)}</div><div style="flex:none;text-align:right"><b>~${fmtOdds(COMBI_MARGIN / x.cb.p)}</b><div class="small muted">${pct(x.cb.p)}</div></div></div>`).join('')}
        <button class="btn block mt" data-usecp="mycombi">Utiliser ce coupon</button></div>`;
    }
    html += '<p class="small muted">~ = cote estimée (cote juste moins une marge bookmaker moyenne). Vérifie la cote réelle chez ton bookmaker.</p>';
  } else if (state.topTab === 'createur') {
    html += '<div id="creator"></div>';
  } else if (state.topTab === '1n2') {
    html += '<div id="p1n2"></div>';
  } else if (state.topTab === 'buteurs') {
    const mode = state.pMode || 'g', M = PMODES[mode];
    const list = topScorers(entries, 30, mode);
    state.scTop = list.map(x => scorerSel(x.league, x.f, x, mode));
    html += modeChips(mode, 'data-pmt') + `<div class="card"><b>⚽ ${M.label} les plus probables</b><p class="small muted" style="margin:6px 0 0">Chance de marquer au moins un but. Modèle testé sur 142 472 titularisations (5 grands championnats) : bien calibré, le buteur le plus probable de chaque match marque environ 31 % du temps. Même les meilleurs dépassent rarement 50 % : un coupon de plusieurs buteurs passe rarement.</p></div>`;
    html += list.length ? `<div class="card">${list.map((x, i) => `<div class="sel" ${i >= PREM.FREE.scorers ? 'data-pay="buteurs"' : ''}><div class="grow" style="min-width:0" data-open="${esc(x.league + '§' + matchKey(x.league, x.f))}"><div class="small muted ellipsis">${leagueByCode(x.league).flag} ${esc(short(x.f.home))} - ${esc(short(x.f.away))} · ${esc(dayLabel(x.f.date))} ${tFmt.format(new Date(x.f.date))}</div>
      <b>${esc(x.name)}</b> <span class="small muted">(${esc(short(x.team))}, ${x.goals} b. ${x.assists} p.)</span></div>
      <div style="text-align:right;flex:none"><span class="odd">~${fmtOdds(scorerOdds(x[M.key]))}</span><div class="small" style="color:var(--accent)">${pct(x[M.key])}</div></div><button class="add" data-sctop="${i}">+</button></div>`).join('')}</div>`
      : '<div class="empty">Pas encore de données joueurs pour ces matchs (elles arrivent une fois par jour avec API-Football Pro, pour les championnats nationaux).</div>';
  } else if (state.topTab === 'pieges') {
    const list = entries.filter(e => e.trap).sort((a, b) => b.trap.level - a.trap.level || b.trap.drift - a.trap.drift || a.fixture.date - b.fixture.date);
    html += `<div class="card"><b>⚠️ Matchs pièges</b><p class="small muted" style="margin:6px 0 0">Testé sur 2 006 favoris : quand la cote du favori monte de 5 % ou plus avant le match, il ne gagne que <b>57,8 %</b> du temps (50,7 % si elle monte de 8 % ou plus) contre <b>66,7 %</b> sinon. Les paris sur la victoire de ces favoris sont retirés des coupons IA. Une hausse de 15 % ou plus est un mouvement anormal : évite le match.</p></div>`;
    if (list.length && !PREM.isPremium()) html += `<div class="card center"><b style="font-size:18px">⚠️ ${list.length} match${list.length > 1 ? 's' : ''} piège${list.length > 1 ? 's' : ''} sur cette période</b><div class="small muted">Le détail (favori, hausse de cote, raisons) est réservé au Premium.</div></div>`;
    html += list.length ? list.map(e => { const t = e.trap, f = e.fixture, o = f.odds || {}; const cur = t.favH ? o.h : o.a;
      return `<div class="card" data-pay="pieges" style="border-left:4px solid ${t.level > 1 ? 'var(--red)' : 'var(--amber)'}" data-open="${esc(e.league + '§' + e.key)}">
        <div class="row between"><div class="small muted ellipsis">${leagueByCode(e.league).flag} ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div><b style="color:${t.level > 1 ? 'var(--red)' : 'var(--amber)'}">${t.drift >= 0.15 ? 'Anormal' : t.level > 1 ? 'Risque fort' : 'Prudence'}</b></div>
        <b>${esc(f.home)} - ${esc(f.away)}</b>
        <div class="small">Favori : <b>${esc(t.fav)}</b> · cote ${t.oOpen && t.drift > 0.005 ? `${fmtOdds(t.oOpen)} → ` : ''}<b>${fmtOdds(cur)}</b>${t.drift > 0.005 ? ` <b style="color:var(--red)">(+${Math.round(t.drift * 100)} %)</b>` : ''} · IA ${pct(t.favH ? e.pred.final.h : e.pred.final.a)}</div>
        ${t.reasons.map(r => `<div class="small muted" style="margin-top:4px">• ${esc(r)}</div>`).join('')}</div>`; }).join('')
      : '<div class="empty">Aucun match piège détecté sur cette période. Les hausses de cote apparaissent au fil des heures, quand les cotes bougent.</div>';
  } else if (state.topTab === 'btts') {
    const yes = [], no = [];
    for (const e of entries) {
      if ((e.pred.sport || 'foot') !== 'foot') continue;
      const b = bttsRule(e.pred); if (!b) continue;
      const mk = cands.filter(c => c.key === e.key);
      if (b.ok) { const c = mk.find(x => x.market.id === 'BTTS_Y'); if (c) yes.push({ c, b }); }
      else if (b.pB < 0.42) { const c = mk.find(x => x.market.id === 'BTTS_N'); if (c) no.push({ c, b }); }
    }
    yes.sort((x, y) => y.b.pB - x.b.pB); no.sort((x, y) => x.b.pB - y.b.pB);
    state.bttsList = [...yes, ...no].map(x => x.c);
    const row = (x, i) => `<div class="sel"><div class="grow" style="min-width:0" data-open="${esc(x.c.league + '§' + x.c.key)}"><div class="small muted ellipsis">${leagueByCode(x.c.league).flag} ${esc(short(x.c.fixture.home))} - ${esc(short(x.c.fixture.away))} · ${esc(dayLabel(x.c.fixture.date))} ${tFmt.format(new Date(x.c.fixture.date))}</div>
      <b>${esc(x.c.market.label)}</b><div class="small muted">favori ${esc(short(x.b.fav))} : ${pct(x.b.pFav)}</div></div>
      <div style="text-align:right;flex:none"><span class="odd">${x.c.estimated ? '~' : ''}${fmtOdds(x.c.odds)}</span><div class="small" style="color:var(--accent)">${pct(x.c.market.p)}</div></div><button class="add" data-btts="${i}">+</button></div>`;
    if (!entries.some(e => (e.pred.sport || 'foot') === 'foot')) html += `<div class="empty"><p>Le BTTS concerne le football : choisis ⚽ Football ou 🔀 Mixte en haut.</p></div>`;
    else html += `<div class="card"><b>Les 2 équipes marquent</b><p class="small muted" style="margin:6px 0 0">Testé sur 4 301 matchs : quand l'IA donne au moins 60 % au BTTS Oui et moins de 50 % au favori, le <b>BTTS Oui passe 61,6 %</b> du temps contre <b>48,7 %</b> pour la victoire du favori. Les cotes BTTS sont estimées (~) : vérifie-les, un BTTS Oui sous 1,60 rapporte peu.</p></div>
      <h3>BTTS Oui (favori incertain)</h3>${yes.length ? `<div class="card">${yes.map((x, i) => row(x, i)).join('')}</div>` : '<div class="empty">Aucun match ne remplit la règle sur cette période.</div>'}
      ${no.length ? `<h3>BTTS Non (match fermé)</h3><div class="card">${no.map((x, i) => row(x, yes.length + i)).join('')}</div>` : ''}`;
  } else if (state.topTab === 'c10') {
    html += '<div id="c10"></div>';
  } else if (state.topTab === 'tipster') {
    html += '<div id="tip"></div>';
  } else if (state.topTab === 'synthese') {
    html += '<div id="syn"></div>';
  } else if (state.topTab === 'montante') {
    html += '<div id="mont"></div>';
  } else if (state.topTab === 'mycombi') {
    const pr = COMBI_PROFILES[0]; // Équilibré et Audacieux retirés (bilan au 29/12 : moins de réussite qu'annoncé)
    html += `<div class="chips">${COMBI_PROFILES.slice(0, 1).map(x => `<button class="chip ${x.id === pr.id ? 'on' : ''}" data-mcp="${x.id}">${x.name} (≥ ${pct(x.minP)})</button>`).join('')}</div>`;
    const list = topCombis(entries, pr).slice(0, 25);
    state.topCombis = list;
    html += list.length ? list.map((x, i) => combiCard(x.e.league, x.e.fixture, x.cb, `IA ${pr.name}`, 'top' + i, true)).join('')
      : '<div class="empty">Aucun MyCombi fiable sur cette période.</div>';
  } else if (state.topTab === 'safe') {
    const list = safest(cands, 0.75);
    html += list.length ? `<div class="card">${list.map(selRow).join('')}</div>` : '<div class="empty">Aucune sélection à 75 %+.</div>';
  } else {
    const list = valueBets(cands, s.valueEdge);
    html += `<div class="warn">Value bet = la proba IA est supérieure a celle du bookmaker. Rentable sur le long terme, pas forcément sur un match.</div>`;
    html += list.length ? `<div class="card">${list.map(c => selRow(c, true)).join('')}</div>` : '<div class="empty">Aucun value bet détecté (cotes réelles requises).</div>';
  }
  if (state.top.failed.length) html += `<p class="small muted">Non chargés : ${state.top.failed.map(c => leagueByCode(c)?.name).join(', ')}</p>`;
  box.innerHTML = html;
  if (state.topTab === 'tipster') renderTipster(cands);
  if (state.topTab === 'c10') renderC10(cands);
  if (state.topTab === 'createur') renderCreator(cands);
  if (state.topTab === '1n2') render1N2(entries, cands);
  if (state.topTab === 'synthese') renderSynthese(cands);
  if (state.topTab === 'montante') renderMontante();
  box.querySelectorAll('[data-pmt]').forEach(b => b.onclick = () => { state.pMode = b.dataset.pmt; viewTop(); });
  box.querySelectorAll('[data-sctop]').forEach(b => b.onclick = () => { store.addToCoupon(state.scTop[+b.dataset.sctop]); updateBadge(); b.textContent = '✓'; b.classList.add('on'); toast('Ajouté au coupon ✓'); });
  box.querySelectorAll('[data-btts]').forEach(b => b.onclick = () => { store.addToCoupon(toSelection(state.bttsList[+b.dataset.btts])); updateBadge(); b.textContent = '✓'; b.classList.add('on'); toast('Ajouté au coupon ✓'); });
  box.querySelectorAll('[data-mcp]').forEach(b => b.onclick = () => { state.mcProfile = b.dataset.mcp; viewTop(); });
  box.querySelectorAll('[data-mcadd]').forEach(b => b.onclick = () => {
    const x = state.topCombis?.[+b.dataset.mcadd.slice(3)];
    if (!x) return;
    store.addToCoupon(combiSelection(x.e.league, x.e.fixture, x.cb.legs, x.cb.p)); updateBadge(); toast('MyCombi ajouté au coupon ✓');
  });
  box.querySelectorAll('[data-usecp]').forEach(b => b.onclick = () => {
    if (b.dataset.usecp === 'mycombi') { store.saveCoupon(state.cp_mycombi); updateBadge(); location.hash = '#/coupon'; return; }
    const cp = state['cp_' + b.dataset.usecp];
    store.saveCoupon(cp.picks.map(toSelection));
    updateBadge(); location.hash = '#/coupon';
  });
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

/** Precalcule les MyCombi (gardes en memoire par le moteur), en rendant la main a l'ecran regulierement. */
async function warmCombis(entries, profs, onProgress, cancelled) {
  let last = performance.now();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i], L = state.leagues[e.league];
    if (L) { const eng = combiEngine(L, e.fixture, e.pred); profs.forEach(pr => autoCombi(eng, pr.minP, pr.maxLegs)); }
    if (performance.now() - last > 40) {
      onProgress?.(i + 1, entries.length);
      await new Promise(r => setTimeout(r));
      if (cancelled?.()) return false;
      last = performance.now();
    }
  }
  return true;
}

/** Meilleur MyCombi de chaque match pour un profil, tries par qualite. */
function topCombis(entries, pr) {
  const out = [];
  for (const e of entries) {
    const L = state.leagues[e.league];
    if (!L) continue;
    const cb = autoCombi(combiEngine(L, e.fixture, e.pred), pr.minP, pr.maxLegs);
    if (cb && cb.fair >= 1.4) out.push({ e, cb, q: cb.p * Math.log(cb.fair) * (1 + 0.05 * cb.legs.length) });
  }
  return out.sort((a, b) => b.q - a.q);
}

// ---------- CREER MON COUPON ----------
const CR_MODES = [['keep60', 'Garder 60 % des matchs'], ['keep50', 'Garder 50 % des matchs'], ['p50', 'Chance ≥ 50 %'], ['p60', 'Chance ≥ 60 %']];
const CR_MARKETS = [['1n2', '1N2'], ['dc', '1N2 + double chance'], ['all', 'Tous les paris']];
function renderCreator(cands) {
  const box = document.getElementById('creator'); if (!box) return;
  const cr = state.creator ||= {};
  cr.n ||= 10; cr.n = Math.min(cr.n, MAX_SEL); cr.mk ||= '1n2'; cr.mode ||= 'keep60'; if (cr.target === undefined) cr.target = null; if (cr.hasard == null) cr.hasard = 0; /* teste : 0 % donne le plus de sous-coupons gagnants */ cr.seed ||= 4242; if (cr.minOdds == null) cr.minOdds = 1.6; if (cr.avoidDraw == null) cr.avoidDraw = true;
  const nMatches = new Set(cands.map(c => c.key)).size;
  const chips = (list, cur, attr) => `<div class="chips" style="flex-wrap:wrap">${list.map(([k, l]) => `<button class="chip ${cur === k ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>`;
  box.innerHTML = `<div class="card"><b>🛠️ Créer mon coupon</b>
    <p class="small muted" style="margin:4px 0 10px">L'IA compose ton coupon principal, puis 10 sous-coupons tirés de la même sélection : ils retirent des matchs pour augmenter tes chances, comme un système.</p>
    <div class="field"><label>Type de paris</label>${chips(CR_MARKETS, cr.mk, 'data-crmk')}</div>
    <div class="grid2"><div class="field"><label>Nombre d'équipes</label><select id="cr-n">${Array.from({ length: MAX_SEL - 1 }, (_, i) => i + 2).map(v => `<option value="${v}" ${v === cr.n ? 'selected' : ''}>${v}${v > PREM.FREE.creatorMax && !PREM.isPremium() ? ' 🔒' : ''}</option>`).join('')}</select></div>
    <div class="field"><label>Cote recherchée</label><input id="cr-t" inputmode="decimal" placeholder="facultatif" value="${cr.target ? String(cr.target).replace('.', ',') : ''}"></div></div>
    <div class="grid2"><div class="field"><label>Cote minimum par match</label><select id="cr-min">${[[1, 'Aucune'], [1.3, '1,30'], [1.5, '1,50'], [1.6, '1,60'], [1.8, '1,80'], [2, '2,00'], [2.5, '2,50'], [3, '3,00']].map(([v, l]) => `<option value="${v}" ${v === cr.minOdds ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>Matchs à risque de nul</label><label class="row small" style="gap:6px;font-weight:600;margin-top:10px"><input type="checkbox" id="cr-draw" ${cr.avoidDraw ? 'checked' : ''}> Les écarter (nul ≥ 28 %)</label></div></div>
    <div class="small muted" style="margin:-4px 0 8px">En 1N2, un favori coté sous le minimum est retiré (l'IA ne le remplace pas par l'outsider). Testé : favori à 1,60 ou plus gagnant 47,6 % du temps sans les matchs à risque de nul, contre 43,3 % sur ces matchs.</div>
    <div class="field"><label>Sous-coupons</label>${chips(CR_MODES, cr.mode, 'data-crmode')}</div>
    <div class="field" id="cr-hz-f" ${cr.mode.startsWith('keep') ? '' : 'hidden'}><label>Dose de hasard : <b id="cr-hz-v">${Math.round(cr.hasard * 100)} %</b></label>
      <input type="range" id="cr-hz" min="0" max="100" step="10" value="${Math.round(cr.hasard * 100)}" style="width:100%">
      <div class="row between small muted"><span>0 % : les plus sûrs</span><span>100 % : hasard pur</span></div>
      <div class="small muted">Testé sur 42 semaines (20 matchs en 1N2, garder 60 %) : 21 sous-coupons gagnants avec 0 % de hasard, 14 avec 40 %, 5 avec le hasard pur. Plus de hasard = sous-coupons plus variés mais moins souvent gagnants.</div></div>
    <button class="btn block" id="cr-go">Générer mes coupons</button>
    <div class="small muted" style="margin-top:6px">${nMatches} matchs disponibles sur la période choisie en haut. ${cr.n > nMatches ? '<b style="color:var(--red)">Pas assez de matchs : élargis la période (7 jours) ou ajoute des championnats.</b>' : ''}</div></div>
    <div id="cr-out"></div>`;
  box.querySelectorAll('[data-crmk]').forEach(b => b.onclick = () => { cr.mk = b.dataset.crmk; cr.main = null; renderCreator(cands); });
  box.querySelectorAll('[data-crmode]').forEach(b => b.onclick = () => { cr.mode = b.dataset.crmode; box.querySelectorAll('[data-crmode]').forEach(x => x.classList.toggle('on', x === b)); document.getElementById('cr-hz-f').hidden = !cr.mode.startsWith('keep'); if (cr.main) showCreator(); });
  const hz = document.getElementById('cr-hz');
  hz.oninput = () => { document.getElementById('cr-hz-v').textContent = hz.value + ' %'; };
  hz.onchange = () => { cr.hasard = +hz.value / 100; if (cr.main) showCreator(); };
  document.getElementById('cr-go').onclick = () => {
    cr.n = +document.getElementById('cr-n').value;
    if (cr.n > PREM.FREE.creatorMax && !PREM.isPremium()) { cr.n = PREM.FREE.creatorMax; document.getElementById('cr-n').value = String(cr.n); openPaywall(`Coupons de plus de ${PREM.FREE.creatorMax} matchs`); return; }
    const raw = document.getElementById('cr-t').value.trim();
    const t = raw ? parseFloat(raw.replace(',', '.')) : null;
    if (raw && !(t >= 1.2 && t <= 1e9)) { toast('Cote recherchée invalide'); return; }
    cr.target = t;
    cr.minOdds = +document.getElementById('cr-min').value; cr.avoidDraw = document.getElementById('cr-draw').checked;
    cr.main = targetCoupon(cands, { n: Math.min(cr.n, nMatches), target: t, markets: cr.mk, minOdds: cr.minOdds, avoidDraw: cr.avoidDraw });
    if (cr.main && cr.main.picks.length < cr.n) toast(`Seulement ${cr.main.picks.length} matchs remplissent tes critères`);
    showCreator();
  };
  if (cr.main) showCreator();
}
function showCreator() {
  const cr = state.creator, out = document.getElementById('cr-out'); if (!out) return;
  const m = cr.main;
  if (!m || m.picks.length < 3) { out.innerHTML = '<div class="empty">Pas assez de matchs sur cette période : élargis la période (7 jours) ou ajoute des championnats.</div>'; return; }
  const keepMode = cr.mode.startsWith('keep');
  const sc = keepMode ? subCouponsKeep(m.picks, cr.mode === 'keep60' ? 0.6 : 0.5, 10, { hasard: cr.hasard, seed: cr.seed }) : subCoupons(m.picks, cr.mode === 'p60' ? 0.6 : 0.5, 10);
  state.crSubs = sc.subs.map(s => s.keep.map(i => m.picks[i]));
  const nameOf = (c) => `${short(c.fixture.home)} - ${short(c.fixture.away)}`;
  const line = (c) => `<div class="small ellipsis">• ${esc(nameOf(c))} : <b>${esc(c.market.label)}</b> @ ${c.estimated ? '~' : ''}${fmtOdds(c.odds)} <span class="muted">(${pct(prudentP(c))})</span>${drawRisk(c.pred) ? ' <span class="draw-flag">🟰 nul ' + pct(drawRisk(c.pred)) + '</span>' : ''}</div>`;
  const chance = (p) => p >= 0.001 ? pct(p, p < 0.1 ? 1 : 0) : `1 sur ${Math.round(1 / p).toLocaleString('fr-FR')}`;
  const title = keepMode ? `10 sous-coupons de ${sc.size} matchs sur ${m.picks.length} (${cr.mode === 'keep60' ? '60' : '50'} % gardés)` : `10 sous-coupons à ${cr.mode === 'p60' ? 60 : 50} % de réussite ou plus`;
  const typ = CR_MARKETS.find(x => x[0] === cr.mk)[1];
  out.innerHTML = `<div class="card coupon-card" style="border-left-color:var(--brand)">
      <div class="row between"><div><b>🎫 Coupon principal</b><div class="small muted">${m.picks.length} équipes · ${esc(typ)}${cr.minOdds > 1 ? ` · cote ≥ ${fmtOdds(cr.minOdds)}` : ''}${cr.avoidDraw ? ' · sans risque de nul' : ''}${cr.target ? ` · cote recherchée ${fmtOdds(cr.target)}` : ''}</div></div>
      <div style="text-align:right"><span class="odd">${fmtOdds(m.odds)}</span><div class="small muted">chance ${chance(m.p)}</div></div></div>
      ${m.reached ? '' : `<div class="small" style="color:var(--amber)">Cote ${fmtOdds(cr.target)} difficile à atteindre : voici le plus proche.</div>`}
      <details${m.picks.length <= 8 ? ' open' : ''}><summary class="small" style="margin:6px 0;font-weight:700">Voir les ${m.picks.length} sélections</summary>${m.picks.map(selRow).join('')}</details>
      <button class="btn block mt" data-cruse="main">Utiliser le coupon principal</button></div>
    ${!PREM.isPremium() ? paywallCard('Les 10 sous-coupons de secours') : `<div class="row between" style="align-items:center"><h3 style="margin:14px 0 8px">${title}</h3>${keepMode ? '<button class="btn sm secondary" id="cr-reroll">🎲 Nouveau tirage</button>' : ''}</div>
    ${keepMode ? `<div class="small muted" style="margin-bottom:6px">Dose de hasard : ${Math.round(cr.hasard * 100)} % · tirage n° ${cr.seed % 1000}</div>` : ''}
    ${sc.subs.length ? `<div class="card small">Chance qu'<b>au moins un</b> sous-coupon passe : <b>${chance(sc.pAny)}</b>, contre ${chance(m.p)} pour le coupon principal.${keepMode ? ` Chaque match est retiré d'au moins un sous-coupon : un seul match perdu ne fait pas tout tomber.` : ''} Si tu joues les 10, un seul sous-coupon gagnant ne rembourse pas toujours les 10 mises.</div>` : ''}
    ${sc.subs.length ? sc.subs.map((s, i) => `<div class="card">
      <div class="row between"><div><b>Sous-coupon ${i + 1}</b><div class="small muted">${s.keep.length} matchs · ${s.removed.length} retirés</div></div><div style="text-align:right"><span class="odd">${fmtOdds(s.odds)}</span><div class="small" style="color:var(--accent)">chance ${chance(s.p)}</div></div></div>
      <details><summary class="small" style="margin:6px 0;font-weight:700">Matchs gardés</summary>${s.keep.map(j => line(m.picks[j])).join('')}</details>
      <div class="small muted">Retirés : ${s.removed.map(j => esc(nameOf(m.picks[j]))).join(', ')}</div>
      <button class="btn sm secondary block mt" data-cruse="${i}">Utiliser ce sous-coupon</button></div>`).join('')
      : '<div class="empty">Aucun sous-coupon possible avec ce réglage : essaie « Garder 60 % des matchs » ou baisse la cote recherchée.</div>'}`}
    <p class="small muted">Chances « prudentes » : celles de l'IA, sans dépasser de plus de 3 points ce que disent les vraies cotes des bookmakers (matchs supposés indépendants). Aucune n'est garantie.</p>`;
  out.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
  bindPaywall(out);
  document.getElementById('cr-reroll')?.addEventListener('click', () => { cr.seed = 1 + Math.floor(Math.random() * 2e9); showCreator(); toast('Nouveau tirage 🎲'); });
  out.querySelectorAll('[data-cruse]').forEach(b => b.onclick = () => {
    const list = b.dataset.cruse === 'main' ? m.picks : state.crSubs[+b.dataset.cruse];
    store.saveCoupon(list.map(toSelection)); updateBadge(); toast('Coupon prêt'); location.hash = '#/coupon';
  });
}

// ---------- PREMIUM ----------
const PREMIUM_TABS = new Set(['tipster', 'c10', 'btts', 'coupons', 'synthese', 'montante', 'mycombi', 'safe', 'value']);
const TOP_TAB_NAMES = { tipster: 'Le Tipster IA', c10: 'Le coupon C10', btts: 'Les paris BTTS', coupons: 'Les coupons IA', synthese: 'La Synthèse', montante: 'La Montante', mycombi: 'Les MyCombi', safe: 'Les paris les plus sûrs', value: 'Les value bets' };
const minPrice = () => Math.min(...PREM.PLANS.map(p => p.price));
const paywallCard = (what) => `<div class="card paywall"><div class="pw-ic">💎</div><b>${esc(what)} : réservé au Premium</b>
  <div class="small muted">Tous les pronostics, BetBot sans limite, coupons jusqu'à 30 matchs avec les 10 sous-coupons, buteurs, matchs pièges… dès ${money(minPrice())}.</div>
  <a class="btn block mt" href="#/premium">Voir le Premium</a></div>`;
function bindPaywall(root) { root.querySelectorAll('[data-pay]').forEach(el => { el.onclick = (e) => { e.preventDefault(); e.stopPropagation(); openPaywall(); }; }); }
function openPaywall(why) { if (why) toast(`🔒 ${why} : Premium`); location.hash = '#/premium'; }

/** Floute ce qui est reserve (gratuit : 3 pronostics par jour a debloquer, le reste vers l'offre). */
function applyLocks(root) {
  const prem = PREM.isPremium();
  root.querySelectorAll('[data-lock]').forEach(el => {
    const on = !prem && !PREM.isRevealed(el.dataset.lock);
    el.classList.toggle('locked', on);
    if (on && !el.dataset.lockBound) {
      el.dataset.lockBound = '1';
      el.addEventListener('click', (e) => {
        if (!el.classList.contains('locked')) return;
        e.preventDefault(); e.stopPropagation();
        const k = el.dataset.lock, left = PREM.pronosLeft();
        if (!left) { toast('Tes 3 pronostics gratuits du jour sont utilisés'); openPaywall(); return; }
        if (!confirm(`Voir ce pronostic ? Il te reste ${left} pronostic${left > 1 ? 's' : ''} gratuit${left > 1 ? 's' : ''} aujourd'hui.`)) return;
        PREM.reveal(k); applyLocks(document.body);
        toast(`Pronostic débloqué 🔓 (${PREM.pronosLeft()} restant${PREM.pronosLeft() > 1 ? 's' : ''})`);
      }, true);
    }
  });
  root.querySelectorAll('[data-pay]').forEach(el => {
    el.classList.toggle('locked', !prem);
    if (!prem && !el.dataset.payBound) { el.dataset.payBound = '1'; el.addEventListener('click', (e) => { if (PREM.isPremium()) return; e.preventDefault(); e.stopPropagation(); openPaywall(); }, true); }
  });
}
let lockTimer = 0;
new MutationObserver(() => { clearTimeout(lockTimer); lockTimer = setTimeout(() => applyLocks(document.body), 30); }).observe(document.getElementById('view'), { childList: true, subtree: true });

let premCfg = null;
async function premiumConfig() {
  if (premCfg) return premCfg;
  const native = !!globalThis.Capacitor?.isNativePlatform?.();
  for (const u of native ? ['https://arnoduble.github.io/BetScoutAI/premium.json'] : ['premium.json', 'https://arnoduble.github.io/BetScoutAI/premium.json']) {
    try { const r = await fetch(u + '?t=' + Math.floor(Date.now() / 3600000), { cache: 'no-store' }); if (r.ok) { premCfg = await r.json(); return premCfg; } } catch { /* suivant */ }
  }
  return (premCfg = {});
}
const waLink = (num, text) => `https://wa.me/${String(num).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

async function viewPremium() {
  const st = PREM.status(), dev = PREM.deviceId();
  const cfg = await premiumConfig();
  const plan = PREM.PLANS.find(p => p.id === state.premPlan) || PREM.PLANS.find(p => p.best);
  const pay = PREM.PAY_METHODS.find(m => m.id === state.premPay) || PREM.PAY_METHODS[0];
  const until = (t) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
  const msg = `Bonjour, je veux BetBot Premium ${plan.label} (${money(plan.price)}). J'ai payé par ${pay.name}. Mon identifiant d'appareil : ${dev}`;
  const num = cfg[pay.id];
  $view.innerHTML = `<div class="prem-hero"><img src="img/duble-avatar.jpg" alt=""><div><h2>💎 BetBot Premium</h2>
      <div class="small">${st.kind === 'paid' ? `✅ Premium actif jusqu'au <b>${until(st.until)}</b>` : st.kind === 'trial' ? `🎁 Essai gratuit : tout est débloqué jusqu'au <b>${until(st.until)}</b>` : 'Version gratuite'}</div></div></div>
    <div class="card"><b>Ce que débloque le Premium</b>
      <ul class="prem-list"><li>🎯 <b>Tous les pronostics</b> (gratuit : ${PREM.FREE.pronos} par jour)</li><li>🤖 <b>BetBot sans limite</b> (gratuit : ${PREM.FREE.duble} questions par jour)</li>
      <li>🛠️ <b>Coupons jusqu'à 30 matchs</b> avec les 10 sous-coupons de secours (gratuit : ${PREM.FREE.creatorMax} matchs)</li><li>⚽ <b>Tous les buteurs et passeurs</b></li>
      <li>⚠️ <b>Le détail des matchs pièges</b></li><li>📊 Tipster, Coupons IA, MyCombi, Plus sûrs, Value, Montante, Synthèse, C10, BTTS</li></ul>
      <div class="small muted">Toujours gratuits : matchs, cotes, scores en direct et suivi de tes paris.</div></div>
    <h3>1. Choisis ta formule</h3>
    <div class="plans">${PREM.PLANS.map(p => `<button class="plan ${p.id === plan.id ? 'on' : ''}" data-plan="${p.id}">${p.best ? '<span class="best">Meilleur prix</span>' : ''}<b>${p.label}</b><span class="price">${money(p.price)}</span>${p.days >= 7 ? `<span class="small muted">${money(Math.round(p.price / p.days))} / jour</span>` : '<span class="small muted">pour essayer</span>'}</button>`).join('')}</div>
    <h3>2. Paie par Wave</h3>
    <div class="card wave-pay"><img src="img/wave.png" alt="Wave" class="wave-logo">
      <div class="grow">${num ? `Envoie <b>${money(plan.price)}</b> par <b>Wave</b> au<div class="wave-num">${esc(num)}</div>${cfg.nom ? `<div class="small muted">au nom de ${esc(cfg.nom)}</div>` : ''}
        <button class="btn sm secondary" id="copy-num" style="margin-top:6px">Copier le numéro</button>`
        : `<span class="muted">Le numéro Wave du vendeur sera bientôt affiché ici.</span>`}</div></div>
    <h3>3. Envoie ta preuve de paiement</h3>
    <div class="card">Ton identifiant d'appareil : <b class="devid">${dev}</b> <button class="btn sm secondary" id="copy-dev">Copier</button>
      <div class="small muted" style="margin-top:6px">Envoie la capture du paiement avec cet identifiant. Tu reçois un code Premium valable sur ce téléphone.</div>
      ${cfg.whatsapp ? `<a class="btn block mt" style="background:#25d366" href="${waLink(cfg.whatsapp, msg)}" target="_blank" rel="noopener">💬 Envoyer sur WhatsApp</a>` : ''}</div>
    <h3>4. Active ton code</h3>
    <div class="card"><div class="row" style="gap:8px"><input id="prem-code" class="grow" placeholder="PB-30-XXX-XXXXXX" autocapitalize="characters" style="font-size:17px;padding:12px;border-radius:12px;border:1px solid var(--line);min-width:0"><button class="btn" id="prem-go">Activer</button></div></div>
    <div class="card"><b>🎁 Parrainage</b><div class="small">Invite un ami : quand il passe en Premium, vous recevez <b>3 jours offerts chacun</b>. Donne simplement ton identifiant <b>${dev}</b> à ton ami pour qu'il le cite dans son message.</div></div>
    <p class="small muted center">18+ · Les pronostics sont des probabilités, jamais des certitudes. Ne mise que ce que tu peux te permettre de perdre.</p>`;
  $view.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => { state.premPlan = b.dataset.plan; viewPremium(); });
  $view.querySelectorAll('[data-pay-m]').forEach(b => b.onclick = () => { state.premPay = b.dataset.payM; viewPremium(); });
  document.getElementById('copy-dev').onclick = () => copyText(dev, 'Identifiant copié');
  const cn = document.getElementById('copy-num'); if (cn) cn.onclick = () => copyText(String(num).replace(/\s/g, ''), 'Numéro Wave copié');
  document.getElementById('prem-go').onclick = async (e) => {
    const code = document.getElementById('prem-code').value;
    if (!PREM.parseCode(code)) { toast('Code incomplet : il ressemble à PB-30-XXX-XXXXXX'); return; }
    e.target.disabled = true; e.target.textContent = '…';
    let r; try { await loadRelay(); r = await PREM.activate(relayUrl, code); } catch { r = { ok: false, error: 'offline' }; }
    e.target.disabled = false; e.target.textContent = 'Activer';
    if (r.ok) { toast('💎 Premium activé ! Merci 🙏'); state.top = null; viewPremium(); return; }
    toast({ invalid: 'Code invalide pour ce téléphone', expired: 'Ce code a expiré', rate: 'Trop d\'essais, réessaie dans une heure', offline: 'Pas de connexion : réessaie', format: 'Code incomplet' }[r.error] || 'Activation impossible pour le moment');
  };
}

// ---------- 1N2 DE TOUS LES CHAMPIONNATS ----------
function render1N2(entries, cands) {
  const box = document.getElementById('p1n2'); if (!box) return;
  const f1 = state.f1n2 || 'all';
  const list = entries.filter(e => e.pred.final?.d != null).sort((a, b) => a.fixture.date - b.fixture.date);
  const rows = [];
  const byLeague = new Map();
  for (const e of list) {
    const { h, d, a } = e.pred.final, mx = Math.max(h, d, a);
    if (f1 === 'sure' && mx < 0.6) continue;
    if (f1 === 'draw' && d < 0.28) continue;
    const hk = e.pred.sport === 'hockey' ? 'HK_' : '';
    let tip = mx === h ? '1' : mx === a ? '2' : 'X', tp = mx;
    if (mx < 0.5) { const dc = [['1X', h + d], ['X2', a + d], ['12', h + a]].sort((x, y) => y[1] - x[1])[0]; tip = dc[0]; tp = dc[1]; }
    const c = cands.find(x => x.key === e.key && x.market.id === hk + tip);
    if (!byLeague.has(e.league)) byLeague.set(e.league, []);
    byLeague.get(e.league).push({ e, h, d, a, tip, tp, c, idx: rows.push(c) - 1 });
  }
  state.rows1n2 = rows;
  const o = (e, k) => e.fixture.odds?.[k] > 1 ? fmtOdds(e.fixture.odds[k]) : '';
  const cell = (lbl, p, odd, on) => `<div class="p3 ${on ? 'on' : ''}"><small>${lbl}</small><b>${pct(p)}</b>${odd ? `<i>${odd}</i>` : ''}</div>`;
  box.innerHTML = `<div class="chips">${[['all', 'Tous les matchs'], ['sure', 'Favori à 60 %+'], ['draw', '🟰 Nul probable']].map(([k, l]) => `<button class="chip ${f1 === k ? 'on' : ''}" data-f1="${k}">${l}</button>`).join('')}</div>
    <p class="small muted">🟰 = fort risque de nul (IA ≥ 28 % ; testé : nul réel ~29 % contre 25,5 % en moyenne). Probabilités 1 (domicile), N (nul), 2 (extérieur) de l'IA, cote du bookmaker en dessous. Pronostic IA : le résultat le plus probable, ou la double chance quand aucun ne dépasse 50 %.</p>
    ${byLeague.size ? [...byLeague].map(([code, items]) => { const lg = leagueByCode(code); return `<h3>${lg.flag} ${esc(lg.name)}</h3><div class="card">${items.map(x => `<div class="r1n2">
      <div class="grow" style="min-width:0" data-open="${esc(code + '§' + x.e.key)}"><div class="small muted">${esc(dayLabel(x.e.fixture.date))} ${tFmt.format(new Date(x.e.fixture.date))}</div><div class="ellipsis"><b>${esc(short(x.e.fixture.home))}</b> - <b>${esc(short(x.e.fixture.away))}</b></div>
      <div class="small" data-lock="${esc(x.e.key)}">Prono IA : <b style="color:var(--brand)">${x.tip}</b> (${pct(x.tp)})</div>${x.d >= 0.28 ? `<span class="draw-flag">🟰 Nul probable ${pct(x.d)}</span>` : ''}</div>
      <div class="row" style="gap:4px;flex:none" data-lock="${esc(x.e.key)}">${cell('1', x.h, o(x.e, 'h'), x.tip.includes('1'))}${cell('N', x.d, o(x.e, 'd'), x.tip.includes('X'))}${cell('2', x.a, o(x.e, 'a'), x.tip.includes('2'))}</div>
      ${x.c ? `<button class="add" data-a1n2="${x.idx}">+</button>` : ''}</div>`).join('')}</div>`; }).join('')
      : '<div class="empty">Aucun match sur cette période. Élargis la période en haut (7 jours).</div>'}`;
  box.querySelectorAll('[data-f1]').forEach(b => b.onclick = () => { state.f1n2 = b.dataset.f1; render1N2(entries, cands); });
  box.querySelectorAll('[data-a1n2]').forEach(b => b.onclick = () => { store.addToCoupon(toSelection(state.rows1n2[+b.dataset.a1n2])); updateBadge(); b.textContent = '✓'; b.classList.add('on'); toast('Ajouté au coupon ✓'); });
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

// ---------- BUTEURS (modele teste sur 142 472 titularisations, 5 grands championnats 2022-23 a 2025-26) ----------
// chance de marquer = 1 - exp(-(base du poste + 1,1 x buts attendus de l'equipe x part du joueur x minutes/90))
// part = (buts du joueur + 10 x part moyenne du poste) / (buts de l'equipe + 10). Saison 2025-26 jamais vue :
// le joueur le plus probable de chaque match annonce 31,1 %, a marque 30,9 % ; calibration juste de 2 % a 57 %.
const SC_BASE = { F: 0.06, M: 0.04, D: 0.015, G: 0 }, SC_PRIOR = { F: 0.2, M: 0.07, D: 0.025, G: 0 };
// passeur decisif (test 2025-26 : log-loss 0,2301 contre 0,2348, « 10-15 % » -> 12,0 % reel)
const AS_BASE = { F: 0.04, M: 0.04, D: 0.01, G: 0 }, AS_PRIOR = { F: 0.12, M: 0.1, D: 0.04, G: 0 };
// joueur decisif = but OU passe decisive (test 2025-26 : log-loss 0,3745 contre 0,3838, « 40-50 % » -> 46,8 % reel)
const DC_BASE = { F: 0.12, M: 0.06, D: 0.025, G: 0 };
const SC_CAL = 0.78, AS_CAL = 0.85;
const PMODES = { g: { id: 'SC', label: 'Buteurs', verb: 'marque', key: 'p' }, a: { id: 'AS', label: 'Passeurs', verb: 'fait une passe décisive', key: 'pa' }, d: { id: 'DC', label: 'Joueurs décisifs', verb: 'est décisif (but ou passe)', key: 'pd' } };
const lastName = (n) => String(n).split(/[ .]+/).filter(Boolean).pop()?.toLowerCase() || '';
function scorers(L, f, pred) {
  if (!L?.players || !pred?.lh) return null;
  const names = Object.keys(L.players);
  const inj = injuriesFor(L, f);
  const lu = state.lineups?.[matchKey(L.code, f)];
  const side = (team, lam, injList, luSide) => {
    const key = names.find(n => sameClub(n, team));
    if (!key) return [];
    const list = L.players[key];
    const G = list.reduce((a, p) => a + p.g, 0), A = list.reduce((a, p) => a + (p.a || 0), 0), games = Math.max(1, ...list.map(p => p.ap));
    const out = new Set((injList || []).filter(x => x.t === 'A').map(x => lastName(x.n)));
    const xi = luSide?.starters ? new Set(luSide.starters.map(lastName)) : null;
    return list.filter(p => p.pos !== 'G' && !out.has(lastName(p.n)) && (xi ? xi.has(lastName(p.n)) || xi.has(lastName(p.l)) : p.st / games >= 0.5))
      .map(p => {
        const share = (p.g + 10 * (SC_PRIOR[p.pos] ?? 0.07)) / (G + 10);
        const mins = p.st ? Math.max(45, Math.min(90, (p.min - 20 * Math.max(0, p.ap - p.st)) / p.st)) : 60;
        const m = mins / 90, sa = ((p.a || 0) + 20 * (AS_PRIOR[p.pos] ?? 0.08)) / (A + 20);
        // calibrage (test 2025-26, 1 626 matchs, 22 867 joueurs) : l'ancienne formule annoncait 12,4 % pour 9,5 % reels (buteurs)
        // et 8,4 % pour 6,9 % (passeurs) -> intensites multipliees par SC_CAL / AS_CAL
        const prob = 1 - Math.exp(-SC_CAL * ((SC_BASE[p.pos] ?? 0.04) + 1.1 * lam * share * m));
        const pa = 1 - Math.exp(-AS_CAL * ((AS_BASE[p.pos] ?? 0.04) + 0.6 * lam * sa * m));
        const pd = 1 - Math.exp(-SC_CAL * ((DC_BASE[p.pos] ?? 0.06) + 0.8 * lam * share * m + 0.8 * lam * sa * m));
        return { name: p.n, team, pos: p.pos, goals: p.g, assists: p.a || 0, p: prob, pa, pd, sure: !!xi };
      }).sort((a, b) => b.p - a.p);
  };
  const home = side(f.home, pred.lh, inj?.home, lu?.home), away = side(f.away, pred.la, inj?.away, lu?.away);
  return home.length || away.length ? { home, away, confirmed: !!lu?.published } : null;
}
const scorerOdds = (p) => Math.max(1.05, (1 / p) * 0.85); // marge des bookmakers plus forte sur les buteurs
function scorerSel(code, f, s, mode = 'g') {
  const M = PMODES[mode], p = s[M.key];
  return { matchKey: matchKey(code, f) + '|' + M.id + '|' + s.name, league: code, home: f.home, away: f.away, date: f.date, marketId: M.id + ':' + s.name, label: `${s.name} ${M.verb}`, p, odds: scorerOdds(p), estimated: true };
}
const modeChips = (cur, attr) => `<div class="chips" style="margin:4px 0 8px">${Object.entries(PMODES).map(([k, M]) => `<button class="chip ${cur === k ? 'on' : ''}" ${attr}="${k}">${M.label}</button>`).join('')}</div>`;
function renderScorers(L, f, pred) {
  const sc = scorers(L, f, pred);
  if (!sc) return '';
  state.scSel = [];
  const mode = state.pMode || 'g', M = PMODES[mode];
  const stat = (s) => mode === 'g' ? `${s.goals} but${s.goals > 1 ? 's' : ''}` : mode === 'a' ? `${s.assists} passe${s.assists > 1 ? 's' : ''}` : `${s.goals} b. ${s.assists} p.`;
  let rank = 0;
  const col = (list, team) => (rank = 0, `<div class="card"><b class="small">${esc(short(team))}</b>${[...list].sort((a, b) => b[M.key] - a[M.key]).slice(0, 5).map(s => { const i = state.scSel.push(scorerSel(L.code, f, s, mode)) - 1;
    return `<div class="row small" ${rank++ ? 'data-pay="buteurs"' : ''} style="padding:4px 0;gap:6px"><span class="grow ellipsis">${esc(s.name)} <span class="muted">${stat(s)}</span></span><b>${pct(s[M.key])}</b><button class="add" data-sc="${i}" style="width:28px;height:28px">+</button></div>`; }).join('') || '<p class="small muted">Pas de données joueurs</p>'}</div>`);
  return `<h3 id="sc-h">⚽ ${M.label} probables</h3>${modeChips(mode, 'data-pm')}<div class="grid2">${col(sc.home, f.home)}${col(sc.away, f.away)}</div>
    <p class="small muted">${mode === 'g' ? 'Chance de marquer au moins un but (hors contre son camp)' : mode === 'a' ? 'Chance de faire au moins une passe décisive' : 'Chance d\'être décisif : marquer OU faire une passe décisive'}, ${sc.confirmed ? 'selon la composition officielle' : 'titulaires probables (composition pas encore publiée), blessés exclus'}. Modèles testés sur 142 472 titularisations (2025-26 jamais vue) et bien calibrés. Cote affichée estimée : vérifie la vraie cote ; ces paris se vérifient à la main dans le Suivi.</p>`;
}

/** Buteurs les plus probables sur une liste de matchs (football) */
function topScorers(entries, n = 20, mode = 'g') {
  const k = PMODES[mode].key;
  const all = [];
  for (const e of entries) {
    if ((e.pred.sport || 'foot') !== 'foot') continue;
    const L = state.leagues[e.league];
    const sc = scorers(L, e.fixture, e.pred);
    if (!sc) continue;
    for (const side of [sc.home, sc.away]) for (const s of [...side].sort((a, b) => b[k] - a[k]).slice(0, 3)) all.push({ ...s, league: e.league, f: e.fixture });
  }
  return all.sort((a, b) => b[k] - a[k]).slice(0, n);
}

// ---------- SCORES EN DIRECT (ESPN) ----------
// Tout element <div data-live="code|domicile|exterieur|date"> est rempli avec le score en direct, et mis a jour chaque minute.
const liveSlot = (code, f, big = false) => code && !leagueByCode(code)?.sport && Date.now() > f.date - 15 * 60000 && Date.now() < f.date + 4 * 3600000
  ? `<div class="live-slot${big ? ' big' : ''}" data-live="${esc([code, f.home, f.away, f.date].join('|'))}"></div>` : '';
async function updateLive() {
  const slots = [...document.querySelectorAll('[data-live]')];
  if (!slots.length) return;
  const byCode = {};
  slots.forEach(el => { const [code] = el.dataset.live.split('|'); (byCode[code] ||= []).push(el); });
  for (const [code, els] of Object.entries(byCode)) {
    let list = [];
    try { list = (await apiLive()).filter(x => x.code === code); } catch { /* */ }
    try { list = [...list, ...(await espnLive(code))]; } catch { /* */ }
    for (const el of els) {
      const [, home, away, date] = el.dataset.live.split('|');
      const ev = list.find(x => Math.abs(x.date - +date) < 3 * 3600000 && sameClub(x.home, home) && sameClub(x.away, away));
      if (!ev || ev.state === 'pre') { el.innerHTML = ''; continue; }
      const live = ev.state === 'in';
      if (el.dataset.keep) {
        if (ev.goals.length) keepGoals(home, away, +date, ev.goals);
        // dans le Suivi : score et buteurs directement dans la case du match
        const box = el.nextElementSibling;
        const sc = box?.querySelector('.sc');
        if (sc) { sc.textContent = `${ev.hg} - ${ev.ag}`; sc.classList.toggle('live', live); }
        if (box && ev.goals.length) {
          box.querySelector('.mgoals')?.remove();
          box.insertAdjacentHTML('beforeend', `<div class="mgoals"><div class="r">${scorerCol(ev.goals, 'h')}</div><div>${scorerCol(ev.goals, 'a')}</div></div>`);
        }
        el.innerHTML = live ? `<div class="live-tag-s">🔴 EN DIRECT · ${esc(ev.clock || ev.detail)}</div>` : '';
        continue;
      }
      const goals = ev.goals.map(g => `<span class="${g.side}">${esc(g.min)} ${esc(g.name.split(' ').pop())}${g.pen ? ' (pen.)' : g.og ? ' (csc)' : ''}</span>`).join('');
      el.innerHTML = el.classList.contains('big')
        ? `<div class="live-box ${live ? 'on' : ''}"><div class="live-tag">${live ? '🔴 EN DIRECT' : '✅ TERMINÉ'}</div><div class="live-score">${ev.hg} – ${ev.ag}</div><div class="live-clock">${live ? esc(ev.clock || ev.detail) : esc(ev.detail)}</div>
          <div class="live-goals"><div>${ev.goals.filter(g => g.side === 'h').map(g => `${esc(g.min)} ⚽ ${esc(g.name)}${g.pen ? ' (pen.)' : g.og ? ' (csc)' : ''}`).join('<br>') || '&nbsp;'}</div><div>${ev.goals.filter(g => g.side === 'a').map(g => `⚽ ${esc(g.name)}${g.pen ? ' (pen.)' : g.og ? ' (csc)' : ''} ${esc(g.min)}`).join('<br>') || '&nbsp;'}</div></div>
          ${ev.reds.length ? `<div class="small" style="color:var(--red)">🟥 ${ev.reds.map(r => `${esc(r.min)} ${esc(r.name)}`).join(', ')}</div>` : ''}</div>`
        : `<div class="live-mini ${live ? 'on' : ''}">${live ? '🔴' : '✅'} <b>${ev.hg} – ${ev.ag}</b> ${live ? esc(ev.clock || ev.detail) : 'terminé'}${goals ? `<div class="live-scorers">${goals}</div>` : ''}</div>`;
    }
  }
}
// scores en direct d'API-Football, via le relais (la cle reste chez Cloudflare) ; ESPN sert de secours
let apiLiveMemo = null;
async function apiLive() {
  if (apiLiveMemo && Date.now() - apiLiveMemo.t < 45000) return apiLiveMemo.list;
  apiLiveMemo = { t: Date.now(), list: apiLiveMemo?.list || [] };
  if (!(await loadRelay())) return [];
  try {
    const r = await fetch(relayUrl + '/live', { cache: 'no-store' });
    const j = await r.json();
    apiLiveMemo.list = (j.matches || []).filter(x => x.home && x.away);
  } catch { /* hors ligne : ESPN prend le relais */ }
  return apiLiveMemo.list;
}
function keepGoals(home, away, date, goals) {
  const all = store.bets; let changed = false;
  const g = goals.map(({ min, name, side, pen, og }) => ({ min, name, side, pen, og }));
  for (const b of all) for (const x of b.selections) {
    if (x.home === home && x.away === away && x.date === date && JSON.stringify(x.goals) !== JSON.stringify(g)) { x.goals = g; changed = true; }
  }
  if (changed) store.saveBets(all);
}
setInterval(() => { if (!document.hidden) updateLive().catch(() => {}); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateLive().catch(() => {}); });

// ---------- MATCHS PIEGES ----------
// Premiere cote vue par l'appli (en plus du releve du site toutes les 3 h)
function recordOpenOdds(code, fixtures) {
  let m; try { m = JSON.parse(localStorage.getItem('bs_oddsopen') || '{}'); } catch { m = {}; }
  const now = Date.now(); let changed = false;
  for (const [k, v] of Object.entries(m)) if (!(v.d0 > now - 2 * DAY)) { delete m[k]; changed = true; }
  for (const f of fixtures || []) {
    if (!(f.odds?.h > 1 && f.odds?.a > 1)) continue;
    const k = matchKey(code, f);
    if (!m[k]) { m[k] = { h: f.odds.h, d: f.odds.d, a: f.odds.a, t: now, d0: f.date }; changed = true; }
  }
  if (changed) try { localStorage.setItem('bs_oddsopen', JSON.stringify(m)); } catch { /* stockage plein */ }
}
function openOdds(L, f) {
  const k = matchKey(L.code, f);
  let loc; try { loc = JSON.parse(localStorage.getItem('bs_oddsopen') || '{}')[k]; } catch { /* */ }
  const site = L.oddsOpen?.[k];
  return site && loc ? (site.t <= loc.t ? site : loc) : site || loc || null;
}
/**
 * Signaux d'alerte, testes sur 2 006 favoris (cote <= 1,80, 16 championnats) :
 *  - cote du favori en hausse d'au moins 5 % : il gagne 57,8 % contre 66,7 % sinon ;
 *    au moins 8 % : 50,7 %. Le marche sait souvent quelque chose (blessure, rotation, info...).
 *  (« IA plus optimiste que les bookmakers » : trop peu de cas dans le test, 70, et bien plus frequent
 *  dans l'appli que dans le test : non retenu.)
 */
function trapInfo(L, f, p) {
  if (!L || (p.sport && p.sport !== 'foot') || !p.final) return null;
  const o = f.odds || {}; if (!(o.h > 1 && o.a > 1)) return null;
  const favH = o.h <= o.a, oFav = favH ? o.h : o.a;
  if (oFav > 2.2) return null; // pas de vrai favori
  const fav = favH ? f.home : f.away, reasons = [];
  let level = 0;
  const op = openOdds(L, f), oOpen = op ? (favH ? op.h : op.a) : null;
  const drift = oOpen ? oFav / oOpen - 1 : 0;
  if (drift >= 0.15) { level = 2; reasons.push(`Mouvement de cote anormal : ${fav} est passé de ${fmtOdds(oOpen)} à ${fmtOdds(oFav)} (+${Math.round(drift * 100)} %). Évite ce match.`); }
  else if (drift >= 0.08) { level = 2; reasons.push(`La cote de ${fav} monte fort : ${fmtOdds(oOpen)} → ${fmtOdds(oFav)} (+${Math.round(drift * 100)} %). Dans le test, ces favoris ne gagnaient que 51 % du temps.`); }
  else if (drift >= 0.05) { level = 1; reasons.push(`La cote de ${fav} monte : ${fmtOdds(oOpen)} → ${fmtOdds(oFav)} (+${Math.round(drift * 100)} %). Le marché doute (blessure, rotation, info…).`); }
  return level ? { level, fav, favH, drift, oOpen, reasons } : null;
}

// ---------- REGLE BTTS ----------
// Teste sur 4 301 matchs : quand l'IA donne au moins 60 % au BTTS Oui et moins de 50 % au favori,
// le BTTS Oui passe 61,6 % du temps contre 48,7 % pour la victoire du favori.
function bttsRule(p) {
  if (!p.matrix || p.sport === 'hockey') return null;
  let pB = 0;
  p.matrix.forEach((r, i) => r.forEach((q, j) => { if (i > 0 && j > 0) pB += q; }));
  const favH = p.final.h >= p.final.a, pFav = favH ? p.final.h : p.final.a;
  return { pB, pFav, fav: favH ? p.home : p.away, ok: pB >= 0.6 && pFav < 0.5 };
}

// ---------- COUPON C10 ----------
// resultats du test sur le passe (28 semaines, 10 championnats de football)
const C10_BACKTEST = {
  securite: { sel: '86 %', won: '7 semaines sur 28', odds: '2,8' },
  equilibre: { sel: '82 %', won: '4 semaines sur 28', odds: '4,3' },
  cote: { sel: '78 %', won: '2 semaines sur 28', odds: '6,6' },
};
const C10_LABEL = { res: 'Résultat ~1,40', o15: '+1,5 buts', u45: '-4,5 buts' };
function renderC10(cands) {
  const box = document.getElementById('c10');
  if (!box) return;
  if (!['foot', 'mixte'].includes(topSport())) {
    box.innerHTML = '<div class="empty">Le coupon C10 est un coupon <b>football</b>. Choisis ⚽ Football ou 🔀 Mixte en haut de l\'écran.</div>';
    return;
  }
  const mix = C10_MIXES.find(m => m.id === state.c10Mix) || C10_MIXES[1];
  const cp = buildC10(cands, mix, 10);
  const bt = C10_BACKTEST[mix.id];
  const chips = `<div class="chips">${C10_MIXES.map(m => `<button class="chip ${m.id === mix.id ? 'on' : ''}" data-c10="${m.id}">${m.name} (${m.res}/${m.o15}/${m.u45})</button>`).join('')}</div>`;
  if (!cp) { box.innerHTML = chips + '<div class="empty">Pas assez de matchs de football sur cette période. Choisis « 7 jours » ou attends la prochaine journée.</div>'; bindC10(box, null); return; }
  const legs = cp.picks.map(c => ({ p: c.market.p, odds: c.odds }));
  const s8 = cp.picks.length >= 8 ? systemStats(legs, cp.picks.length - 8) : null;
  const s9 = cp.picks.length >= 9 ? systemStats(legs, cp.picks.length - 9) : null;
  state.c10 = cp;
  const n = cp.picks.length;
  box.innerHTML = chips + `<div class="card coupon-card" style="border-left-color:var(--navy)">
    <div class="row between"><div><b>🔟 Coupon C10 · ${esc(mix.name)}</b><div class="small muted">${mix.res} résultat / double chance (cote ~1,40) · ${mix.o15} « +1,5 buts » · ${mix.u45} « -4,5 buts »</div></div>
      <div style="text-align:right"><span class="odd">${cp.picks.some(c => c.estimated) ? '~' : ''}${fmtOdds(cp.odds)}</span><div class="small muted">proba ${pct(cp.p, 1)}</div></div></div>
    ${n < 10 ? `<div class="warn mt">Seulement ${n} matchs disponibles sur cette période (choisis « 7 jours » pour en avoir 10).</div>` : ''}
    ${cp.picks.map(c => `<div class="sel" data-open="${esc(c.league + '§' + c.key)}"><div class="grow" style="min-width:0">
      <div class="small muted ellipsis">${leagueByCode(c.league)?.flag ?? ''} ${esc(short(c.fixture.home))} - ${esc(short(c.fixture.away))} · ${esc(dayLabel(c.fixture.date))} ${tFmt.format(new Date(c.fixture.date))}</div>
      <div class="row" style="gap:6px"><span class="pill ${c.c10 === 'res' ? 'blue' : c.c10 === 'o15' ? 'amber' : 'green'}">${C10_LABEL[c.c10]}</span><b class="ellipsis">${esc(c.market.label)}</b></div></div>
      <div style="text-align:right;flex:none"><span class="odd">${c.estimated ? '~' : ''}${fmtOdds(c.odds)}</span><div class="small muted">${pct(c.market.p)}</div></div></div>`).join('')}
    <div class="grid3 mt"><div class="stat"><b>${pct(cp.p, 1)}</b><span>Combiné ${n}/${n}</span></div>
      <div class="stat"><b>${s9 ? pct(s9.pAny, 0) : '-'}</b><span>Système 9/${n} *</span></div>
      <div class="stat"><b>${s8 ? pct(s8.pAny, 0) : '-'}</b><span>Système 8/${n} *</span></div></div>
    <p class="small muted">* chance de récupérer quelque chose. Avec seulement 8 bons, le système 8/${n} ne rend qu'une petite partie de la mise.</p>
    <div class="grid2 mt"><button class="btn secondary" id="c10-coupon">Mettre dans le coupon</button><button class="btn" id="c10-sys">Système 8/${n} au suivi</button></div></div>
    <div class="card"><b class="small">Test sur le passé (28 semaines, 10 championnats)</b>
      <p class="small muted" style="margin:6px 0 0">Répartition ${esc(mix.name)} : ${bt.sel} des sélections réussies, cote moyenne ${bt.odds}, combiné de 10 gagné <b>${bt.won}</b>. Aucune répartition n'a été rentable sur la durée : la marge du bookmaker se multiplie sur 10 matchs. « Sécurité » est la plus régulière.</p></div>
    <p class="small muted">~ = cote estimée : vérifie les vraies cotes chez ton bookmaker, surtout pour « +1,5 » et « -4,5 ».</p>`;
  bindC10(box, cp);
}
function bindC10(box, cp) {
  box.querySelectorAll('[data-c10]').forEach(b => b.onclick = () => { state.c10Mix = b.dataset.c10; viewTop(); });
  if (!cp) return;
  document.getElementById('c10-coupon').onclick = () => { store.saveCoupon(cp.picks.map(toSelection)); state.slipMode = 'combi'; updateBadge(); location.hash = '#/coupon'; };
  document.getElementById('c10-sys').onclick = () => { store.saveCoupon(cp.picks.map(toSelection)); state.slipMode = 'system'; state.slipErrors = cp.picks.length - 8; updateBadge(); location.hash = '#/coupon'; };
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

// ---------- TIPSTER IA ----------
const todayKey = () => new Date().toISOString().slice(0, 10);
const SPORT_ICON = { foot: '⚽', hockey: '🏒', basket: '🏀', tennis: '🎾' };

function renderTipster(cands) {
  const box = document.getElementById('tip');
  if (!box) return;
  const now = Date.now();
  const tips = tipsterPicks(cands, 10);
  // journal : les tips du jour sont enregistres une fois, puis regles automatiquement
  const T = store.tipster;
  const day = todayKey();
  if (tips.length && !T.log.some(x => x.day === day)) {
    tips.filter(t => t.fixture.date < now + 36 * 3600000).slice(0, 6)
      .forEach(t => T.log.push({ day, stars: t.stars, ...toSelection(t), status: null }));
    T.log = T.log.slice(-400);
    store.saveTipster(T);
  }
  const done = T.log.filter(x => x.status && x.status !== 'void');
  const won = done.filter(x => x.status === 'won').length;
  const top3 = done.filter(x => x.stars >= 3), won3 = top3.filter(x => x.status === 'won').length;
  // combine du tipster : les 2 meilleurs tips (3 si la cote reste sous 1,5)
  let combo = tips.slice(0, 2);
  if (combo.length === 2 && combo[0].odds * combo[1].odds < 1.5 && tips[2]) combo = tips.slice(0, 3);
  state.tipCombo = combo;
  const cOdds = combo.reduce((a, c) => a * c.odds, 1), cP = combo.reduce((a, c) => a * c.market.p, 1);
  const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
  box.innerHTML = `<div class="card tipster-head"><div class="row" style="gap:10px"><span class="robot-big">${ROBOT}</span><div class="grow"><b>Tipster IA</b>
      <div class="small muted">Ne garde que les pronostics où l'IA, le niveau des équipes et les cotes du marché sont d'accord.</div></div></div>
    <div class="grid3 mt"><div class="stat"><b>${done.length ? pct(won / done.length) : '-'}</b><span>Réussite suivie</span></div>
      <div class="stat"><b>${top3.length ? pct(won3 / top3.length) : '-'}</b><span>Tips 3★ et +</span></div>
      <div class="stat"><b>${done.length}</b><span>Tips réglés</span></div></div>
    <p class="small muted">Sur le passé (583 tips football testés) : 82 % de réussite, 86 % pour les 3★, contre 80 % pour les simples « plus sûrs ». Le suivi ci-dessus compte les vrais tips publiés ici.</p></div>
    ${combo.length >= 2 ? `<div class="card coupon-card"><div class="row between"><div><b>${ROBOT} Combiné du Tipster</b><div class="small muted">Ses ${combo.length} meilleurs tips</div></div>
      <div style="text-align:right"><span class="odd">${combo.some(c => c.estimated) ? '~' : ''}${fmtOdds(cOdds)}</span><div class="small muted">proba ${pct(cP, 1)}</div></div></div>
      ${combo.map(c => selRow(c)).join('')}<button class="btn block mt" id="tip-combo">Utiliser ce coupon</button></div>` : ''}
    <h3>Tips du moment</h3>
    ${tips.length ? tips.map((t, i) => `<div class="card tip"><div class="row between"><span class="stars">${stars(t.stars)}</span><span class="small muted">${SPORT_ICON[t.pred.sport || 'foot']} ${esc(leagueByCode(t.league)?.name || '')} · ${esc(dayLabel(t.fixture.date))} ${tFmt.format(new Date(t.fixture.date))}</span></div>
      <div class="small muted mt ellipsis" data-open="${esc(t.league + '§' + t.key)}">${esc(t.fixture.home)} - ${esc(t.fixture.away)}</div>
      <div class="row between"><b class="grow">${esc(t.market.label)}</b><span class="odd">${t.estimated ? '~' : ''}${fmtOdds(t.odds)}</span><button class="add" data-tipadd="${i}" aria-label="Ajouter">+</button></div>
      <div class="chips-mini">${t.reasons.map(r => `<span class="pill green">${esc(r)}</span>`).join('')}</div></div>`).join('')
      : '<div class="empty">Aucun tip ne passe tous les filtres sur cette période. Le Tipster préfère s\'abstenir plutôt que proposer un pari douteux.</div>'}
    ${T.log.length ? `<h3>Historique du Tipster</h3><div class="card">${T.log.slice(-15).reverse().map(x => `<div class="row small" style="padding:4px 0"><span>${x.status === 'won' ? '✅' : x.status === 'lost' ? '❌' : x.status === 'void' ? '↩️' : '⏳'}</span><span class="muted">${x.day.slice(8, 10)}/${x.day.slice(5, 7)}</span><span class="grow ellipsis">${esc(short(x.home))} - ${esc(short(x.away))} : <b>${esc(x.label)}</b></span><span class="stars small">${'★'.repeat(x.stars)}</span></div>`).join('')}</div>` : ''}`;
  document.getElementById('tip-combo')?.addEventListener('click', () => { store.saveCoupon(state.tipCombo.map(toSelection)); updateBadge(); location.hash = '#/coupon'; });
  box.querySelectorAll('[data-tipadd]').forEach(b => b.onclick = () => { store.addToCoupon(toSelection(tips[+b.dataset.tipadd])); updateBadge(); b.textContent = '✓'; b.classList.add('on'); toast('Ajouté au coupon ✓'); });
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
  // reglement des tips passes (en arriere-plan)
  const pending = T.log.filter(x => !x.status && now - x.date > 110 * 60000);
  if (pending.length && !renderTipster.busy) {
    renderTipster.busy = true;
    settleSels(pending).then(() => {
      const T2 = store.tipster;
      pending.forEach(x => { const y = T2.log.find(z => z.matchKey === x.matchKey && z.day === x.day); if (y) y.status = x.status; });
      store.saveTipster(T2);
      renderTipster.busy = false;
      if (pending.some(x => x.status) && document.getElementById('tip')) renderTipster(cands);
    }).catch(() => { renderTipster.busy = false; });
  }
}

// ---------- COUPON SYNTHESE ----------
function renderSynthese(cands) {
  const box = document.getElementById('syn');
  if (!box) return;
  const all = safest(cands, 0.5, MAX_SEL);
  const syn = state.syn ||= { n: 6, errors: 0 };
  if (all.length < 3) { box.innerHTML = '<div class="empty">Pas assez de sélections fiables sur cette période.</div>'; return; }
  syn.n = Math.min(Math.max(3, syn.n), all.length);
  if (syn.errors > 0 && syn.n - syn.errors < 2) syn.errors = 0;
  const picks = all.slice(0, syn.n);
  const st = systemStats(picks.map(c => ({ p: c.market.p, odds: c.odds })), syn.errors);
  const combined = picks.reduce((a, c) => a * c.odds, 1);
  const col = st.pAny >= 0.5 ? 'var(--accent)' : st.pAny >= 0.2 ? '#c27c00' : 'var(--red)';
  const s = store.settings;
  const stake0 = syn.stake ?? Math.round(s.bankroll * 0.02 * 100) / 100;
  const sysOpts = [[0, 'Combiné'], [1, `Système ${syn.n - 1}/${syn.n}`], [2, `Système ${syn.n - 2}/${syn.n}`]].filter(([e]) => syn.n - e >= 2);
  box.innerHTML = `<div class="card">
    <div class="field"><label>Nombre de sélections : <b>${syn.n}</b> (les plus sûres de tous tes championnats)</label>
      <input type="range" id="syn-n" min="3" max="${all.length}" value="${syn.n}"></div>
    <div class="seg">${sysOpts.map(([e, l]) => `<button data-err="${e}" class="${syn.errors === e ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="center" style="margin:6px 0 10px"><div class="small muted">Vraie chance de gagner</div>
      <div style="font-size:40px;font-weight:900;font-style:italic;color:${col}">${pct(st.pAny, 1)}</div>
      <div class="small muted">soit environ 1 fois sur ${Math.max(1, Math.round(1 / st.pAny))}</div></div>
    <div class="grid3">
      <div class="stat"><b>${fmtOdds(syn.errors ? st.allWin : combined)}</b><span>${syn.errors ? 'Gain x si tout passe' : 'Cote totale'}</span></div>
      <div class="stat"><b>${st.combos}</b><span>Combinaison${st.combos > 1 ? 's' : ''}</span></div>
      <div class="stat"><b style="color:${st.ev >= 0 ? 'var(--accent)' : 'var(--red)'}">${st.ev >= 0 ? '+' : ''}${pct(st.ev)}</b><span>Bilan attendu</span></div></div>
    ${syn.errors ? `<p class="small muted">Système : ta mise est répartie sur ${st.combos} combinaisons de ${st.m} sélections. Tu gagnes quelque chose si au moins ${st.m} sélections sur ${syn.n} passent (${syn.errors} erreur${syn.errors > 1 ? 's' : ''} couverte${syn.errors > 1 ? 's' : ''}). Si exactement ${st.m} passent, tu récupères au pire x${fmtOdds(st.worst)} ta mise${st.worst < 1 ? ' : <b>moins que ta mise</b>' : ''}.</p>`
      : `<p class="small muted">Combiné : toutes les sélections doivent passer. Chance d'avoir tout bon : ${pct(st.pAll, 1)}.</p>`}
    ${st.pAny < 0.2 ? '<div class="warn">Moins d\'une chance sur 5 : réduis le nombre de sélections ou passe en système.</div>' : ''}
    <div class="field mt"><label>Mise totale (${esc(s.currency)})</label><input id="syn-stake" inputmode="decimal" value="${stake0}"></div>
    <div class="${syn.errors ? '' : 'grid2'}">${syn.errors ? '' : '<button class="btn secondary" id="syn-coupon">Mettre dans le coupon</button>'}<button class="btn ${syn.errors ? 'block' : ''}" id="syn-save">Enregistrer dans le suivi</button></div>
    <p class="small muted">Corrige les cotes chez ton bookmaker : ~ = cote estimée.</p></div>
    <div class="card">${picks.map(c => selRow(c)).join('')}</div>`;
  const n = document.getElementById('syn-n');
  n.oninput = () => { syn.n = +n.value; renderSynthese(cands); };
  box.querySelectorAll('[data-err]').forEach(b => b.onclick = () => { syn.errors = +b.dataset.err; renderSynthese(cands); });
  document.getElementById('syn-stake').oninput = (e) => { syn.stake = e.target.value; };
  document.getElementById('syn-coupon')?.addEventListener('click', () => { store.saveCoupon(picks.map(toSelection)); updateBadge(); location.hash = '#/coupon'; });
  document.getElementById('syn-save').onclick = () => {
    const stake = parseFloat(String(document.getElementById('syn-stake').value).replace(',', '.'));
    if (!(stake > 0)) { toast('Mise invalide'); return; }
    const bets = store.bets;
    bets.unshift({ id: Date.now(), placed: Date.now(), stake, odds: syn.errors ? st.allWin : combined, p: st.pAny, status: 'pending',
      system: syn.errors ? st.m : undefined, selections: picks.map(c => ({ ...toSelection(c), status: null })) });
    store.saveBets(bets); toast('Enregistré dans le suivi'); location.hash = '#/suivi';
  };
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

// ---------- MONTANTE ----------
function montanteSuggestion(target, exclude = []) {
  const now = Date.now();
  for (const h of [36, 72, 120]) {
    const entries = (state.top?.entries || []).filter(e => !exclude.includes(e.key) && e.fixture.date > now + 30 * 60000 && e.fixture.date < now + h * 3600000);
    if (!entries.length) continue;
    const c = montanteCoupon(safest(candidates(entries), 0.6, 40), target);
    if (c) return c;
  }
  return null;
}

/** Total encaisse si toutes les etapes restantes passent. */
function montanteGoal(M) {
  const plan = montantePlan(M.stake, M.odds, M.steps - M.step + 1, M.secure);
  const last = plan[plan.length - 1];
  return last.ret - (last.ret - last.stake) * M.secure + last.banked + M.banked;
}

async function renderMontante() {
  const box = document.getElementById('mont');
  if (!box) return;
  const M = store.montante, s = store.settings, cur = s.currency;
  const m2 = (v) => `${v.toFixed(2)} ${esc(cur)}`;
  const histHtml = (M.history || []).slice().reverse().map(h => `<div class="row small" style="padding:4px 0"><span>${h.status === 'won' ? '✅' : h.status === 'lost' ? '❌' : '⏳'}</span><span class="grow">Étape ${h.step} · mise ${m2(h.stake)} @ ${fmtOdds(h.odds)}</span><span class="muted">${new Date(h.date).toLocaleDateString('fr-FR')}</span></div>`).join('');

  if (!M.active) {
    const cfg = state.montCfg ||= { stake: Math.round(s.bankroll * 0.02 * 100) / 100, odds: 1.5, steps: 10, secure: 0 };
    const sug = montanteSuggestion(cfg.odds);
    const pStep = sug ? sug.p : 0.7;
    const plan = montantePlan(cfg.stake, cfg.odds, cfg.steps, cfg.secure, pStep);
    const last = plan[plan.length - 1];
    box.innerHTML = `${M.result ? `<div class="card"><b>Dernière montante : ${M.result.status === 'won' ? 'réussie 🎉' : M.result.status === 'stopped' ? 'arrêtée' : 'perdue'}</b><p class="small">Bilan : <b style="color:${M.result.profit >= 0 ? 'var(--accent)' : 'var(--red)'}">${M.result.profit >= 0 ? '+' : ''}${m2(M.result.profit)}</b> après ${M.result.steps} étape(s).</p>${histHtml}</div>` : ''}
    <div class="card"><b>Nouvelle montante</b>
      <p class="small muted">Chaque jour, l'IA propose un coupon à cote ~${fmtOdds(cfg.odds)} avec ses sélections les plus sûres. Si tu gagnes, tu remises tout (ou presque) le lendemain.</p>
      <div class="grid2"><div class="field"><label>Mise de départ (${esc(cur)})</label><input id="mt-stake" inputmode="decimal" value="${cfg.stake}"></div>
      <div class="field"><label>Cote par étape</label><select id="mt-odds">${[1.3, 1.4, 1.5, 1.6, 1.8, 2].map(o => `<option ${o === cfg.odds ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="field"><label>Nombre d'étapes (jours)</label><select id="mt-steps">${[10, 12, 14, 15, 20].map(o => `<option ${o === cfg.steps ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="field"><label>Mettre de côté à chaque gain</label><select id="mt-sec">${[[0, 'Rien (tout remiser)'], [0.25, '25 % du bénéfice'], [0.5, '50 % du bénéfice']].map(([v, l]) => `<option value="${v}" ${v === cfg.secure ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="center"><div class="small muted">Si toutes les étapes passent</div><span class="odd" style="font-size:22px">${m2(last.ret - (last.ret - last.stake) * cfg.secure + last.banked)}</span>
        <div class="small mt">Chance d'aller au bout : <b style="color:${last.pCum >= 0.2 ? '#c27c00' : 'var(--red)'}">${pct(last.pCum, 1)}</b> <span class="muted">(estimée à ${pct(pStep)} par étape)</span></div></div>
      <div class="warn mt">Une montante se perd en entier au premier coupon raté. ${cfg.secure ? 'La part mise de côté reste acquise.' : 'Pense à mettre de côté une partie des gains.'} Ne joue que ce que tu acceptes de perdre.</div>
      <table class="mt"><tr><th>Étape</th><th>Mise</th><th>Gain</th>${cfg.secure ? '<th>De côté</th>' : ''}<th>Chance</th></tr>
        ${plan.map(r => `<tr><td>${r.step}</td><td>${r.stake.toFixed(0)}</td><td><b>${r.ret.toFixed(0)}</b></td>${cfg.secure ? `<td>${r.banked.toFixed(0)}</td>` : ''}<td class="muted">${pct(r.pCum)}</td></tr>`).join('')}</table>
      <button class="btn block mt" id="mt-start">Démarrer la montante</button></div>`;
    const upd = () => {
      cfg.stake = parseFloat(String(document.getElementById('mt-stake').value).replace(',', '.')) || cfg.stake;
      cfg.odds = +document.getElementById('mt-odds').value; cfg.steps = +document.getElementById('mt-steps').value; cfg.secure = +document.getElementById('mt-sec').value;
      renderMontante();
    };
    ['mt-odds', 'mt-steps', 'mt-sec'].forEach(id => { document.getElementById(id).onchange = upd; });
    document.getElementById('mt-stake').onchange = upd;
    document.getElementById('mt-start').onclick = () => {
      store.saveMontante({ active: true, start: Date.now(), startStake: cfg.stake, stake: cfg.stake, odds: cfg.odds, steps: cfg.steps, secure: cfg.secure, banked: 0, step: 1, pending: null, history: [] });
      renderMontante();
    };
    return;
  }

  // montante en cours
  const head = `<div class="card"><div class="row between"><b class="mc-logo" style="font-size:16px">Montante</b><span class="pill red">Étape ${M.step}/${M.steps}</span></div>
    <div class="grid3 mt"><div class="stat"><b>${m2(M.stake)}</b><span>Mise du jour</span></div><div class="stat"><b>${m2(M.banked)}</b><span>Mis de côté</span></div>
    <div class="stat"><b>${m2(montanteGoal(M))}</b><span>Objectif final</span></div></div></div>`;
  let body = '';
  if (M.pending) {
    const P = M.pending;
    body = `<div class="card coupon-card"><div class="row between"><b>Coupon de l'étape ${M.step}</b><span class="odd">${fmtOdds(P.odds)}</span></div>
      ${byKickoff(P.sels).map(x => `<div class="sel"><span>${x.status === 'won' ? '✅' : x.status === 'lost' ? '❌' : x.status === 'void' ? '↩️' : '⏳'}</span><div class="grow" style="min-width:0"><div class="small muted ellipsis">${leagueByCode(x.league)?.flag ?? ''} ${esc(short(x.home))} - ${esc(short(x.away))} · ${esc(dayLabel(x.date))} ${tFmt.format(new Date(x.date))}</div><b>${esc(x.label)}</b></div><b>${fmtOdds(x.odds)}</b></div>`).join('')}
      <p class="small muted">Proba IA ${pct(P.p, 1)} · mise ${m2(M.stake)} · gain ${m2(M.stake * P.odds)}</p>
      <button class="btn block" id="mt-check">↻ Vérifier le résultat</button>
      <div class="grid2 mt"><button class="btn secondary" data-res="won">Gagné</button><button class="btn secondary" data-res="lost">Perdu</button></div></div>`;
  } else {
    // jamais un match deja utilise dans une etape precedente
    const sug = montanteSuggestion(M.odds, M.used || []);
    state.montSug = sug;
    body = sug ? `<div class="card coupon-card"><div class="row between"><div><b>Coupon proposé pour l'étape ${M.step}</b><div class="small muted">Les sélections les plus sûres des prochaines heures</div></div><span class="odd">${fmtOdds(sug.odds)}</span></div>
      ${sug.sels.map(c => selRow(c)).join('')}
      <p class="small">Chance de passer : <b>${pct(sug.p, 1)}</b></p>
      <div class="field"><label>Cote réellement jouée chez ton bookmaker</label><input id="mt-real" inputmode="decimal" value="${fmtOdds(sug.odds)}"></div>
      <button class="btn block" id="mt-validate">Valider ce coupon pour l'étape ${M.step}</button></div>`
      : '<div class="empty">Pas de coupon assez sûr pour le moment. Reviens plus tard ou élargis tes championnats.</div>';
  }
  box.innerHTML = head + body + `<div class="card"><b class="small">Historique</b>${histHtml || '<p class="small muted">Aucune étape jouée.</p>'}
    <button class="btn danger block mt" id="mt-stop">Arrêter et encaisser</button></div>`;

  const finish = (status) => {
    const m = store.montante;
    const total = status === 'lost' ? m.banked : m.stake + m.banked;
    m.result = { status, profit: total - m.startStake, steps: m.history.length };
    m.active = false; m.pending = null;
    store.saveMontante(m);
  };
  const applyResult = (res) => {
    const m = store.montante;
    const P = m.pending; if (!P) return;
    const h = m.history.find(x => x.step === m.step && x.status === 'pending');
    if (h) h.status = res;
    if (res === 'lost') { store.saveMontante(m); finish('lost'); toast('Étape perdue : montante terminée'); renderMontante(); return; }
    const ret = m.stake * P.odds, put = (ret - m.stake) * m.secure;
    m.banked += put; m.stake = ret - put; m.pending = null; m.step++;
    store.saveMontante(m);
    if (m.step > m.steps) { finish('won'); toast('Montante réussie 🎉'); } else toast(`Étape gagnée ! Passage à l'étape ${m.step}`);
    renderMontante();
  };
  document.getElementById('mt-validate')?.addEventListener('click', () => {
    const sug = state.montSug; if (!sug) return;
    const real = parseFloat(String(document.getElementById('mt-real').value).replace(',', '.'));
    const m = store.montante;
    m.pending = { sels: sug.sels.map(c => ({ ...toSelection(c), status: null })), odds: real > 1 ? real : sug.odds, p: sug.p };
    m.history.push({ step: m.step, stake: m.stake, odds: m.pending.odds, date: Date.now(), status: 'pending' });
    m.used = [...(m.used || []), ...sug.sels.map(c => c.key)];
    store.saveMontante(m); toast('Étape validée. Joue ce coupon chez ton bookmaker.'); renderMontante();
  });
  document.getElementById('mt-check')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Vérification...';
    const m = store.montante;
    await settleSels(m.pending.sels);
    store.saveMontante(m);
    const st = m.pending.sels.map(x => x.status);
    if (st.includes('lost')) applyResult('lost');
    else if (st.every(x => x === 'won' || x === 'void')) applyResult('won');
    else { toast('Résultats pas encore disponibles'); renderMontante(); }
  });
  box.querySelectorAll('[data-res]').forEach(b => b.onclick = () => applyResult(b.dataset.res));
  document.getElementById('mt-stop').onclick = () => {
    if (!confirm('Arrêter la montante ? La mise actuelle et la part mise de côté sont considérées comme encaissées.')) return;
    const m = store.montante; m.history = m.history.filter(h => h.status !== 'pending'); m.pending = null; store.saveMontante(m); finish('stopped'); renderMontante();
  };
  box.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`;
  });
}

const toSelection = (c) => ({ matchKey: c.key, league: c.league, home: c.fixture.home, away: c.fixture.away, date: c.fixture.date, marketId: c.market.id, label: c.market.label, p: c.market.p, odds: c.odds, estimated: c.estimated });

function selRow(c, showEv = false) {
  const lg = leagueByCode(c.league);
  return `<div class="sel" data-open="${esc(c.league + '§' + c.key)}"><div class="grow" style="min-width:0">
    <div class="small muted ellipsis">${lg.flag} ${esc(short(c.fixture.home))} - ${esc(short(c.fixture.away))} · ${esc(dayLabel(c.fixture.date))} ${tFmt.format(new Date(c.fixture.date))}</div>
    <div class="ellipsis"><b>${esc(c.market.label)}</b></div>${drawRisk(c.pred) ? `<span class="draw-flag">🟰 Nul probable ${pct(drawRisk(c.pred))}</span>` : ''}</div>
    <div style="text-align:right;flex:none"><span class="odd">${c.estimated ? '~' : ''}${fmtOdds(c.odds)}</span><div class="small ${c.market.p >= 0.75 ? '' : 'muted'}" style="${c.market.p >= 0.75 ? 'color:var(--accent)' : ''}">${pct(c.market.p)}${showEv ? ` · <span style="color:${c.ev >= 0 ? 'var(--accent)' : 'var(--red)'}">EV ${c.ev >= 0 ? '+' : ''}${pct(c.ev)}</span>` : ''}</div></div></div>`;
}

// ---------- ASSISTANT IA (gratuit, sans Internet ni cle) ----------
const CHAT_SUGGEST = ['Fais-moi un coupon', 'Coupon Requin (petites cotes)', 'Coupon grosse cote 100', 'Les paris les plus sûrs aujourd\'hui', 'Crée-moi un coupon de 20 matchs en 1N2', 'Combiné de 10 en mixte', 'Coupon cote 3 demain', 'Matchs pièges', 'Comment utiliser l\'appli ?', 'Les nuls probables', 'Le tipster du jour', 'BTTS ce week-end'];
const SPORT_NAME = { foot: 'football', hockey: 'hockey', basket: 'basket', tennis: 'tennis', mixte: 'tous les sports' };
// ---- synthese vocale : module natif sur Android (la WebView ne parle pas), voix du navigateur sur iPhone / web
const voiceOn = () => { try { return localStorage.getItem('bs_voice') !== '0'; } catch { return true; } };
const nativeTTS = () => !!globalThis.Capacitor?.isNativePlatform?.() && !!globalThis.Capacitor?.isPluginAvailable?.('TextToSpeech');
function speechFrom(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll('button, .typing, img, a.wa, .no-say').forEach(b => b.remove());
  c.querySelectorAll('div, li, p, br, h3').forEach(e => { e.before('\n'); e.after('\n'); });
  c.querySelectorAll('.odd').forEach(e => { e.before(' cote '); e.after(' CHANCE '); });
  let t = (c.textContent || '')
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{E0020}-\u{E007F}]/gu, '').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/(^|\n)\s*1 : /g, '$1victoire domicile : ').replace(/· N : /g, ', nul : ').replace(/· 2 : /g, ', victoire extérieur : ')
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (m, h, mn) => `${+h} heure${+h > 1 ? 's' : ''}${mn === '00' ? '' : ' ' + mn}`)
    .replace(/→/g, ' passe à ').replace(/~/g, 'environ ').replace(/·/g, ', ')
    .replace(/(\d+(?:[.,]\d+)?) ?%/g, '$1 pour cent').replace(/\+ ?de /g, 'plus de ').replace(/- de /g, 'moins de ').replace(/\+(\d)/g, 'plus $1')
    .replace(/(\d)\.(\d)/g, '$1,$2').replace(/(\d) ?- ?(\d)/g, '$1 à $2').replace(/ - /g, ' contre ').replace(/\/100/g, ' sur 100')
    .replace(/1re MT/g, 'première mi-temps').replace(/\bBTTS\b/g, 'B.T.T.S.').replace(/\bIA\b/g, 'I.A.').replace(/[«»()]/g, ' ')
    .replace(/\s*CHANCE\s*(?=\d)/g, ', chance ').replace(/\s*CHANCE\s*/g, '\n')
    .replace(/[ \t]*\n+[ \t]*/g, '. ').replace(/([.!?…])(\s*\.)+/g, '$1').replace(/:\s*\./g, ' :').replace(/\s+/g, ' ').replace(/\s+([.,])/g, '$1').replace(/^[.,\s]+/, '').trim();
  if (t.length > 900) t = t.slice(0, t.lastIndexOf('.', 900) + 1 || 900) + ' Et d\'autres paris, à lire à l\'écran.';
  return t;
}
// voix d'homme : on cherche une voix francaise masculine, sinon on grave la voix par defaut
const MALE_NAMES = /thomas|daniel|nicolas|paul|henri|claude|mathieu|antoine|jacques|fabrice|guillaume|jerome|jérôme|yannick|remy|rémy|sebastien|olivier|male|homme|x-fr[bd]|fr-fr-x-frb|fr-fr-x-frd|standard-b|standard-d|wavenet-b|wavenet-d/i;
const FEMALE_NAMES = /female|femme|amelie|amélie|audrey|marie|aurelie|aurélie|julie|celine|céline|hortense|denise|virginie|chantal|google fran/i;
let webVoice = null, webVoiceMale = false;
function frVoice() {
  if (webVoice || !globalThis.speechSynthesis) return webVoice;
  const v = speechSynthesis.getVoices().filter(x => /^fr/i.test(x.lang));
  const male = v.filter(x => MALE_NAMES.test(x.name + ' ' + x.voiceURI) && !FEMALE_NAMES.test(x.name));
  webVoice = male.find(x => /fr-FR/i.test(x.lang)) || male[0] || null;
  webVoiceMale = !!webVoice;
  webVoice ||= v.find(x => /fr-FR/i.test(x.lang)) || v[0] || null;
  return webVoice;
}
try { globalThis.speechSynthesis?.addEventListener?.('voiceschanged', () => { webVoice = null; }); } catch { /* */ }
// voix « naturelles » : voix neuronales / reseau (Google), ameliorees ou premium (iPhone)
const NATURAL = /network|enhanced|premium|ameliore|amélioré|neural|natural|wavenet|online|siri|journey|studio/i;
let voiceCache = null;
async function frVoices() {
  if (voiceCache) return voiceCache;
  let list = [];
  try {
    if (nativeTTS()) {
      const r = await globalThis.Capacitor.nativePromise('TextToSpeech', 'getSupportedVoices', {});
      list = (r?.voices || []).map((x, i) => ({ idx: i, name: x.name || x.voiceURI || `voix ${i + 1}`, uri: x.voiceURI || '', lang: x.lang || '' }));
    } else if (globalThis.speechSynthesis) {
      let v = speechSynthesis.getVoices();
      if (!v.length) { await new Promise(r => { const t = setTimeout(r, 1200); speechSynthesis.addEventListener?.('voiceschanged', () => { clearTimeout(t); r(); }, { once: true }); }); v = speechSynthesis.getVoices(); }
      list = v.map(x => ({ name: x.name, uri: x.voiceURI, lang: x.lang, web: x }));
    }
  } catch { /* aucune liste */ }
  voiceCache = list.filter(x => /^fr/i.test(x.lang)).map(x => {
    const id = `${x.name} ${x.uri}`;
    return { ...x, male: MALE_NAMES.test(id) && !FEMALE_NAMES.test(x.name), natural: NATURAL.test(id) };
  });
  return voiceCache;
}
const voiceLabel = (v) => `${v.name.replace(/^fr-fr-x-/i, '').slice(0, 28)}${v.male ? ' · homme' : ''}${v.natural ? ' · naturelle' : ''} (${v.lang})`;
async function pickVoice() {
  const list = await frVoices();
  let want = ''; try { want = localStorage.getItem('bs_voice_name') || ''; } catch { /* */ }
  if (want) { const v = list.find(x => x.name === want); if (v) return { v, chosen: true }; }
  const score = (v) => (v.male ? 4 : 0) + (v.natural ? 2 : 0) + (/fr[-_]FR/i.test(v.lang) ? 1 : 0);
  const best = [...list].sort((a, b) => score(b) - score(a))[0] || null;
  return { v: best, chosen: false };
}
const voiceRate = () => { try { return +(localStorage.getItem('bs_voice_rate') || 0.95); } catch { return 0.95; } };
let nativeVoice; // index de la voix d'homme Android (null = aucune)
async function nativeMaleVoice() {
  if (nativeVoice !== undefined) return nativeVoice;
  nativeVoice = null;
  try {
    const r = await globalThis.Capacitor.nativePromise('TextToSpeech', 'getSupportedVoices', {});
    const list = r?.voices || [];
    let best = -1;
    list.forEach((x, i) => {
      if (!/^fr/i.test(x.lang || '')) return;
      const id = `${x.name || ''} ${x.voiceURI || ''}`;
      if (MALE_NAMES.test(id) && !FEMALE_NAMES.test(id) && (best < 0 || (/fr-FR|fr_FR/i.test(x.lang) && !/network/i.test(id)))) best = i;
    });
    if (best >= 0) nativeVoice = best;
  } catch { /* liste indisponible */ }
  return nativeVoice;
}
// ---- avatar anime de l'assistant : attend (clignement), ecoute, reflechit, parle (bouche qui bouge)
// BetBot : image fournie par le proprietaire de l'appli ; paupieres et bouche animees par-dessus
const ASSISTANT_NAME = APP_NAME;
const WHATSAPP_URL = 'https://whatsapp.com/channel/0029VbEGS3r3bbV5nw9knb33';
const BOT_AVATAR = `<div class="bot-av idle" id="bot-av" aria-hidden="true"><span class="av-glow"></span><div class="av-face"><img src="img/duble-avatar.jpg" alt=""></div><span class="av-ring"></span><span class="av-dots"><i></i><i></i><i></i></span></div>`;
let avatarTok = 0;
function setAvatar(mode) {
  const el = document.getElementById('bot-av'); if (!el) return;
  el.className = 'bot-av ' + mode;
  const st = document.getElementById('bot-status');
  if (st) st.textContent = { idle: 'Ton assistant pronostics', listening: 'Je t\'écoute…', thinking: 'Je réfléchis…', speaking: 'Je te réponds…' }[mode] || '';
}

// ---- BetBot en grand quand il parle : visage plein ecran, bouche lumineuse, tete qui bouge ; disparait quand il se tait
const bigTalkOn = () => localStorage.getItem('bs_bigtalk') !== '0';
function bigTalk(text) {
  document.getElementById('bigtalk')?.remove();
  if (!text || !bigTalkOn()) return;
  const sub = esc(String(text).replace(/\s+/g, ' ').slice(0, 220) + (text.length > 220 ? '…' : ''))
    .replace(/(\d+(?:[,.]\d+)?\s?%|\b\d+,\d{2}\b|\b(?:Safe|Standard|Ambitieux|Millionnaire)\b)/g, '<b>$1</b>');
  const el = document.createElement('div'); el.id = 'bigtalk'; el.className = 'bigtalk';
  el.innerHTML = `<div class="bt-ring"><img src="img/duble-face.jpg" alt=""><span class="bt-lid l"></span><span class="bt-lid r"></span><span class="bt-hide"></span>
    <div class="bt-mouth">${Array.from({ length: 9 }, (_, i) => `<i style="animation-delay:${(i * 97) % 450}ms"></i>`).join('')}</div></div>
    <div class="bt-name">${ASSISTANT_NAME} <span>●</span></div><div class="bt-talk">🔊 parle…</div><div class="bt-sub">${sub}</div><div class="bt-stop">Touche l'écran pour l'arrêter</div>`;
  el.onclick = () => stopSpeak();
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('on'));
}
function bigTalkEnd() { const el = document.getElementById('bigtalk'); if (!el) return; el.classList.remove('on'); setTimeout(() => el.remove(), 350); }
function bigTalkBeat() { const el = document.getElementById('bigtalk'); if (!el) return; el.classList.add('beat'); setTimeout(() => el.classList.remove('beat'), 140); }
async function stopSpeak() {
  avatarTok++; setAvatar('idle'); bigTalkEnd();
  try { if (nativeTTS()) await globalThis.Capacitor.nativePromise('TextToSpeech', 'stop', {}); else globalThis.speechSynthesis?.cancel(); } catch { /* */ }
}
// Texte lu a voix haute : heures, pourcentages et cotes dits en toutes lettres (le sous-titre garde l'ecriture courte)
function sayable(t) {
  return String(t)
    .replace(/\b(\d{1,2})[:h](\d{2})\b/g, (m, h, mi) => `${+h} heure${+h > 1 ? 's' : ''}${mi === '00' ? '' : ' ' + +mi}`)
    .replace(/\b(\d+)\s?h\b/g, (m, h) => `${h} heure${+h > 1 ? 's' : ''}`)
    .replace(/(\d)\s?%/g, '$1 pour cent')
    .replace(/\bvs\b/gi, 'contre').replace(/~/g, 'environ ');
}
async function speak(text) {
  if (!text) return;
  await stopSpeak();
  const tok = ++avatarTok;
  const done = () => { if (tok === avatarTok) { setAvatar('idle'); bigTalkEnd(); } };
  setAvatar('speaking'); bigTalk(text);
  text = sayable(text);
  try {
    const { v, chosen } = await pickVoice();
    // voix d'homme trouvee ou choisie : ton naturel ; sinon voix legerement plus grave (sans exces : ca sonne faux)
    const pitch = v && (v.male || chosen) ? 1.0 : 0.9;
    if (nativeTTS()) {
      const opts = { text, lang: v?.lang?.replace('_', '-') || 'fr-FR', rate: voiceRate(), pitch, volume: 1.0, category: 'ambient', queueStrategy: 0 };
      if (v?.idx != null) opts.voice = v.idx;
      await globalThis.Capacitor.nativePromise('TextToSpeech', 'speak', opts); done(); return;
    }
    if (!globalThis.speechSynthesis) { done(); toast('La voix n\'est pas disponible sur cet appareil'); return; }
    const u = new SpeechSynthesisUtterance(text); u.lang = v?.lang || 'fr-FR'; u.rate = voiceRate();
    if (v?.web) u.voice = v.web;
    u.pitch = pitch;
    u.onend = done; u.onerror = done; u.onboundary = bigTalkBeat;
    speechSynthesis.speak(u);
    setTimeout(done, 1500 + text.length * 90); // securite si le navigateur ne signale pas la fin
  } catch (e) { done(); console.warn(e); toast('Lecture vocale impossible : vérifie qu\'une voix française est installée'); }
}
// iPhone : la voix doit etre « debloquee » par un geste de l'utilisateur
function unlockSpeech() { try { if (!nativeTTS() && globalThis.speechSynthesis && !unlockSpeech.done) { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); unlockSpeech.done = true; } } catch { /* */ } }

// ---- dictee vocale : module Android maison (VoiceInput), reconnaissance du navigateur sur iPhone / web
async function listenVoice(onState) {
  const C = globalThis.Capacitor;
  if (C?.isNativePlatform?.() && C.isPluginAvailable?.('VoiceInput')) {
    onState(true);
    try { const r = await C.nativePromise('VoiceInput', 'listen', { lang: 'fr-FR', prompt: 'Pose ta question à l\'assistant' }); return (r?.text || '').trim(); }
    catch (e) { throw new Error(e?.message || 'Reconnaissance vocale indisponible : active l\'appli Google'); }
    finally { onState(false); }
  }
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SR) throw new Error('Dictée non disponible ici : utilise le micro 🎤 de ton clavier');
  return new Promise((resolve, reject) => {
    const r = new SR(); state.recog = r;
    r.lang = 'fr-FR'; r.interimResults = false; r.maxAlternatives = 1; r.continuous = false;
    let text = '';
    r.onresult = (e) => { text = [...e.results].map(x => x[0].transcript).join(' '); };
    r.onerror = (e) => { onState(false); state.recog = null; if (e.error === 'no-speech' || e.error === 'aborted') resolve(''); else reject(new Error(e.error === 'not-allowed' ? 'Autorise le micro pour BetBot dans les réglages' : 'Dictée impossible : utilise le micro 🎤 de ton clavier')); };
    r.onend = () => { onState(false); state.recog = null; resolve(text.trim()); };
    onState(true); r.start();
  });
}

function chatLoad() { try { return JSON.parse(localStorage.getItem('bs_chat') || '[]'); } catch { return []; } }
function chatSave(m) { try { localStorage.setItem('bs_chat', JSON.stringify(m.slice(-30))); } catch { /* */ } }

function viewChat() {
  state.chat ||= chatLoad();
  if (!state.chat.length) state.chat.push({ who: 'bot', html: welcomeHtml(), welcome: true });
  else {
    let seen = 0; try { seen = +localStorage.getItem('bs_chat_seen') || 0; } catch { /* */ }
    if (Date.now() - seen > 4 * 3600000 && !state.chat[state.chat.length - 1]?.welcome) {
      const name = userName();
      state.chat.push({ who: 'bot', welcome: true, html: `${hello()}${name ? ' ' + esc(name) : ''} ! 😊 Ravi de te revoir. Je suis tout à toi : qu'est-ce qui te ferait plaisir aujourd'hui ?` + chipsHtml(CHAT_SUGGEST.slice(0, 4)) + (name ? '' : NAME_ASK) });
      chatSave(state.chat);
      state.speakWelcome = true; // BetBot dit bonjour a voix haute
    }
  }
  try { localStorage.setItem('bs_chat_seen', String(Date.now())); } catch { /* */ }
  if (!state.robotAnnounced) { state.robotAnnounced = true; setTimeout(() => announceRobot().catch(() => {}), 1500); }
  $view.innerHTML = `<div class="chat-head row" style="gap:10px">${BOT_AVATAR}<div class="grow" style="min-width:0"><b>${ASSISTANT_NAME}</b><div class="small muted" id="bot-status">Ton assistant pronostics</div></div><button class="btn sm secondary" id="chat-voice" aria-label="Voix">${voiceOn() ? '🔊 Voix' : '🔇 Muet'}</button><button class="btn sm secondary" id="chat-clear">Effacer</button></div>
    <div id="chat-log" class="chat-log">${state.chat.map(chatBubble).join('')}</div>
    <div class="chat-bar"><div class="chips scroll" id="chat-sug">${CHAT_SUGGEST.map(t => `<button class="chip" data-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <form id="chat-form" class="row" style="gap:8px"><button type="button" class="btn secondary" id="chat-mic" aria-label="Parler">🎤</button><button type="button" class="btn secondary" id="chat-cam" aria-label="Envoyer une capture de coupon ou de liste de matchs">📷</button><input type="file" id="chat-file" accept="image/*" multiple hidden><textarea id="chat-in" class="grow" rows="1" placeholder="Écris, colle un coupon, 📷 ou 🎤" autocomplete="off" enterkeyhint="send"></textarea><button class="btn" id="chat-send" aria-label="Envoyer">➤</button></form></div>`;
  const log = document.getElementById('chat-log');
  const scrollEnd = () => { window.scrollTo(0, document.body.scrollHeight); };
  bindChat(log); scrollEnd();
  if (state.speakWelcome) { state.speakWelcome = false; if (voiceOn()) { const last = [...log.querySelectorAll('.msg.bot')].pop(); if (last) setTimeout(() => speak(speechFrom(last)), 500); } }
  const send = async (text) => {
    text = text.trim(); if (!text) return;
    state.chat.push({ who: 'me', text });
    const wait = { who: 'bot', html: '<span class="typing"><i></i><i></i><i></i></span> <span class="small muted prog"></span>' };
    state.chat.push(wait);
    log.innerHTML = state.chat.map(chatBubble).join(''); scrollEnd();
    let html;
    setAvatar('thinking');
    if (PREM.dubleLeft() <= 0) html = `Tu as utilisé tes ${PREM.FREE.duble} questions gratuites d'aujourd'hui 😊 Reviens demain, ou passe en <b>Premium</b> pour me parler sans limite (dès 500 F).<div class="chips" style="margin-top:8px"><a class="chip on" href="#/premium">💎 Voir le Premium</a></div>`;
    else try { html = await chatAnswer(text); PREM.countDuble(); } catch (e) { console.error(e); html = `Désolé, je n'ai pas pu calculer la réponse (${esc(e.message || e)}). Vérifie ta connexion et réessaie.`; }
    wait.html = html; chatSave(state.chat.filter(m => !m.temp));
    if (!document.getElementById('chat-log')) return; // page quittee
    log.innerHTML = state.chat.map(chatBubble).join(''); bindChat(log); scrollEnd();
    setAvatar('idle');
    if (voiceOn()) { const last = log.querySelector('.msg.bot:last-of-type') || [...log.querySelectorAll('.msg.bot')].pop(); if (last) speak(speechFrom(last)); }
  };
  // capture d'ecran d'un coupon : lue par Claude (relais), puis refaite comme un coupon colle
  const cam = document.getElementById('chat-cam'), file = document.getElementById('chat-file');
  cam.onclick = () => file.click();
  file.onchange = async () => {
    const files = [...(file.files || [])].slice(0, 6); file.value = '';
    if (!files.length) return;
    if (!(await loadRelay())) { toast('La lecture des captures n\'est pas disponible pour le moment'); return; }
    cam.disabled = true; cam.textContent = '⏳'; toast(files.length > 1 ? `Je lis tes ${files.length} captures…` : 'Je lis ta capture…');
    try {
      const texts = []; for (const f of files) { try { texts.push(await readCouponImage(f)); } catch (e) { if (files.length === 1) throw e; } }
      // programme(s) de matchs : on fusionne les captures en une seule liste
      const grids = texts.map(t => parseGrilleText(t || '')).filter(Boolean).flat();
      const progs = texts.map(t => parseProgramme(t || '')).filter(Boolean).flat();
      if (grids.length) send('Grille Loto Foot !\n' + grids.map((m, i) => `${i + 1}. ${m.home} - ${m.away}`).join('\n'));
      else if (progs.length) send('Programme du jour !\n' + progs.map((m, i) => `${i + 1}. ${m.home} - ${m.away}${m.time ? ` (${m.time})` : ''} | ${m.odds.map(o => o ? String(o).replace('.', ',') : '').join(' | ')}`).join('\n'));
      else {
        // coupons sur plusieurs captures : une seule liste, sans doublon (meme match vu deux fois)
        const legs = [], seen = new Set();
        for (const t of texts) for (const l of (t && !/AUCUN COUPON/i.test(t) && parseCouponText(t)) || []) {
          const k = [l.home, l.away, l.market, l.pick].map(x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '')).join('|');
          if (!seen.has(k)) { seen.add(k); legs.push(l); }
        }
        if (legs.length) send('Copie mon pari !\n' + legs.map((l, i) => `${i + 1}. ${l.home} - ${l.away}${l.when ? ` (${l.when})` : ''}\n   ${l.market || ''} : ${l.pick || ''}${l.odds ? ' @ ' + String(l.odds).replace('.', ',') : ''}`).join('\n'));
        else toast('Je n\'ai trouvé ni coupon ni liste de matchs sur ces images. Essaie une capture plus nette.');
      }
    } catch (e) { toast(e.message || 'Lecture impossible, réessaie'); }
    finally { cam.disabled = false; cam.textContent = '📷'; }
  };
  const mic = document.getElementById('chat-mic');
  mic.onclick = async () => {
    if (voiceOn()) unlockSpeech();
    await stopSpeak();
    setAvatar('listening');
    if (mic.classList.contains('on')) { state.recog?.stop(); return; }
    try {
      const said = await listenVoice((on) => { mic.classList.toggle('on', on); mic.textContent = on ? '⏺' : '🎤'; const i = document.getElementById('chat-in'); if (i) i.placeholder = on ? 'Je t\'écoute… parle maintenant' : 'Écris ou touche 🎤 pour parler'; });
      setAvatar('idle');
      if (said) send(said); else toast('Je n\'ai rien entendu, réessaie');
    } catch (e) { setAvatar('idle'); toast(e.message || 'Micro indisponible'); }
  };
  document.getElementById('chat-voice').onclick = (e) => {
    const on = !voiceOn(); try { localStorage.setItem('bs_voice', on ? '1' : '0'); } catch { /* */ }
    e.currentTarget.textContent = on ? '🔊 Voix' : '🔇 Muet';
    if (on) { unlockSpeech(); speak('Lecture vocale activée.'); } else stopSpeak();
  };
  { const ci = document.getElementById('chat-in'); const fit = () => { ci.style.height = 'auto'; ci.style.height = Math.min(ci.scrollHeight, 160) + 'px'; };
    ci.addEventListener('input', fit);
    ci.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); document.getElementById('chat-form').requestSubmit(); } }); }
  document.getElementById('chat-form').onsubmit = (e) => { e.preventDefault(); if (voiceOn()) unlockSpeech(); const i = document.getElementById('chat-in'); const t = i.value; i.value = ''; i.style.height = 'auto'; send(t); };
  document.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { if (voiceOn()) unlockSpeech(); send(b.dataset.sug); });
  document.getElementById('chat-clear').onclick = () => { state.chat = []; chatSave([]); viewChat(); };
}
const chatBubble = (m) => m.who === 'me' ? `<div class="msg me">${esc(m.text)}</div>` : `<div class="msg bot">${m.html.includes('class="typing"') ? '' : '<button class="say" aria-label="Écouter">🔊</button>'}${m.html}</div>`;

function bindChat(log) {
  log.querySelectorAll('[data-chatsay]').forEach(b => b.onclick = () => { const i = document.getElementById('chat-in'), f = document.getElementById('chat-form'); if (!i || !f) return; i.value = b.dataset.chatsay; f.requestSubmit(); });
  log.querySelectorAll('.name-form').forEach(f => f.onsubmit = (e) => {
    e.preventDefault();
    const v = f.n.value.trim().replace(/[<>]/g, '').slice(0, 20);
    if (!v) return;
    setUserName(nameFromSpeech(v) || v.charAt(0).toUpperCase() + v.slice(1), log);
  });
  log.querySelectorAll('[data-name-voice]').forEach(b => b.onclick = async () => {
    unlockSpeech(); stopSpeak();
    let heard = '';
    try { heard = await listenVoice((on) => { b.textContent = on ? '🎙️ Je t\'écoute…' : '🎤 Dis-moi ton prénom'; b.classList.toggle('on', on); }); }
    catch (e) { toast(e.message); return; }
    const name = nameFromSpeech(heard);
    if (!name) { toast('Je n\'ai pas entendu : réessaie ou écris ton prénom'); return; }
    setUserName(name, log);
  });
  log.querySelectorAll('[data-name-skip]').forEach(b => b.onclick = () => {
    state.chat.forEach(m => { if (m.html?.includes(NAME_ASK)) m.html = m.html.replace(NAME_ASK, ''); });
    state.chat.push({ who: 'bot', html: '<b>Pas de souci ! Comment puis-je t\'aider ?</b>' + helpChips() }); chatSave(state.chat);
    viewChat(); if (voiceOn()) speak('Pas de souci ! Comment puis-je t\'aider ?');
  });
  log.querySelectorAll('.say').forEach(b => b.onclick = (e) => { e.stopPropagation(); unlockSpeech(); speak(speechFrom(b.parentElement)); });
  log.querySelectorAll('[data-open]').forEach(a => a.onclick = () => {
    const [code, k] = a.dataset.open.split('§');
    const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k);
    if (idx >= 0) location.hash = `#/match/${code}/${idx}`; else toast('Match introuvable : actualise les données');
  });
  log.querySelectorAll('[data-chatadd]').forEach(b => b.onclick = () => {
    const list = state.chatPicks?.[b.dataset.chatadd];
    if (!list) { toast('Repose la question pour retrouver ces paris'); return; }
    list.forEach(c => store.addToCoupon(c._sel || toSelection(c))); updateBadge();
    b.textContent = '✓ Ajouté au coupon'; b.disabled = true; toast(`${list.length} pari${list.length > 1 ? 's' : ''} ajouté${list.length > 1 ? 's' : ''} au coupon`);
  });
  log.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => {
    const [page, tab] = b.dataset.goto.split(':');
    if (page === 'reglages') { document.getElementById('btn-settings')?.click(); return; }
    if (tab) state.topTab = tab;
    location.hash = '#/' + page;
  });
  log.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { const i = document.getElementById('chat-in'); i.value = b.dataset.sug; document.getElementById('chat-form').requestSubmit(); });
}

const NAME_ASK = `<div class="no-say name-ask"><button class="btn block mic-big" data-name-voice="1">🎤 Dis-moi ton prénom</button>
  <form class="row name-form" style="gap:6px;margin-top:8px"><input class="grow" name="n" placeholder="ou écris-le ici" maxlength="20" autocomplete="given-name"><button class="btn sm">OK</button></form>
  <button class="link-btn" data-name-skip="1">Passer</button></div>`;
const HELP_CHIPS = [['🎯', 'Les paris les plus sûrs aujourd\'hui'], ['🎫', 'Fais-moi un coupon'], ['⚠️', 'Les matchs pièges'], ['📖', 'Comment utiliser l\'appli ?']];
const helpChips = () => `<div class="big-chips no-say">${HELP_CHIPS.map(([i, t]) => `<button data-sug="${esc(t)}"><span>${i}</span>${esc(t)}</button>`).join('')}</div>
  <div class="small muted no-say" style="margin-top:6px">🎤 Pas envie d'écrire ? Touche le micro en bas et parle-moi.</div>`;
/** « je m'appelle Arnaud », « moi c'est Arnaud », « Arnaud » -> « Arnaud » */
function nameFromSpeech(t) {
  const w = String(t || '').replace(/[.,!?;:]/g, ' ').replace(/\b(je m'?appelle|je m appelle|mon (pre)?nom (c'?est|est)|moi c'?est|c'?est|moi|je suis|appelle[- ]moi|bonjour|salut|bonsoir)\b/gi, ' ').trim().split(/\s+/).filter(Boolean);
  const n = (w[0] || '').replace(/[^\p{L}'-]/gu, '').slice(0, 20);
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : '';
}
const userName = () => { try { return localStorage.getItem('bs_name') || ''; } catch { return ''; } };
const hello = () => { const h = new Date().getHours(); return h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour'; };
function welcomeHtml() {
  const name = userName();
  return `<div class="duble-hero"><span class="hero-glow"></span><img class="duble-big" src="img/duble.jpg?v=3" alt="${ASSISTANT_NAME}"></div>
    <div class="hello-big">Salut${name ? ' ' + esc(name) : ''} ! Moi, c'est ${ASSISTANT_NAME}, ton assistant pronostics. ⚽</div>
    ${name ? `<div class="hello-big">Comment puis-je t'aider ?</div>${helpChips()}` : `<div class="hello-big">Et toi, c'est ?</div>${NAME_ASK}`}
    <a class="btn block wa no-say" href="${WHATSAPP_URL}" target="_blank" rel="noopener">${WA_ICON} Rejoins ma chaîne WhatsApp</a>`;
}
/** Le prenom est connu : BetBot le reprend et propose son aide. */
function setUserName(name, log) {
  try { localStorage.setItem('bs_name', name); } catch { /* */ }
  state.chat.forEach(m => { if (m.html?.includes(NAME_ASK)) m.html = m.html.replace(NAME_ASK, `<div class="hello-big">👉 ${esc(name)}</div>`); });
  const text = `Enchanté, ${name} ! 🤝 Comment puis-je t'aider ?`;
  state.chat.push({ who: 'bot', html: `<b>${esc(text)}</b>` + helpChips() });
  chatSave(state.chat);
  if (location.hash === '#/chat') viewChat();
  if (voiceOn()) speak(text.replace('🤝', ''));
}
const WA_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" style="vertical-align:-4px"><path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
/** Retour dans l'appli : BetBot accueille le parieur (au plus toutes les 4 h), avec ce qui le concerne */
function greetReturn() {
  try {
    if (!localStorage.getItem('bs_welcomed') || location.hash === '#/chat') return;
    const last = +localStorage.getItem('bs_greet_t') || 0;
    if (Date.now() - last < 4 * 3600000) return;
    localStorage.setItem('bs_greet_t', String(Date.now()));
  } catch { return; }
  const name = userName(), pending = store.bets.filter(b => b.status === 'pending').length;
  const lines = [
    pending ? `Tu as <b>${pending} pari${pending > 1 ? 's' : ''} en cours</b> : je surveille les résultats pour toi.` : 'Prêt à préparer ton prochain coupon ensemble ?',
    'Je suis disponible pour toi : coupon sur mesure, analyse d\'un match ou matchs pièges, demande-moi !',
  ];
  const d = document.createElement('div');
  d.className = 'duble-pop';
  d.innerHTML = `<img src="img/duble-avatar.jpg" alt=""><div class="grow"><b>${hello()}${name ? ' ' + esc(name) : ''} ! 👋 Content de te revoir.</b><div class="small">${lines[0]} ${lines[1]}</div>
    <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-a="go">Parler à ${ASSISTANT_NAME}</button><button class="btn sm secondary" data-a="x">Plus tard</button></div></div>`;
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 300); };
  d.querySelector('[data-a="x"]').onclick = close;
  d.querySelector('[data-a="go"]').onclick = () => { close(); location.hash = '#/chat'; };
  document.body.appendChild(d);
  setTimeout(close, 15000);
}

/** Premiere ouverture : BetBot se presente (puis plus jamais automatiquement) */
function welcomeDuble() {
  try { if (localStorage.getItem('bs_welcomed')) return; localStorage.setItem('bs_welcomed', '1'); } catch { return; }
  const prev = state.chat || chatLoad();
  // discussion vide : la page BetBot affiche deja l'accueil ; sinon on l'ajoute a la suite
  state.chat = prev.length && prev[prev.length - 1].welcome ? prev : [...prev, { who: 'bot', html: welcomeHtml(), welcome: true }];
  chatSave(state.chat);
  state.speakWelcome = true;
  if (location.hash === '#/chat') viewChat(); else location.hash = '#/chat';
}

function chatHelp() {
  return `Voici tout ce que je peux faire pour toi${userName() ? ', ' + esc(userName()) : ''} :
    <ul class="small"><li>les <b>paris les plus sûrs</b> (aujourd'hui, demain, ce week-end…)</li>
    <li>un <b>coupon sur mesure</b> : « coupon de 20 matchs en 1N2 cote minimum 1,6 avec sous-coupons », « coupon cote 3 demain », « combiné de 10 en hockey » (1 à 30 sélections, foot, hockey, basket, tennis ou mixte)</li>
    <li>ou simplement « <b>fais-moi un coupon</b> » : je te pose quelques questions (sport, nombre, cote…) et je le construis avec toi</li>
    <li>l'<b>analyse d'un match</b> : « analyse Chelsea Arsenal », « pronostic du Barça »</li>
    <li>les <b>matchs pièges</b>, les <b>nuls probables</b>, le <b>BTTS</b>, le <b>tipster</b>, les <b>+1,5 buts</b>, les <b>-4,5 buts</b>, les <b>value bets</b></li>
    <li>un autre sport : « hockey », « basket », « tennis » ou « mixte »</li>
    <li><b>t'expliquer l'appli</b> : « comment créer mon coupon ? », « c'est quoi le 1N2 ? », « comment partager sur Betclic ? »</li></ul>`;
}
function chatGuide() {
  return `Avec plaisir${userName() ? ' ' + esc(userName()) : ''} ! Voici l'appli en bref 👇` + GUIDE.filter(g => g[3]).slice(0, 9).map(([, title, text, link]) =>
    `<div class="card chat-card"><b>${esc(title)}</b><div class="small">${esc(text.split('. ').slice(0, 2).join('. '))}${text.split('. ').length > 2 ? '.' : ''}</div><button class="btn sm secondary block" data-goto="${link[1]}" style="margin-top:6px">${esc(link[0])}</button></div>`).join('')
    + '<div class="small muted">Demande-moi les détails de n\'importe quelle rubrique, par exemple « comment marchent les sous-coupons ? ».</div>';
}

/** Ajoute une liste de paris a la reponse, avec un bouton pour tout mettre au coupon */
function chatPicksHtml(list, label = 'Tout ajouter au coupon') {
  if (!list.length) return '';
  const id = 'p' + Date.now() + Math.floor(Math.random() * 1000);
  (state.chatPicks ||= {})[id] = list;
  return `<div class="card chat-card">${list.map(c => selRow(c)).join('')}</div><button class="btn sm block" data-chatadd="${id}">＋ ${label}</button>`;
}

function chatProgress(done) {
  const el = document.querySelector('#chat-log .prog');
  if (el) el.textContent = `J'analyse les matchs… ${done} championnat${done > 1 ? 's' : ''} étudié${done > 1 ? 's' : ''}`;
}

// ---- BetBot intelligent : les questions que BetBot ne sait pas traiter partent vers Claude (API Anthropic)
// via le relais Cloudflare (la cle n'est jamais dans l'appli). Claude recoit les donnees calculees par l'appli
// et ne doit utiliser qu'elles pour les chiffres.
let relayUrl = null;
const claudeOn = () => { try { return localStorage.getItem('bs_claude') !== '0'; } catch { return true; } };
async function claudeReady() {
  if (!claudeOn()) return false;
  return loadRelay();
}
/** Adresse du relais Cloudflare (BetBot intelligent + scores en direct). */
async function loadRelay() {
  if (relayUrl === null) {
    relayUrl = '';
    const native = !!globalThis.Capacitor?.isNativePlatform?.();
    for (const u of native ? ['https://arnoduble.github.io/BetScoutAI/relay.json'] : ['relay.json', 'https://arnoduble.github.io/BetScoutAI/relay.json']) {
      try { const r = await fetch(u + '?t=' + Math.floor(Date.now() / 3600000), { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (j?.url) { relayUrl = j.url.replace(/\/$/, ''); break; } } } catch { /* suivant */ }
    }
  }
  return !!relayUrl;
}
const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html; d.querySelectorAll('button, .no-say, form').forEach(x => x.remove()); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
function claudeContext(all) {
  const now = Date.now(), soon = (all || state.topBySport?.foot?.entries || state.top?.entries || []).filter(e => e.fixture.date > now && e.fixture.date < now + 3 * DAY);
  const when = (t) => `${dayLabel(t)} ${tFmt.format(new Date(t))}`;
  const lg = (c) => leagueByCode(c)?.name || c;
  const lines = [`Date et heure : ${new Date().toLocaleString('fr-FR')}.`];
  if (userName()) lines.push(`Prénom du parieur : ${userName()}.`);
  const pend = store.bets.filter(b => b.status === 'pending').length;
  lines.push(`Paris en cours dans son Suivi : ${pend}. Sélections dans son coupon : ${store.coupon.length}.`);
  if (state.robot?.h) { const rs = robotState(state.robot.h), rl = (state.robot.h.log || []).at(-1);
    lines.push(`Robot BotBet (bankroll virtuelle gérée seule toutes les 3 h, gros favoris 75 %+ avec avantage seulement) : ${Math.round(rs.balance)} F (départ ${rs.start} F), ${rs.pending} coupon(s) en cours, ${rs.won} gagné(s), ${rs.lost} perdu(s).${rl ? ' Dernière décision : ' + rl.msg : ''}`); }
  const cands = candidates(soon);
  const safe = safest(cands, 0.75).slice(0, 12);
  if (safe.length) lines.push('Paris les plus sûrs (3 prochains jours) :\n' + safe.map(c => `- ${c.fixture.home} - ${c.fixture.away} (${lg(c.league)}, ${when(c.fixture.date)}) : ${c.market.label}, ${pct(c.market.p)} de chances, cote ${c.estimated ? 'estimée ~' : ''}${fmtOdds(c.odds)}`).join('\n'));
  // tous les matchs analyses : ceux de la periode demandee, sinon les 72 prochaines heures (format compact, 150 au plus)
  const win = state.ctxRange || { from: now, to: now + 3 * DAY };
  const m = (all || state.topBySport?.foot?.entries || state.top?.entries || []).filter(e => e.fixture.date > now && e.fixture.date >= win.from && e.fixture.date < win.to && (e.pred.final?.d != null || e.pred.final))
    .slice().sort((a, b) => a.fixture.date - b.fixture.date).slice(0, 150);
  if (m.length) lines.push(`Matchs analysés par l'appli (${m.length}${win.label ? ' ' + win.label : ' dans les 72 heures'}, probabilités IA 1 / N / 2, cotes bookmaker) :\n` + m.map(e => {
    const f = e.fixture, p = e.pred.final || {}, o = f.odds || {}, L = state.leagues[e.league];
    const inj = L ? injuriesFor(L, f) : null;
    const abs = inj ? ` ; absents ${f.home} : ${inj.home.filter(x => x.t === 'A').map(x => x.n).slice(0, 4).join(', ') || 'aucun'}, ${f.away} : ${inj.away.filter(x => x.t === 'A').map(x => x.n).slice(0, 4).join(', ') || 'aucun'}` : '';
    const probs = p.d != null ? `1 ${pct(p.h)} / N ${pct(p.d)} / 2 ${pct(p.a)}` : e.pred.ml ? `${pct(e.pred.ml.h)} / ${pct(e.pred.ml.a)}` : '';
    return `- ${f.home} - ${f.away} (${lg(e.league)}, ${when(f.date)}) : ${probs}${o.h ? `, cotes ${fmtOdds(o.h)}${o.d ? ' / ' + fmtOdds(o.d) : ''} / ${fmtOdds(o.a)}` : ''}${p.d >= 0.28 ? ', nul probable' : ''}${e.trap ? ', MATCH PIÈGE : ' + e.trap.reasons[0] : ''}${abs}`;
  }).join('\n'));
  try { const rq = requinLegs(candidates(soon), now, 3 * DAY).slice(0, 12);
    if (rq.length) lines.push('Petites cotes calibrées (mode Requin, 48 482 matchs testés ; « joue à » = cote minimum à exiger chez le bookmaker, en dessous c\'est une cote piège) :\n' + rq.map(l => `- ${l.home} - ${l.away} (${lg(l.league)}, ${when(l.date)}) : ${l.label}, ${pct(l.p)}, cote juste ${fmtOdds(1 / l.p)}, joue à ${fmtOdds(1.03 / l.p)} ou plus`).join('\n')); } catch { /* */ }
  const sc = topScorers(soon, 12, 'd');
  if (sc.length) lines.push('Joueurs les plus probables (chances de marquer / de faire une passe décisive / d\'être décisif) :\n' + sc.map(x => `- ${x.name} (${x.team}, ${x.f.home} - ${x.f.away}) : but ${pct(x.p)}, passe ${pct(x.pa)}, décisif ${pct(x.pd)}`).join('\n'));
  lines.push("Rubriques de l'appli : Matchs (fiches détaillées), Top IA (Créer mon coupon avec sous-coupons, 1N2, Buteurs, Tipster, C10, BTTS, Pièges, Coupons IA, Synthèse, Montante, MyCombi, Plus sûrs, Value), Analyse, Coupon (copier pour Betclic), Suivi, Réglages. BetBot sait aussi faire : « fais-moi un coupon », « coupon cote 10 », « combiné de 20 en 1N2 », « qui va marquer ? », « matchs pièges ».");
  return lines.join('\n\n').slice(0, 38000);
}
async function claudeAnswer(text, all, extra = '') {
  const hist = (state.chat || []).filter(m => !/typing/.test(m.html || '')).slice(-9, -1)
    .map(m => ({ role: m.who === 'me' ? 'user' : 'assistant', content: (m.who === 'me' ? m.text : plain(m.html || '')).slice(0, 1200) })).filter(m => m.content);
  const messages = [...hist, { role: 'user', content: text.slice(0, 1200) }];
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 45000);
    const r = await fetch(relayUrl + '/chat', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'ia-pronobet' }, body: JSON.stringify({ messages, context: (extra ? extra.slice(0, 2500) + '\n\n' : '') + claudeContext(all) }), signal: ctl.signal });
    clearTimeout(tm);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.text) return (j.text ? esc(j.text) + ' ' : '') + chatFallback(all || []);
    return esc(j.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n+/g, '<br>') + '<div class="small muted no-say" style="margin-top:6px">🧠 Réponse de BetBot intelligent (Claude), à partir des calculs de l\'appli.</div>';
  } catch {
    return chatFallback(all || []);
  }
}

// ---- questions guidees : BetBot construit le coupon avec toi (oui / non / nombre / cote)
const WZ_SPORTS = [['Football', 'foot'], ['Basket', 'basket'], ['Tennis', 'tennis'], ['Mixte', 'mixte']];
function wizardAsk() {
  const w = state.wiz, name = userName() ? ' ' + esc(userName()) : '';
  const q = (txt, chips) => `${txt}${chipsHtml(chips)}<div class="small muted no-say">Touche un bouton ou réponds par écrit. « Fais-le pour moi » pour mon choix, « annuler » pour arrêter.</div>`;
  switch (w.step) {
    case 'sport': return q(`Avec plaisir${name} ! On le construit ensemble 🛠️<br><b>Quel sport ?</b>`, WZ_SPORTS.map(x => x[0]));
    case 'n': return q(`<b>Combien de sélections veux-tu ?</b> (de 1 à ${MAX_SEL})`, ['1', '3', '5', '10', '20', '30']);
    case 'wantCote': return q('<b>Tu veux viser une cote totale précise ?</b>', ['Oui', 'Non']);
    case 'cote': return q('<b>Quelle cote totale veux-tu environ ?</b>', ['5', '10', '50', '100', '1000', '30 000']);
    case 'res': return q('<b>Uniquement des résultats 1N2</b> (victoire du favori, cote 1,60 ou plus, sans les matchs à risque de nul) ?', ['Oui', 'Non']);
    case 'period': return q('<b>Pour quand ?</b>', ['Aujourd\'hui', 'Demain', 'Dans les 48 h', 'Cette semaine']);
  }
  return '';
}
function wizardStart(Q) {
  const sp = parseSport(Q.q);
  state.wiz = { step: sp ? 'n' : 'sport', sport: sp, n: Q.n || null };
  if (sp) ensureTop(null, sp).catch(() => {}); // on prepare les matchs pendant les questions
  if (state.wiz.n) state.wiz.step = 'wantCote';
  return wizardAsk();
}
async function wizardStep(text) {
  const w = state.wiz, A = parseAnswer(text);
  if (/^(annule|stop|arrete|laisse tomber|quitter)/.test(A.q)) { state.wiz = null; return 'D\'accord, on arrête là 👍 Je reste disponible quand tu veux.'; }
  const again = (hint) => `${hint}<br>` + wizardAsk();
  switch (w.step) {
    case 'sport': {
      const sp = A.skip ? 'foot' : parseSport(A.q) || (/foot|soccer|ballon/.test(A.q) ? 'foot' : null);
      if (!sp) return null; // autre question : on y repond normalement
      w.sport = sp; ensureTop(null, sp).catch(() => {});
      w.step = w.n ? 'wantCote' : 'n'; return wizardAsk();
    }
    case 'n': {
      if (A.skip) { w.n = 5; w.step = 'wantCote'; return wizardAsk(); }
      if (!(A.num >= 1)) return /\d|coupon|combine|selection/.test(A.q) ? again('Donne-moi juste un nombre, par exemple 5 ou 20 🙂') : null;
      w.nAsked = Math.round(A.num); w.n = Math.min(MAX_SEL, w.nAsked);
      w.step = 'wantCote';
      return (w.nAsked > MAX_SEL ? `Je vais jusqu'à ${MAX_SEL} sélections au plus : je note ${MAX_SEL}.<br>` : '') + wizardAsk();
    }
    case 'wantCote': {
      if (A.num >= 1.2) { w.target = A.num; w.step = 'period'; return wizardAsk(); }
      if (A.yes) { w.step = 'cote'; return wizardAsk(); }
      if (A.no || A.skip) { w.step = ['foot', 'hockey', 'mixte'].includes(w.sport) && w.n > 1 ? 'res' : 'period'; return wizardAsk(); }
      return again('Réponds simplement par oui ou non 🙂');
    }
    case 'cote': {
      if (A.num >= 1.2) { w.target = A.num; w.step = 'period'; return wizardAsk(); }
      if (A.no || A.skip) { w.step = 'period'; return wizardAsk(); }
      return again('Donne-moi une cote, par exemple 10 ou 1 000 🙂');
    }
    case 'res': {
      if (A.yes) w.oneN2 = true; else if (!A.no && !A.skip) return again('Réponds par oui ou non 🙂');
      w.step = 'period'; return wizardAsk();
    }
    case 'period': {
      const per = periodRange(A.q);
      if (!per && !A.skip && !/48|deux jours|2 jours|peu importe|n importe|toujours|tout/.test(A.q)) return again('Choisis une période : aujourd\'hui, demain, 48 h ou cette semaine 🙂');
      state.wiz = null;
      const Q = { q: A.q, intent: 'coupon', n: w.n, nAsked: w.nAsked || w.n, target: w.target || null, markets: w.oneN2 ? '1n2' : null, minOdds: null };
      const sp = w.sport || 'foot', top = await ensureTop(chatProgress, sp), now = Date.now() + 5 * 60000;
      const recap = `C'est parti ! ${SPORT_NAME[sp] === 'tous les sports' ? 'Mixte (tous les sports)' : SPORT_NAME[sp][0].toUpperCase() + SPORT_NAME[sp].slice(1)} · ${w.n} sélection${w.n > 1 ? 's' : ''}${w.target ? ` · cote visée ~${w.target.toLocaleString('fr-FR')}` : ''}${w.oneN2 ? ' · 1N2' : ''} · ${per ? per.label : 'dans les 48 h'} :<br>`;
      return recap + chatCoupon(Q, top.entries.filter(e => e.fixture.date > now), per, sp, now);
    }
  }
  state.wiz = null; return null;
}

// ---------- Lecture d'une capture de coupon ----------
/** Reduit l'image (1600 px max, JPEG) puis l'envoie au relais, qui renvoie le coupon en texte. */
// Programme de matchs lu sur une capture (liste d'un bookmaker) : analyse de chaque match + coupons proposes
function parseGrilleText(text) {
  if (!/^\s*grille( loto ?foot)?\s*!/i.test(text)) return null;
  const out = [];
  for (const ln of text.split(/\n/)) { const m = ln.match(/^\s*\d+[.)]\s*(.+?)\s+-\s+(.+?)\s*$/); if (m) out.push({ home: m[1].trim(), away: m[2].trim() }); }
  return out.length ? out : null;
}
/** Grille Loto Foot envoyée par l'utilisateur : 1, N ou 2 sur chaque match imposé. */
async function chatGrilleMine(list) {
  const top = await ensureTop(chatProgress, 'foot'), now = Date.now() - 10 * 60000;
  const pool = top.entries.filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date < now + 7 * DAY);
  const rows = list.map(m => { const fx = pool.map(e => e.fixture), q = `${m.home} ${m.away}`;
    let f = findFixture(q, fx) || findFixture(q, fx, { fuzzy: true });
    if (f && !(sameClub(f.home, m.home) || sameClub(f.away, m.away) || findFixture(m.home, [f], { fuzzy: true }))) f = null;
    return { m, e: f && pool.find(x => x.fixture === f) }; });
  const ents = [...new Set(rows.filter(r => r.e).map(r => r.e))];
  const g = buildFixedGrille(ents);
  if (!g) return `🔢 J'ai lu ${list.length} matchs sur ta grille, mais je n'en retrouve aucun dans mes données (championnats non suivis ou matchs pas encore programmés).`;
  state.myGrille = g;
  const byKey = new Map(g.legs.map(l => [l.key, l]));
  let h = `🔢 <b>Ta grille de ${list.length} matchs</b> : ${g.draws} nuls ciblés, ${g.wins} victoires.`
    + (g.fewDraws ? `<br><span class="small">⚠️ Seulement ${g.draws} match(s) avec un vrai risque de nul (28 % ou plus) : je n'invente pas de nuls.</span>` : '')
    + `<div class="card chat-card">` + rows.map((r, i) => { const l = r.e && byKey.get(r.e.key);
      return `<div class="row" style="justify-content:space-between;gap:6px;padding:3px 0"><span class="grow small">${i + 1}. ${esc(r.m.home)} - ${esc(r.m.away)}</span>`
        + (l ? `<span class="small" style="text-align:right"><b style="color:${l.pick === 'X' ? '#b7791f' : 'var(--accent)'}">${l.pick === 'X' ? 'N' : l.pick}</b> ${pct(l.p)}${l.dbl ? ` · sécurisé <b>${l.dbl === '1X' ? '1N' : l.dbl === 'X2' ? 'N2' : l.dbl}</b>` : ''}</span>` : `<span class="small muted">non analysé</span>`) + `</div>`; }).join('') + `</div>`
    + `<div class="small">L'IA attend environ <b>${g.exp.toFixed(1)} bons sur ${g.legs.length}</b> analysés. Tout juste : 1 fois sur ${Math.round(1 / Math.max(g.pAll, 1e-9)).toLocaleString('fr-FR')} · sécurisée : 1 fois sur ${Math.round(1 / Math.max(g.pSec, 1e-9)).toLocaleString('fr-FR')}.</div>`
    + (rows.some(r => !r.e) ? `<div class="small muted">Pour les matchs non analysés, choisis toi-même (championnat non suivi ou match pas encore programmé).</div>` : '')
    + `<button class="btn block secondary" data-mygrille="1" style="margin-top:8px">📈 Suivre cette grille dans Suivi</button>`;
  return h;
}
function parseProgramme(text) {
  if (!/^\s*programme du jour/i.test(text)) return null;
  const out = [];
  for (const ln of text.split(/\n/)) {
    const m = ln.match(/^\s*\d+[.)]\s*(.+?)\s+-\s+(.+?)\s*(?:\(([^)]*)\))?\s*(?:\|\s*([\d.,]*)\s*\|\s*([\d.,]*)\s*\|\s*([\d.,]*))?\s*$/);
    if (m) out.push({ home: m[1].trim(), away: m[2].trim(), time: (m[3] || '').trim(), odds: [m[4], m[5], m[6]].map(x => parseFloat(String(x || '').replace(',', '.')) || null) });
  }
  return out.length ? out : null;
}
async function chatProgramme(list) {
  const top = await ensureTop(chatProgress, 'foot'), now = Date.now() - 10 * 60000;
  const pool = top.entries.filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date < now + 4 * DAY);
  const found = [], miss = [];
  for (const m of list) {
    const fx = pool.map(e => e.fixture), q = `${m.home} ${m.away}`;
    let f = findFixture(q, fx) || findFixture(q, fx, { fuzzy: true });
    if (f && !(sameClub(f.home, m.home) || sameClub(f.away, m.away) || findFixture(m.home, [f], { fuzzy: true }))) f = null;
    const e = f && pool.find(x => x.fixture === f);
    if (e && !found.includes(e)) found.push(e); else if (!e) miss.push(m);
  }
  let h = `📸 <b>J'ai lu ${list.length} match${list.length > 1 ? 's' : ''} sur ta capture</b> et j'en ai reconnu <b>${found.length}</b> dans mes données.`;
  if (!found.length) return h + `<br><br>Je ne retrouve aucun de ces matchs : ils ne sont peut-être pas dans les championnats suivis, ou pas dans les 4 prochains jours. Essaie une capture plus nette, ou demande-moi « tous les matchs de ce soir ».`;
  found.sort((a, b) => a.fixture.date - b.fixture.date);
  h += `<div class="card chat-card">${found.map(e => { const fp = e.pred.final, mt = matchType(e.pred, e.fixture.odds || {}), dg = disagreement(e.pred), L = leagueByCode(e.league) || { flag: '⚽' };
    const best = fp ? [['1', fp.h], ['N', fp.d], ['2', fp.a]].sort((a, b) => b[1] - a[1])[0] : null;
    return `<div class="sel" data-open="${esc(e.league + '§' + e.key)}" style="cursor:pointer"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${L.flag || ''} ${esc(dayLabel(e.fixture.date))} ${tFmt.format(new Date(e.fixture.date))}${mt ? (mt.type === 'ferme' ? ' · 🔒 fermé' : ' · 🔓 ouvert') : ''}${dg ? ' · ⚖️' : ''}${e.pred.retour ? ' · 🔁' : ''}</div>
      <div class="ellipsis"><b>${esc(short(e.fixture.home))}</b> - <b>${esc(short(e.fixture.away))}</b></div></div>${fp ? `<div class="small" style="text-align:right;flex:none">1 ${pct(fp.h)} · N ${pct(fp.d)} · 2 ${pct(fp.a)}<br><b>${best[0] === 'N' ? 'nul' : best[0]}</b> favori</div>` : ''}</div>`; }).join('')}</div>`;
  if (miss.length) h += `<div class="small muted">Non reconnus (pas analysés) : ${miss.slice(0, 15).map(m => esc(m.home + ' - ' + m.away)).join(', ')}${miss.length > 15 ? '…' : ''}.</div>`;
  h += `<div style="margin-top:10px">` + chatProfiles('all', '', [], null, Date.now(), { ents: found, label: 'de ta capture' }).replace(/^[^<]*?oici/, 'Voici') + `</div>`;
  return h;
}
async function readCouponImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Image illisible')); i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', 0.85);
    const r = await fetch(relayUrl + '/ocr', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'ia-pronobet' }, body: JSON.stringify({ image: data }) });
    const j = await r.json().catch(() => ({}));
    if (j.error === 'rate') throw new Error('Trop de captures cette heure-ci, réessaie plus tard');
    if (!r.ok || j.error) throw new Error('Lecture impossible pour le moment, réessaie');
    return j.text || '';
  } finally { URL.revokeObjectURL(url); }
}

// ---- coupon colle dans le chat : on le refait en double chance / BTTS / plus-moins de buts
// Coupon colle ou photographie : corners et buteurs analyses a part, le reste refait en double chance / BTTS / buts
async function chatRecoupon(legs) {
  const kinds = legs.map(specialKind), spec = legs.filter((l, i) => kinds[i]), rest = legs.filter((l, i) => !kinds[i]);
  if (!spec.length) return chatRecouponBase(legs);
  const top = await ensureTop(chatProgress, 'foot'), now = Date.now() - 3 * 3600000;
  const all = top.entries.filter(e => !e.pred.sport && e.fixture.date > now);
  const V = { ok: ['✅', 'À garder'], value: ['💰', 'Risqué mais bien payé'], risk: ['⚠️', 'Trop risqué pour sa cote'] };
  let h = `🔎 <b>Analyse de tes ${spec.length} pari${spec.length > 1 ? 's' : ''} corners / buteurs</b> (calculs de l'appli, sans deviner) :<div class="card chat-card">`;
  let pAll = 1, oAll = 1, n = 0;
  for (const l of spec) {
    const e = matchLeg(l, all), name = `${esc(l.home)} - ${esc(l.away)}`;
    const head = `<div style="margin:6px 0"><b>${name}</b><br><span class="small">Ton pari : ${esc(l.pick || l.market)}${l.odds ? ' @ ' + fmtOdds(l.odds) : ''}</span>`;
    if (!e) { h += `${head}<div class="small muted">🔍 Match introuvable dans mes données (championnat non suivi ou date différente) : pas d'avis.</div></div>`; continue; }
    const L = state.leagues[e.league], f = e.fixture;
    if (specialKind(l) === 'corner') {
      const ec = expectedCorners(L?.corners, f.home, f.away);
      const c = cornerProb({ ...l, home: f.home, away: f.away }, ec, (t) => /corners?\s/i.test(l.pick + ' ' + l.market) && new RegExp(String(t).split(' ')[0], 'i').test(l.pick + ' ' + l.market));
      if (!c) { h += `${head}<div class="small muted">${ec ? 'Ligne de corners illisible' : "Pas de statistiques de corners pour ce championnat"} : pas d'avis.</div></div>`; continue; }
      const v = verdict(c.p, l.odds, 0.70), safer = v.k !== 'ok' ? saferCornerLine(c) : null;
      h += `${head}<div class="small">🚩 Corners attendus : ${esc(short(f.home))} ${ec.ch.toFixed(1).replace('.', ',')} · ${esc(short(f.away))} ${ec.ca.toFixed(1).replace('.', ',')} (total ${(ec.ch + ec.ca).toFixed(1).replace('.', ',')})<br>
        🤖 IA : <b>${pct(c.p)}</b>${v.bk ? ` · 🏦 bookmaker ~${pct(v.bk)}` : ''} → ${V[v.k][0]} <b>${V[v.k][1]}</b>
        ${safer ? `<br>👉 Plus sûr : <b>${c.over ? '+' : '-'} de ${String(safer.line).replace('.', ',')} corners${c.side ? ' ' + esc(short(c.side === 'h' ? f.home : f.away)) : ''}</b> (${pct(safer.p)})` : ''}</div></div>`;
      if (v.k === 'ok' && l.odds) { pAll *= c.p; oAll *= l.odds; n++; }
    } else {
      const sc = scorers(L, f, e.pred), s = findScorer(l.pick || l.market, sc);
      if (!s) { h += `${head}<div class="small muted">${sc ? "Joueur introuvable parmi les titulaires probables (blessé, remplaçant ou nom différent) : prudence." : 'Pas de statistiques de joueurs pour ce championnat (coupes comprises) : pas d\'avis.'}</div></div>`; continue; }
      const v = verdict(s.p, l.odds, 0.40), best = [...sc.home, ...sc.away].sort((a, b) => b.p - a.p)[0];
      h += `${head}<div class="small">⚽ ${esc(s.name)} : ${s.goals} but${s.goals > 1 ? 's' : ''} cette saison${s.sure ? ' · titulaire confirmé' : ''}<br>
        🤖 IA : <b>${pct(s.p)}</b> de marquer${v.bk ? ` · 🏦 bookmaker ~${pct(v.bk)}` : ''} → ${V[v.k][0]} <b>${V[v.k][1]}</b>
        ${best && best !== s && best.p > s.p + 0.05 ? `<br>👉 Buteur le plus probable du match : <b>${esc(best.name)}</b> (${pct(best.p)}, cote juste ~${fmtOdds(1 / best.p)})` : ''}</div></div>`;
      if (v.k !== 'risk' && l.odds) { pAll *= s.p; oAll *= l.odds; n++; }
    }
  }
  h += `</div>`;
  if (n > 1) h += `<div class="small">Les ${n} paris corners/buteurs à garder ensemble : cote ${fmtOdds(oAll)} · chance ~${pct(pAll, 1)}.</div>`;
  h += `<div class="small muted" style="margin-top:4px">Un buteur dépasse rarement 50 % : même un bon choix perd souvent. Les corners varient beaucoup d'un match à l'autre.</div>`;
  if (rest.length) h += `<div style="margin-top:12px">` + await chatRecouponBase(rest) + `</div>`;
  return h;
}
// 🔎 Detecteur de cotes trompeuses : chaque cote du coupon comparee a la vraie chance calculee par BotBet
const OV = { value: ['💰', 'Cote généreuse', 'le bookmaker paie plus que la vraie chance'], fair: ['✅', 'Cote juste', 'marge normale du bookmaker'], trap: ['⚠️', 'Cote piège', 'il paie trop peu pour le risque'] };
function oddsReadingHtml(legs, all) {
  const rows = [], read = [];
  for (const l of legs) {
    const e = matchLeg(l, all), lm = e && legMarket(l, e.pred, e.fixture.odds || {}, e.league);
    const head = `<b>${esc(l.home)} - ${esc(l.away)}</b><br><span class="small">Ton pari : ${esc([l.market, l.pick].filter(Boolean).join(' : '))}${l.odds ? ' @ <b>' + fmtOdds(l.odds) + '</b>' : ''}</span>`;
    if (!e) { rows.push(`${head}<div class="small muted">🔍 Match introuvable (déjà joué, championnat non suivi ou nom différent).</div>`); continue; }
    if (!lm) { rows.push(`${head}<div class="small muted">Je ne sais pas encore lire ce type de pari.</div>`); continue; }
    const v = oddsVerdict(lm.p, l.odds);
    if (v.k) read.push({ p: lm.p, odds: l.odds, k: v.k });
    rows.push(`${head}<div class="small">🤖 ${esc(lm.label)} : <b>${pct(lm.p)}</b>${lm.why ? ` <span style="color:var(--accent)">(${esc(lm.why)})</span>` : ''} · cote juste ${fmtOdds(v.fair)} · <b>joue à ${fmtOdds(v.min)} ou plus</b>${v.k ? `<br>${OV[v.k][0]} <b>${OV[v.k][1]}</b> : ${OV[v.k][2]}` : ''}</div>`);
  }
  if (!rows.length) return '';
  let h = `🔎 <b>Lecture des cotes de ton coupon</b> : la cote du bookmaker comparée à la vraie chance calculée par BotBet.<div class="card chat-card">${rows.map(x => `<div style="margin:6px 0">${x}</div>`).join('')}</div>`;
  if (read.length) {
    const p = read.reduce((a, x) => a * x.p, 1), ret = read.reduce((a, x) => a * x.p * x.odds, 1), traps = read.filter(x => x.k === 'trap').length;
    h += `<div class="small">📊 Sur les ${read.length} pari${read.length > 1 ? 's' : ''} lus : chance que tout passe <b>${p >= 0.001 ? pct(p, 1) : '1 sur ' + Math.round(1 / p).toLocaleString('fr-FR')}</b> · pour 1 000 F misés, tu récupères en moyenne <b>${money(Math.round(1000 * ret))}</b>${traps ? ` · <b>${traps} cote${traps > 1 ? 's' : ''} piège${traps > 1 ? 's' : ''}</b> à retirer` : ''}.</div>`;
    if (read.length >= 8) h += `<div class="small muted">Plus le coupon est long, plus la marge du bookmaker s'additionne : garde 2 à 5 sélections.</div>`;
  }
  return h + '<div style="margin-top:12px"></div>';
}
async function chatRecouponBase(legs) {
  const top = await ensureTop(chatProgress, 'foot'), now = Date.now() + 5 * 60000;
  const all = top.entries.filter(e => e.fixture.date > now && !e.pred.sport);
  const r = rebuildCoupon(legs, all);
  const name = (l) => `${esc(l.home)} - ${esc(l.away)}`;
  let h = oddsReadingHtml(legs, all) + `🔁 <b>J'ai analysé ton coupon de ${legs.length} match${legs.length > 1 ? 's' : ''}.</b> Pour chaque match, je garde le pari le plus probable entre double chance, les deux marquent et plus/moins de buts, avec une cote d'au moins ${fmtOdds(RECOUPON_MIN_ODDS)}.`;
  if (r.kept.length) {
    h += `<div class="card chat-card">` + r.kept.map(k => `<div class="small" style="margin:4px 0"><b>${name(k.leg)}</b><br>${k.leg.pick ? `Ton choix : ${esc(k.leg.pick)}${k.origP != null ? ` (${pct(k.origP)})` : ''} → ` : ''}<b>${esc(k.cand.market.label)}</b> · ${pct(k.cand.market.p)} · cote ${k.cand.estimated ? '~' : ''}${fmtOdds(k.cand.odds)}</div>`).join('') + `</div>`;
    h += `🎫 <b>Nouveau combiné de ${r.kept.length} sélection${r.kept.length > 1 ? 's' : ''}</b> · cote ${r.kept.some(k => k.cand.estimated) ? '~' : ''}<b>${fmtOdds(r.odds)}</b> · chance de passer <b>${r.p >= 0.001 ? pct(r.p, 1) : '1 sur ' + Math.round(1 / r.p).toLocaleString('fr-FR')}</b>`
      + (r.origOdds > 1 ? ` (ton coupon d'origine : cote ${fmtOdds(r.origOdds)}).` : '.');
    h += chatPicksHtml(r.kept.map(k => k.cand), 'Mettre ce nouveau coupon dans mon coupon');
    if (r.kept.some(k => k.cand.estimated)) h += `<div class="small muted">~ = cote estimée par l'IA : vérifie la vraie cote chez ton bookmaker.</div>`;
  } else h += `<br><br>Aucun match de ton coupon ne passe mes critères : je ne peux pas te proposer de nouveau coupon.`;
  if (r.dropped.length) h += `<div class="small" style="margin-top:6px">❌ <b>Retiré${r.dropped.length > 1 ? 's' : ''}, trop incertain${r.dropped.length > 1 ? 's' : ''}</b> (aucun pari à ${pct(0.65)} ou plus avec une cote ≥ ${fmtOdds(RECOUPON_MIN_ODDS)}) : ${r.dropped.map(d => name(d.leg)).join(', ')}.</div>`;
  if (r.missing.length) h += `<div class="small" style="margin-top:6px">🔍 <b>Introuvable${r.missing.length > 1 ? 's' : ''}, retiré${r.missing.length > 1 ? 's' : ''}</b> (championnat non suivi, match déjà commencé ou nom inconnu) : ${r.missing.map(name).join(', ')}.</div>`;
  return h + `<div class="small muted" style="margin-top:6px">Les probabilités sont calculées match par match : aucun coupon n'est sûr à 100 %. Mise seulement ce que tu peux perdre.</div>`;
}

async function chatAnswer(text) {
  // dictee vocale : « République match » -> « rubrique matchs »
  text = text.replace(/r[ée]publique(?=\s*(des\s+)?match)/gi, 'rubrique');
  if ((/\bmontante\b.*(p[eè]re|famille)/i.test(text) || /^\s*(la )?montante\s*\??\s*$/i.test(text)) && !parseCouponText(text)) return chatMontante();
  if (/p[eè]re de famille|coupon du jour/i.test(text)) return chatPdf();
  if (/\brobot\b|bankroll (du |de l.)?(robot|assistant|ia)/i.test(text)) return chatRobot();
  if (/grosses? cotes?|coupons? longs?|style fifi/i.test(text) && !parseCouponText(text)) return chatLong(text);
  if (/requin|petites? cotes|cotes? basses?|type fifi/i.test(text) && !parseCouponText(text)) return chatRequin(text);
  if (/bilan de l.?ia|journal des pronos|fiabilit[ée] de l.?ia|taux de r[ée]ussite de l.?ia/i.test(text)) return '📊 Le bilan de mes pronostics, enregistrés avant chaque match et comparés aux vrais résultats : <a href="#/bilan">ouvrir le bilan</a>.';
  if (/d[eé]saccord|pas d.accord avec (le )?bookmaker|ia contre (le )?bookmaker/i.test(text)) return '⚖️ Les matchs où l\'IA et le bookmaker ne sont pas d\'accord, avec le bilan de qui a raison : <a href="#/desaccord">ouvrir la rubrique</a>.';
  if (/double chance ou (pas de )?nul|pas de nul ou double chance|r[eè]gle (dc|double chance|12)|1x ou 12|12 ou 1x/i.test(text)) return '🧭 Pour chaque match, je choisis entre la double chance du favori et « pas de nul » selon notre étude sur 24 373 matchs : <a href="#/regle">ouvrir la rubrique</a>.';
  if (/coupons? (du|de ce|ce) (week.?end|we)\b|coupons? week.?end/i.test(text)) return chatWeekend();
  const grl = parseGrilleText(text);
  if (grl) { state.wiz = null; return chatGrilleMine(grl); }
  const prog = parseProgramme(text);
  if (prog) { state.wiz = null; return chatProgramme(prog); }
  const legs = parseCouponText(text);
  if (legs) { state.wiz = null; return chatRecoupon(legs); }
  if (/r[ée]sultats?(?! exact)|qui a gagn|a fait combien|ont fait combien|score final|scores? (d'hier|de la veille|d'aujourd'hui|du match|de ce soir|en direct)|c'est termin|matchs? termin/i.test(text) && !/r[ée]sultat du match \(t/i.test(text)) return chatResults(text);
  if (state.wiz) { const r = await wizardStep(text); if (r != null) return r; state.wiz = null; }
  const Q = parseQuery(text), q = Q.q;
  // coupons buteurs / passeurs / cartons
  const spk = /coupon|combin|ticket|propos|fais|donne|veux/.test(q) && (/\bbuteurs?\b|qui (va )?marquer/.test(q) ? 'scorer' : /\bpasseurs?\b|passes? decisives?/.test(q) ? 'assist' : /\bcartons?\b|jaunes?\b|agressi/.test(q) ? 'cards' : null);
  // coupons Safe / Standard / Ambitieux / Millionnaire (methode des coupons du week-end) ou propositions de jeux
  const prof = spk ? null : /sur 70|70 ?%|7 fois sur 10/.test(q) && /coupon|combin|ticket|jeu|jouer|propos|fais|donne|veux/.test(q) ? 'sur70'
    : /millionnaire|ambitieux|\bsafe\b|\bstandard\b/.test(q) && /coupon|combin|ticket|jeu|jouer|propos|fais|donne|veux/.test(q) ? (q.match(/millionnaire|ambitieux|safe|standard/) || [])[0]
    : /propos\w* (moi |nous )?(des |de )?(jeux|coupons)|jeux de coupons?|des coupons pour|quels? coupons?/.test(q) ? 'all'
    // « fais-moi un coupon » sans precision : pas de questions, directement les propositions (le pas a pas reste sur « coupon sur mesure »)
    : Q.intent === 'coupon' && Q.ask && !/sur mesure|personnalis|pas a pas|etape/.test(q) ? 'all' : null;
  if (Q.intent === 'coupon' && Q.ask && !prof && !spk) return wizardStart(Q);
  if (Q.intent !== 'unknown') state.chatMiss = 0;
  if (Q.intent === 'name') { try { localStorage.setItem('bs_name', Q.name); } catch { /* */ } return `<b>Enchanté, ${esc(Q.name)} ! 🤝 Comment puis-je t'aider ?</b>` + helpChips(); }
  if (Q.intent === 'guide') return chatGuide();
  if (Q.intent === 'hello') return userName() ? `${hello()} ${esc(userName())} ! 😊 Content de te retrouver. Qu'est-ce que je peux faire pour toi aujourd'hui ?` + chipsHtml(CHAT_SUGGEST.slice(0, 4)) : welcomeHtml();
  if (Q.intent === 'about') return welcomeHtml();
  if (Q.intent === 'whatsapp') return `Voici le lien de ma chaîne WhatsApp : tu y trouveras les pronos et les nouveautés de l'appli.<a class="btn block wa" href="${WHATSAPP_URL}" target="_blank" rel="noopener">${WA_ICON} Rejoindre la chaîne WhatsApp</a>`;
  if (Q.intent === 'thanks') return `Avec plaisir${userName() ? ' ' + esc(userName()) : ''} ! 🍀 Je reste là si tu as besoin. Et n'oublie pas : mise seulement ce que tu peux te permettre de perdre.`;
  if (Q.intent === 'glossary') {
    const g = glossaryFor(q);
    if (g) return glossHtml(g);
    if (await claudeReady()) return claudeAnswer(text);
    return chatGuide();
  }
  const TEST_MSG = (w) => `🧪 Les ${w} sont <b>en test</b> depuis le 29/12 : je ne les propose plus tant que leurs résultats ne sont pas prouvés. Je te conseille plutôt le <a href="#/pdf">coupon du père de famille</a> ou les coupons <a href="#/weekend">Sûr 70 % et Safe</a>.`;
  if (parseSport(q) === 'hockey') return TEST_MSG('pronostics hockey');
  if (spk === 'scorer' || spk === 'assist') return TEST_MSG('coupons buteurs et passeurs');
  const sportFavs = new Set(store.settings.favorites.filter(c => leagueByCode(c)?.sport && leagueByCode(c).sport !== 'hockey'));
  const implicit = !parseSport(q) && sportFavs.size > 0;
  const sp = parseSport(q) || (implicit ? 'mixte' : 'foot');
  const per = periodRange(q);
  const top0 = await ensureTop(chatProgress, sp);
  // sport non precise : football + seulement les ligues des autres sports cochees dans Reglages
  const top = implicit ? { ...top0, entries: top0.entries.filter(e => !e.pred.sport || sportFavs.has(e.league)) } : top0;
  const loadFail = (top0.failed || []).filter(c => leagueByCode(c)?.sport && (!implicit || sportFavs.has(c)));
  // questions de reflexion (pourquoi, est-ce que je peux, que penses-tu, conseille-moi...) : BetBot intelligent
  if (/\b(pourquoi|est.?ce que|que penses|qu en penses|tu penses|tu crois|dois.?je|je dois|je peux|puis.?je|peut.?on|conseille|explique|comment ca se fait|c est normal|tu ferais|tu me conseilles|vaut.?il|faut.?il|risque|strategie|gerer|bankroll|perdu|perdre)\b/.test(q)
      && !Q.subs && !prof && !spk && !(Q.intent === 'coupon' && (Q.n || Q.target)) && await claudeReady()) {
    const nowF = Date.now() + 5 * 60000, fx = top.entries.filter(e => e.fixture.date > nowF);
    const f = findFixture(text, fx.map(e => e.fixture)) || findFixture(text, fx.map(e => e.fixture), { fuzzy: true });
    const extra = f ? 'Match dont parle le parieur (analyse de l\'appli) : ' + plain(chatMatch(fx.find(e => e.fixture === f))) : '';
    state.ctxRange = per; try { return await claudeAnswer(text, fx, extra); } finally { state.ctxRange = null; }
  }
  const now = Date.now() + 5 * 60000;
  const all = top.entries.filter(e => e.fixture.date > now);
  if (prof) return chatProfiles(prof, q, all, per, now);
  if (spk) return chatPlayerCoupon(spk, q, all, per, now, Q.n);
  // liste complete des matchs (calculee par l'appli, sans Claude), puis un coupon propose sur ces matchs
  if (/\b(tous|toutes) les (matchs?|affiches|rencontres)\b|\b(la )?liste des? (matchs?|affiches|rencontres)\b|\brubrique matchs?\b|\bquels? (sont les )?matchs? (il y a|ya|de|d|du|ce|cet|aujourd)/.test(q) && !Q.n && !Q.target) return chatList(q, all, per, sp, now);
  // « les matchs d'aujourd'hui », « matchs de demain », « les matchs des 48 h » : la liste complete analysee par l'appli
  if (/^(donne|montre|affiche|liste|dis|envoie|je veux|c est quoi)?\s*(moi )?(tous )?(les )?(matchs?|affiches|rencontres) (d aujourd ?hui|du jour|de demain|d apres[- ]demain|de ce soir|ce soir|du week ?end|de ce week ?end|des? (48|72) ?h(eures)?|des? (2|3|deux|trois) (prochains )?jours|de la semaine)\b/.test(q)
    && !/coupon|combin|ticket|surs?\b|safe|btts|buts|nul|piege/.test(q) && !Q.n && !Q.target) return chatList(q, all, per, sp, now);
  // analyse d'un match cite
  if (Q.intent === 'score') {
    const fx = all.map(e => e.fixture), f = findFixture(text, fx) || findFixture(text, fx, { fuzzy: true });
    if (f) return chatScores([all.find(e => e.fixture === f)], null);
  }
  if (!['traps', 'btts', 'value', 'tipster', 'coupon', 'bttsn', 'antinul', 'score'].includes(Q.intent) || Q.intent === 'unknown') {
    const fx = all.map(e => e.fixture);
    const f = findFixture(text, fx) || (/prono|analyse|match|contre|\bvs\b|joue|gagne/.test(q) ? findFixture(text, fx, { fuzzy: true }) : null);
    if (f) return chatMatch(all.find(e => e.fixture === f));
  }
  if (Q.intent === 'unknown') {
    const f = findFixture(text, all.map(e => e.fixture)) || findFixture(text, all.map(e => e.fixture), { fuzzy: true });
    if (f) return chatMatch(all.find(e => e.fixture === f));
    const g = glossaryFor(q);
    if (g) return glossHtml(g);
    if (await claudeReady()) return claudeAnswer(text, all);
    return chatFallback(all);
  }
  if (Q.intent === 'help') return chatHelp();
  if (Q.intent === 'buteurs') {
    const range = per || { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' };
    const ents = all.filter(e => e.fixture.date >= range.from && e.fixture.date < range.to);
    const mode = Q.playerMode || 'g', M = PMODES[mode];
    const list = topScorers(ents, Q.n || 8, mode);
    if (!list.length) return cantDo(`te donner de ${M.label.toLowerCase()} ${esc(range.label)} : je n'ai pas encore les statistiques des joueurs pour ces matchs (elles arrivent une fois par jour, championnats nationaux de football).`, 'les paris les plus sûrs :' + chipsHtml(['Les paris les plus sûrs aujourd\'hui']));
    const sels = list.map(x => scorerSel(x.league, x.f, x, mode));
    const id = 'p' + Date.now();
    (state.chatPicks ||= {})[id] = sels.map(x => ({ key: x.matchKey, league: x.league, fixture: { home: x.home, away: x.away, date: x.date }, market: { id: x.marketId, label: x.label, p: x.p }, odds: x.odds, estimated: true, _sel: x }));
    const both = list.slice(0, Q.n || 3).reduce((a, x) => a * x[M.key], 1);
    const what = mode === 'g' ? 'de marquer' : mode === 'a' ? 'de faire une passe décisive' : 'd\'être décisif (but ou passe)';
    return `⚽ <b>${M.label} les plus probables</b> ${esc(range.label)} (modèle testé : bien calibré) :` + list.map(x => `<div class="card chat-card" data-open="${esc(x.league + '§' + matchKey(x.league, x.f))}"><b>${esc(x.name)}</b> <span class="small muted">(${esc(short(x.team))}) ${esc(short(x.f.home))} - ${esc(short(x.f.away))}, ${esc(dayLabel(x.f.date))}</span><div class="small">${pct(x[M.key])} de chances ${what} · cote estimée ~${fmtOdds(scorerOdds(x[M.key]))} · ${x.goals} but${x.goals > 1 ? 's' : ''}, ${x.assists} passe${x.assists > 1 ? 's' : ''} cette saison</div></div>`).join('')
      + `<button class="btn sm block" data-chatadd="${id}">＋ Les ajouter au coupon</button><div class="small muted">Un coupon des ${Math.min(list.length, Q.n || 3)} premiers aurait ${pct(both, 1)} de chances de passer : les paris sur les joueurs, c'est risqué.</div>`
      + chipsHtml(['Qui va marquer ?', 'Les meilleurs passeurs', 'Les joueurs décisifs'].filter(t => !(mode === 'g' && /marquer/.test(t) || mode === 'a' && /passeurs/.test(t) || mode === 'd' && /décisifs/.test(t))));
  }
  if (Q.intent === 'coupon') return chatCoupon(Q, all, per, sp, now, loadFail);
  let range = per || { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' };
  let entries = all.filter(e => e.fixture.date >= range.from && e.fixture.date < range.to);
  const sportTxt = sp !== 'foot' ? ` (${SPORT_NAME[sp]})` : '';
  let pre = '';
  if (!entries.length) {
    const wide = { from: now, to: now + 7 * DAY, label: 'sur les 7 prochains jours' };
    const e7 = all.filter(e => e.fixture.date >= wide.from && e.fixture.date < wide.to);
    if (!e7.length && loadFail.length) return loadFailMsg(loadFail);
    if (!e7.length) return cantDo(`te répondre : il n'y a aucun match à venir${sportTxt} dans tes championnats pour l'instant.`,
      `d'ajouter des championnats dans ⚙️ Réglages, ou de regarder un autre sport :` + chipsHtml(['Pronos NBA demain', 'Les paris les plus sûrs en mixte']));
    pre = cantDo(`te répondre ${esc(range.label)} : il n'y a aucun match${sportTxt} à ce moment-là.`, `les matchs ${wide.label} :`);
    range = wide; entries = e7;
  }
  const where = `${range.label}${sportTxt}`;
  const cands = candidates(entries);
  return pre + listAnswer(Q, entries, cands, where, sp);
}

// ---- BTTS oui / non a la demande : les matchs les plus probables (cote >= 1,25)
function chatBttsList(cands, id, Q, where, strict) {
  const yes = id === 'BTTS_Y', n = Q.n || 5;
  strict = strict.filter(c => c.odds >= 1.25);
  const seen = new Set(strict.map(c => c.key));
  const more = cands.filter(c => c.market.id === id && c.odds >= 1.25 && c.market.p >= 0.55 && !seen.has(c.key)).sort((a, b) => b.market.p - a.market.p);
  const list = [...strict, ...more].slice(0, n);
  if (!list.length) return cantDo(`te trouver de « les deux équipes marquent : ${yes ? 'Oui' : 'Non'} » à 55 % ou plus ${esc(where)}.`, `de demander ${yes ? '« plus de 1,5 buts »' : '« moins de 2,5 buts »'} :` + chipsHtml([yes ? 'Plus de 1,5 buts ce week-end' : 'BTTS oui ce week-end']));
  const both = list.reduce((a, c) => a * c.market.p, 1), odds = list.reduce((a, c) => a * c.odds, 1);
  return `${yes ? '⚽⚽' : '🧱'} <b>Les deux équipes marquent : ${yes ? 'Oui' : 'Non'}</b> · les ${list.length} matchs les plus probables ${esc(where)} :${chatPicksHtml(list)}`
    + `<div class="small muted">Coupon des ${list.length} : cote ${list.some(c => c.estimated) ? '~' : ''}${fmtOdds(odds)}, ${pct(both, 1)} de chances de passer.${yes ? '' : ' Un seul but du perdant suffit à faire tomber un BTTS Non.'}</div>`;
}

// ---- coupon anti-nul : pour chaque match, la protection la plus sure (victoire, double chance, pas de nul, victoire OU les 2 marquent)
const mkCache = new WeakMap();
const computeMarketsCached = (c) => { let m = mkCache.get(c.pred); if (!m) mkCache.set(c.pred, m = computeMarkets(c.pred, c.fixture.odds || {})); return m; };
const ANTI_NUL = ['1', '2', '1X', 'X2', '12', 'W1_BTTS', 'W2_BTTS'];
function chatAntiNul(cands, Q, where) {
  const onlyWB = /(victoire|gagne|gagnant) ou (les )?(2|deux)/.test(Q.q);
  const ids = onlyWB ? ['W1_BTTS', 'W2_BTTS'] : ANTI_NUL;
  const best = new Map();
  for (const c of cands) {
    if (c.pred?.sport || !ids.includes(c.market.id) || c.odds < 1.25 || c.market.p < 0.65) continue;
    if (!favSideOk(c.market.id, computeMarketsCached(c))) continue;
    const b = best.get(c.key);
    if (!b || c.market.p > b.market.p) best.set(c.key, c);
  }
  const list = [...best.values()].sort((a, b) => b.market.p - a.market.p).slice(0, Q.n || 5);
  if (!list.length) return cantDo(`te composer de coupon anti-nul ${esc(where)} : aucun match n'a de protection à 65 % ou plus avec une cote d'au moins 1,25.`, safestChips());
  const both = list.reduce((a, c) => a * c.market.p, 1), odds = list.reduce((a, c) => a * c.odds, 1);
  const why = { '1': 'favori solide', '2': 'favori solide', '1X': 'protège d\'une surprise', 'X2': 'protège d\'une surprise', '12': 'le nul menace', W1_BTTS: 'passe aussi si le challenger marque et que ça finit en nul avec buts', W2_BTTS: 'passe aussi si le challenger marque et que ça finit en nul avec buts' };
  return `🛡️ <b>Coupon ${onlyWB ? '« victoire ou les deux marquent »' : 'anti-nul'}</b> ${esc(where)} : pour chaque match, la protection la plus sûre selon l'analyse.${chatPicksHtml(list)}`
    + `<div class="small" style="margin-top:4px">${list.map(c => `• ${esc(short(c.fixture.home))} - ${esc(short(c.fixture.away))} : ${why[c.market.id]}`).join('<br>')}</div>`
    + `<div class="small muted">Coupon des ${list.length} : cote ${list.some(c => c.estimated) ? '~' : ''}${fmtOdds(odds)}, ${pct(both, 1)} de chances de passer.${list.some(c => /BTTS/.test(c.market.id)) ? ' « Victoire ou les 2 marquent » ne perd que sur 0-0 ou si le challenger gagne sans encaisser. Tous les bookmakers ne proposent pas ce pari : vérifie chez le tien.' : ''}</div>`;
}
const safestChips = () => 'de demander :' + chipsHtml(['Les paris les plus sûrs cette semaine', 'Coupon double chance de 4 matchs']);

// ---- scores exacts : les 3 plus probables par match
function chatScores(entries, where, n) {
  const rows = entries.map(e => ({ e, s: topScores(e.pred, 3) })).filter(x => x.s.length).sort((a, b) => b.s[0].p - a.s[0].p).slice(0, where ? (n || 6) : 1);
  if (!rows.length) return cantDo(`te donner de score exact${where ? ' ' + esc(where) : ''}.`, safestChips());
  return `🎯 <b>Scores exacts les plus probables</b>${where ? ' ' + esc(where) : ''} :` + rows.map(({ e, s }) => `<div class="card chat-card" data-open="${esc(e.league + '§' + e.key)}"><div class="small muted">${(leagueByCode(e.league) || {}).flag || '⚽'} ${esc(short(e.fixture.home))} - ${esc(short(e.fixture.away))} · ${esc(dayLabel(e.fixture.date))} ${tFmt.format(new Date(e.fixture.date))}</div>${s.map((x, i) => `${i ? ' · ' : ''}<b>${x.score}</b> ${pct(x.p)} (~${fmtOdds(0.85 / x.p)})`).join('')}</div>`).join('')
    + `<div class="small muted">⚠️ Même le score le plus probable passe rarement plus de 15 % du temps : c'est un pari risqué, à jouer en simple avec une petite mise.</div>`;
}

/** « Je ne peux pas … 👉 Je te propose plutôt … » : jamais de reponse vide */
function cantDo(why, proposal) {
  return `<div>😕 <b>Je ne peux pas</b> ${why}</div><div style="margin-top:6px">👉 <b>Je te propose plutôt</b> ${proposal}</div>`;
}

function listAnswer(Q, entries, cands, where, sp) {
  const safeAlt = (label) => { const l = safest(cands, 0.7).slice(0, 5); return l.length ? `${label}${chatPicksHtml(l)}` : `de demander « les paris les plus sûrs cette semaine ».`; };
  switch (Q.intent) {
    case 'safe': {
      const list = safest(cands, 0.75).slice(0, Q.n || 5);
      if (list.length) return `${list.length > 1 ? `Voici les ${list.length} paris les plus sûrs` : 'Voici le pari le plus sûr'} ${esc(where)} selon l'IA${list.length > 1 ? ' (une sélection par match)' : ''} :${chatPicksHtml(list)}<div class="small muted">Plus la proba est haute, plus la cote est basse : combine-les avec modération.</div>`;
      const alt = safest(cands, 0.6).slice(0, Q.n || 5);
      return cantDo(`te trouver de pari à 75 % de chances ou plus ${esc(where)}.`, alt.length ? `les ${alt.length} meilleurs paris disponibles (60 à 75 % de chances) :${chatPicksHtml(alt)}` : 'de regarder « cette semaine » : il y aura plus de matchs.');
    }
    case 'traps': {
      const list = entries.filter(e => e.trap).sort((a, b) => b.trap.drift - a.trap.drift);
      if (!list.length) return cantDo(`te montrer de match piège ${esc(where)} : aucune cote de favori n'a monté de 5 % ou plus pour l'instant (elles bougent surtout la veille et le jour du match).`,
        safeAlt('les paris les plus sûrs, sans favori suspect :') + '<div class="small muted">Rappel : l\'appli ne peut pas prouver qu\'un match est truqué ; une hausse de 15 % ou plus est seulement un signal anormal.</div>');
      return `⚠️ <b>${list.length} match${list.length > 1 ? 's' : ''} piège${list.length > 1 ? 's' : ''}</b> ${esc(where)} :` + list.map(e => `<div class="card chat-card" data-open="${esc(e.league + '§' + e.key)}"><b>${esc(e.fixture.home)} - ${esc(e.fixture.away)}</b> <span class="small muted">${esc(dayLabel(e.fixture.date))} ${tFmt.format(new Date(e.fixture.date))}</span><div class="small">${esc(e.trap.reasons[0])}</div></div>`).join('') + '<div class="small muted">Les paris sur la victoire de ces favoris sont déjà retirés des coupons IA.</div>';
    }
    case 'btts': {
      if (sp !== 'foot' && sp !== 'mixte') return cantDo('te donner de BTTS dans ce sport : il ne concerne que le football.', `les BTTS du football :` + chipsHtml(['BTTS ce week-end']));
      const list = [];
      for (const e of entries) { const b = bttsRule(e.pred); if (b?.ok) { const c = cands.find(x => x.key === e.key && x.market.id === 'BTTS_Y'); if (c) list.push(c); } }
      list.sort((a, b) => b.market.p - a.market.p);
      if (Q.n || /coupon|combin|ticket/.test(Q.q)) return chatBttsList(cands, 'BTTS_Y', Q, where, list);
      if (list.length) return `Matchs où « les 2 équipes marquent : Oui » est plus sûr que la victoire du favori ${esc(where)} (règle testée : 61,6 % de réussite) :${chatPicksHtml(list.slice(0, 8))}<div class="small muted">Cotes estimées (~) : un BTTS Oui sous 1,60 rapporte peu.</div>`;
      const o15 = cands.filter(c => c.market.id === 'O1.5' && (c.pred?.matrix?.[0]?.[0] ?? 1) < 0.04).sort((a, b) => b.market.p - a.market.p).slice(0, 5);
      return cantDo(`te trouver de BTTS fiable ${esc(where)} : aucun match ne remplit la règle testée (BTTS ≥ 60 % et favori < 50 %).`, o15.length ? `des matchs ouverts en « plus de 1,5 buts » (testé : ~85 % de réussite) :${chatPicksHtml(o15)}` : safeAlt('les paris les plus sûrs :'));
    }
    case 'bttsn': {
      if (sp !== 'foot' && sp !== 'mixte') return cantDo('te donner de BTTS dans ce sport : il ne concerne que le football.', `les BTTS du football :` + chipsHtml(['BTTS non ce week-end']));
      return chatBttsList(cands, 'BTTS_N', Q, where, []);
    }
    case 'antinul': return chatAntiNul(cands, Q, where);
    case 'score': return chatScores(entries.filter(e => e.pred.matrix), where, Q.n);
    case 'tipster': {
      const list = tipsterPicks(cands, Q.n || 5);
      if (list.length) return `🤖 Les tips du Tipster IA ${esc(where)} (testé : 82 % de réussite) :${chatPicksHtml(list)}`;
      return cantDo(`te donner de tip ${esc(where)} : le Tipster ne retient que les paris où l'IA, la confiance et les cotes sont d'accord, et aucun ne passe ce filtre.`, safeAlt('les paris les plus sûrs du moment :'));
    }
    case 'value': {
      const list = valueBets(cands, store.settings.valueEdge).slice(0, Q.n || 5);
      if (list.length) return `Value bets ${esc(where)} (proba IA supérieure à celle de la cote). ⚠️ Dans nos tests, ils n'ont pas été rentables : prudence.${chatPicksHtml(list)}`;
      const tips = tipsterPicks(cands, 5);
      return cantDo(`te trouver de value bet ${esc(where)} : il faut les vraies cotes des bookmakers, et aucune ne laisse d'avantage.`, tips.length ? `les tips du Tipster IA, plus fiables (testé : 82 %) :${chatPicksHtml(tips)}` : safeAlt('les paris les plus sûrs :'));
    }
    case 'o15': case 'u45': {
      const id = Q.intent === 'o15' ? 'O1.5' : 'U4.5';
      let list = cands.filter(c => c.market.id === id && (id !== 'O1.5' || (c.pred?.matrix?.[0]?.[0] ?? 0) < 0.04));
      list = list.sort((a, b) => b.market.p - a.market.p).slice(0, Q.n || 6);
      if (list.length) return `${id === 'O1.5' ? '« Plus de 1,5 buts » (testé : ~85 % de réussite, matchs à risque de 0-0 écartés)' : '« Moins de 4,5 buts » (testé : ~89 % de réussite)'} ${esc(where)} :${chatPicksHtml(list)}`;
      return cantDo(`te trouver de « ${id === 'O1.5' ? 'plus de 1,5' : 'moins de 4,5'} buts » ${esc(where)}${sp !== 'foot' ? ' : ce pari concerne le football' : ''}.`, safeAlt('les paris les plus sûrs :'));
    }
    case 'draws': {
      const list = entries.filter(e => e.pred.final?.d).sort((a, b) => b.pred.final.d - a.pred.final.d).slice(0, 5);
      if (!list.length) return cantDo(`te donner de match nul ${esc(where)} : il n'y a pas de nul dans ce sport.`, safeAlt('les paris les plus sûrs :'));
      return `Les matchs où l'IA voit le plus de chances de nul ${esc(where)}. Attention : même les plus probables ne dépassent guère 30-35 %, le nul reste très difficile à prévoir.` + list.map(e => `<div class="card chat-card" data-open="${esc(e.league + '§' + e.key)}"><b>${esc(e.fixture.home)} - ${esc(e.fixture.away)}</b> <span class="small muted">${esc(dayLabel(e.fixture.date))}</span><div class="small">Nul : <b>${pct(e.pred.final.d)}</b>${e.fixture.odds?.d ? ` · cote ${fmtOdds(e.fixture.odds.d)}` : ''}</div></div>`).join('');
    }
  }
  return chatHelp();
}

const chipsHtml = (list) => `<div class="chips no-say" style="flex-wrap:wrap;margin-top:8px">${list.map(t => `<button class="chip" data-sug="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
function glossHtml(g) {
  return `<b>${esc(g.title)}</b><br>${esc(g.text)}${g.link ? `<button class="btn sm secondary block" data-goto="${g.link[1]}" style="margin-top:8px">${esc(g.link[0])}</button>` : ''}`;
}
/** Quand BetBot ne trouve pas : jamais « pas compris », il propose quelque chose d'utile (et change de reponse si on insiste) */
function chatFallback(all) {
  const miss = state.chatMiss = (state.chatMiss || 0) + 1;
  const name = userName() ? ' ' + esc(userName()) : '';
  if (miss === 1) return `Je veux être sûr de bien t'aider${name} 🙂 Tu cherches plutôt :` + chipsHtml(['Les paris les plus sûrs aujourd\'hui', 'Crée-moi un coupon de 20 matchs en 1N2', 'Les matchs pièges', 'Comment utiliser l\'appli ?'])
    + '<div class="small muted no-say">Pour un match, écris juste le nom d\'une équipe (ex. « Real » ou « Chelsea »).</div>';
  if (miss === 2) {
    const now = Date.now();
    const today = all.filter(e => e.fixture.date < now + 2 * DAY);
    const list = safest(candidates(today), 0.75).slice(0, 3);
    return `Pas de souci${name}, on y va ensemble ! 💪 En attendant, voici les 3 paris les plus sûrs des 48 prochaines heures :` + chatPicksHtml(list, 'Les ajouter à mon coupon')
      + '<div class="small muted no-say">Tu peux aussi toucher 🎤 et me parler directement.</div>';
  }
  state.chatMiss = 0;
  return chatGuide();
}
/**
 * Coupon demande a BetBot (1 = pari simple, jusqu'a 30 selections). S'il manque des matchs, on elargit
 * la periode (48 h -> 3 jours -> 7 jours -> tout) et on annonce le nombre maximal disponible.
 */
const loadFailMsg = (codes) => cantDo(`charger les matchs ${codes.map(c => (leagueByCode(c)?.flag || '') + ' ' + (leagueByCode(c)?.name || c)).join(', ')} pour l'instant : la source des données (ESPN) ne répond pas ou ta connexion est trop lente.`,
  'de réessayer dans quelques minutes, ou de demander du football :' + chipsHtml(['Combiné de 5 matchs ce week-end', 'Les paris les plus sûrs']));
// Equipe agressive : prend nettement plus de cartons que la moyenne de son championnat (modele cartons)
function aggressive(L, team) { const km = L?.cards || L?.cardsCup; const a = km?.att?.[team]; return a != null && a >= 1.25 ? a : null; }
function aggroBadge(L, f) {
  const t = [f.home, f.away].filter(x => aggressive(L, x));
  return t.length ? `<span class="disagree-flag" title="Équipe qui prend beaucoup de cartons">🟨 ${t.map(x => esc(short(x))).join(' & ')} agressi${t.length > 1 ? 'ves' : 've'}</span>` : '';
}
// Coupons buteurs / passeurs / cartons (championnats et coupes d'Europe)
function chatPlayerCoupon(kind, q, all, per, now, nAsk) {
  let range = per;
  if (!range) { const end = new Date(); end.setHours(23, 59, 59, 999);
    range = all.filter(e => !e.pred.sport && e.fixture.date <= end.getTime()).length >= 8 ? { from: now, to: end.getTime(), label: "aujourd'hui" } : { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' }; }
  const cupWord = /ligue des champions|champions league|\bldc\b|\bucl\b/.test(q) ? 'UCL' : /europa league|ligue europa|\buel\b/.test(q) ? 'UEL' : /conference|conference league|\buecl\b/.test(q) ? 'UECL' : null;
  const lgs = cupWord ? [cupWord] : [...new Set(all.map(e => e.league))].filter(c => { const L = leagueByCode(c); return L && norm(L.name).length > 3 && q.includes(norm(L.name)); });
  if (cupWord && range.label !== 'cette semaine' && !per) range = { from: now, to: now + 7 * DAY, label: 'cette semaine' };
  const ents = all.filter(e => !e.pred.sport && e.fixture.date >= range.from && e.fixture.date < range.to && (!lgs.length || lgs.includes(e.league)));
  const where = (lgs.length ? lgs.map(c => leagueByCode(c).name).join(', ') + ' ' : '') + range.label;
  const N = Math.min(nAsk || (kind === 'cards' ? 5 : 3), kind === 'cards' ? 30 : 10);
  const legs = [];
  for (const e of ents) {
    const L = state.leagues[e.league], f = e.fixture; if (!L) continue;
    if (kind === 'cards') {
      const ci = cardInfo(e); if (!ci) continue;
      const pk = cardPick(ci.kh, ci.ka, f.home, f.away, /equipe|plus de cartons|sanctionn/.test(q) ? 'equipe' : /ligne|\+ de/.test(q) ? 'lignes' : 'sur'); if (!pk) continue;
      const p = pk.p, tot = ci.kh + ci.ka, eng = { cards: { referee: ci.ref } };
      legs.push({ e, p, label: pk.label, why: `${tot.toFixed(1).replace('.', ',')} cartons attendus${aggressive(L, f.home) || aggressive(L, f.away) ? ' · 🟨 équipe agressive' : ''}${eng.cards.referee ? ' · arbitre ' + esc(eng.cards.referee) : ''}` });
    } else {
      const sc = scorers(L, f, e.pred); if (!sc) continue;
      const key = kind === 'scorer' ? 'p' : 'pa', min = kind === 'scorer' ? 0.30 : 0.20;
      const best = [...sc.home, ...sc.away].sort((a, b) => b[key] - a[key])[0];
      if (!best || best[key] < min) continue;
      legs.push({ e, p: best[key], label: `${best.name} ${kind === 'scorer' ? 'marque' : 'fait une passe décisive'}`, why: `${esc(short(best.team))} · ${best.goals} but${best.goals > 1 ? 's' : ''}, ${best.assists} passe${best.assists > 1 ? 's' : ''} cette saison${best.sure ? ' · titulaire confirmé' : ''}` });
    }
  }
  const T = { scorer: ['⚽', 'buteurs'], assist: ['🅰️', 'passeurs'], cards: ['🟨', 'cartons'] }[kind];
  if (!legs.length) return `Je n'ai pas trouvé de pari ${T[1]} assez sûr ${esc(where)}.${kind !== 'cards' ? " Les stats de joueurs viennent des championnats suivis : un club d'un pays non couvert n'en a pas." : ' Les cartons demandent les statistiques de cartons du championnat.'} Essaie une période plus longue (« de la semaine »).`;
  const pick = legs.sort((a, b) => b.p - a.p).slice(0, N).sort((a, b) => a.e.fixture.date - b.e.fixture.date);
  const odds = pick.reduce((s, l) => s * Math.max(1.05, 0.93 / l.p), 1), p = pick.reduce((s, l) => s * l.p, 1);
  let h = `${T[0]} <b>Coupon ${T[1]} ${esc(where)}</b> : les ${pick.length} meilleur${pick.length > 1 ? 's' : ''} choix parmi ${ents.length} matchs analysés (une sélection par match).<div class="card chat-card">`
    + pick.map(l => `<div class="sel" data-open="${esc(l.e.league + '§' + l.e.key)}" style="cursor:pointer"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${(leagueByCode(l.e.league) || {}).flag || ''} ${esc(short(l.e.fixture.home))} - ${esc(short(l.e.fixture.away))} · ${esc(dayLabel(l.e.fixture.date))} ${tFmt.format(new Date(l.e.fixture.date))}</div>
      <div class="ellipsis"><b>${esc(l.label)}</b></div><div class="small muted ellipsis">${l.why}</div></div><div class="small" style="text-align:right;flex:none"><b>${pct(l.p)}</b><br>~${fmtOdds(0.93 / l.p)}</div></div>`).join('') + `</div>`;
  h += `<div class="card small"><b>Cote estimée ~${fmtOdds(odds)}</b> · chance ${pct(p, 1)} · 1 000 F rapporteraient ~${money(1000 * odds)}<div class="muted">Cotes estimées (~) : compare avec celles de ton bookmaker, ne joue que si elles sont au moins aussi hautes.</div></div>`
    + `<button class="btn sm block wa" data-shareimg="${regShareImg({ title: T[0] + ' Coupon ' + T[1] + ' · ' + where, legs: pick.map(l => ({ home: l.e.fixture.home, away: l.e.fixture.away, date: l.e.fixture.date, label: l.label, odds: 0.93 / l.p, estimated: true })), odds, stake: 1000 })}">📸 Partager en image (WhatsApp)</button>`;
  h += `<div class="small muted" style="margin-top:6px">${kind === 'cards' ? 'Les cartons dépendent beaucoup de l\'arbitre et du scénario du match.' : 'Un buteur ou passeur dépasse rarement 50 % : même un bon coupon perd souvent.'} Pour plus de sélections, demande « coupon ${T[1]} de ${kind === 'cards' ? 20 : 5} ».${kind === 'cards' ? ' Tout le détail (fautes, joueurs les plus avertis) : <a href="#/cartons">rubrique Coupons cartons</a>.' : ''}</div>`
    + `<div class="chips" style="flex-wrap:wrap;margin:6px 0">${[['⚽ Buteurs', 'coupon buteurs'], ['🅰️ Passeurs', 'coupon passeurs'], ['🟨 Cartons', 'coupon cartons'], ['🏆 Buteurs Ligue des champions', 'coupon buteurs ligue des champions'], ['🏆 Buteurs Europa', 'coupon buteurs europa league'], ['🏆 Buteurs Conférence', 'coupon buteurs conference league']].map(([l, t]) => `<button class="chip" data-chatsay="${esc(t)}">${l}</button>`).join('')}</div>`;
  return h;
}
// Propositions de jeux en un toucher (le texte part comme si le parieur l'avait ecrit)
function couponChips(scope = '') {
  const sc = scope ? ' ' + scope : '';
  const list = [['🎯 Sûr 70 %', 'coupon sur 70'], ['🛡️ Safe', 'coupon safe'], ['⚖️ Standard', 'coupon standard'], ['🚀 Ambitieux', 'coupon ambitieux'], ['💎 Millionnaire', 'coupon millionnaire'],
    ['🎯 Cote 10', 'coupon cote 10'], ['🎯 Cote 50', 'coupon cote 50'], ['📋 15 sélections', 'coupon de 15 sélections'], ['📋 30 sélections', 'coupon de 30 sélections'], ['⚽ Buteurs', 'coupon buteurs'], ['🟨 Cartons', 'coupon cartons'], ['🧩 Sur mesure', 'coupon sur mesure']];
  return `<div class="small" style="margin-top:12px"><b>Tu veux que je te prépare un jeu ?</b> Touche ton choix :</div><div class="chips" style="flex-wrap:wrap;margin:6px 0">${list.map(([l, t]) => `<button class="chip" data-chatsay="${esc(t === 'coupon sur mesure' ? t : t + sc)}">${l}</button>`).join('')}</div>`;
}
// Pourquoi ce pari : les indicateurs de l'appli, en une ligne
function pickWhy(c) {
  const out = [`${pct(c.market.p)} de chances${c.market.raw != null ? ` (brut ${pct(c.market.raw)})` : ''}`, `cote ${c.estimated ? '~' : ''}${c.odds.toFixed(2).replace('.', ',')}${c.market.book ? ' chez ' + c.market.book : ''}`];
  const mt = c.pred.sport ? null : matchType(c.pred, c.fixture.odds || {}); if (mt) out.push(mt.type === 'ferme' ? '🔒 match fermé' : '🔓 match ouvert');
  if (!c.pred.sport && disagreement(c.pred)) out.push('⚖️ IA ≠ bookmaker');
  if (c.pred.retour) out.push('🔁 match retour');
  if (!c.pred.sport && balanced(c.fixture.odds)) out.push('⚖️ match équilibré');
  if (c.ev > 0.03) out.push(`💰 valeur +${Math.round(c.ev * 100)} %`);
  for (const t of c.strat || []) if (!out.some(o => o.startsWith(t.slice(0, 2)))) out.push('🧠 ' + t);
  return out.join(' · ');
}
// Coupons Safe / Standard / Ambitieux / Millionnaire sur la periode demandee (methode des coupons du week-end)
function chatProfiles(which, q, all, per, now, pre = null) {
  let range = per;
  if (pre) range = { from: 0, to: Infinity, label: pre.label };
  if (!range && !pre) { const end = new Date(); end.setHours(23, 59, 59, 999);
    range = all.filter(e => e.fixture.date <= end.getTime()).length >= 8 ? { from: now, to: end.getTime(), label: "aujourd'hui" } : { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' }; }
  const lgs = [...new Set(all.map(e => e.league))].filter(c => { const L = leagueByCode(c); return L && norm(L.name).length > 3 && q.includes(norm(L.name)); });
  const ents = pre ? pre.ents : all.filter(e => e.fixture.date >= range.from && e.fixture.date < range.to && (!lgs.length || lgs.includes(e.league)));
  const where = (lgs.length ? lgs.map(c => leagueByCode(c).name).join(', ') + ' ' : '') + range.label;
  if (!ents.length) return `Je n'ai pas de match ${esc(where)} pour composer ce coupon. Essaie « coupon ${which === 'all' ? 'standard' : which} de la semaine ».`;
  const cands = candidates(ents), kept = PROFILES.filter(p => SHOWN_PROFILES.includes(p.id)), profs = which === 'all' || !SHOWN_PROFILES.includes(which) ? kept : PROFILES.filter(p => p.id === which);
  const name = userName() ? esc(userName()) + ', v' : 'V';
  const gone = which !== 'all' && !SHOWN_PROFILES.includes(which) ? `🧪 Le coupon <b>${esc(PROFILES.find(p => p.id === which)?.name || which)}</b> est retiré depuis le 29/12 : il perdait presque toujours (Standard 0 sur 4, Ambitieux 0 sur 8, Millionnaire 1 sur 8). Voici à la place les coupons qui gagnent.<br>` : '';
  let html = gone + `${name}oici ${profs.length > 1 ? `mes ${profs.length} propositions` : 'ton coupon <b>' + esc(profs[0].name) + '</b>'} sur <b>${ents.length} matchs ${esc(where)}</b>, analysés un par un (probabilité, cote, match fermé ou ouvert, avis du bookmaker). Même méthode que les coupons du week-end : une seule sélection par match${ents.some(e => e.pred.sport) ? '' : ', pas de victoire sèche sur un match fermé'}.`;
  for (const pr of profs) {
    const cp = buildCoupon(cands, pr);
    html += `<h3 style="margin-top:12px">${pr.icon} ${esc(pr.name)} <span class="small muted">· ${esc(pr.desc)}</span></h3>`;
    if (!cp) { html += `<div class="card small">Pas assez de sélections assez sûres pour ce profil ${esc(where)}. Essaie une période plus longue.</div>`; continue; }
    const picks = [...cp.picks].sort((a, b) => a.fixture.date - b.fixture.date);
    html += chatPicksHtml(picks, 'Mettre ce coupon dans mon coupon')
      + `<div class="small" style="margin:6px 2px">${picks.map((c, i) => `${i + 1}. ${esc(short(c.fixture.home))}-${esc(short(c.fixture.away))} : ${esc(pickWhy(c))}`).join('<br>')}</div>`
      + `<div class="card small"><b>Cote ${cp.odds.toFixed(2).replace('.', ',')}</b> · chance ${pct(cp.p, 1)} · ${picks.length} sélection${picks.length > 1 ? 's' : ''} · 1 000 F rapporteraient ${money(1000 * cp.odds)}</div>`
      + `<button class="btn sm block wa" data-shareimg="${regShareImg({ title: pr.icon + ' ' + pr.name + ' · ' + where, legs: picks.map(c => ({ home: c.fixture.home, away: c.fixture.away, date: c.fixture.date, label: c.market.label, odds: c.odds, estimated: c.estimated })), odds: cp.odds, stake: 1000 })}">📸 Partager en image (WhatsApp)</button>`;
  }
  html += `<div class="small muted" style="margin-top:8px">${which === 'millionnaire' || which === 'all' ? '💎 Le Millionnaire perd la plupart du temps : petite mise seulement. ' : ''}Aucun coupon n'est garanti, mise seulement ce que tu peux perdre.</div>`;
  return html + (pre ? '' : couponChips(lgs.length ? lgs.map(c => leagueByCode(c).name).join(' ') + ' ' + range.label : range.label));
}
// « Tous les matchs de demain », « liste des matchs de Serie B »... : liste complete groupee par championnat + coupon propose
function chatList(q, all, per, sp, now) {
  const range = per || { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' };
  const lgs = [...new Set(all.map(e => e.league))].filter(c => { const L = leagueByCode(c); if (!L) return false;
    const n = norm(L.name); return n.length > 3 && q.includes(n); });
  const ents = all.filter(e => e.fixture.date >= range.from && e.fixture.date < range.to && (!lgs.length || lgs.includes(e.league))).sort((a, b) => a.fixture.date - b.fixture.date);
  const where = (lgs.length ? lgs.map(c => leagueByCode(c).name).join(', ') + ' ' : '') + range.label;
  if (!ents.length) return `Aucun match ${esc(where)} dans mes données. Essaie « tous les matchs de la semaine » ou ouvre la <a href="#/matchs">rubrique Matchs</a>.`;
  const MAX = 120, shown = ents.slice(0, MAX), by = {};
  shown.forEach(e => (by[e.league] ||= []).push(e));
  const blocks = Object.entries(by).map(([c, l]) => { const L = leagueByCode(c) || { flag: '⚽', name: c };
    return `<div class="small" style="margin:10px 0 4px"><b>${L.flag || ''} ${esc(L.name)}</b> · ${l.length} match${l.length > 1 ? 's' : ''}</div><div class="card chat-card">${l.map(e => { const fp = e.pred.final;
      return `<div class="sel" data-open="${esc(e.league + '§' + e.key)}" style="cursor:pointer"><div class="grow" style="min-width:0"><div class="small muted">${esc(dayLabel(e.fixture.date))} ${tFmt.format(new Date(e.fixture.date))}</div><div class="ellipsis"><b>${esc(short(e.fixture.home))}</b> - <b>${esc(short(e.fixture.away))}</b></div></div>${fp ? `<div class="small" style="text-align:right;flex:none">1 ${pct(fp.h)}<br>N ${pct(fp.d)} · 2 ${pct(fp.a)}</div>` : ''}</div>`; }).join('')}</div>`; }).join('');
  const more = ents.length > MAX ? `<div class="small muted" style="margin-top:6px">… et ${ents.length - MAX} autres : <a href="#/matchs">rubrique Matchs</a>.</div>` : '';
  let coupon = '';
  try { coupon = `<h3 style="margin-top:14px">🎯 Mon coupon sur ces matchs</h3>` + chatCoupon(parseQuery('fais moi un coupon'), ents, range, sp, now); } catch { /* pas de coupon possible */ }
  return `📋 <b>${ents.length} match${ents.length > 1 ? 's' : ''} ${esc(where)}</b>, du plus proche au plus lointain (touche un match pour son analyse) :${blocks}${more}${coupon}${couponChips(lgs.length ? lgs.map(c => leagueByCode(c).name).join(' ') + ' ' + range.label : range.label)}`;
}
function chatCoupon(Q, all, per, sp, now, failedSport = []) {
  // gratuit : coupons de 5 matchs au plus, le reste en Premium
  const want = Q.nAsked || Q.n || 0;
  if (!PREM.isPremium() && want > PREM.FREE.creatorMax) {
    return `Je te fais les <b>${PREM.FREE.creatorMax} meilleurs</b> pour commencer 👇 Pour un coupon de ${want} matchs avec les sous-coupons de secours, passe en <b>Premium</b> (dès 500 F).<div class="chips" style="margin:6px 0"><a class="chip on" href="#/premium">💎 Voir le Premium</a></div>`
      + chatCoupon({ ...Q, n: PREM.FREE.creatorMax, nAsked: PREM.FREE.creatorMax, subs: false }, all, per, sp, now);
  }
  // cote visee sans nombre de matchs : ~1,65 par selection (paris solides), entre 2 et 30 selections
  const autoN = Q.target ? Math.max(Q.target >= 3 ? 2 : 1, Math.min(MAX_SEL, Math.round(Math.log(Q.target) / Math.log(1.65)))) : 4;
  const asked = Q.nAsked || Q.n || autoN;
  const n = Math.min(MAX_SEL, Q.n || autoN);
  const creatorMode = !!(Q.markets || Q.minOdds || Q.subs || Q.target);
  if (Q.target && !Q.markets) Q = { ...Q, markets: 'all' };
  const sportTxt = sp !== 'foot' ? ` (${SPORT_NAME[sp]})` : '';
  const ranges = per ? [per] : [
    { from: now, to: now + 2 * DAY, label: 'dans les 48 heures' }, { from: now, to: now + 3 * DAY, label: 'sur 3 jours' },
    { from: now, to: now + 7 * DAY, label: 'sur 7 jours' }, { from: now, to: Infinity, label: 'sur tous les matchs à venir' }];
  let best = null;
  for (const r of ranges) {
    const ents = all.filter(e => e.fixture.date >= r.from && e.fixture.date < r.to);
    if (!ents.length) continue;
    const cands = candidates(ents);
    let count, pool = null, relaxed = false;
    if (creatorMode) {
      const mk = Q.markets || '1n2', minOdds = Q.minOdds ?? (mk === '1n2' ? 1.6 : 1);
      const t = targetCoupon(cands, { n, target: Q.target, markets: mk, minOdds, avoidDraw: true });
      count = t?.picks.length || 0;
      if (Q.target && t && !t.reached && r !== ranges[ranges.length - 1]) count = Math.min(count, n - 1); // cote pas atteinte : on cherche sur plus de jours
    } else {
      pool = safest(cands, 0.7, 60);
      if (pool.length < n) { pool = safest(cands, 0.55, 60); relaxed = true; } // on accepte des paris un peu moins surs pour atteindre le nombre
      count = pool.length;
    }
    best = { r, cands, count, pool, relaxed };
    if (count >= n) break;
  }
  if (!best || !best.count) {
    if (creatorMode && !Q.relaxed) { // criteres trop stricts : on assouplit et on le dit
      const alt = { ...Q, markets: Q.markets === '1n2' ? 'dc' : Q.markets, minOdds: 1, relaxed: true };
      return cantDo(`te faire ce coupon avec ces critères${Q.minOdds ? ` (cote ≥ ${fmtOdds(Q.minOdds)})` : ''} : aucun match ne les remplit${sportTxt}.`, 'cette version sans cote minimum :') + chatCoupon(alt, all, per, sp, now, failedSport);
    }
    if (failedSport?.length) return loadFailMsg(failedSport);
    return cantDo(`te faire ce coupon : il n'y a aucun match à venir${sportTxt} dans tes championnats pour l'instant.`,
      `d'ajouter des championnats dans ⚙️ Réglages, ou un autre sport :` + chipsHtml(['Combiné de 5 en mixte', 'Pronos NBA demain']));
  }
  const where = best.r.label + sportTxt;
  let intro = '';
  if (asked > MAX_SEL) intro += cantDo(`te faire ${asked} sélections : un coupon va jusqu'à ${MAX_SEL} sélections au plus.`, `un coupon de ${MAX_SEL} sélections :`);
  if (!per && best.r !== ranges[0]) intro += `<div class="small muted">Il n'y avait pas assez de matchs dans les 48 h : j'ai cherché ${esc(best.r.label)}.</div>`;
  if (creatorMode) return chatCreator({ ...Q, n }, best.cands, where, intro);
  const list = [];
  let odds = 1, p = 1;
  for (const c of best.pool) {
    if (list.length >= n || (Q.target && odds >= Q.target)) break;
    list.push(c); odds *= c.odds; p *= c.market.p;
  }
  if (n === 1) {
    const c = list[0];
    return intro + `🎯 <b>Ton pari simple</b> ${esc(where)} : le plus sûr selon l'IA, avec <b>${pct(c.market.p)}</b> de chances, cote ${c.estimated ? '~' : ''}${fmtOdds(c.odds)}.` + chatPicksHtml([c], 'Mettre ce pari dans mon coupon')
      + '<div class="small muted no-say">Tu veux un combiné ? Dis par exemple « combiné de 5 ».</div>';
  }
  if (list.length < n) intro += cantDo(`te faire ${Math.min(asked, MAX_SEL)} sélections : il n'y en a que <b>${list.length} au maximum</b> ${esc(where)} (une par match, dans tes championnats).`, `ce coupon de ${list.length} sélections (ajoute des championnats dans ⚙️ Réglages pour en avoir plus) :`);
  const short_ = '';
  const miss = '';
  const rel = best.relaxed ? '<div class="small muted">Pour atteindre ce nombre, j\'ai aussi pris des paris à 55-70 % de chances.</div>' : '';
  return intro + `🎫 <b>${n === list.length || list.length > 1 ? `Combiné de ${list.length} sélections` : 'Coupon'}</b> ${esc(where)} · cote <b>${fmtOdds(odds)}</b> · vraie chance de gagner <b>${p >= 0.001 ? pct(p, 1) : '1 sur ' + Math.round(1 / p).toLocaleString('fr-FR')}</b>${short_}${miss}${rel}${chatPicksHtml(list, 'Mettre ce coupon dans mon coupon')}
    <div class="small muted">${p < 0.25 ? 'Chance faible : pense au pari système (onglet Coupon) ou aux sous-coupons (« Créer mon coupon ») pour couvrir des erreurs.' : 'Vérifie les cotes sur Betclic avant de valider.'}</div>`;
}

/** Coupon sur mesure demande a BetBot : meme moteur que « Créer mon coupon » */
function chatCreator(Q, cands, where, intro = '') {
  const n = Math.min(MAX_SEL, Q.n || 10), mk = Q.markets || '1n2', minOdds = Q.minOdds ?? (mk === '1n2' ? 1.6 : 1);
  const nMatches = new Set(cands.map(c => c.key)).size;
  const main = targetCoupon(cands, { n: Math.min(n, nMatches), target: Q.target, markets: mk, minOdds, avoidDraw: true });
  if (!main || main.picks.length < 2) {
    if (!Q.relaxed) {
      const alt = { ...Q, markets: mk === '1n2' ? 'dc' : 'all', minOdds: 1, relaxed: true };
      return intro + cantDo(`te faire ce coupon ${esc(where)} : ${main?.picks.length || 0} match${(main?.picks.length || 0) > 1 ? 's' : ''} seulement rempli${(main?.picks.length || 0) > 1 ? 'ssent' : 't'} ces critères (${esc(typ)}${minOdds > 1 ? `, cote ≥ ${fmtOdds(minOdds)}` : ''}).`, 'cette version plus souple, sans cote minimum :') + chatCreator(alt, cands, where);
    }
    return intro + cantDo(`te faire ce coupon ${esc(where)} : il n'y a pas assez de matchs.`, 'de demander « cette semaine » ou d\'ajouter des championnats dans ⚙️ Réglages.');
  }
  const typ = { '1n2': '1N2', dc: '1N2 + double chance', all: 'tous types de paris' }[mk];
  const fmtBig = (v) => v >= 1000 ? Math.round(v).toLocaleString('fr-FR') : fmtOdds(v);
  const chance = (p) => p >= 0.001 ? pct(p, p < 0.1 ? 1 : 0) : `1 sur ${Math.round(1 / p).toLocaleString('fr-FR')}`;
  if (Q.target) {
    const gap = main.odds / Q.target - 1;
    intro += main.reached
      ? `🎯 Cote visée : environ <b>${fmtBig(Q.target)}</b>. J'ai analysé les matchs et trouvé <b>${fmtBig(main.odds)}</b> (${gap >= 0 ? '+' : ''}${Math.round(gap * 100)} %), en prenant à chaque fois le pari le plus probable pour cette cote.<br>`
      : cantDo(`te faire une cote de <b>${fmtBig(Q.target)}</b> : avec les matchs disponibles ${esc(where)}, en ${main.picks.length} sélections, j'arrive au mieux à <b>${fmtBig(main.odds)}</b>.`,
          `ce coupon à <b>${fmtBig(main.odds)}</b>${main.picks.length < MAX_SEL ? `, ou demande plus de sélections (« cote ${fmtBig(Q.target)} en ${Math.min(MAX_SEL, main.picks.length + 5)} matchs »)` : ''} :`) + '<br>';
  }
  if (main.picks.length < n) intro += cantDo(`te faire ${n} sélections avec ces critères : il n'y en a que <b>${main.picks.length} au maximum</b> ${esc(where)}.`, `ce coupon de ${main.picks.length} sélections. Pour en avoir plus, demande la même chose en double chance ou avec une cote minimum plus basse :` + chipsHtml([`Combiné de ${n} en double chance`]));
  let html = intro + `🎫 <b>Ton coupon de ${main.picks.length} sélections</b> (${esc(typ)}${minOdds > 1 ? `, cote ≥ ${fmtOdds(minOdds)}` : ''}, sans les matchs à risque de nul) ${esc(where)} : cote <b>${fmtBig(main.odds)}</b>, chance ${chance(main.p)}.`
    ;
  html += chatPicksHtml(main.picks, 'Mettre ce coupon dans mon coupon');
  if (Q.subs || main.picks.length >= 8) {
    const sc = subCouponsKeep(main.picks, 0.6, 10);
    html += `<div style="margin-top:8px"><b>10 sous-coupons</b> gardant 60 % des matchs : chance qu'au moins un passe ${chance(sc.pAny)}. Cotes : ${sc.subs.map(x => fmtOdds(x.odds)).join(' · ')}.</div>`;
  }
  state.creator = { n: main.picks.length, mk, mode: 'keep60', target: Q.target || null, hasard: 0, seed: 4242, minOdds, avoidDraw: true, main };
  html += `<button class="btn sm secondary block" data-goto="top:createur" style="margin-top:6px">Voir le détail et les sous-coupons</button>`;
  return html;
}

function chatMatch(e) {
  const f = e.fixture, p = e.pred, L = state.leagues[e.league], lg = leagueByCode(e.league);
  const tip = mainTip(p), conf = p.final ? confidence(p) : null;
  const cands = candidates([e]);
  const best = safest(cands, 0.7, 3);
  let html = `<b>${lg.flag} ${esc(f.home)} - ${esc(f.away)}</b><div class="small muted">${esc(lg.name)} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}</div>`;
  if (p.final && p.final.d != null) html += `<div style="margin-top:6px">1 : <b>${pct(p.final.h)}</b> · N : <b>${pct(p.final.d)}</b> · 2 : <b>${pct(p.final.a)}</b></div>`;
  html += `<div>Pronostic IA : <b>${esc(tip.text)}</b> (${pct(tip.p)})${conf != null ? ` · confiance ${conf}/100` : ''}</div>`;
  if (p.matrix && (p.sport || 'foot') === 'foot') {
    const sc = likelyScore(p) || topScores(p, 1)[0];
    let o15 = 0, btts = 0; p.matrix.forEach((r, i) => r.forEach((x, j) => { if (i + j > 1) o15 += x; if (i > 0 && j > 0) btts += x; }));
    html += `<div class="small">Buts attendus ${p.lh.toFixed(1)} - ${p.la.toFixed(1)} · score le plus probable dans le résultat prévu ${sc.score} (${pct(sc.p)}) · +1,5 buts ${pct(o15)} · les 2 marquent ${pct(btts)} · risque de 0-0 ${pct(p.matrix[0][0])}</div>`;
    const b = bttsRule(p); if (b?.ok) html += `<div class="small" style="color:var(--accent)">💡 BTTS Oui (${pct(b.pB)}) plus sûr que la victoire de ${esc(short(b.fav))} (${pct(b.pFav)}).</div>`;
  }
  if (e.trap) html += `<div class="small" style="color:var(--red)">⚠️ ${esc(e.trap.reasons[0])}</div>`;
  const scs = scorers(L, f, p);
  if (scs) { const top = [...scs.home, ...scs.away].sort((a, b) => b.p - a.p).slice(0, 3); if (top.length) html += `<div class="small">⚽ Buteurs probables : ${top.map(x => `${esc(x.name)} ${pct(x.p)}`).join(', ')}.</div>`; }
  const inj = injuriesFor(L, f);
  if (inj && (inj.home.length || inj.away.length)) {
    const ls = (list) => list.length ? list.slice(0, 5).map(x => esc(x.n) + (x.t === 'Q' ? ' (incertain)' : '')).join(', ') + (list.length > 5 ? '…' : '') : 'aucun';
    html += `<div class="small">🚑 Absents ${esc(short(f.home))} : ${ls(inj.home)}. ${esc(short(f.away))} : ${ls(inj.away)}.</div>`;
  }
  html += best.length ? `<div style="margin-top:6px">Paris les plus sûrs sur ce match :</div>${chatPicksHtml(best, 'Ajouter ces paris au coupon')}` : '';
  html += `<button class="btn sm secondary block" data-open="${esc(e.league + '§' + e.key)}" style="margin-top:6px">Voir la fiche complète</button>`;
  return html;
}

// ---------- ANALYSE ----------
async function viewAnalyse() {
  const a = state.analyse;
  if (a.league && !sportLeagues().some(l => l.code === a.league)) a.league = null;
  a.league ||= DEFAULT_LEAGUE[sport()] || (state.league && !leagueByCode(state.league)?.sport ? state.league : 'F1');
  $view.innerHTML = `<h2>🧠 Analyse personnalisée</h2>
    <div class="card">
      <div class="field"><label>Championnat</label><select id="a-lg">${sportLeagues().map(l => `<option value="${l.code}" ${l.code === a.league ? 'selected' : ''}>${l.flag} ${esc(l.name)} (${esc(l.country)})</option>`).join('')}</select></div>
      <div id="a-teams">${loader('Chargement des équipes...')}</div>
    </div><div id="a-res"></div>`;
  document.getElementById('a-lg').onchange = (e) => { a.league = e.target.value; a.home = a.away = ''; viewAnalyse(); };
  let L;
  try { L = await getLeague(a.league); } catch (e) { document.getElementById('a-teams').innerHTML = errorBox(e); return; }
  const since = seasonStart(L.data.results);
  const teams = sportOf(L) === 'tennis' ? tennisRanking(L.model, L.data.results).map(r => r.team).sort()
    : [...new Set(L.data.results.filter(r => r.date >= since).flatMap(r => [r.home, r.away]))].sort();
  const opts = (sel) => `<option value="">Choisir...</option>` + teams.map(t => `<option ${t === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  document.getElementById('a-teams').innerHTML = `
    <div class="grid2"><div class="field"><label>Domicile</label><select id="a-h">${opts(a.home)}</select></div>
    <div class="field"><label>Extérieur</label><select id="a-a">${opts(a.away)}</select></div></div>
    <div class="small muted" style="margin-bottom:6px">Cotes de ton bookmaker (optionnel, pour detecter les value bets)</div>
    <div class="grid3">${(sport() === 'hockey' ? ['mlh:Vainq. dom.', 'mla:Vainq. ext.', 'over:+5,5 buts', 'under:-5,5 buts'] : sport() === 'basket' ? ['mlh:Vainq. dom.', 'mla:Vainq. ext.'] : sport() === 'tennis' ? ['mlh:Joueur 1', 'mla:Joueur 2'] : ['h:1', 'd:N', 'a:2', 'o25:+2.5', 'u25:-2.5']).map(x => { const [k, l] = x.split(':'); return `<div class="field"><label>${l}</label><input inputmode="decimal" data-odd="${k}" value="${a.odds[k] ?? ''}" placeholder="-"></div>`; }).join('')}
      <div class="field"><label>Terrain neutre</label><select id="a-n"><option value="">Non</option><option value="1" ${a.neutral ? 'selected' : ''}>Oui</option></select></div></div>
    <button class="btn block" id="a-go">Analyser le match</button>`;
  const run = () => {
    a.home = document.getElementById('a-h').value; a.away = document.getElementById('a-a').value;
    a.neutral = !!document.getElementById('a-n').value;
    a.odds = {};
    $view.querySelectorAll('[data-odd]').forEach(i => { const v = parseFloat(i.value.replace(',', '.')); if (v > 1) a.odds[i.dataset.odd] = v; });
    if (!a.home || !a.away || a.home === a.away) { toast('Choisis deux équipes différentes'); return; }
    const up = L.data.fixtures.find(f => f.home === a.home && f.away === a.away);
    const od = Object.keys(a.odds).length ? { ...a.odds } : (up?.odds ?? {});
    if (sport() === 'hockey' && (od.over || od.under) && !od.line) od.line = 5.5;
    const f = { home: a.home, away: a.away, date: up?.date ?? Date.now() + DAY, neutral: a.neutral, odds: od, bestOf: up?.bestOf || 3 };
    document.getElementById('a-res').innerHTML = renderDetail(L, f);
    bindDetail(document.getElementById('a-res'));
    document.getElementById('a-res').scrollIntoView({ behavior: 'smooth' });
  };
  document.getElementById('a-go').onclick = run;
  if (a.home && a.away) run();
}

// ---------- COUPON ----------
// ---------- AFFICHAGE "TICKET" (noms de paris facon bookmaker) ----------
const MARKET_NAMES = {
  '1X2': 'Résultat du match (t. rég)', 'Double chance': 'Double chance (t. rég)', 'Remboursé si nul': 'Remboursé si match nul (t. rég)',
  'Total buts': 'Nombre total de buts (t. rég)', 'Les deux marquent': 'Les 2 équipes marquent (t. rég)', 'Buts par équipe': 'Total de buts par équipe (t. rég)',
  'Clean sheet': 'Clean sheet (t. rég)', 'Handicap': 'Handicap (t. rég)', 'Mi-temps': '1ère mi-temps (seule)', 'Combinés': 'Paris combinés (t. rég)',
};
// MyCombi dans le Suivi : chaque selection avec ✅ gagnee, ❌ perdue, ⏳ en attente, ❔ donnee manquante
function mcLegsHtml(x) {
  const ico = (v) => v === true ? '✅' : v === false ? '❌' : x.status ? '❔' : '⏳';
  return `<div class="mc-legs">${x.legs.map((id, i) => `<div class="mc-leg ${x.legRes?.[i] === false ? 'lost' : x.legRes?.[i] === true ? 'won' : ''}">${ico(x.legRes?.[i])} ${esc(legLabel(id, short(x.home), short(x.away)))}</div>`).join('')}</div>`
    + (x.status && x.legRes?.some(v => v == null) ? `<div class="small muted">❔ statistique pas encore disponible (corners, cartons…)</div>` : '');
}
function betLine(x) {
  if (String(x.marketId).startsWith('HK_')) return { pick: x.label, market: hockeyMarketName(x.marketId, x.home, x.away) };
  if (String(x.marketId).startsWith('BK_')) return { pick: x.label, market: basketMarketName(x.marketId) };
  if (String(x.marketId).startsWith('TN_')) return { pick: x.label, market: tennisMarketName(x.marketId) };
  if (x.marketId === 'MC') return { pick: `MyCombi (${x.legs.length})`, market: x.legs.map(id => legLabel(id, short(x.home), short(x.away))).join(' · ') };
  const H = x.home, A = x.away, id = x.marketId, fr = (v) => v.replace('.', ',');
  const def = marketDefs(H, A).find(d => d.id === id);
  const market = MARKET_NAMES[def?.group] ?? def?.group ?? '';
  let m;
  const pick = id === '1' ? H : id === '2' ? A : id === 'X' ? 'Nul' : id === '1X' ? `${H} ou Nul` : id === 'X2' ? `Nul ou ${A}` : id === '12' ? `${H} ou ${A}`
    : id === 'BTTS_Y' ? 'Oui' : id === 'BTTS_N' ? 'Non' : id === 'DNB1' ? H : id === 'DNB2' ? A
    : (m = id.match(/^([OU])(\d\.5)$/)) ? `${m[1] === 'O' ? '+' : '-'} de ${fr(m[2])}`
    : (m = id.match(/^([HA])_O(\d\.5)$/)) ? `+ de ${fr(m[2])}` : x.label;
  const team = (m = id.match(/^([HA])_O/)) ? ` - ${m[1] === 'H' ? H : A}` : '';
  return { pick, market: market + team };
}
const dFmtShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const kickoff = (t) => { const d = dFmtShort.format(new Date(t)).replace(/^\w/, c => c.toUpperCase()); return `${d} ${tFmt.format(new Date(t))}`; };
const ROBOT = '<svg class="robot" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="2.4" r="1.1" fill="currentColor" stroke="none"/><path d="M12 3.5V5.5"/><path d="M6 10a6 4.5 0 0 1 12 0v4.5a4.2 4.2 0 0 1-4.2 4.2h-3.6A4.2 4.2 0 0 1 6 14.5z"/><rect x="7.6" y="9.3" width="8.8" height="4.4" rx="2.2" fill="currentColor" stroke="none"/><circle cx="10" cy="11.5" r=".95" fill="#fff" stroke="none"/><circle cx="14" cy="11.5" r=".95" fill="#fff" stroke="none"/><path d="M4.3 10.5v4M19.7 10.5v4M10.6 16.3h2.8M9.5 18.7v2.3h5v-2.3"/></svg>';
const BALL = '<svg class="ball" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#fff" stroke="#111" stroke-width="1.6"/><path d="M12 7.2l3.6 2.6-1.4 4.2H9.8L8.4 9.8z" fill="#111"/><path d="M12 7.2V2.5M15.6 9.8l4.4-1.4M14.2 14l2.8 3.8M9.8 14L7 17.8M8.4 9.8L4 8.4" stroke="#111" stroke-width="1.4"/></svg>';

// ---------- COUPON (ticket de pari) ----------
function viewCoupon() {
  let c = [...store.coupon].sort((x, y) => x.date - y.date);
  if (c.length) store.saveCoupon(c); // les index des boutons suivent cet ordre
  const s = store.settings;
  // matchs commences depuis plus d'1 heure : retires automatiquement du coupon
  const expired = c.filter(x => Date.now() - x.date > 3600000);
  if (expired.length) {
    c = c.filter(x => !expired.includes(x));
    store.saveCoupon(c); updateBadge();
    state.slipRemoved = (state.slipRemoved || 0) + expired.length;
  }
  document.body.classList.remove('has-slip');
  if (!c.length) {
    state.slipRemoved = 0;
    $view.innerHTML = `<div class="empty"><div class="big">🎫</div><p><b>Ton coupon est vide</b></p><p class="small">Ajoute des paris avec le bouton + sur un match, ou prends un coupon tout prêt dans Top IA.</p><a class="btn" href="#/top">Voir les coupons IA</a></div>`;
    return;
  }
  const mode = state.slipMode && (state.slipMode !== 'system' || c.length >= 3) ? state.slipMode : 'combi';
  const errs = Math.min(state.slipErrors || 1, Math.max(1, c.length - 2));
  const odds = c.reduce((x, y) => x * y.odds, 1), p = c.reduce((x, y) => x * y.p, 1);
  const sys = c.length >= 3 ? systemStats(c.map(x => ({ p: x.p, odds: x.odds })), errs) : null;
  const k = kelly(p, odds, s.kellyFraction);
  const suggested = Math.max(0, Math.round(s.bankroll * k * 100) / 100);
  const tabs = [['simple', 'Simple'], ['combi', `Combiné (${c.length})`], ['system', 'Système']];
  const started = c.filter(x => x.date <= Date.now());
  const removedBox = state.slipRemoved ? `<div class="warn row between"><span>${state.slipRemoved} sélection${state.slipRemoved > 1 ? 's retirées' : ' retirée'} : match commencé depuis plus d'1 h.</span><button class="btn sm" id="slip-refill">Remplacer par l'IA</button></div>` : '';
  $view.innerHTML = removedBox + (started.length ? `<div class="warn">${started.length} match${started.length > 1 ? 's ont' : ' a'} déjà commencé : tu ne peux plus parier dessus avant le coup d'envoi.</div>` : '') + `<div class="seg slip-tabs">${tabs.map(([k2, l]) => `<button data-mode="${k2}" class="${mode === k2 ? 'on' : ''}" ${k2 === 'system' && c.length < 3 ? 'disabled' : ''}>${l}</button>`).join('')}</div>
    ${mode === 'system' ? `<div class="chips">${[1, 2].filter(e => c.length - e >= 2).map(e => `<button class="chip ${errs === e ? 'on' : ''}" data-errs="${e}">${c.length - e}/${c.length} · ${e} erreur${e > 1 ? 's' : ''} permise${e > 1 ? 's' : ''}</button>`).join('')}</div>` : ''}
    <div class="slip">${c.map((x, i) => { const L = betLine(x); return `<div class="ssel">
      <div class="row between"><span class="ssel-match">${BALL}<span class="ellipsis">${esc(x.home)} - ${esc(x.away)}</span></span><button class="x" data-del="${i}" aria-label="Retirer">✕</button></div>
      <div class="row between" style="align-items:flex-start"><div class="grow" style="min-width:0"><div class="pick">${esc(L.pick)}</div><div class="mkt">${esc(L.market)}</div>
        <div class="small muted">${esc(kickoff(x.date))} · proba IA ${pct(x.p)}</div></div>
        <input class="oddin" inputmode="decimal" data-odds="${i}" value="${fmtOdds(x.odds)}" aria-label="Cote"></div></div>`; }).join('')}</div>
    <p class="small muted center">Touche une cote pour la corriger avec celle de ton bookmaker. <a href="#" id="clear" style="color:var(--brand);font-weight:700">Vider le coupon</a></p>
    ${c.length > 6 && mode === 'combi' ? '<div class="warn">Plus il y a de sélections, plus le risque grimpe : chaque match ajoute une chance de perdre.</div>' : ''}
    <div class="slipbar" id="slipbar">
      <div class="row"><div class="stakebox"><input id="stake" inputmode="decimal" placeholder="Mise"><span>${esc(curLabel())}</span></div>
        <span class="odd big" id="slip-odds">${mode === 'system' ? fmtOdds(sys.allWin) : mode === 'simple' ? '-' : fmtOdds(odds)}</span></div>
      <div class="row between gainrow"><span>Gains possibles</span><b class="gain" id="gain">${money(0)}</b></div>
      <div class="small muted" id="slip-info"></div>
      <button class="btn block" id="save" disabled>Parier</button>
      <div class="row" style="gap:8px;margin-top:8px"><button class="btn gray grow" style="font-size:15px" id="bc-copy">📋 Copier pour Betclic</button><button class="btn gray grow" style="font-size:15px" id="bc-open">Ouvrir Betclic ↗</button></div>
    </div>`;
  document.body.classList.add('has-slip');
  const stake = document.getElementById('stake');
  const info = () => {
    if (mode === 'simple') return `${c.length} paris simples · mise par pari`;
    if (mode === 'system') return `${sys.combos} combinaisons · gagnant si ${sys.m}/${c.length} passent · vraie chance ${pct(sys.pAny, 1)}`;
    return `Vraie chance de gagner ${pct(p, 1)} · espérance ${p * odds - 1 >= 0 ? '+' : ''}${pct(p * odds - 1)}${suggested > 0 ? ` · Kelly ${money(suggested)}` : ''}`;
  };
  const refresh = () => {
    const v = parseFloat(stake.value.replace(',', '.')) || 0;
    const total = mode === 'simple' ? v * c.length : v;
    const gain = mode === 'simple' ? c.reduce((a, x) => a + v * x.odds, 0) : mode === 'system' ? v * sys.allWin : v * odds;
    document.getElementById('gain').textContent = money(gain);
    const btn = document.getElementById('save');
    btn.disabled = !(v > 0);
    btn.textContent = v > 0 ? `Parier ${money(total)}` : 'Parier';
  };
  document.getElementById('slip-info').textContent = info();
  stake.oninput = refresh;
  if (state.slipStake) { stake.value = state.slipStake; refresh(); }
  stake.addEventListener('input', () => { state.slipStake = stake.value; });
  $view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { state.slipMode = b.dataset.mode; viewCoupon(); });
  $view.querySelectorAll('[data-errs]').forEach(b => b.onclick = () => { state.slipErrors = +b.dataset.errs; viewCoupon(); });
  $view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const cc = store.coupon; cc.splice(+b.dataset.del, 1); store.saveCoupon(cc); updateBadge(); viewCoupon(); });
  $view.querySelectorAll('[data-odds]').forEach(inp => inp.onchange = () => {
    const v = parseFloat(inp.value.replace(',', '.'));
    if (v > 1) { const cc = store.coupon; cc[+inp.dataset.odds].odds = v; cc[+inp.dataset.odds].estimated = false; store.saveCoupon(cc); viewCoupon(); }
  });
  document.getElementById('slip-refill')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Recherche...';
    const n = state.slipRemoved || 1;
    await ensureTop();
    const have = new Set(store.coupon.map(x => x.matchKey));
    const fresh = safest(candidates(state.top.entries.filter(x => x.fixture.date > Date.now() + 30 * 60000 && !have.has(x.key))), 0.7, n);
    const cc = store.coupon; fresh.forEach(x => cc.push(toSelection(x)));
    store.saveCoupon(cc); state.slipRemoved = 0; updateBadge();
    toast(fresh.length ? `${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} sélection${fresh.length > 1 ? 's' : ''} ajoutée${fresh.length > 1 ? 's' : ''}` : 'Aucune sélection assez sûre trouvée');
    viewCoupon();
  });
  document.getElementById('bc-copy').onclick = () => copyText(shareText(c, { odds: mode === 'system' ? sys.allWin : mode === 'simple' ? null : odds, system: mode === 'system' ? sys.m : null }), 'Liste copiée. Ouvre Betclic et ajoute les sélections dans l\'ordre.');
  document.getElementById('bc-open').onclick = () => { toast(BETCLIC_HELP); openBetclic(); };
  document.getElementById('clear').onclick = (e) => { e.preventDefault(); store.saveCoupon([]); updateBadge(); viewCoupon(); };
  document.getElementById('save').onclick = () => {
    const st = parseFloat(stake.value.replace(',', '.'));
    if (!(st > 0)) { toast('Mise invalide'); return; }
    const bets = store.bets, now = Date.now();
    const mk = (sels, extra) => ({ id: now + Math.floor(Math.random() * 1000), ref: newRef(), placed: now, stake: st, status: 'pending', selections: sels.map(x => ({ ...x, status: null })), ...extra });
    if (mode === 'simple') c.forEach(x => bets.unshift(mk([x], { odds: x.odds, p: x.p })));
    else if (mode === 'system') bets.unshift(mk(c, { odds: sys.allWin, p: sys.pAny, system: sys.m }));
    else bets.unshift(mk(c, { odds, p }));
    store.saveBets(bets); store.saveCoupon([]); state.slipStake = ''; updateBadge();
    const tot = mode === 'simple' ? null : mode === 'system' ? sys.allWin : odds;
    const gain = mode === 'simple' ? c.reduce((a, x) => a + st * x.odds, 0) : st * tot;
    betValidated({ stake: mode === 'simple' ? st * c.length : st, odds: tot, gain, keep: c });
  };
}

/** Fenetre « pari valide » : gains possibles, mise et cote. */
function betValidated({ stake, odds, gain, keep }) {
  document.querySelector('.okpop-wrap')?.remove();
  const w = document.createElement('div');
  w.className = 'okpop-wrap';
  w.innerHTML = `<div class="okpop" role="dialog" aria-label="Pari validé"><span class="okpop-grip"></span><button class="okpop-x" aria-label="Fermer">✕</button>
    <div class="okpop-ic"><svg viewBox="0 0 24 24" width="44" height="44"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <div class="okpop-t">Super !<br>Ton pari est validé</div>
    <div class="okpop-l">Gains possibles</div><div class="okpop-g">${money(gain)}</div>
    <div class="okpop-row"><div><span>Mise</span><b>${money(stake)}</b></div><div><span>Cote</span>${odds ? `<b class="odd big">${fmtOdds(odds)}</b>` : '<b>Simples</b>'}</div></div>
    <p class="okpop-hint">Il est dans ton Suivi. Pense à le placer aussi sur Betclic.</p>
    <button class="btn block okpop-close">Fermer</button><button class="okpop-keep">Conserver mes sélections</button></div>`;
  document.body.appendChild(w);
  requestAnimationFrame(() => w.classList.add('in'));
  const close = (keepSel) => {
    w.classList.remove('in'); setTimeout(() => w.remove(), 250);
    if (keepSel) { store.saveCoupon(keep); updateBadge(); viewCoupon(); toast('Sélections conservées'); }
    else { state.suiviTab = 'pending'; location.hash = '#/suivi'; }
  };
  w.querySelector('.okpop-close').onclick = () => close(false);
  w.querySelector('.okpop-x').onclick = () => close(false);
  w.querySelector('.okpop-keep').onclick = () => close(true);
  w.onclick = (e) => { if (e.target === w) close(false); };
}

// ---------- PARTAGE FACON BETCLIC ----------
// Betclic ne permet pas a une autre appli de remplir le coupon : on prepare le texte a recopier
// et on ouvre Betclic. Le vrai lien « Copie mon pari ! » se colle ensuite dans le Suivi.
const BETCLIC_URL = 'https://www.betclic.ci/';
function openBetclic() { window.open(BETCLIC_URL, '_blank'); }
function pickName(x) {
  const L = betLine(x);
  return L.pick.includes(x.home) || L.pick.includes(x.away) ? L.pick : x.home;
}
function shareText(sels, { odds, system, stake, link } = {}) {
  const list = byKickoff(sels), n = list.length;
  const names = list.slice(0, 4).map(pickName).join(', ') + (n > 4 ? ',...' : '');
  const kind = system ? `Système ${system}/${n}` : n === 1 ? 'Simple' : `Combiné (${n})`;
  return `${names}${odds ? ` @${fmtOdds(odds)}` : ''} : Copie mon pari !${link ? `\n${link}` : ''}\n\n${kind} :\n`
    + list.map((x, i) => { const L = betLine(x); return `${i + 1}. ${x.home} - ${x.away} (${kickoff(x.date)})\n   ${L.market} : ${L.pick} @ ${fmtOdds(x.odds)}`; }).join('\n')
    + (stake ? `\n\nMise ${money(stake)} · gains possibles ${money(stake * odds)}` : '') + '\n— BetBot';
}
async function shareOrCopy(text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch { return; /* annule */ }
  try { await navigator.clipboard.writeText(text); toast('Coupon copié : colle-le où tu veux'); } catch { toast('Partage impossible sur cet appareil'); }
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { await shareOrCopy(text); }
}
const BETCLIC_HELP = 'Betclic ne permet pas à une autre appli de remplir ton coupon. Copie la liste, ouvre Betclic, ajoute les sélections dans l\'ordre, puis partage ton pari dans Betclic et colle le lien dans le Suivi.';

function newRef() {
  const r = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return Date.now().toString(16).slice(-8) + r() + r() + r();
}

// ---------- COUPON DU PERE DE FAMILLE (meme coupon pour tous, calcule chaque matin par le site) ----------
const PDF_URL = 'https://arnoduble.github.io/BetScoutAI/data/pdf-history.json';
const PDF_PROOF = 'https://github.com/arnoduble/BetScoutAI/commits/pdf-history';
async function loadPdfHistory(file = HIST_PREFIX + 'pdf-history.json') {
  const urls = isNativeApp() ? [PDF_URL.replace('pdf-history.json', file)] : ['data/' + file, PDF_URL.replace('pdf-history.json', file)];
  for (const u of urls) {
    try { const r = await fetch(u + '?t=' + Math.floor(Date.now() / 300000), { cache: 'no-store' }); if (r.ok) { const h = await r.json(); await liveSettleHist(h); return h; } } catch { /* source suivante */ }
  }
  throw new Error('historique indisponible');
}
// Coupons publics : resultat affiche des la fin du match, sans attendre le passage du serveur (toutes les 3 h)
const apiDayMemo = new Map();
async function apiDayResults(d) {
  const m = apiDayMemo.get(d); if (m && Date.now() - m.t < 300000) return m.list;
  if (!(await loadRelay())) return [];
  try { const j = await (await fetch(`${relayUrl}/results?date=${d}`, { cache: 'no-store' })).json(); const list = j.matches || []; if (list.length) apiDayMemo.set(d, { t: Date.now(), list }); return list; } catch { return []; }
}
async function liveSettleHist(hist) {
  if (!Array.isArray(hist)) return;
  const coupons = hist.flatMap(h => h.coupons || [h]).filter(c => c && Array.isArray(c.legs));
  const legs = coupons.flatMap(c => c.legs).filter(l => !l.status && Date.now() - l.date > FINISHED_AFTER && Date.now() - l.date < 5 * DAY);
  if (!legs.length) return;
  const res = (await Promise.all([...new Set(legs.map(l => new Date(l.date).toISOString().slice(0, 10)))].map(apiDayResults))).flat();
  for (const l of legs) {
    const r = res.find(m => m.code === l.league && sameClub(m.home, l.home) && sameClub(m.away, l.away) && Math.abs(m.date - l.date) < 2 * DAY);
    const st = r && settle(l.marketId, r);
    if (st) { l.status = st; l.score = [r.hg, r.ag]; }
  }
  for (const c of coupons) if (c.legs.some(l => l.status)) c.status = couponStatus(c);
}
const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();
const PDF_ST = { won: ['✅', 'Gagné'], lost: ['❌', 'Perdu'], void: ['↩️', 'Remboursé'], pending: ['⏳', 'En cours'] };
const pdfLegRow = (l) => {
  const lg = leagueByCode(l.league) || { flag: '⚽' };
  const st = l.status ? PDF_ST[l.status][0] + ' ' : '';
  return `<div class="sel"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag} ${esc(short(l.home))} - ${esc(short(l.away))} · ${esc(dayLabel(l.date))} ${tFmt.format(new Date(l.date))}${l.score ? ` · <b>${l.score[0]}-${l.score[1]}</b>` : ''}</div>
    <div class="ellipsis">${st}<b>${esc(l.label)}</b></div>${l.why ? `<div class="small" style="color:var(--accent)">🧠 ${esc(l.why)}</div>` : ''}</div>
    <div style="text-align:right;flex:none"><span class="odd">${l.estimated ? '~' : ''}${fmtOdds(l.odds)}</span><div class="small muted">${pct(l.p)}</div></div></div>`;
};
function pdfCouponCard(c, today, title) {
  const st = c.status || couponStatus(c), [ico, lab] = PDF_ST[st] || PDF_ST.pending;
  const when = new Date(c.createdAt);
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>${title || (today ? "Coupon d'aujourd'hui" : esc(dayLabel(Date.parse(c.day + 'T12:00:00Z'))))}</b><span>${ico} ${lab}</span></div>
    ${c.legs.map(pdfLegRow).join('')}
    <div class="row" style="justify-content:space-between;margin-top:6px"><span>Cote <b>${fmtOdds(c.odds)}</b> · chance ${pct(c.p)}</span>${st === 'won' ? `<span>+${Math.round(PDF_STAKE * (paidOdds(c) - 1)).toLocaleString('fr-FR')} F</span>` : st === 'lost' ? `<span>-${PDF_STAKE.toLocaleString('fr-FR')} F</span>` : ''}</div>
    ${c.createdAt ? `<div class="small muted">Publié le ${esc(when.toLocaleDateString('fr-FR'))} à ${tFmt.format(when)}, avant le premier match. Jamais modifié ensuite.</div>` : ''}
    <button class="btn sm block wa" style="margin-top:8px" data-shareimg="${regShareImg({ title: String(title || (today ? 'Coupon du père de famille' : 'Coupon du ' + dayLabel(Date.parse(c.day + 'T12:00:00Z')))).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').trim(), legs: c.legs, odds: c.odds, stake: PDF_STAKE, status: st, sub: c.createdAt ? 'publié le ' + when.toLocaleDateString('fr-FR') + ' à ' + tFmt.format(when) : '' })}">📸 Partager en image (WhatsApp)</button></div>`;
}
// Partage d'un coupon en image : les coupons affiches sont enregistres ici, un clic sur [data-shareimg] cree l'image
const shareImgs = new Map();
function regShareImg(c) { const id = 's' + shareImgs.size + '_' + Date.now().toString(36); shareImgs.set(id, c); if (shareImgs.size > 300) shareImgs.delete(shareImgs.keys().next().value); return id; }
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest?.('[data-shareimg]'); if (!b) return;
  const c = shareImgs.get(b.dataset.shareimg); if (!c) return;
  ev.preventDefault(); ev.stopPropagation();
  const old = b.textContent; b.disabled = true; b.textContent = '⏳ Image en préparation...';
  try { const r = await shareCouponImage(c, 'Coupon proposé par BetBot 🤖⚽ https://arnoduble.github.io/BetScoutAI/'); if (r === 'downloaded') toast('Image enregistrée : envoie-la sur WhatsApp'); }
  catch (e) { if (!/cancel|annul|abort/i.test(String(e?.message || e))) toast('Partage impossible sur cet appareil'); }
  finally { b.disabled = false; b.textContent = old; }
}, true);
async function viewPdf() {
  $view.innerHTML = `<h2>👨‍👧 Coupon du père de famille</h2><div id="pdfc">${loader('Chargement du coupon du jour...')}</div>`;
  let hist;
  try { hist = await loadPdfHistory(); } catch { const el = document.getElementById('pdfc'); if (el) el.innerHTML = `<div class="card">Impossible de charger le coupon. Vérifie ta connexion et réessaie.</div>`; return; }
  const el = document.getElementById('pdfc'); if (!el) return;
  const today = new Date().toISOString().slice(0, 10);
  const list = [...hist].sort((a, b) => b.day.localeCompare(a.day));
  const cur = list.find(c => c.day === today);
  const s = pdfStats(hist);
  let h = `<div class="small muted" style="margin-bottom:8px">Chaque matin vers 9 h, l'IA choisit ${PDF_LEGS} paris (${PDF_MAX_LEGS} au plus) pour une cote totale d'environ 1,40 : chaque pari a au moins ${pct(PDF_MIN_P)} de chances, une vraie cote du bookmaker d'au moins ${fmtOdds(PDF_MIN_ODDS)}, et l'IA doit être d'accord avec le bookmaker. Pas de match à surprise : s'il n'y en a pas assez, pas de coupon. Le même coupon pour tout le monde.</div>`;
  h += `<a href="#/montante" class="card pdf-banner">📈 <b>Montante du père de famille</b><span class="small muted"> · 10 000 F remis jour après jour</span> ›</a>`;
  if (!cur) h += `<div class="card">⏳ Le coupon d'aujourd'hui sera publié vers 9 h.</div>`;
  else if (cur.none) h += `<div class="card">🚫 <b>Pas de coupon aujourd'hui.</b> Aucun match du jour n'était assez sûr. Mieux vaut ne pas jouer que jouer un mauvais coupon.</div>`;
  else {
    h += pdfCouponCard(cur, true);
    const future = cur.legs.filter(l => l.date > Date.now());
    if (future.length) h += `<button class="btn block" id="pdf-add">＋ Mettre ${future.length === cur.legs.length ? 'ce coupon' : 'les matchs pas encore commencés'} dans mon coupon</button>`;
  }
  h += `<h3 style="margin-top:16px">📊 Historique</h3>`;
  if (!s.played) h += `<div class="card small">Les résultats s'afficheront ici dès les premiers coupons terminés.</div>`;
  else h += `<div class="card"><div>${s.won} gagné${s.won > 1 ? 's' : ''} · ${s.lost} perdu${s.lost > 1 ? 's' : ''}${s.rate != null ? ` · <b>${pct(s.rate)}</b> de réussite` : ''}</div>
    <div>Avec ${PDF_STAKE.toLocaleString('fr-FR')} F misés sur chaque coupon : <b style="color:${s.profit >= 0 ? 'var(--accent)' : 'var(--danger, #c0392b)'}">${s.profit >= 0 ? '+' : ''}${s.profit.toLocaleString('fr-FR')} F</b></div>
    <div class="small muted">Historique public et daté : <a href="${PDF_PROOF}" target="_blank" rel="noopener">voir chaque enregistrement</a>.</div></div>`;
  h += list.filter(c => c !== cur && !c.none).slice(0, 30).map(c => pdfCouponCard(c, false)).join('');
  const skipped = list.filter(c => c !== cur && c.none).length;
  if (skipped) h += `<div class="small muted">${skipped} jour${skipped > 1 ? 's' : ''} sans coupon (aucun match assez sûr).</div>`;
  h += `<div class="small muted" style="margin-top:8px">Aucun coupon n'est sûr à 100 %. Mise seulement ce que tu peux perdre.</div>`;
  el.innerHTML = h;
  markSeen('pdf', today);
  document.getElementById('pdf-add')?.addEventListener('click', () => {
    const sels = cur.legs.filter(l => l.date > Date.now()).map(l => toSelection({ key: l.key, league: l.league, fixture: { home: l.home, away: l.away, date: l.date }, market: { id: l.marketId, label: l.label, p: l.p }, odds: l.odds, estimated: l.estimated }));
    store.saveCoupon(sels); updateBadge(); location.hash = '#/coupon';
  });
}
async function chatPdf() {
  try {
    const hist = await loadPdfHistory(), today = new Date().toISOString().slice(0, 10);
    const cur = hist.find(c => c.day === today), s = pdfStats(hist);
    const bilan = s.played ? `<br>Bilan : ${s.won} gagné${s.won > 1 ? 's' : ''} sur ${s.won + s.lost}${s.rate != null ? ` (${pct(s.rate)})` : ''}.` : '';
    if (!cur) return `👨‍👧 Le coupon du père de famille d'aujourd'hui sera publié vers 9 h.${bilan}<br><a href="#/pdf">Voir l'historique</a>`;
    if (cur.none) return `👨‍👧 Pas de coupon du père de famille aujourd'hui : aucun match n'était assez sûr.${bilan}<br><a href="#/pdf">Voir l'historique</a>`;
    return `👨‍👧 <b>Coupon du père de famille</b>${pdfCouponCard(cur, true)}${bilan}<br><a href="#/pdf">Ouvrir la rubrique et l'historique</a>`;
  } catch { return `Je n'arrive pas à charger le coupon du jour. Vérifie ta connexion. <a href="#/pdf">Réessayer</a>`; }
}
// Appels de la tache automatique du site (scripts/pdf-coupon.mjs, navigateur sans ecran)
// 🤖 Robot : selections acceptees (la tache du site decide et enregistre, www/js/robot.js)
window.__robotLegs = async (now) => { await healthReady; const top = await ensureTop(null, 'foot'); return robotLegs(candidates(top.entries), now ?? Date.now()); };
window.__robotRequin = async (now) => { await healthReady; const top = await ensureTop(null, 'foot'); return requinLegs(candidates(top.entries), now ?? Date.now()); };
window.__pdfBuild = async (now) => { await healthReady; const top = await ensureTop(null, 'foot'); return buildPdfCoupon(top.entries, now ?? Date.now()); };
window.__pdfSettle = async (sels, apiRes = []) => {
  // 1) resultats officiels fournis par la tache (API-Football) ; 2) le reste par ESPN / football-data
  for (const x of sels) {
    const r = apiRes.find(m => m.code === x.league && sameClub(m.home, x.home) && sameClub(m.away, x.away) && Math.abs(m.date - x.date) < 2 * DAY)
      || apiRes.find(m => sameClub(m.home, x.home) && sameClub(m.away, x.away) && Math.abs(m.date - x.date) < 2 * DAY);
    if (!r) continue;
    const st = settle(x.marketId, r);
    if (st) { x.status = st; x.score = [r.hg, r.ag]; }
  }
  await settleSels(sels);
  return sels;
};
window.__journalSnap = async (now) => {
  const top = await ensureTop(null, 'foot');
  const evFn = (e) => { try { const L = state.leagues[e.league]; if (!L) return null; return bestEvents(combiEngine(L, e.fixture, e.pred), e.fixture.odds || {}, shotsFor(L, e.fixture))[0] || null; } catch { return null; } };
  const mcFn = (e) => { try { const L = state.leagues[e.league]; if (!L) return null; const eng = combiEngine(L, e.fixture, e.pred), o = {};
    for (const pr of COMBI_PROFILES) { const cb = autoCombi(eng, pr.minP, pr.maxLegs); if (cb?.legs?.length >= 2) o[pr.id] = { l: cb.legs, p: Math.round(cb.p * 1000) / 1000 }; }
    return Object.keys(o).length ? o : null; } catch { return null; } };
  return journalSnapshot(top.entries, now ?? Date.now(), evFn, mcFn);
};
window.__pdfDiag = async (legs) => Promise.all(legs.map(async (l) => { try { const r = await espnResults(l.league, l.date); return { league: l.league, n: r.length, ex: r.slice(0, 3).map(m => m.home + ' ' + m.hg + '-' + m.ag + ' ' + m.away) }; } catch (e) { return { league: l.league, err: String(e?.message || e).slice(0, 200) }; } }));

// ---------- RESULTATS (hier / aujourd'hui, en direct) de tous les championnats suivis ----------
const resLeagues = () => store.settings.favorites.filter(c => { const l = leagueByCode(c); return l && (l.sport ? ['hockey', 'basket'].includes(l.sport) : !!ESPN_SLUG[c]); });
const ymdUTC = (t) => new Date(t).toISOString().slice(0, 10);
/** Matchs d'un jour (0 = aujourd'hui, -1 = hier) : [{ code, home, away, hg, ag, state, clock, goals, date }] */
async function dayResults(off) {
  const day = Date.now() + off * DAY, key = ymdUTC(day);
  const out = await Promise.all(resLeagues().map(async (code) => {
    try {
      const sp = leagueByCode(code)?.sport;
      const list = (off === 0 && !sp) ? await espnLive(code) : (await espnResults(code, Date.parse(key + 'T12:00:00Z'))).map(m => ({ ...m, state: 'post' }));
      return list.filter(m => ymdUTC(m.date) === key && (m.state === 'in' || m.state === 'post')).map(m => ({ ...m, code }));
    } catch { return []; }
  }));
  return out.flat().sort((a, b) => a.date - b.date);
}
const resLine = (m, withGoals) => `<div class="sel"><div class="grow" style="min-width:0"><div class="ellipsis">${m.state === 'in' ? '🔴 ' : ''}${esc(short(m.home))} <b>${m.hg} - ${m.ag}</b> ${esc(short(m.away))}</div>
  <div class="small muted ellipsis">${m.state === 'in' ? esc(m.clock || m.detail || 'en cours') : 'Terminé · ' + tFmt.format(new Date(m.date))}${withGoals && m.goals?.length ? ' · ⚽ ' + m.goals.map(g => `${esc(g.name.split(' ').slice(-1)[0])} ${esc(g.min)}${g.pen ? ' (pen.)' : g.og ? ' (csc)' : ''}`).join(', ') : ''}</div></div></div>`;
let resTimer = null;
async function viewResults() {
  const off = state.resOff ?? 0;
  $view.innerHTML = `<h2>📋 Résultats</h2><div class="seg">${[[-1, 'Hier'], [0, "Aujourd'hui"]].map(([o, l]) => `<button data-roff="${o}" class="${off === o ? 'on' : ''}">${l}</button>`).join('')}</div><div id="resc">${loader('Chargement des scores...')}</div>`;
  $view.querySelectorAll('[data-roff]').forEach(b => b.onclick = () => { state.resOff = +b.dataset.roff; viewResults(); });
  const list = await dayResults(off);
  const el = document.getElementById('resc'); if (!el) return;
  if (!list.length) el.innerHTML = `<div class="card">${off === 0 ? "Aucun match terminé ou en cours pour l'instant dans tes championnats." : "Aucun résultat hier dans tes championnats."}<div class="small muted">Les championnats suivis se choisissent dans ⚙️ Réglages.</div></div>`;
  else {
    const by = {}; list.forEach(m => (by[m.code] ||= []).push(m));
    el.innerHTML = `<div class="small muted" style="margin-bottom:6px">${list.length} match${list.length > 1 ? 's' : ''}${list.some(m => m.state === 'in') ? ` · ${list.filter(m => m.state === 'in').length} en direct (mise à jour chaque minute)` : ''}. Source : ESPN.</div>`
      + Object.entries(by).map(([c, ms]) => { const lg = leagueByCode(c); return `<h3>${lg?.flag || ''} ${esc(lg?.name || c)}</h3><div class="card">${ms.map(m => resLine(m, true)).join('')}</div>`; }).join('');
  }
  clearTimeout(resTimer);
  if (off === 0) resTimer = setTimeout(() => { if (location.hash === '#/resultats' && !document.hidden) viewResults(); }, 60000);
}
async function chatResults(text) {
  const q = text.toLowerCase();
  const offs = /hier|veille/.test(q) ? [-1] : /aujourd|ce soir|ce matin|en direct|en cours/.test(q) ? [0] : [0, -1];
  const lists = await Promise.all(offs.map(dayResults));
  const all = lists.flat();
  if (!all.length) return cantDo(`te donner de résultat ${offs.length === 1 ? (offs[0] ? "d'hier" : "d'aujourd'hui") : "d'hier ou d'aujourd'hui"} dans tes championnats.`, 'd\'ouvrir <a href="#/resultats">📋 Résultats</a> ou d\'ajouter des championnats dans ⚙️ Réglages.');
  const f = findFixture(text, all) || findFixture(text, all, { fuzzy: true });
  if (f) {
    const lg = leagueByCode(f.code);
    return `${lg?.flag || '⚽'} <b>${esc(f.home)} ${f.hg} - ${f.ag} ${esc(f.away)}</b><br>${f.state === 'in' ? `🔴 En cours : ${esc(f.clock || f.detail || '')}` : `✅ Terminé (${esc(dayLabel(f.date))})`}`
      + (f.goals?.length ? `<br>⚽ ${f.goals.map(g => `${esc(g.name)} ${esc(g.min)}${g.pen ? ' (pen.)' : g.og ? ' (csc)' : ''}`).join(', ')}` : '') + `<br><a href="#/resultats">Tous les résultats</a>`;
  }
  const show = all.slice(-15).reverse();
  return `📋 <b>Derniers résultats</b> de tes championnats :<div class="card chat-card">${show.map(m => resLine(m, false).replace('<div class="sel">', `<div class="sel"><span style="flex:none;margin-right:4px">${leagueByCode(m.code)?.flag || ''}</span>`)).join('')}</div>${all.length > 15 ? `<a href="#/resultats">Voir les ${all.length} résultats</a>` : '<a href="#/resultats">Ouvrir les résultats</a>'}`;
}

// ---------- BILAN DE L'IA (journal des pronostics enregistres avant match) ----------
// 🩺 Sante de l'IA (controle qualite automatique, calcule par le serveur a partir du journal)
function healthHtml(H) {
  if (!H?.groups?.length) return '';
  const ICON = { wait: '⏳', ok: '✅', good: '🟢', bad: '🔧' };
  const row = (g) => { const name = g.key.startsWith('lg:') ? (leagueByCode(g.key.slice(3))?.name || g.label) : g.label;
    const txt = g.status === 'wait' ? `${g.n}/100 cas : trop tôt pour juger`
      : `${pct(g.obs)} réussis pour ${pct(g.ann)} annoncés · ${g.n} cas`
        + (g.status === 'good' ? ' · meilleur que prévu' : g.status === 'bad' ? (g.excluded ? ' · 🚫 retiré des coupons automatiques' : ` · corrigé de ${Math.round(g.corr * 100)} points`) : '');
    return `<div class="row small" style="padding:5px 0;gap:8px;align-items:flex-start;border-bottom:1px solid var(--line, #eee)"><span>${g.excluded ? '🚫' : ICON[g.status]}</span><span class="grow"><b>${esc(name)}</b><br><span class="muted">${txt}</span></span></div>`; };
  const fams = H.groups.filter(g => !g.key.startsWith('lg:')), lgs = H.groups.filter(g => g.key.startsWith('lg:') && g.n >= 20).sort((a, b) => a.status === 'bad' ? -1 : b.n - a.n);
  const bad = H.groups.filter(g => g.status === 'bad').length;
  return `<h3>🩺 Santé de l'IA</h3><div class="card">
    <div class="small">${bad ? `🔧 <b>${bad} point${bad > 1 ? 's' : ''} faible${bad > 1 ? 's' : ''} détecté${bad > 1 ? 's' : ''}</b> et corrigé${bad > 1 ? 's' : ''} automatiquement.` : '✅ Aucun défaut prouvé pour l\'instant.'}
      <span class="muted">Contrôle refait à chaque mise à jour : un défaut n'est retenu qu'après 100 cas et un écart trop grand pour être du hasard. L'IA trop confiante est corrigée (10 points maximum) ; au-delà, le pari est retiré des coupons automatiques.</span></div>
    <div style="margin-top:6px">${fams.map(row).join('')}</div>
    ${lgs.length ? `<details style="margin-top:8px"><summary class="small"><b>Par championnat</b> (${lgs.length})</summary>${lgs.map(row).join('')}</details>` : ''}</div>`;
}
// BetBot (ancien moteur) contre BotBet (moteur strategie) : memes regles de publication, coupons fabriques separement
async function compareApps() {
  const box = document.getElementById('cmp-apps'); if (!box) return;
  const ld = (f) => loadPdfHistory(f).catch(() => []);
  const [p1, w1, p2, w2] = await Promise.all([ld('pdf-history.json'), ld('weekend-history.json'), ld(HIST_PREFIX + 'pdf-history.json'), ld(HIST_PREFIX + 'weekend-history.json')]);
  const since = Date.parse('2026-12-12T00:00:00Z');
  const pf = (h) => pdfStats(h.filter(c => Date.parse(c.day + 'T12:00:00Z') >= since));
  const wf = (h, id) => weekendStats(h.filter(x => (x.coupons || []).some(c => c.createdAt >= since)), id);
  const cell = (s) => s.played ? `${s.won}/${s.won + s.lost} · <b style="color:${s.profit >= 0 ? 'var(--accent)' : 'var(--danger, #c0392b)'}">${s.profit >= 0 ? '+' : ''}${s.profit.toLocaleString('fr-FR')} F</b>` : '<span class="muted">-</span>';
  const rows = [['👨‍👧 Père de famille', pf(p1), pf(p2)], ...Object.entries(WE_PROFILES).filter(([id]) => SHOWN_PROFILES.includes(id)).map(([id, [ic, nm]]) => [`${ic} ${nm}`, wf(w1, id), wf(w2, id)])];
  box.innerHTML = `<h3>🆚 BetBot contre BotBet</h3><div class="card small">Depuis le 12/12/2026, chaque appli publie ses propres coupons : BetBot avec l'ancien moteur, BotBet avec le 🧠 moteur stratégie. Gagnés / joués et bénéfice pour 1 000 F par coupon.
    <table style="width:100%;margin-top:8px"><tr><td></td><td><b>BetBot</b></td><td><b>BotBet</b></td></tr>${rows.map(([n, a, b]) => `<tr><td>${n}</td><td>${cell(a)}</td><td>${cell(b)}</td></tr>`).join('')}</table>
    <div class="muted" style="margin-top:6px">Il faut au moins 4 à 6 semaines pour qu'une différence veuille dire quelque chose.</div></div>` + duelHtml(pf(p2), Object.keys(WE_PROFILES).map(id => wf(w2, id)), since);
}
/** 🧑 Toi contre l'IA : tes paris de Suivi contre les coupons publiés par BotBet, même calcul (1 000 F par coupon). */
function duelHtml(pdfS, weS, since) {
  const mine = store.bets.filter(b => (b.placed || b.id) >= since && ['won', 'lost'].includes(b.status) && b.stake > 0);
  const me = { played: mine.length, won: mine.filter(b => b.status === 'won').length, profit: Math.round(mine.reduce((x, b) => x + 1000 * (betReturn(b) / b.stake - 1), 0)) };
  const ia = [pdfS, ...weS].reduce((t, x) => ({ played: t.played + x.won + x.lost, won: t.won + x.won, profit: t.profit + x.profit }), { played: 0, won: 0, profit: 0 });
  const col = (x) => x.played ? `<b>${x.won}/${x.played}</b> gagnés (${pct(x.won / x.played)})<br><b style="color:${x.profit >= 0 ? 'var(--accent)' : 'var(--danger, #c0392b)'}">${x.profit >= 0 ? '+' : ''}${x.profit.toLocaleString('fr-FR')} F</b>` : '<span class="muted">pas encore de pari réglé</span>';
  const verdict = me.played < 20 || ia.played < 20 ? 'Il faut au moins 20 coupons réglés de chaque côté pour désigner un gagnant.'
    : me.profit > ia.profit ? '🏆 Pour l\'instant, <b>tu fais mieux que l\'IA</b> : continue, et dis-moi tes paris pour que l\'IA apprenne de toi.' : '🏆 Pour l\'instant, <b>l\'IA fait mieux</b> que tes paris.';
  return `<h3>🧑 Toi contre l'IA</h3><div class="card small">Tes paris enregistrés dans 📈 Suivi contre tous les coupons publiés par BotBet (père de famille + week-end), depuis le 12/12/2026. Bénéfice compté pour 1 000 F par coupon, des deux côtés.
    <table style="width:100%;margin-top:8px"><tr><td><b>🧑 Toi</b></td><td><b>🤖 BotBet</b></td></tr><tr><td>${col(me)}</td><td>${col(ia)}</td></tr></table>
    <div style="margin-top:6px">${verdict}</div></div>`;
}
async function viewBilan() {
  $view.innerHTML = `<h2>📊 Bilan de l'IA</h2><div id="bilc">${loader('Chargement du bilan...')}</div>`;
  let st; try { st = await loadPdfHistory('journal-stats.json'); } catch { const el = document.getElementById('bilc'); if (el) el.innerHTML = `<div class="card">Bilan indisponible pour l'instant. Réessaie plus tard.</div>`; return; }
  const el = document.getElementById('bilc'); if (!el) return;
  const T = st.total || {};
  const rate = (a, b) => b ? pct(a / b) : '—';
  let h = `<div class="small muted" style="margin-bottom:8px">Chaque jour, les probabilités 1N2 de l'IA sont enregistrées <b>avant</b> les matchs, puis comparées au résultat officiel. Rien n'est recalculé après coup.${st.since ? ` Depuis le ${esc(new Date(st.since).toLocaleDateString('fr-FR'))}.` : ''}</div>`;
  if (!T.n) h += `<div class="card">Les premiers résultats arrivent après les prochains matchs. Il faudra 4 à 6 week-ends pour que les chiffres soient solides.</div>`;
  else {
    h += `<div class="card"><b>${T.n} matchs suivis</b>
      <div style="margin-top:6px">🟰 <b>Nul probable</b> (IA ≥ 28 %) : <b>${rate(T.flaggedDraws, T.flagged)}</b> de nuls sur ${T.flagged} matchs <span class="small muted">(attendu ~29 %)</span></div>
      <div>Tous les matchs : ${rate(T.draws, T.n)} de nuls <span class="small muted">(attendu ~25,5 %)</span> · IA &lt; 22 % : ${rate(T.lowDraws, T.low)} <span class="small muted">(attendu ~16 %)</span></div>
      <div style="margin-top:6px">🎯 Pronostic 1N2 (un résultat dépasse 50 %) : <b>${rate(T.singleOk, T.single)}</b> de bons sur ${T.single}</div>
      <div>🛡️ Double chance (aucun ne dépasse 50 %) : <b>${rate(T.dcOk, T.dc)}</b> de bons sur ${T.dc}</div>
      ${T.ev?.n ? `<div style="margin-top:6px">🔎 <b>Événement le plus probable</b> : <b>${rate(T.ev.ok, T.ev.n)}</b> de réussite sur ${T.ev.n} <span class="small muted">(annoncé ${pct(T.ev.pAvg)} en moyenne, cote moyenne ~${fmtOdds(T.ev.oAvg)})</span></div>
        <div class="small muted">${Object.entries(T.ev.fams).map(([k, v]) => `${esc(EVENT_FAMS[k])} : ${rate(v.ok, v.n)} sur ${v.n} (annoncé ${pct(v.pAvg)})`).join(' · ')}</div>` : ''}
      ${T.dis?.n ? `<div style="margin-top:6px">⚖️ <b>Désaccords IA / bookmaker</b> (${T.dis.n} matchs) : l'IA seule avait raison ${rate(T.dis.iaBetter, T.dis.n)} du temps <span class="small muted">(score d'erreur IA ${T.dis.iaBrier.toFixed(3)}, bookmaker ${T.dis.bkBrier.toFixed(3)} : le plus bas gagne)</span></div>` : ''}
      ${T.mc && Object.keys(T.mc).length ? `<div style="margin-top:6px">🎯 <b>MyCombi IA</b> (combiné entier, puis sélections une par une) :</div>` + Object.entries(T.mc).map(([k, v]) => `<div class="small">• ${{ sur: 'IA Sûr', equilibre: 'IA Équilibré', audacieux: 'IA Audacieux' }[k]} : <b>${rate(v.ok, v.n)}</b> passés sur ${v.n} <span class="muted">(annoncé ${pct(v.pAvg)})</span> · sélections ${rate(v.legsOk, v.legs)}</div>`).join('') : ''}
      ${T.flagged < 150 ? `<div class="small muted" style="margin-top:6px">⚠️ Moins de 150 matchs 🟰 : le hasard pèse encore beaucoup sur ces chiffres.</div>` : ''}</div>`;
    h += healthHtml(st.health);
    h += '<div id="cmp-apps"></div>';
    h += `<h3>Par semaine</h3><div class="card"><table class="small" style="width:100%;border-collapse:collapse"><tr><th align="left">Semaine du</th><th>Matchs</th><th>Nuls 🟰</th><th>1N2</th><th>DC</th><th>🔎</th></tr>`
      + st.weeks.map(w => `<tr style="border-top:1px solid var(--line,#eee)"><td>${esc(new Date(w.week).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}</td><td align="center">${w.n}</td><td align="center">${rate(w.flaggedDraws, w.flagged)} <span class="muted">(${w.flagged})</span></td><td align="center">${rate(w.singleOk, w.single)}</td><td align="center">${rate(w.dcOk, w.dc)}</td><td align="center">${rate(w.ev?.ok, w.ev?.n)}</td></tr>`).join('') + `</table></div>`;
  }
  h += `<div class="small muted">Si un chiffre reste loin de l'attendu sur plusieurs semaines, la règle correspondante de l'appli devra être corrigée.</div>`;
  el.innerHTML = h;
  compareApps();
}

// ---------- REGLE « DOUBLE CHANCE DU FAVORI OU PAS DE NUL » ----------
const REGLE_TABLE = [['80 % et plus', '17,7 %', '9,8 %', '1X / X2 (passe 90 %)'], ['70-80 %', '24,7 %', '19,4 %', '1X / X2 (passe 81 %)'], ['55-70 %', '~26-29 %', '~26-29 %', 'les deux se valent'], ['50-55 % (serré)', '29,2 %', '33,8 %', '12 « pas de nul » (passe 71 %)']];
// ---------- ⚖️ IA contre bookmaker : matchs en desaccord a suivre ----------
function bindOpen(el) { el.querySelectorAll('[data-open]').forEach(d => d.onclick = (ev) => { if (ev.target.closest('button,a')) return; const [code, k] = d.dataset.open.split('§'); const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k); if (idx >= 0) location.hash = `#/match/${code}/${idx}`; }); }
// ---------- ⚽ Rubrique plus / moins de buts (deux variables : « plus de » OU « moins de ») ----------
// Test 2022-2026 (6 670 matchs, 5 grands championnats) : la ligne la plus probable entre +1,5 / +2,5 / -2,5 / -3,5
// annoncee 78,2 % -> 79,2 % reels ; « -2,5 » est un pari a ~50 % par nature : jamais dans les selections sures.
const OU_LINES = { both: ['O1.5', 'O2.5', 'U3.5', 'U2.5', 'U4.5'], over: ['O1.5', 'O2.5', 'O3.5'], under: ['U3.5', 'U2.5', 'U4.5'] };
async function viewButs() {
  const bt = state.bt ||= { days: 2, mode: 'both', minP: 0.75, n: 5 };
  $view.innerHTML = `<h2>⚽ Plus / moins de buts</h2>
    <div class="card small">Pour chaque match, l'IA garde <b>la ligne la plus probable</b>. Testé sur 6 670 matchs (2022-2026) : annoncé 78 %, <b>79 % réels</b>. Les probabilités sont corrigées automatiquement par la 🩺 Santé de l'IA, et chaque coupon ajouté au Suivi est réglé après le match.</div>
    <div class="small" style="margin:10px 0 4px"><b>Période</b></div><div class="chips">${[[1, "Aujourd'hui"], [2, '48 heures'], [7, '7 jours']].map(([d, l]) => `<button class="chip ${bt.days === d ? 'on' : ''}" data-btd="${d}">${l}</button>`).join('')}</div>
    <div class="small" style="margin:10px 0 4px"><b>Choix</b></div><div class="chips" style="flex-wrap:wrap">${[['both', '⚖️ Plus OU moins (le plus probable)'], ['over', '📈 Plus de buts'], ['under', '📉 Moins de buts']].map(([k, l]) => `<button class="chip ${bt.mode === k ? 'on' : ''}" data-btm="${k}">${l}</button>`).join('')}</div>
    <div class="small" style="margin:10px 0 4px"><b>Sûreté minimum par sélection</b></div><div class="chips">${[[0.7, '70 %'], [0.75, '75 %'], [0.8, '80 %'], [0.85, '85 %']].map(([v, l]) => `<button class="chip ${bt.minP === v ? 'on' : ''}" data-btp="${v}">${l}</button>`).join('')}</div>
    <div class="small" style="margin:10px 0 4px"><b>Nombre de sélections : <span id="btn-v">${bt.n}</span></b></div><input type="range" id="btn" min="1" max="30" value="${bt.n}" style="width:100%">
    <div id="btc">${loader('Analyse des buts...')}</div>`;
  $view.querySelectorAll('[data-btd]').forEach(b => b.onclick = () => { bt.days = +b.dataset.btd; viewButs(); });
  $view.querySelectorAll('[data-btm]').forEach(b => b.onclick = () => { bt.mode = b.dataset.btm; viewButs(); });
  $view.querySelectorAll('[data-btp]').forEach(b => b.onclick = () => { bt.minP = +b.dataset.btp; viewButs(); });
  const rg = document.getElementById('btn'); rg.oninput = () => { document.getElementById('btn-v').textContent = rg.value; }; rg.onchange = () => { bt.n = +rg.value; viewButs(); };
  const top = await ensureTop(null, 'foot').catch(() => null);
  const el = document.getElementById('btc'); if (!el) return;
  const now = Date.now(), end = bt.days === 1 ? new Date().setHours(23, 59, 59, 999) : now + bt.days * DAY;
  const ents = (top?.entries || []).filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date <= end);
  const lines = new Set(OU_LINES[bt.mode]);
  // une seule ligne par match : la plus probable parmi celles qui paient encore (cote >= 1,12)
  const per = new Map();
  for (const c of candidates(ents)) {
    if (!lines.has(c.market.id) || c.market.p < bt.minP || c.odds < 1.12) continue;
    const cur = per.get(c.key); if (!cur || c.market.p > cur.market.p) per.set(c.key, c);
  }
  const all = [...per.values()].sort((a, b) => b.market.p - a.market.p);
  if (!all.length) { el.innerHTML = `<div class="card">Aucune ligne à ${pct(bt.minP)} ou plus sur cette période. Baisse la sûreté minimum ou prends « 7 jours ».</div>`; return; }
  const sel = all.slice(0, bt.n).sort((a, b) => a.fixture.date - b.fixture.date);
  const odds = sel.reduce((s, c) => s * c.odds, 1), p = sel.reduce((s, c) => s * c.market.p, 1);
  const why = (c) => { const pr = c.pred, mt = matchType(pr, c.fixture.odds || {});
    return `${(pr.lh + pr.la).toFixed(1).replace('.', ',')} buts attendus (${esc(short(c.fixture.home))} ${pr.lh.toFixed(1).replace('.', ',')} · ${esc(short(c.fixture.away))} ${pr.la.toFixed(1).replace('.', ',')})${mt ? (mt.type === 'ferme' ? ' · 🔒 match fermé' : ' · 🔓 match ouvert') : ''}${c.estimated ? '' : ' · cote réelle'}`; };
  el.innerHTML = `<h3>🎯 Ton coupon buts · ${sel.length} sélection${sel.length > 1 ? 's' : ''}</h3>
    <div class="card">${sel.map(c => `<div class="sel" data-open="${esc(c.league + '§' + c.key)}" style="cursor:pointer;align-items:flex-start"><div class="grow" style="min-width:0">
      <div class="small muted ellipsis">${(leagueByCode(c.league) || {}).flag || ''} ${esc(short(c.fixture.home))} - ${esc(short(c.fixture.away))} · ${esc(dayLabel(c.fixture.date))} ${tFmt.format(new Date(c.fixture.date))}</div>
      <div class="ellipsis"><b>${esc(c.market.label)}</b></div><div class="small muted">${why(c)}</div></div>
      <div class="small" style="text-align:right;flex:none"><b>${pct(c.market.p)}</b><br>${c.estimated ? '~' : ''}${fmtOdds(c.odds)}</div></div>`).join('')}</div>
    <div class="card small"><b>Cote ${fmtOdds(odds)}</b> · chance ${pct(p, 1)} · 1 000 F rapporteraient ${money(1000 * odds)}
      <div class="muted">Les ${sel.length} meilleures lignes parmi ${all.length} matchs à ${pct(bt.minP)} ou plus.${sel.length > 4 ? ` ⚠️ Avec ${sel.length} sélections, le coupon passe environ ${Math.max(1, Math.round(p * 10))} fois sur 10${p < 0.1 ? ' (moins d\'1 fois sur 10)' : ''}.` : ''}</div></div>
    ${chatPicksHtml(sel, 'Mettre dans mon coupon (puis Suivi pour le règlement)').replace(/^<div class="card chat-card">[\s\S]*?<\/div><button/, '<button')}
    <button class="btn block wa" style="margin-top:8px" data-shareimg="${regShareImg({ title: '⚽ Coupon buts', legs: sel.map(c => ({ home: c.fixture.home, away: c.fixture.away, date: c.fixture.date, label: c.market.label, odds: c.odds, estimated: c.estimated })), odds, stake: 1000 })}">📸 Partager en image (WhatsApp)</button>`;
  el.querySelectorAll('[data-chatadd]').forEach(b => b.onclick = () => { const list = state.chatPicks?.[b.dataset.chatadd]; if (!list) return;
    list.forEach(c => store.addToCoupon(c._sel || toSelection(c))); updateBadge(); b.textContent = '✓ Dans ton coupon : enregistre-le pour le suivi'; b.disabled = true; });
  bindOpen(el);
}
// ---------- 🟨 Rubrique cartons ----------
function cardInfo(e) {
  const L = state.leagues[e.league], f = e.fixture; if (!L || e.pred.sport) return null;
  const eng = combiEngine(L, f, e.pred); if (!eng.cards) return null;
  const { kh, ka } = eng.cards, res = L.data?.results || [];
  const pk = (team) => { if (!L.players) return []; const k = Object.keys(L.players).find(n => sameClub(n, team)); return k ? bookedPlayers(L.players[k]) : []; };
  return { e, L, f, kh, ka, ref: eng.cards.referee, fh: teamFouls(res, f.home), fa: teamFouls(res, f.away), ph: pk(f.home), pa: pk(f.away), aggH: aggressive(L, f.home), aggA: aggressive(L, f.away) };
}
function cardWhy(c, withPlayers = true) {
  const n = (x) => x.toFixed(1).replace('.', ',');
  const pl = withPlayers ? [...c.ph.map(p => [p, c.f.home]), ...c.pa.map(p => [p, c.f.away])].sort((a, b) => b[0].per90 - a[0].per90).slice(0, 2) : [];
  return `🟨 attendus : ${esc(short(c.f.home))} <b>${n(c.kh)}</b> · ${esc(short(c.f.away))} <b>${n(c.ka)}</b> · total <b>${n(c.kh + c.ka)}</b>`
    + (c.fh != null && c.fa != null ? `<br>⚠️ fautes/match : ${n(c.fh)} · ${n(c.fa)}` : '')
    + (c.aggH || c.aggA ? ` · 🟨 ${[c.aggH && short(c.f.home), c.aggA && short(c.f.away)].filter(Boolean).map(esc).join(' & ')} agressi${c.aggH && c.aggA ? 'ves' : 've'}` : '')
    + (c.ref ? `<br>👨‍⚖️ arbitre ${esc(c.ref)}` : '')
    + (pl.length ? `<br>👤 plus avertis : ${pl.map(([p, t]) => `${esc(p.name)} (${esc(short(t))}, ${p.yc} 🟨${p.rc ? ' ' + p.rc + ' 🟥' : ''})`).join(', ')}` : '');
}
async function viewCartons() {
  const ck = state.ck ||= { days: 2, mode: 'sur', n: 5 };
  $view.innerHTML = `<h2>🟨 Coupons cartons</h2>
    <div class="card small">Cartons attendus pour chaque équipe d'après sa saison (jaunes + rouges), l'adversaire et l'arbitre. <b>Modèle vérifié</b> : 49,4 % annoncés, 49,5 % réels sur 6 484 paris de la saison 2025-26 ; coupons « + de X cartons » à 72 % minimum : 79 % de réussite sur 1 068 matchs.</div>
    <div class="small" style="margin:10px 0 4px"><b>Période</b></div><div class="chips">${[[1, "Aujourd'hui"], [2, '48 heures'], [7, '7 jours']].map(([d, l]) => `<button class="chip ${ck.days === d ? 'on' : ''}" data-ckd="${d}">${l}</button>`).join('')}</div>
    <div class="small" style="margin:10px 0 4px"><b>Type de pari</b></div><div class="chips" style="flex-wrap:wrap">${[['sur', '🛡️ Le plus sûr'], ['lignes', '📈 + de X cartons'], ['equipe', '⚔️ Équipe la plus sanctionnée ou égalité']].map(([k, l]) => `<button class="chip ${ck.mode === k ? 'on' : ''}" data-ckm="${k}">${l}</button>`).join('')}</div>
    <div class="small" style="margin:10px 0 4px"><b>Nombre de sélections : <span id="ckn-v">${ck.n}</span></b></div><input type="range" id="ckn" min="1" max="30" value="${ck.n}" style="width:100%">
    <div id="ckc">${loader('Analyse des cartons...')}</div>`;
  $view.querySelectorAll('[data-ckd]').forEach(b => b.onclick = () => { ck.days = +b.dataset.ckd; viewCartons(); });
  $view.querySelectorAll('[data-ckm]').forEach(b => b.onclick = () => { ck.mode = b.dataset.ckm; viewCartons(); });
  const rg = document.getElementById('ckn'); rg.oninput = () => { document.getElementById('ckn-v').textContent = rg.value; }; rg.onchange = () => { ck.n = +rg.value; viewCartons(); };
  const top = await ensureTop(null, 'foot').catch(() => null);
  const el = document.getElementById('ckc'); if (!el) return;
  const now = Date.now(), end = ck.days === 1 ? new Date().setHours(23, 59, 59, 999) : now + ck.days * DAY;
  const infos = (top?.entries || []).filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date <= end).map(cardInfo).filter(Boolean);
  if (!infos.length) { el.innerHTML = `<div class="card">Aucun match avec statistiques de cartons sur cette période. Essaie « 7 jours ».</div>`; return; }
  const picks = infos.map(c => ({ c, pk: cardPick(c.kh, c.ka, c.f.home, c.f.away, ck.mode) })).filter(x => x.pk);
  const sel = [...picks].sort((a, b) => b.pk.p - a.pk.p).slice(0, ck.n).sort((a, b) => a.c.f.date - b.c.f.date);
  const odds = sel.reduce((s, x) => s * Math.max(1.03, 0.93 / x.pk.p), 1), p = sel.reduce((s, x) => s * x.pk.p, 1);
  const row = (c, pk) => `<div class="sel" data-open="${esc(c.e.league + '§' + c.e.key)}" style="cursor:pointer;align-items:flex-start"><div class="grow" style="min-width:0">
      <div class="small muted ellipsis">${(leagueByCode(c.e.league) || {}).flag || ''} ${esc(short(c.f.home))} - ${esc(short(c.f.away))} · ${esc(dayLabel(c.f.date))} ${tFmt.format(new Date(c.f.date))}</div>
      ${pk ? `<div class="ellipsis"><b>${esc(pk.label)}</b></div>` : ''}<div class="small" style="margin-top:2px">${cardWhy(c)}</div></div>
      ${pk ? `<div class="small" style="text-align:right;flex:none"><b>${pct(pk.p)}</b><br>~${fmtOdds(0.93 / pk.p)}</div>` : ''}</div>`;
  el.innerHTML = `<h3>🎯 Ton coupon cartons · ${sel.length} sélection${sel.length > 1 ? 's' : ''}</h3><div class="card">${sel.map(x => row(x.c, x.pk)).join('')}</div>
    <div class="card small"><b>Cote estimée ~${fmtOdds(odds)}</b> · chance ${pct(p, 1)} · 1 000 F rapporteraient ~${money(1000 * odds)}
      <div class="muted">Les meilleures sélections parmi ${infos.length} matchs analysés, une par match. Cotes estimées (~) : joue seulement si ton bookmaker paie au moins autant.${sel.length > 8 ? ' Plus il y a de sélections, plus le coupon perd souvent.' : ''}</div></div>
    <button class="btn block wa" data-shareimg="${regShareImg({ title: '🟨 Coupon cartons', legs: sel.map(x => ({ home: x.c.f.home, away: x.c.f.away, date: x.c.f.date, label: x.pk.label, odds: 0.93 / x.pk.p, estimated: true })), odds, stake: 1000 })}">📸 Partager en image (WhatsApp)</button>
    <h3 style="margin-top:16px">📋 Tous les matchs analysés (${infos.length})</h3><div class="small muted" style="margin-bottom:4px">Du plus grand nombre de cartons attendus au plus petit.</div>
    <div class="card">${[...infos].sort((a, b) => (b.kh + b.ka) - (a.kh + a.ka)).slice(0, 60).map(c => row(c, null)).join('')}</div>`;
  bindOpen(el);
}
async function viewDesaccord() {
  const days = state.disDays ||= 3;
  $view.innerHTML = `<h2>⚖️ IA contre bookmaker</h2>
    <div class="card small">L'IA seule (buts, Elo, possession, blessés, match retour) estime chaque résultat <b>sans regarder les cotes</b>. Quand son estimation s'écarte d'au moins 10 points de celle du bookmaker, le match arrive ici.
      <div class="muted" style="margin-top:6px">⚠️ Le bookmaker a souvent raison : ces matchs sont à <b>suivre</b>, pas à jouer les yeux fermés. Le bilan en bas dit qui a eu raison jusqu'ici.</div></div>
    <div class="chips">${[[1, "Aujourd'hui"], [3, '3 jours'], [7, '7 jours']].map(([d, l]) => `<button class="chip ${days === d ? 'on' : ''}" data-ddays="${d}">${l}</button>`).join('')}</div>
    <div id="disc">${loader('Recherche des désaccords...')}</div><div id="disb"></div>`;
  $view.querySelectorAll('[data-ddays]').forEach(b => b.onclick = () => { state.disDays = +b.dataset.ddays; viewDesaccord(); });
  const LAB = { '1': (f) => 'Victoire ' + short(f.home), N: () => 'Match nul', '2': (f) => 'Victoire ' + short(f.away) };
  // bilan (serveur) en parallele
  loadPdfHistory('journal-stats.json').then(st => {
    const el = document.getElementById('disb'); if (!el) return;
    const d = st?.total?.dis, rec = st?.disRecent || [];
    const LB = ['Victoire domicile', 'Match nul', 'Victoire extérieur'];
    el.innerHTML = `<h3 style="margin-top:16px">📊 Qui a raison ?</h3><div class="card small">${d?.n ? `Sur <b>${d.n}</b> désaccords terminés depuis le ${esc(st.since || '')} :<br>
      • L'IA a été plus juste que le bookmaker dans <b>${Math.round(100 * d.iaBetter / d.n)} %</b> des cas (score d'erreur IA ${d.iaBrier.toFixed(3)}, bookmaker ${d.bkBrier.toFixed(3)} : le plus bas gagne).<br>
      ${d.bets ? `• En jouant à chaque fois le résultat préféré par l'IA (1 000 F par match) : ${d.won}/${d.bets} gagnés, <b style="color:${d.profit >= 0 ? 'var(--accent)' : 'var(--danger, #c0392b)'}">${d.profit >= 0 ? '+' : ''}${Math.round(d.profit * 1000).toLocaleString('fr-FR')} F</b> <span class="muted">(cotes estimées)</span>.` : ''}
      <div class="muted" style="margin-top:4px">${d.n < 100 ? 'Moins de 100 matchs : trop tôt pour conclure.' : ''}</div>` : 'Pas encore de désaccord terminé : le bilan se remplit au fil des matchs.'}</div>
      ${rec.length ? `<h3>🕘 Derniers désaccords</h3><div class="card">${rec.slice(0, 25).map(r => { const lg = leagueByCode(r.lg) || { flag: '⚽' };
        return `<div class="sel"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag} ${esc(short(r.h))} - ${esc(short(r.a))} · ${esc(dayLabel(r.t))} · <b>${r.s[0]}-${r.s[1]}</b></div>
          <div class="ellipsis">${r.ok ? '✅' : '❌'} ${LB[r.side]} : IA ${pct(r.m[r.side])} · bookmaker ${pct(r.b[r.side])}</div></div></div>`; }).join('')}</div>` : ''}`;
  }).catch(() => {});
  const top = await ensureTop(null, 'foot').catch(() => null);
  const el = document.getElementById('disc'); if (!el) return;
  const now = Date.now() - 2 * 3600000, end = days === 1 ? new Date().setHours(23, 59, 59, 999) : Date.now() + days * DAY;
  const list = (top?.entries || []).filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date <= end)
    .map(e => ({ e, dg: disagreement(e.pred) })).filter(x => x.dg).sort((a, b) => Math.abs(b.dg.gap) - Math.abs(a.dg.gap));
  if (!list.length) { el.innerHTML = `<div class="card">Aucun désaccord sur cette période : l'IA et le bookmaker voient les matchs pareil.</div>`; return; }
  el.innerHTML = `<div class="small muted" style="margin:4px 0">${list.length} match(s), du plus gros écart au plus petit.</div><div class="card">${list.map(({ e, dg }) => {
    const f = e.fixture, lg = leagueByCode(e.league) || { flag: '⚽' }, k = dg.side === '1' ? 'h' : dg.side === 'N' ? 'd' : 'a', up = dg.gap > 0;
    const live = f.date <= Date.now();
    return `<div class="sel" data-open="${esc(e.league + '§' + e.key)}" style="cursor:pointer"><div class="grow" style="min-width:0">
      <div class="small muted ellipsis">${lg.flag} ${esc(short(f.home))} - ${esc(short(f.away))} · ${esc(dayLabel(f.date))} ${tFmt.format(new Date(f.date))}${live ? ' · 🔴 en cours' : ''}${e.pred.retour ? ' · 🔁 retour' : ''}</div>
      <div class="ellipsis">${up ? '📈' : '📉'} <b>${esc(LAB[dg.side](f))}</b> : IA ${pct(dg.ia[k])} · bookmaker ${pct(dg.bk[k])}</div>
      <div class="small muted">${up ? "L'IA y croit plus que le bookmaker" : "L'IA y croit moins que le bookmaker"} (${up ? '+' : '−'}${Math.round(Math.abs(dg.gap) * 100)} points)</div></div></div>`; }).join('')}</div>`;
  el.querySelectorAll('[data-open]').forEach(d => d.onclick = () => { const [code, k] = d.dataset.open.split('§'); const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k); if (idx >= 0) location.hash = `#/match/${code}/${idx}`; });
}
async function viewRegle() {
  const days = state.regleDays ||= 3;
  $view.innerHTML = `<h2>🧭 Double chance ou pas de nul ?</h2>
    <div class="card small"><b>La règle</b> (étude sur 24 373 matchs de 20 championnats, 2020-2025) :
      <table class="small" style="width:100%;margin:6px 0;border-collapse:collapse">${'<tr><th align="left">Favori</th><th>Nul</th><th>Défaite fav.</th><th align="left">Meilleur choix</th></tr>' + REGLE_TABLE.map(r => `<tr style="border-top:1px solid var(--line,#eee)"><td>${r[0]}</td><td align="center">${r[1]}</td><td align="center">${r[2]}</td><td><b>${r[3]}</b></td></tr>`).join('')}</table>
      • Vrai favori : il fait plus souvent nul qu'il ne perd → <b>double chance du favori</b>.<br>• Match serré : l'outsider gagne plus souvent qu'il ne fait nul → <b>pas de nul (12)</b>.<br>• Championnats à 2,9 buts ou plus par match : moins de nuls, « pas de nul » y marche mieux.
      <div class="muted" style="margin-top:6px">Ci-dessous, l'IA applique la règle à chaque match avec ses propres probabilités : nul contre défaite du favori. « Cote mini » = cote en dessous de laquelle le pari perd de l'argent à la longue : compare avec ton bookmaker.</div></div>
    <div class="chips">${[[1, "Aujourd'hui"], [3, '3 jours'], [7, '7 jours']].map(([d, l]) => `<button class="chip ${days === d ? 'on' : ''}" data-rdays="${d}">${l}</button>`).join('')}</div>
    <div id="regc">${loader('Application de la règle aux matchs...')}</div>`;
  $view.querySelectorAll('[data-rdays]').forEach(b => b.onclick = () => { state.regleDays = +b.dataset.rdays; viewRegle(); });
  const top = await ensureTop(null, 'foot');
  const el = document.getElementById('regc'); if (!el) return;
  const now = Date.now() + 5 * 60000, end = days === 1 ? new Date().setHours(23, 59, 59, 999) : now + days * DAY;
  const rules = top.entries.filter(e => !e.pred.sport && e.fixture.date > now && e.fixture.date <= end && e.pred.matrix).map(ruleFor).filter(Boolean);
  if (!rules.length) { el.innerHTML = `<div class="card">Aucun match à venir sur cette période.</div>`; return; }
  const toCand = (r) => ({ key: r.e.key, league: r.e.league, fixture: r.e.fixture, pred: r.e.pred, market: { id: r.market.id, label: r.market.label, p: r.market.p }, odds: r.odds, estimated: r.estimated });
  const row = (r) => { const lg = leagueByCode(r.e.league) || { flag: '⚽' }; const val = !r.estimated && r.odds >= r.minOdds;
    return `<div class="sel" data-open="${esc(r.e.league + '§' + r.e.key)}"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag} ${esc(short(r.e.fixture.home))} - ${esc(short(r.e.fixture.away))} · ${esc(dayLabel(r.e.fixture.date))} ${tFmt.format(new Date(r.e.fixture.date))}</div>
      <div class="ellipsis">${r.choice === 'dc' ? '🛡️' : '⚔️'} <b>${esc(r.market.label)}</b>${r.close ? ' <span class="small muted">(les deux se valent)</span>' : ''}</div>
      <div class="small muted">Nul ${pct(r.pX)} · défaite du favori ${pct(r.loss)} · cote mini ${fmtOdds(r.minOdds)}${val ? ' · ✅ cote au-dessus' : ''}</div></div>
      <div style="text-align:right;flex:none"><span class="odd">${r.estimated ? '~' : ''}${fmtOdds(r.odds)}</span><div class="small muted">${pct(r.market.p)}</div></div></div>`; };
  const cps = regleCoupons(rules);
  let h = '<h3>🎫 Coupons de la règle</h3>';
  h += cps.length ? cps.map(c => `<div class="card"><div class="row" style="justify-content:space-between"><b>${esc(c.name)}</b><span>${c.legs.some(r => r.estimated) ? '~' : ''}${fmtOdds(c.odds)} · ${pct(c.p)}</span></div>${c.legs.map(row).join('')}
      <div class="small muted">Seuls les paris à une cote d'au moins 1,20 entrent dans ces coupons. Cote totale mini pour être rentable : ${fmtOdds(c.minOdds)}</div><button class="btn block mt" data-ruse="${c.id}">＋ Mettre ce coupon dans mon coupon</button></div>`).join('')
    : `<div class="card small">Pas assez de matchs pour composer les coupons de la règle sur cette période.</div>`;
  const dc = rules.filter(r => r.choice === 'dc').sort((a, b) => b.market.p - a.market.p), nd = rules.filter(r => r.choice === '12').sort((a, b) => b.market.p - a.market.p);
  h += `<h3>🛡️ Double chance du favori (${dc.length})</h3><div class="card">${dc.slice(0, 15).map(row).join('') || '<div class="small muted">Aucun</div>'}</div>`;
  h += `<h3>⚔️ Pas de nul (${nd.length})</h3><div class="card">${nd.slice(0, 15).map(row).join('') || '<div class="small muted">Aucun</div>'}</div>`;
  h += `<div class="small muted">Limite : l'étude ne disposait pas des cotes historiques des bookmakers. Elle dit quel pari passe le plus souvent, pas lequel rapporte le plus. Aucun pari n'est sûr à 100 %.</div>`;
  el.innerHTML = h;
  el.querySelectorAll('[data-open]').forEach(d => d.onclick = (ev) => { if (ev.target.closest('button')) return; const [code, k] = d.dataset.open.split('§'); const idx = state.leagues[code]?.data.fixtures.findIndex(f => matchKey(code, f) === k); if (idx >= 0) location.hash = `#/match/${code}/${idx}`; });
  el.querySelectorAll('[data-ruse]').forEach(b => b.onclick = () => { const c = cps.find(x => x.id === b.dataset.ruse); store.saveCoupon(c.legs.map(r => toSelection(toCand(r)))); updateBadge(); location.hash = '#/coupon'; });
}

// ---------- COUPONS DU WEEK-END (memes coupons pour tous, publies le vendredi soir) ----------
const WE_PROFILES = { sur70: ['🎯', 'Sûr 70 %', 'cote ~1,35'], safe: ['🛡️', 'Safe', 'cote ~1,5, championnats fiables'], standard: ['⚖️', 'Standard', 'cote ~4'], ambitieux: ['🚀', 'Ambitieux', 'cote ~12'], millionnaire: ['💎', 'Millionnaire', 'cote ~60'] };
const weLabel = (key) => { const d = new Date(key + 'T12:00:00Z'), e = new Date(d.getTime() + 86400000); return `Week-end du ${d.getUTCDate()} au ${e.getUTCDate()} ${e.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })}`; };
const curWeekendKey = () => { const d = new Date(), dow = d.getUTCDay(); const back = dow === 6 ? 0 : dow === 0 ? 1 : dow === 5 ? -1 : null; if (back == null) return null; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10); };
async function viewWeekend() {
  $view.innerHTML = `<h2>🗓️ Coupons du week-end</h2><div id="wec">${loader('Chargement des coupons du week-end...')}</div>`;
  let hist;
  try { hist = await loadPdfHistory(HIST_PREFIX + 'weekend-history.json'); } catch { const el = document.getElementById('wec'); if (el) el.innerHTML = `<div class="card">Impossible de charger les coupons. Vérifie ta connexion et réessaie.</div>`; return; }
  const el = document.getElementById('wec'); if (!el) return;
  const list = [...hist].sort((a, b) => b.weekend.localeCompare(a.weekend));
  const ck = curWeekendKey(), cur = list.find(h => h.weekend === ck);
  let h = `<div class="small muted" style="margin-bottom:8px">Chaque vendredi vers 18 h, l'IA publie 4 coupons pour les matchs du samedi et du dimanche. Les mêmes pour tout le monde, enregistrés avant le premier match et jamais modifiés.</div>`;
  if (!cur) h += `<div class="card">⏳ Les coupons du prochain week-end seront publiés vendredi vers 18 h.</div>`;
  else {
    h += `<h3>${esc(weLabel(cur.weekend))}</h3>`;
    cur.coupons.filter(c => SHOWN_PROFILES.includes(c.profile)).forEach(c => { const [ic, nm, sub] = WE_PROFILES[c.profile];
      h += c.none ? `<div class="card"><b>${ic} ${nm}</b><div class="small muted">Pas assez de matchs fiables pour ce profil ce week-end.</div></div>`
        : pdfCouponCard({ ...c, createdAt: cur.createdAt }, true, `${ic} ${nm} <span class="small muted">(${sub})</span>`) + (c.legs.some(l => l.date > Date.now()) ? `<button class="btn block secondary" data-weadd="${c.profile}" style="margin:-4px 0 10px">＋ Mettre le ${nm} dans mon coupon</button>` : ''); });
  }
  h += `<h3 style="margin-top:16px">📊 Bilan par profil</h3><div class="card">` + Object.entries(WE_PROFILES).filter(([id]) => SHOWN_PROFILES.includes(id)).map(([id, [ic, nm]]) => { const st = weekendStats(hist, id);
    return `<div class="row" style="justify-content:space-between;margin:4px 0"><span>${ic} ${nm}</span><span class="small">${st.played ? `${st.won}/${st.won + st.lost} gagnés · <b style="color:${st.profit >= 0 ? 'var(--accent)' : 'var(--danger, #c0392b)'}">${st.profit >= 0 ? '+' : ''}${st.profit.toLocaleString('fr-FR')} F</b>` : 'pas encore de résultat'}</span></div>`; }).join('')
    + `<div class="small muted">Avec ${WE_STAKE.toLocaleString('fr-FR')} F misés sur chaque coupon. <a href="${PDF_PROOF}" target="_blank" rel="noopener">Voir chaque enregistrement</a>.</div></div>`;
  h += list.filter(x => x !== cur).slice(0, 12).map(w => `<h3>${esc(weLabel(w.weekend))}</h3>` + w.coupons.filter(c => !c.none && SHOWN_PROFILES.includes(c.profile)).map(c => { const [ic, nm] = WE_PROFILES[c.profile]; return pdfCouponCard({ ...c, createdAt: w.createdAt }, false, `${ic} ${nm}`); }).join('')).join('');
  h += `<div class="small muted" style="margin-top:8px">Plus la cote est haute, plus le coupon perd souvent : le Millionnaire perd presque chaque semaine. Mise seulement ce que tu peux perdre.</div>`;
  el.innerHTML = h;
  markSeen('we', ck);
  el.querySelectorAll('[data-weadd]').forEach(b => b.onclick = () => {
    const c = cur.coupons.find(x => x.profile === b.dataset.weadd);
    const sels = c.legs.filter(l => l.date > Date.now()).map(l => toSelection({ key: l.key, league: l.league, fixture: { home: l.home, away: l.away, date: l.date }, market: { id: l.marketId, label: l.label, p: l.p }, odds: l.odds, estimated: l.estimated }));
    store.saveCoupon(sels); updateBadge(); location.hash = '#/coupon';
  });
}
async function chatWeekend() {
  try {
    const hist = await loadPdfHistory(HIST_PREFIX + 'weekend-history.json'), cur = hist.find(h => h.weekend === curWeekendKey());
    if (!cur) return `🗓️ Les coupons du week-end sont publiés chaque vendredi vers 18 h. <a href="#/weekend">Voir l'historique</a>`;
    return `🗓️ <b>Coupons du ${esc(weLabel(cur.weekend).toLowerCase())}</b><br>` + cur.coupons.filter(c => SHOWN_PROFILES.includes(c.profile)).map(c => { const [ic, nm] = WE_PROFILES[c.profile]; return c.none ? `${ic} ${nm} : pas de coupon` : `${ic} ${nm} : ${c.legs.length} matchs, cote <b>${fmtOdds(c.odds)}</b>, ${pct(c.p, 1)} de chances`; }).join('<br>') + `<br><a href="#/weekend">Ouvrir les 4 coupons</a>`;
  } catch { return `Je n'arrive pas à charger les coupons du week-end. Vérifie ta connexion. <a href="#/weekend">Réessayer</a>`; }
}

// ---------- GRILLE IA 12 ----------
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('[data-mygrille],[data-grfollow]'); if (!b) return;
  const g = b.dataset.mygrille ? state.myGrille : state.curGrille; if (!g) return;
  const sels = g.legs.filter(l => l.date > Date.now()).map(l => toSelection({ key: l.key, league: l.league, fixture: { home: l.home, away: l.away, date: l.date }, market: { id: l.pick, label: l.pick === 'X' ? 'Match nul' : `Victoire ${l.pick === '1' ? l.home : l.away}`, p: l.p }, odds: l.o ? l.o[l.pick === '1' ? 0 : l.pick === 'X' ? 1 : 2] : Math.round(100 / l.p) / 100, estimated: !l.o }));
  if (!sels.length) { toast('Tous les matchs de cette grille ont commencé'); return; }
  store.saveCoupon(sels); updateBadge(); location.hash = '#/coupon';
});
const GR_URL_FILE = HIST_PREFIX + 'grille-history.json';
const pickTxt = (l, k = 'pick') => ({ '1': `1 · ${l.home}`, 'X': 'N · match nul', '2': `2 · ${l.away}`, '1X': '1N', 'X2': 'N2', '12': '12' }[l[k]] || l[k]);
function grilleCard(g, live) {
  const done = g.status === 'done';
  const rows = g.legs.map((l, i) => {
    const st = typeof l.ok === 'boolean' ? (l.ok ? '✅' : (l.dbl && l.okd ? '🟡' : '❌')) : '⏳';
    const o = l.o ? ` · cote ${fmtOdds(l.o[l.pick === '1' ? 0 : l.pick === 'X' ? 1 : 2])}` : '';
    return `<div class="row" style="justify-content:space-between;gap:6px;padding:5px 0;border-bottom:1px solid var(--line, #eee)">
      <span class="small" style="min-width:18px">${i + 1}</span>
      <span class="grow"><b>${esc(l.home)} - ${esc(l.away)}</b><div class="small muted">${esc(leagueByCode(l.league)?.name || l.league)} · ${esc(dayLabel(l.date))}${Array.isArray(l.s) ? ` · <b>${l.s[0]}-${l.s[1]}</b>` : ''}</div></span>
      <span class="small" style="text-align:right"><b style="color:${l.pick === 'X' ? '#b7791f' : 'var(--accent)'}">${esc(pickTxt(l))}</b> ${st}<div class="muted">${pct(l.p)}${o}${l.dbl ? ` · sécurisé ${esc(l.dbl)} ${pct(l.pd)}` : ''}</div></span></div>`;
  }).join('');
  const odds1 = 1 / Math.max(g.pAll, 1e-9), odds2 = 1 / Math.max(g.pSec, 1e-9);
  return `<div class="card"><b>🔢 ${g.legs.length} matchs : ${g.draws} nuls, ${g.wins} victoires</b>${live ? ' <span class="small muted">(aperçu, pas encore publiée)</span>' : ''}
    ${g.fewDraws ? `<div class="small" style="color:#b7791f;margin-top:4px">⚠️ Seulement ${g.draws} match(s) avec un vrai risque de nul (${pct(GR_DRAW_MIN)} ou plus) : l'IA n'invente pas de nuls pour remplir la grille.</div>` : ''}
    <div style="margin-top:6px">${rows}</div>
    ${done ? `<div style="margin-top:8px"><b>Résultat : ${g.good}/${g.legs.length} bons</b> · version sécurisée : ${g.goodSec}/${g.legs.length}</div>` : ''}
    <div class="small muted" style="margin-top:8px">En moyenne, l'IA attend <b>${(g.exp).toFixed(1)} bons résultats sur ${g.legs.length}</b>.<br>
    Grille entièrement juste : environ <b>1 fois sur ${Math.round(odds1).toLocaleString('fr-FR')}</b>.<br>
    Version sécurisée (${g.legs.filter(l => l.dbl).length} doubles) : environ <b>1 fois sur ${Math.round(odds2).toLocaleString('fr-FR')}</b>.</div></div>`;
}
async function viewGrille() {
  $view.innerHTML = `<h2>🔢 Grille IA 12</h2><div id="grc">${loader('Préparation de la grille...')}</div>`;
  let hist = [];
  try { hist = await loadPdfHistory(GR_URL_FILE); } catch { hist = []; }
  const el = document.getElementById('grc'); if (!el) return;
  markSeen('gr', curWeekendKey());
  const ck = curWeekendKey(), cur = hist.find(h => h.weekend === ck && !h.none);
  let h = `<div class="card small">📸 <b>Tu as une grille Loto Foot ?</b> Envoie sa capture à BotBet (bouton 📷 du chat) : il met 1, N ou 2 sur chaque match imposé.</div><div class="small muted" style="margin-bottom:8px">Chaque vendredi vers 18 h, l'IA publie une grille de 12 matchs du week-end au maximum : les 4 à 5 matchs où le nul est le plus probable, et les 7 à 8 victoires les plus sûres. Elle est enregistrée avant le premier match, jamais modifiée, puis vérifiée avec les vrais scores.</div>
    <div class="card small" style="border-left:4px solid #b7791f">⚠️ <b>À savoir :</b> une grille avec des nuls sert à viser un <b>gros gain</b> (Loto Foot, paris mutuels où peu de joueurs jouent le nul), pas à gagner souvent. Même les nuls les plus probables n'arrivent qu'environ 1 fois sur 3. Mise seulement ce que tu peux perdre.</div>`;
  if (cur) { state.curGrille = cur; h += `<h3>${esc(weLabel(cur.weekend))}</h3>` + grilleCard(cur, false) + (cur.legs.some(l => l.date > Date.now()) ? `<button class="btn block secondary" data-grfollow="1" style="margin:-4px 0 10px">📈 Suivre cette grille dans Suivi</button>` : ''); }
  else {
    let live = null;
    try { const top = await ensureTop(null, 'foot'); const now = Date.now(); live = buildGrille(top.entries, now, now + 3 * DAY, now); } catch { /* */ }
    state.curGrille = live;
    h += `<div class="card">⏳ La grille officielle du week-end est publiée vendredi vers 18 h.</div>` + (live ? `<h3>Aperçu des 3 prochains jours</h3>` + grilleCard(live, true) + `<button class="btn block secondary" data-grfollow="1" style="margin:-4px 0 10px">📈 Suivre cette grille dans Suivi</button>` : '');
  }
  const st = grilleStats(hist);
  h += `<h3 style="margin-top:16px">📊 Suivi des grilles</h3><div class="card">` + (st.grids ? `
    <div>Grilles vérifiées : <b>${st.grids}</b></div>
    <div>Bons résultats par grille : <b>${st.avgGood.toFixed(1)}</b> en moyenne (l'IA en attendait ${st.avgExp.toFixed(1)}) · meilleure : <b>${st.best}</b></div>
    <div>Grilles entièrement justes : <b>${st.full}</b> · en version sécurisée : <b>${st.fullSec}</b></div>
    <div>Nuls choisis : <b>${st.draws.ok}/${st.draws.n}</b> réussis (${pct(st.draws.n ? st.draws.ok / st.draws.n : 0)}, annoncé ${pct(st.draws.pAvg)})</div>
    <div>Victoires choisies : <b>${st.wins.ok}/${st.wins.n}</b> réussies (${pct(st.wins.n ? st.wins.ok / st.wins.n : 0)}, annoncé ${pct(st.wins.pAvg)})</div>
    <div class="small muted">Si le réel reste proche de l'annoncé, l'IA est honnête. <a href="${PDF_PROOF}" target="_blank" rel="noopener">Voir chaque enregistrement</a>.</div>` : `<div class="small muted">Pas encore de grille vérifiée : le suivi commence avec la première grille publiée.</div>`) + `</div>`;
  const past = [...hist].filter(g => g !== cur && !g.none).sort((a, b) => b.weekend.localeCompare(a.weekend)).slice(0, 10);
  h += past.map(g => `<h3>${esc(weLabel(g.weekend))}</h3>` + grilleCard(g, false)).join('');
  el.innerHTML = h;
}
async function chatGrille() {
  try {
    const hist = await loadPdfHistory(GR_URL_FILE).catch(() => []), cur = hist.find(h => h.weekend === curWeekendKey() && !h.none);
    let g = cur;
    if (!g) { const top = await ensureTop(null, 'foot'), now = Date.now(); g = buildGrille(top.entries, now, now + 3 * DAY, now); }
    if (!g) return `🔢 Pas assez de matchs analysés pour faire une grille en ce moment. <a href="#/grille">Ouvrir la Grille IA 12</a>`;
    return `🔢 <b>Grille IA 12${cur ? ' du week-end' : ' (aperçu)'}</b> : ${g.draws} nuls, ${g.wins} victoires<br>` + g.legs.map((l, i) => `${i + 1}. ${esc(l.home)} - ${esc(l.away)} : <b>${esc(l.pick === 'X' ? 'N' : l.pick)}</b> (${pct(l.p)})${l.dbl ? ` · sécurisé ${esc(l.dbl)}` : ''}`).join('<br>')
      + `<br>Entièrement juste : 1 fois sur ${Math.round(1 / Math.max(g.pAll, 1e-9)).toLocaleString('fr-FR')} · sécurisée : 1 fois sur ${Math.round(1 / Math.max(g.pSec, 1e-9)).toLocaleString('fr-FR')}. Une grille avec des nuls vise un gros gain, pas un gain fréquent.<br><a href="#/grille">Ouvrir la grille et son suivi</a>`;
  } catch { return `Je n'arrive pas à préparer la grille. <a href="#/grille">Réessayer</a>`; }
}
window.__grilleBuild = async (now, force) => { await healthReady; const top = await ensureTop(null, 'foot'); return buildWeekendGrille(top.entries, now ?? Date.now(), !!force); };

// ---------- Nouvelle version de l'APK disponible ----------
const APK_URL = 'https://arnoduble.github.io/BetScoutAI/' + APP_FILE;
let updT = 0;
/** Renvoie true si l'avertissement de mise a jour a ete affiche. */
async function checkUpdate() {
  if (!APP_BUILD || !isNativeApp() || Date.now() - updT < 6 * 3600000) return false;
  updT = Date.now();
  let v; try { v = await (await fetch('https://arnoduble.github.io/BetScoutAI/' + APP_VERSION_FILE + '?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })).json(); } catch { return false; }
  if (!(v?.build > APP_BUILD)) return false;
  try { if (localStorage.getItem('bs_upd_later') === String(v.build) && Date.now() - +localStorage.getItem('bs_upd_t') < DAY) return false; } catch { /* */ }
  if (document.querySelector('.duble-pop')) return false;
  const d = document.createElement('div');
  d.className = 'duble-pop';
  d.innerHTML = `<img src="img/duble-avatar.jpg" alt=""><div class="grow"><b>🆕 Nouvelle version de BetBot</b><div class="small">${esc(v.notes || 'Nouvelles fonctions et corrections.')}</div>
    <div class="small muted">Installe-la par-dessus l'ancienne, sans désinstaller : tu gardes tes paris et tes réglages.</div>
    <div class="row" style="gap:6px;margin-top:8px"><a class="btn sm" href="${APK_URL}" target="_blank" rel="noopener" data-a="go">Télécharger</a><button class="btn sm secondary" data-a="x">Plus tard</button></div></div>`;
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 300); };
  d.querySelector('[data-a="x"]').onclick = () => { try { localStorage.setItem('bs_upd_later', String(v.build)); localStorage.setItem('bs_upd_t', String(Date.now())); } catch { /* */ } close(); };
  d.querySelector('[data-a="go"]').onclick = () => setTimeout(close, 500);
  document.body.appendChild(d);
  return true;
}

// ---------- BetBot annonce les nouveaux coupons (pere de famille, week-end) ----------
const seenKey = (k) => 'bs_seen_' + k;
function markSeen(k, v) { if (!v) return; try { localStorage.setItem(seenKey(k), v); } catch { /* */ } refreshTopDot(); }
const isSeen = (k, v) => { try { return localStorage.getItem(seenKey(k)) === v; } catch { return true; } };
let newCoupons = { pdf: null, we: null };
function refreshTopDot() {
  const a = document.querySelector('a[data-tab="top"]'); if (!a) return;
  const on = (newCoupons.pdf && !isSeen('pdf', newCoupons.pdf)) || (newCoupons.we && !isSeen('we', newCoupons.we));
  let dot = a.querySelector('.new-dot');
  if (on && !dot) { dot = document.createElement('i'); dot.className = 'new-dot'; a.appendChild(dot); }
  if (!on && dot) dot.remove();
}
let announceT = 0;
/** Renvoie true si BetBot a annonce un nouveau coupon (dans ce cas, pas d'autre message d'accueil). */
async function announceCoupons() {
  if (Date.now() - announceT < 10 * 60000) return false;
  announceT = Date.now();
  const today = new Date().toISOString().slice(0, 10), wk = curWeekendKey();
  const [pdf, we, gr] = await Promise.all([loadPdfHistory().catch(() => []), loadPdfHistory(HIST_PREFIX + 'weekend-history.json').catch(() => []), loadPdfHistory(GR_URL_FILE).catch(() => [])]);
  const cg = wk && gr.find(h => h.weekend === wk && !h.none && h.legs.some(l => l.date > Date.now()));
  const cp = pdf.find(c => c.day === today && !c.none && c.legs.some(l => l.date > Date.now()));
  const cw = wk && we.find(h => h.weekend === wk && h.coupons.some(c => !c.none && c.legs.some(l => l.date > Date.now())));
  newCoupons = { pdf: cp ? today : null, we: cw ? wk : null };
  refreshTopDot();
  const items = [];
  if (cp && !isSeen('pdf', today)) items.push({ k: 'pdf', v: today, href: '#/pdf', txt: `👨‍👧 Le <b>coupon du père de famille</b> du jour est prêt : ${cp.legs.length} matchs, cote ${fmtOdds(cp.odds)}.` });
  if (cw && !isSeen('we', wk)) items.push({ k: 'we', v: wk, href: '#/weekend', txt: `🗓️ Les <b>4 coupons du week-end</b> sont prêts : Safe, Standard, Ambitieux, Millionnaire.` });
  if (false && cg && !isSeen('gr', wk)) items.push({ k: 'gr', v: wk, href: '#/grille', txt: `🔢 La <b>Grille IA 12</b> du week-end est prête : ${cg.draws} nuls ciblés, ${cg.wins} victoires.` });
  if (!items.length || document.querySelector('.duble-pop') || location.hash === '#/pdf' || location.hash === '#/weekend' || location.hash === '#/grille') return false;
  const it = items[0], name = userName();
  const d = document.createElement('div');
  d.className = 'duble-pop';
  d.innerHTML = `<img src="img/duble-avatar.jpg" alt=""><div class="grow"><b>${hello()}${name ? ' ' + esc(name) : ''} ! 👋</b><div class="small">${it.txt}${items[1] ? '<br>' + items[1].txt : ''}</div>
    <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-a="go">Voir</button><button class="btn sm secondary" data-a="x">Plus tard</button></div></div>`;
  const close = () => { d.classList.add('out'); setTimeout(() => d.remove(), 300); };
  d.querySelector('[data-a="x"]').onclick = close;
  d.querySelector('[data-a="go"]').onclick = () => { close(); location.hash = it.href; };
  document.body.appendChild(d);
  setTimeout(close, 20000);
  if (voiceOn()) speak(plain(it.txt));
  return true;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate().catch(() => false).then(u => u || announceCoupons()).catch(() => {}); });
window.__weekendBuild = async (now, force) => { await healthReady; const top = await ensureTop(null, 'foot'); return buildWeekendCoupons(top.entries, now ?? Date.now(), !!force); };

// ---------- SUIVI ----------
function betStatus(b) {
  if (b.manual) return b.status;
  const st = b.selections.map(s => s.status);
  if (b.system) {
    const lost = st.filter(x => x === 'lost').length;
    if (lost > b.selections.length - b.system) return 'lost';
    return st.every(x => x) ? 'won' : 'pending';
  }
  if (st.includes('lost')) return 'lost';
  if (st.every(s => s === 'won' || s === 'void')) return st.every(s => s === 'void') ? 'void' : 'won';
  return 'pending';
}
function betReturn(b) {
  if (b.status === 'won' && b.system && !b.manual) return b.stake * systemReturn(b.selections, b.system);
  if (b.status === 'won') {
    const o = b.manual ? b.odds : b.selections.filter(s => s.status !== 'void').reduce((x, s) => x * s.odds, 1);
    return b.stake * o;
  }
  if (b.status === 'void') return b.stake;
  return 0;
}

/** Regle des selections a partir des scores officiels (modifie les objets). */
const FINISHED_AFTER = 110 * 60000; // un match est fini ~1 h 50 apres le coup d'envoi
async function settleSels(sels) {
  const applyResult = (x, r) => {
    const st = x.marketId === 'MC' ? settleCombi(x.legs, r) : settle(x.marketId, r);
    if (x.marketId === 'MC') x.legRes = x.legs.map(id => settleLeg(id, r)); // ✓ / ✗ / ? par selection
    if (st) { x.status = st; x.score = [r.fh ?? r.hg, r.fa ?? r.ag]; if (r.ot) x.ot = r.ot; }
  };
  const due = sels.filter(x => !x.status && Date.now() - x.date > FINISHED_AFTER);
  // 1) ESPN : resultat quelques minutes apres la fin (score + corners)
  const groups = new Map();
  due.forEach(x => { const k = x.league + '|' + new Date(x.date).toISOString().slice(0, 10); (groups.get(k) || groups.set(k, []).get(k)).push(x); });
  for (const [k, list] of groups) {
    try {
      const res = await espnResults(k.split('|')[0], list[0].date);
      list.forEach(x => {
        const r = res.find(m => sameClub(m.home, x.home) && sameClub(m.away, x.away) && Math.abs(m.date - x.date) < 2 * DAY);
        if (r) applyResult(x, r);
      });
    } catch { /* ESPN indisponible : on passe a football-data */ }
  }
  // 2) football-data (mi-temps, matchs non trouves) : donnees deja en cache
  const left = sels.filter(x => !x.status && Date.now() - x.date > FINISHED_AFTER);
  for (const code of [...new Set(left.map(x => x.league))]) {
    try {
      const L = await getLeague(code);
      left.forEach(x => {
        if (x.status || x.league !== code) return;
        const r = L.data.results.find(m => m.home === x.home && m.away === x.away && Math.abs(m.date - x.date) < 3 * DAY);
        if (r) applyResult(x, r);
      });
    } catch { /* on reessaiera */ }
  }
}

/** Y a-t-il des paris en attente dont un match devrait etre termine ? */
function settlementDue() {
  const now = Date.now();
  const sels = [...store.bets.filter(b => b.status === 'pending').flatMap(b => b.selections), ...(store.montante.pending?.sels || [])];
  return sels.some(x => !x.status && now - x.date > FINISHED_AFTER);
}

async function settleBets() {
  const bets = store.bets;
  const pending = bets.filter(b => b.status === 'pending');
  await settleSels(pending.flatMap(b => b.selections));
  pending.forEach(b => { b.status = betStatus(b); });
  store.saveBets(bets);
  state.top = null; state.topReset = Date.now();
}

const ICONS = {
  live: '<span class="ic-live" title="En direct"><i></i></span>',
  pending: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#fff" stroke="#6b7280" stroke-width="2"/><path d="M12 7v5l-3 2" stroke="#6b7280" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  won: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="12" fill="#10a04c"/><path d="M8 6h8v3.5a4 4 0 0 1-8 0zM8 7H6v1.5a2 2 0 0 0 2 2M16 7h2v1.5a2 2 0 0 1-2 2M12 13.5V16M9 18h6" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lost: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="12" fill="#e5263a"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  void: '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="12" fill="#6b7280"/><path d="M8 12h8M8 12l3-3M8 12l3 3" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const dtFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const byKickoff = (sels) => [...sels].sort((x, y) => x.date - y.date);
// match en cours : commence, pas encore regle (foot ~2 h, autres sports ~3 h)
const isLiveSel = (x) => !x.status && Date.now() >= x.date && Date.now() < x.date + (leagueByCode(x.league)?.sport ? 3 : 2.1) * 3600000;
const selIcon = (x) => ICONS[x.status] || (isLiveSel(x) ? ICONS.live : ICONS.pending);
const scorerCol = (goals, side) => {
  const by = {};
  for (const g of goals.filter(g => g.side === side)) (by[g.name] ||= []).push(`${g.min}${g.pen ? ' (P)' : g.og ? ' (csc)' : ''}`);
  return Object.entries(by).map(([n, m]) => { const w = n.split(' '); return `<div>${esc(w.length > 1 ? `${w[0][0]}. ${w.slice(1).join(' ')}` : n)} ${esc(m.join(' , '))}</div>`; }).join('');
};

// Suivi : toucher une selection -> les donnees d'analyse (fiche du match si elle est encore la, sinon les chiffres du moment du pari)
async function selAnalysis(x) {
  if (!x) return;
  const pop = document.createElement('div'); pop.className = 'sheet-bg';
  const close = () => pop.remove();
  pop.innerHTML = `<div class="sheet"><div class="row between"><b>🔎 Pourquoi ce choix ?</b><button class="btn sm gray" data-x>Fermer</button></div><div id="sheet-in">${loader('Analyse du match...')}</div></div>`;
  pop.onclick = (e) => { if (e.target === pop || e.target.closest('[data-x]')) close(); };
  document.body.appendChild(pop);
  const sp = leagueByCode(x.league)?.sport || 'foot';
  let e = null;
  try { const top = await ensureTop(null, sp); e = top.entries.find(en => en.league === x.league && sameClub(en.fixture.home, x.home) && sameClub(en.fixture.away, x.away) && Math.abs(en.fixture.date - x.date) < 36 * 3600000); } catch { /* hors ligne */ }
  const box = pop.querySelector('#sheet-in'); if (!box) return;
  const bk = x.odds > 1 ? 1 / (x.odds * 1.05) : null, val = x.p && x.odds > 1 ? x.p * x.odds - 1 : null;
  const res = x.status === 'won' ? '✅ Gagné' : x.status === 'lost' ? '❌ Perdu' : x.status === 'void' ? '↩️ Annulé' : '⏳ Pas encore joué ou résultat pas encore connu';
  let html = `<div class="card"><div class="small muted">${esc(leagueByCode(x.league)?.name || '')} · ${esc(kickoff(x.date))}</div>
    <div style="margin:4px 0"><b>${esc(x.home)}</b> - <b>${esc(x.away)}</b>${x.score ? ` · <b>${x.score[0]}-${x.score[1]}</b>` : ''}</div>
    <div>Ton pari : <b>${esc(x.label)}</b> à ${fmtOdds(x.odds)}</div><div class="small" style="margin-top:4px">${res}</div></div>
    <div class="card small">${x.p ? `🤖 Au moment du pari, l'IA donnait <b>${pct(x.p)}</b> de chances.` : "🤖 Ce pari a été ajouté sans probabilité de l'IA (pari manuel ou coupon recopié)."}
      ${bk ? `<br>🏦 La cote ${fmtOdds(x.odds)} veut dire environ <b>${pct(bk)}</b> pour le bookmaker.` : ''}
      ${val != null ? `<br>${val > 0.02 ? `💰 L'IA y croyait <b>plus</b> que le bookmaker (valeur +${Math.round(val * 100)} %).` : val < -0.05 ? "⚠️ L'IA y croyait <b>moins</b> que le bookmaker : pari risqué." : '⚖️ IA et bookmaker étaient à peu près d\'accord.'}` : ''}
      ${x.p ? `<div class="muted" style="margin-top:6px">À ${pct(x.p)}, ce pari passe environ ${Math.round(x.p * 10)} fois sur 10 : ${x.status === 'lost' ? "une défaite fait partie des " + (10 - Math.round(x.p * 10)) + " fois sur 10 prévues, ce n'est pas forcément une erreur de l'IA." : 'aucun pari n\'est sûr à 100 %.'}</div>` : ''}</div>`;
  if (e) {
    const fx = state.leagues[e.league]?.data.fixtures || [], idx = fx.indexOf(e.fixture), fp = e.pred.final, mt = !e.pred.sport ? matchType(e.pred, e.fixture.odds || {}) : null, dg = !e.pred.sport ? disagreement(e.pred) : null;
    html += `<div class="card small"><b>📊 Analyse actuelle du match</b>${fp ? `<br>1 ${pct(fp.h)} · N ${pct(fp.d)} · 2 ${pct(fp.a)}` : ''}
      ${mt ? `<br>${mt.type === 'ferme' ? '🔒 Match fermé : peu de buts, nul plus fréquent' : '🔓 Match ouvert : beaucoup de buts attendus'}` : ''}
      ${dg ? '<br>⚖️ L\'IA et le bookmaker ne sont pas d\'accord sur ce match.' : ''}${e.pred.retour ? '<br>🔁 Match retour de coupe d\'Europe.' : ''}</div>
      ${idx >= 0 ? `<a class="btn block" href="#/match/${e.league}/${idx}" data-x>Voir toute l'analyse du match ›</a>` : ''}`;
  } else html += `<div class="small muted">La fiche complète n'est plus disponible (match terminé ou trop ancien) : voici les chiffres enregistrés au moment du pari.</div>`;
  box.innerHTML = html;
}
function betCard(b) {
  const n = b.selections.length;
  const sels = byKickoff(b.selections); // du match le plus tot au plus tard
  const type = b.system ? `Système ${b.system}/${n}` : n === 1 ? 'Simple' : `Combiné (${n})`;
  const badge = { won: '<span class="badge-st won">Gagné</span>', lost: '<span class="badge-st lost">Perdu</span>', void: '<span class="badge-st void">Annulé</span>' }[b.status]
    || `<button class="dots" data-toggle="${b.id}" aria-label="Options">•••</button>`;
  const open = state.openBets?.has(String(b.id));
  const gainLabel = b.status === 'pending' ? 'Gains possibles' : 'Gains';
  const gain = b.status === 'pending' ? b.stake * b.odds : betReturn(b);
  const detail = sels.map((x, si) => {
    const L = betLine(x);
    const sc = x.score;
    const hw = sc && sc[0] > sc[1], aw = sc && sc[1] > sc[0];
    return `<div class="bsel ${isLiveSel(x) ? 'is-live' : ''}" data-selan="${b.id}|${si}" style="cursor:pointer"><div class="row between" style="align-items:flex-start">${BALL}<div class="grow" style="min-width:0">
        <div class="pick ${x.status || ''}">${esc(L.pick)}</div>${x.marketId === 'MC' ? mcLegsHtml(x) : `<div class="mkt">${esc(L.market)}</div>`}</div><b class="o">${fmtOdds(x.odds)}</b></div>
      ${!x.status && x.league ? liveSlot(x.league, x).replace('<div class="live-slot', '<div data-keep="1" class="live-slot') : ''}<div class="mbox"><div class="mdate">${esc(kickoff(x.date))}</div>
        <div class="mscore"><span class="t ${sc && !hw ? 'dim' : ''}">${esc(x.home)}</span><span class="sc">${sc ? `${sc[0]} - ${sc[1]}${x.ot ? ` <small>${x.ot === 'SO' ? 'TAB' : 'Prol.'}</small>` : ''}` : '-'}</span><span class="t r ${sc && !aw ? 'dim' : ''}">${esc(x.away)}</span></div>
        ${x.goals?.length ? `<div class="mgoals"><div class="r">${scorerCol(x.goals, 'h')}</div><div>${scorerCol(x.goals, 'a')}</div></div>` : ''}</div></div>`;
  }).join('');
  return `<div class="bet">
    <div class="bet-head" data-toggle="${b.id}"><div><div class="bet-type">${type}</div>
      <div class="bet-icons">${sels.map(selIcon).join('')}<span class="chev ${open ? 'up' : ''}">⌄</span></div></div>${badge}</div>
    ${open ? `<div class="bet-detail">${detail}
      <div class="bet-actions">${b.betclic ? `<a href="${esc(b.betclic)}" target="_blank" rel="noopener">🔗 Mon pari Betclic</a>` : ''}<button data-bclink="${b.id}">${b.betclic ? 'Changer le lien Betclic' : '🔗 Lien Betclic'}</button>${b.status === 'pending' ? `<button data-mark="${b.id}:won">Marquer gagné</button><button data-mark="${b.id}:lost">Marquer perdu</button>` : ''}<button data-rm="${b.id}" class="rm">Supprimer</button></div></div>` : ''}
    <div class="bet-body">
      <div class="row between"><span class="lbl">Cote totale</span><span class="odd big">${fmtOdds(b.odds)}</span></div>
      <div class="row between"><span class="lbl">Mise</span><b>${money(b.stake)}</b></div>
      <div class="row between"><span class="lbl">${gainLabel}</span><b class="gain ${b.status === 'lost' ? 'lost' : ''}">${money(gain)}</b></div>
      <button class="btn block wa" data-shareimg="${regShareImg({ title: b.system ? 'Mon coupon (système)' : `Mon coupon · ${b.selections.length} sélection${b.selections.length > 1 ? 's' : ''}`, legs: b.selections, odds: b.odds, stake: b.stake, status: b.status })}">📸 Partager en image (WhatsApp)</button>
      <button class="btn gray block" data-share="${b.id}"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" stroke="#111" stroke-width="2"/></svg> Partager</button>
      ${b.status === 'pending' ? `<button class="btn black block" data-check="1">↻ Vérifier le résultat</button>` : `<button class="btn black block" data-again="${b.id}">⧉ Placer à nouveau</button>`}
    </div>
    <div class="bet-foot"><span>Réf ${esc(b.ref || String(b.id))}</span><span>${dtFmt.format(new Date(b.placed)).replace(' ', ' ')}</span></div>
  </div>`;
}

// 💰 Gestion de bankroll (comme les pros) : courbe, sommet, baisse depuis le sommet, regles de mise
function bankrollCard(s, settled) {
  const seq = [...settled].sort((a, b) => (a.placed || a.id) - (b.placed || b.id));
  let bal = s.bankroll, peak = bal; const pts = [bal];
  for (const b of seq) { bal += betReturn(b) - b.stake; pts.push(bal); peak = Math.max(peak, bal); }
  const dd = peak > 0 ? (peak - bal) / peak : 0, W = 300, H = 60, mn = Math.min(...pts), mx = Math.max(...pts), rg = mx - mn || 1;
  const path = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, pts.length - 1) * W).toFixed(1)},${(H - (v - mn) / rg * (H - 6) - 3).toFixed(1)}`).join(' ');
  const unit = Math.max(1, Math.round(bal * 0.02 / 50) * 50);
  return `<details class="card" ${dd >= 0.2 ? 'open' : ''}><summary><b>💰 Gestion de bankroll</b> <span class="small muted">· ${dd >= 0.2 ? `⚠️ baisse de ${Math.round(dd * 100)} % depuis le sommet` : 'règles des pros'}</span></summary>
    ${pts.length > 2 ? `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:70px;margin-top:8px"><path d="${path}" fill="none" stroke="${bal >= s.bankroll ? 'var(--accent)' : 'var(--red)'}" stroke-width="2.5"/></svg>` : ''}
    <div class="small" style="margin-top:6px">Départ ${money(s.bankroll)} · aujourd'hui <b>${money(bal)}</b> · sommet ${money(peak)}</div>
    ${dd >= 0.2 ? `<div class="warn small" style="margin-top:6px">⚠️ Tu as perdu ${Math.round(dd * 100)} % depuis ton meilleur niveau. Les pros <b>baissent leurs mises</b> et font une pause de quelques jours dans ce cas.</div>` : ''}
    <div class="small" style="margin-top:8px"><b>Les règles des pros</b><br>
      • <b>Mise de base : ${money(unit)}</b> (2 % de ta bankroll). Jamais plus de 5 % sur un seul coupon.<br>
      • La mise conseillée de chaque coupon (critère de Kelly prudent) est affichée dans 🎫 Coupon : <b>0 F quand la cote est trop basse</b> pour la chance réelle.<br>
      • Ne jamais « se refaire » en doublant après une perte.<br>
      • Mise moins quand tu baisses, un peu plus quand tu montes : la mise suit la bankroll.<br>
      <span class="muted">La gestion de bankroll ne fait pas gagner : elle évite de tout perdre. On ne gagne sur la durée qu'avec des paris dont la cote dépasse la vraie probabilité.</span></div>
    <div class="small" style="margin-top:6px">Capital de départ modifiable dans ⚙️ Réglages.</div></details>`;
}

// ---------- 📈 MONTANTE DU PERE DE FAMILLE (www/js/montante.js) ----------
const goalName = (g) => g ? `Encaisser après ${g} paliers` : 'Sans objectif';
async function viewMontante() {
  const goal = state.montGoal ?? 3;
  $view.innerHTML = `<h2>📈 Montante du père de famille</h2><div id="mtc">${loader('Calcul de la montante...')}</div>`;
  let hist;
  try { hist = await loadPdfHistory(); } catch { const el = document.getElementById('mtc'); if (el) el.innerHTML = `<div class="card">Impossible de charger l'historique. Vérifie ta connexion et réessaie.</div>`; return; }
  const el = document.getElementById('mtc'); if (!el) return;
  const m = montanteRuns(hist, { goal }), st = m.stats, cur = m.current, S = MONTANTE_SIM, sg = S.goals[goal] || S.goals[0];
  const today = new Date().toISOString().slice(0, 10), todayC = hist.find(c => c.day === today);
  let h = `<div class="card small">⚠️ <b>Une montante remet tout le gain sur le coupon suivant : un seul échec et tout est perdu.</b> Sans objectif, chaque montante finit forcément à -${money(MONTANTE_BASE)}. Fixe-toi un objectif et encaisse.</div>
    <div class="small muted">Objectif</div><div class="chips">${MONTANTE_GOALS.map(g => `<button class="chip ${g === goal ? 'on' : ''}" data-mg="${g}">${g ? g + ' paliers' : 'Sans objectif'}</button>`).join('')}</div>`;
  // montante en cours
  if (cur) {
    const last = cur.steps.at(-1), pend = last?.status === 'pending';
    h += `<div class="card"><b>🔥 Montante en cours</b> <span class="small muted">· depuis le ${esc(dayLabel(Date.parse(cur.start)))}</span>
      <div class="center" style="margin:8px 0"><span class="balance">${money(pend ? last.stake : cur.amount)}</span></div>
      <div class="small">Palier <b>${cur.paliers}</b>${goal ? ` sur ${goal}` : ''} · ${pend ? `en jeu aujourd'hui sur le coupon à ${fmtOdds(last.odds)} → <b>${money(Math.round(last.stake * last.odds))}</b> si gagné` : todayC?.none ? 'pas de coupon aujourd\'hui : la montante attend demain' : `prochaine mise : <b>${money(cur.amount)}</b> sur le prochain coupon`}</div>
      ${cur.steps.map(s2 => `<div class="small">${s2.status === 'won' ? '✅' : s2.status === 'lost' ? '❌' : s2.status === 'void' ? '↩️' : '⏳'} ${esc(dayLabel(Date.parse(s2.day)))} · cote ${fmtOdds(s2.odds)} · ${money(s2.stake)} → ${s2.status === 'pending' ? '…' : money(s2.after)}</div>`).join('')}</div>`;
  } else h += `<div class="card">⏳ Pas de montante en cours : la prochaine démarre avec ${money(MONTANTE_BASE)} sur le prochain coupon du père de famille.</div>`;
  // statistiques reelles
  h += `<div class="card"><b>📊 Montantes réelles</b> <span class="small muted">· ${goalName(goal)}</span>
    <div class="small">Coupons joués : <b>${st.coupons}</b> · gagnés ${st.won}, perdus ${st.lost} · réussite par jour <b>${st.rate == null ? '-' : pct(st.rate)}</b></div>
    <div class="small">Montantes terminées : <b>${st.finished}</b>${goal ? ` · encaissées ${st.cashed}` : ''} · durée moyenne <b>${st.avgDays == null ? '-' : st.avgDays.toFixed(1).replace('.', ',') + ' jours'}</b> · paliers moyens ${st.avgPaliers == null ? '-' : st.avgPaliers.toFixed(1).replace('.', ',')}</div>
    <div class="small">Record : <b>${st.maxPaliers} paliers</b> · montant le plus haut atteint ${money(st.best)}</div>
    <div class="small">Bilan : <b style="color:${st.bank >= 0 ? 'var(--accent)' : 'var(--red)'}">${st.bank >= 0 ? '+' : ''}${money(st.bank)}</b> <span class="muted">(${MONTANTE_BASE.toLocaleString('fr-FR')} F de départ par montante)</span></div>
    ${st.coupons < 60 ? `<div class="small muted" style="margin-top:4px">Encore peu de coupons : ces chiffres bougeront beaucoup. Regarde aussi la simulation ci-dessous.</div>` : ''}</div>`;
  // simulation
  h += `<div class="card"><b>📚 Simulation 2019-2026</b> <span class="small muted">· ${S.coupons} coupons avec la même règle, vraies cotes</span>
    <div class="small">Réussite par jour ${pct(S.rate)} · cote moyenne ${fmtOdds(S.odds)} · une montante dure en moyenne <b>${String(S.avgRun).replace('.', ',')} paliers</b> (moitié des montantes : 2 ou moins, record ${S.record})</div>
    <div class="small">Atteindre : ${[2, 3, 5, 7, 10].map(k => `${k} paliers <b>${pct(S.reach[k])}</b>`).join(' · ')}</div>
    <div class="small">${goalName(goal)} : ${goal ? `${pct(sg.cashed)} des montantes encaissées, ` : ''}durée moyenne ${String(sg.days).replace('.', ',')} jours, <b>${money(sg.perRun)} par montante en moyenne</b></div>
    <div class="small muted" style="margin-top:4px">Aucun objectif n'a été gagnant sur l'ensemble des 7 saisons : le moins coûteux est d'encaisser après 2 paliers.</div></div>`;
  // historique des montantes
  const past = m.runs.filter(r => r.end !== 'running').reverse();
  if (past.length) h += `<div class="small muted">Montantes terminées</div>` + past.slice(0, 30).map(r => `<div class="card small">${r.end === 'cashed' ? '💰' : '❌'} ${esc(dayLabel(Date.parse(r.start)))} → ${esc(dayLabel(Date.parse(r.last)))} · ${r.steps.length} jour${r.steps.length > 1 ? 's' : ''} · ${r.paliers} palier${r.paliers > 1 ? 's' : ''} · ${r.end === 'cashed' ? `encaissé <b>${money(r.amount)}</b>` : `perdu après ${money(Math.max(...r.steps.map(x => x.stake)))} en jeu`}</div>`).join('');
  el.innerHTML = h;
  el.querySelectorAll('[data-mg]').forEach(b => b.onclick = () => { state.montGoal = +b.dataset.mg; viewMontante(); });
}
/** Chat : « montante » */
async function chatMontante() {
  let hist; try { hist = await loadPdfHistory(); } catch { return '📈 Je n\'arrive pas à charger l\'historique du père de famille pour le moment.'; }
  const goal = state.montGoal ?? 3, m = montanteRuns(hist, { goal }), cur = m.current, st = m.stats, last = cur?.steps.at(-1);
  return `📈 <b>Montante du père de famille</b> (${MONTANTE_BASE.toLocaleString('fr-FR')} F, ${goalName(goal).toLowerCase()}) : `
    + (cur ? `palier <b>${cur.paliers}</b>, ${last?.status === 'pending' ? `${money(last.stake)} en jeu aujourd'hui` : `prochaine mise ${money(cur.amount)}`}.` : 'pas de montante en cours.')
    + `<br>Réussite par jour ${st.rate == null ? '-' : pct(st.rate)}, durée moyenne ${st.avgDays == null ? '-' : st.avgDays.toFixed(1).replace('.', ',') + ' jours'}, bilan ${st.bank >= 0 ? '+' : ''}${money(st.bank)}.`
    + `<div class="small muted" style="margin-top:4px">Sur 2019-2026, une montante dure en moyenne ${String(MONTANTE_SIM.avgRun).replace('.', ',')} paliers : encaisse tôt.</div><div class="chips" style="margin-top:6px"><a class="chip on" href="#/montante">📈 Voir la montante</a></div>`;
}

// ---------- 🎰 COUPONS A GROSSE COTE (style coupons longs a petites cotes, www/js/longcoupon.js) ----------
const oneIn = (p) => p >= 0.01 ? pct(p, p < 0.1 ? 1 : 0) : `1 sur ${Math.round(1 / p).toLocaleString('fr-FR')}`;
function longOpts() { return state.long ||= { target: 100, style: 'petites', fam: Object.keys(LONG_FAMILIES), days: 7, safe: true, stake: 1000 }; }
function longLegRow(l) {
  const lg = leagueByCode(l.league) || { flag: '⚽' };
  return `<div class="sel" data-open="${esc(l.league + '§' + l.key)}"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag} ${esc(short(l.home))} - ${esc(short(l.away))} · ${esc(dayLabel(l.date))} ${tFmt.format(new Date(l.date))}</div>
    <div class="ellipsis"><b>${esc(l.label)}</b></div><div class="small">🎯 joue à <b>${fmtOdds(1.03 / l.p)} ou plus</b>${l.why ? ` · <span style="color:var(--accent)">${esc(l.why)}</span>` : ''}</div></div>
    <div style="text-align:right;flex:none"><span class="odd">${l.estimated ? '~' : ''}${fmtOdds(l.odds)}</span><div class="small muted">${pct(l.p)}</div></div></div>`;
}
function longCouponCard(c, i, stake) {
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>🎰 Coupon ${i + 1} · ${c.legs.length} sélections</b><span>cote ${c.estimated ? '~' : ''}<b>${fmtOdds(c.odds)}</b></span></div>
    <div class="small">Chance que tout passe : <b>${oneIn(c.p)}</b> · mise ${money(stake)} → gain possible <b>${money(Math.round(stake * c.odds))}</b></div>
    <div class="small muted">Pour ${money(stake)} misés sur ce genre de coupon, tu récupères en moyenne ${money(Math.round(stake * c.ret))}.</div>
    ${c.legs.map(longLegRow).join('')}<button class="btn block mt" data-lgadd="${i}">＋ Mettre ce coupon dans mon coupon</button></div>`;
}
async function viewLong() {
  const o = longOpts(), chip = (attr, val, on, label) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${val}">${label}</button>`;
  $view.innerHTML = `<h2>🎰 Coupons à grosse cote</h2>
    <div class="card small">⚠️ <b>Plus la cote est grosse, plus la chance est faible.</b> BotBet compose le coupon avec les petites cotes calibrées sur 48 482 matchs, puis affiche la <b>vraie chance</b> et ce que tu récupères en moyenne. Chaque sélection : joue-la seulement si ta cote est au moins égale à « joue à ».</div>
    <div class="small muted">Cote visée</div><div class="chips">${LONG_TARGETS.map(t => chip('lgt', t, o.target === t, t.toLocaleString('fr-FR'))).join('')}</div>
    <div class="small muted">Style</div><div class="chips">${Object.entries(LONG_STYLES).map(([k, v]) => chip('lgs', k, o.style === k, v.label)).join('')}</div>
    <div class="small muted">Types de paris</div><div class="chips">${Object.entries(LONG_FAMILIES).map(([k, v]) => chip('lgf', k, o.fam.includes(k), v.label)).join('')}</div>
    <div class="small muted">Période</div><div class="chips">${[[2, '48 h'], [3, '3 jours'], [7, '7 jours'], [14, '14 jours']].map(([d, l]) => chip('lgd', d, o.days === d, l)).join('')}</div>
    <div class="small muted">Championnats</div><div class="chips">${chip('lgc', 1, o.safe, '✅ Fiables seulement')}${chip('lgc', 0, !o.safe, '🌍 Tous')}</div>
    <div class="small muted">Mise</div><div class="chips">${[500, 1000, 2000, 5000].map(m => chip('lgm', m, o.stake === m, money(m))).join('')}</div>
    <div id="lgres">${loader('Composition des coupons...')}</div>`;
  const re = () => viewLong();
  $view.querySelectorAll('[data-lgt]').forEach(b => b.onclick = () => { o.target = +b.dataset.lgt; re(); });
  $view.querySelectorAll('[data-lgs]').forEach(b => b.onclick = () => { o.style = b.dataset.lgs; re(); });
  $view.querySelectorAll('[data-lgf]').forEach(b => b.onclick = () => { const k = b.dataset.lgf; o.fam = o.fam.includes(k) ? (o.fam.length > 1 ? o.fam.filter(x => x !== k) : o.fam) : [...o.fam, k]; re(); });
  $view.querySelectorAll('[data-lgd]').forEach(b => b.onclick = () => { o.days = +b.dataset.lgd; re(); });
  $view.querySelectorAll('[data-lgc]').forEach(b => b.onclick = () => { o.safe = b.dataset.lgc === '1'; re(); });
  $view.querySelectorAll('[data-lgm]').forEach(b => b.onclick = () => { o.stake = +b.dataset.lgm; re(); });
  const top = await ensureTop(null, 'foot');
  const el = document.getElementById('lgres'); if (!el || state.long !== o) return;
  const legs = longLegs(candidates(top.entries), { now: Date.now(), ahead: o.days * DAY, style: o.style, families: o.fam, safeOnly: o.safe });
  const cps = longCoupons(legs, o.target, 3);
  const small = legsFor(o.target, 1.22), mid = legsFor(o.target, 1.6);
  let h = `<div class="card small">📐 <b>Pour une cote de ${o.target.toLocaleString('fr-FR')}</b> : en petites cotes (1,22) il faut ~${small} sélections, chance ${oneIn(chanceFor(o.target, small))} ; en cotes moyennes (1,60) ~${mid} sélections, chance ${oneIn(chanceFor(o.target, mid))}. <b>Moins de sélections = plus de chances</b> pour la même cote, car la marge du bookmaker s'ajoute à chaque match.</div>`;
  if (!cps.length) h += `<div class="card">Pas assez de sélections sur cette période avec ces options (${legs.length} trouvée${legs.length > 1 ? 's' : ''}). Allonge la période, ajoute des types de paris ou choisis « Tous » les championnats.</div>`;
  else {
    if (!cps[0].reached) h += `<div class="card small">Pas assez de matchs pour atteindre la cote ${o.target.toLocaleString('fr-FR')} : voici le plus gros coupon possible (cote ${fmtOdds(cps[0].odds)}).</div>`;
    h += cps.map((c, i) => longCouponCard(c, i, o.stake)).join('');
    if (cps.length > 1) h += `<div class="small muted">${cps.length} coupons sans match en commun : tu peux tenter la même cote plusieurs fois. Si un match tombe, les autres coupons restent en vie.</div>`;
  }
  h += `<div class="small muted" style="margin-top:6px">~ = cote estimée par BotBet (vérifie-la chez ton bookmaker). Mise seulement ce que tu peux perdre.</div>`;
  el.innerHTML = h;
  el.querySelectorAll('[data-lgadd]').forEach(b => b.onclick = () => { cps[+b.dataset.lgadd].legs.forEach(l => store.addToCoupon(toSelection(l._c))); updateBadge(); b.textContent = '✓ Dans ton coupon'; b.disabled = true; toast('Coupon ajouté ✓'); });
  el.querySelectorAll('[data-open]').forEach(r => r.onclick = (ev) => { if (ev.target.closest('button')) return; const [lg, key] = r.dataset.open.split('§'); location.hash = `#/match/${encodeURIComponent(lg)}/${encodeURIComponent(key)}`; });
}
/** Chat : « coupon grosse cote 500 », « coupon long » */
async function chatLong(text) {
  const o = { ...longOpts() }, m = norm(text).match(/\b(\d{2,5})\b/);
  if (m && +m[1] >= 5) o.target = +m[1];
  const top = await ensureTop(chatProgress, 'foot');
  const c = longCoupons(longLegs(candidates(top.entries), { now: Date.now(), ahead: o.days * DAY, style: o.style, families: o.fam, safeOnly: o.safe }), o.target, 1)[0];
  if (!c) return `🎰 Pas assez de petites cotes sûres pour un coupon à grosse cote en ce moment. Ouvre la <a href="#/long">rubrique Coupons à grosse cote</a> pour changer la période ou les types de paris.`;
  return `🎰 <b>Coupon à grosse cote ${o.target.toLocaleString('fr-FR')}</b> : ${c.legs.length} sélections, cote ${c.estimated ? '~' : ''}<b>${fmtOdds(c.odds)}</b>, chance que tout passe <b>${oneIn(c.p)}</b>. Pour 1 000 F misés, tu récupères en moyenne ${money(Math.round(1000 * c.ret))}.`
    + `<div class="card chat-card">${c.legs.map(longLegRow).join('')}</div><div class="small">Pour chaque sélection, ne joue que si ta cote est au moins égale à « joue à ».</div>`
    + `<div class="chips" style="margin-top:6px"><a class="chip on" href="#/long">🎰 Changer la cote, le style, les paris</a></div>`;
}

// ---------- 🤖 ROBOT : bankroll virtuelle de 100 000 F geree seule par la tache du site (toutes les 3 h) ----------
async function loadRobot(force = false) {
  if (!force && state.robot && Date.now() - state.robot.t < 5 * 60000) return state.robot.h;
  const h = await loadPdfHistory(HIST_PREFIX + 'robot.json');
  await liveSettleHist(h.coupons || []);
  state.robot = { t: Date.now(), h };
  return h;
}
const robotKind = (c) => c.legs.length === 1 ? 'Simple' : `Combiné de ${c.legs.length}`;
function robotCouponCard(c) {
  const st = c.status || 'pending', [ico, lab] = PDF_ST[st] || PDF_ST.pending, pr = robotProfit(c);
  const res = st === 'won' ? `<b style="color:var(--accent)">+${money(pr)}</b>` : st === 'lost' ? `<b style="color:var(--red)">${money(pr)}</b>` : st === 'void' ? 'remboursé' : `gain possible ${money(Math.round(c.stake * c.odds))}`;
  const rq = c.mode === 'requin';
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>${rq ? '🦈 Requin de ' + c.legs.length : ROBOT + ' ' + robotKind(c)} · cote ${c.estimated ? '~' : ''}${fmtOdds(c.odds)}</b><span>${ico} ${lab}</span></div>
    <div class="small muted">${esc(dayLabel(c.t))} ${tFmt.format(new Date(c.t))} · mise <b>${money(c.stake)}</b> · ${res}</div>
    <div class="small muted">Chance BotBet ${pct(c.p)}${rq ? (c.estimated ? ' · ~ = cote estimée, vérifie-la chez ton bookmaker' : '') : ` · avantage ${c.ev >= 0 ? '+' : ''}${(c.ev * 100).toFixed(1)} %`}</div>
    ${c.legs.map(pdfLegRow).join('')}</div>`;
}
function robotSummaryHtml(h) {
  const st = robotState(h), W = 300, H = 60, pts = st.curve, mn = Math.min(...pts), mx = Math.max(...pts), rg = mx - mn || 1;
  const path = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, pts.length - 1) * W).toFixed(1)},${(H - (v - mn) / rg * (H - 6) - 3).toFixed(1)}`).join(' ');
  const last = (h.log || []).at(-1);
  return `<div class="center"><span class="balance">${ROBOT} ${money(st.balance)}</span></div>
    <div class="row suivi-stats"><span>Profit <b style="color:${st.profit >= 0 ? 'var(--accent)' : 'var(--red)'}">${st.profit >= 0 ? '+' : ''}${money(st.profit)}</b></span><span>ROI <b>${st.roi == null ? '-' : pct(st.roi, 1)}</b></span><span>En jeu <b>${money(st.inPlay)}</b></span></div>
    <div class="card"><b>${ROBOT} Bankroll du Robot</b> <span class="small muted">· virtuelle, gérée seule toutes les 3 h</span>
      ${pts.length > 2 ? `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:70px;margin-top:8px"><path d="${path}" fill="none" stroke="${st.balance >= st.start ? 'var(--accent)' : 'var(--red)'}" stroke-width="2.5"/></svg>` : ''}
      <div class="small" style="margin-top:6px">Départ ${money(st.start)} · aujourd'hui <b>${money(st.balance)}</b> · sommet ${money(st.peak)}</div>
      <div class="small">${st.played} coupon${st.played > 1 ? 's' : ''} terminé${st.played > 1 ? 's' : ''} · ${st.won} gagné${st.won > 1 ? 's' : ''}, ${st.lost} perdu${st.lost > 1 ? 's' : ''}${st.streak > 1 ? ` · série de ${st.streak} 🔥` : ''}</div>
      ${st.paused ? `<div class="warn small" style="margin-top:6px">⏸️ Pause jusqu'à demain : ${money(st.dayProfit)} aujourd'hui (limite -10 %).</div>` : ''}
      ${st.drawdown >= 0.25 ? `<div class="warn small" style="margin-top:6px">⚠️ -${Math.round(st.drawdown * 100)} % depuis le sommet : mises divisées par 2.</div>` : ''}
      ${last ? `<div class="small" style="margin-top:8px">🕒 <b>Dernier passage</b> ${esc(dayLabel(last.t))} ${tFmt.format(new Date(last.t))} : ${esc(last.msg)}</div>` : '<div class="small" style="margin-top:8px">🕒 Premier passage au prochain passage du serveur (toutes les 3 h).</div>'}
      <details style="margin-top:8px"><summary class="small"><b>Ses règles</b> (testées sur 48 495 matchs)</summary><div class="small">${ROBOT_RULES.map(r => '• ' + esc(r)).join('<br>')}<br><span class="muted">Test 2019-2026 : aux cotes moyennes, aucun pari n'a été rentable ; les gros favoris sont ceux qui perdent le moins. Prends toujours la meilleure cote entre bookmakers : c'est là que se fait la différence. Le Robot ne parie pas quand il n'y a rien de bon.</span></div></details></div>`;
}
async function viewRobotSuivi(box) {
  box.innerHTML = loader('Chargement du Robot...');
  let h;
  try { h = await loadRobot(); } catch { h = { start: ROBOT_START, coupons: [], log: [] }; }
  if (state.suiviMode !== 'robot' || !document.body.contains(box)) return;
  const tab = state.robotTab || 'pending', cs = [...(h.coupons || [])].sort((a, b) => b.t - a.t);
  const nP = cs.filter(c => c.status === 'pending').length;
  const list = cs.filter(c => tab === 'pending' ? c.status === 'pending' : tab === 'won' ? c.status === 'won' : c.status !== 'pending');
  box.innerHTML = robotSummaryHtml(h)
    + `<div class="chips">${[['pending', `En cours${nP ? ` (${nP})` : ''}`], ['done', 'Terminés'], ['won', 'Gagnés']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-rst="${k}">${l}</button>`).join('')}</div>`
    + (list.length ? list.map(robotCouponCard).join('') : `<div class="empty"><div class="big">${ROBOT}</div><p>${tab === 'pending' ? 'Aucun coupon du Robot en cours.' : 'Aucun coupon ici pour le moment.'}</p><p class="small">Le Robot passe toutes les 3 h. Il ne joue que s'il trouve un avantage.</p></div>`);
  box.querySelectorAll('[data-rst]').forEach(b => b.onclick = () => { state.robotTab = b.dataset.rst; viewRobotSuivi(box); });
  try { localStorage.setItem('bs_robot_seen', String(Math.max(0, ...cs.map(c => c.t)))); } catch { /* */ }
}
/** 🦈 Coupon Requin : 3 a 5 petites cotes calibrees, avec la cote minimum a exiger chez le bookmaker */
async function chatRequin(text) {
  const q = norm(text), per = periodRange(q), now = Date.now();
  const top = await ensureTop(chatProgress, 'foot');
  const ahead = per ? Math.max(3600000, per.to - now) : 48 * 3600000;
  const legs = requinLegs(candidates(top.entries.filter(e => !per || e.fixture.date >= per.from)), now, ahead);
  const c = requinCoupon(legs), when = per ? per.label : 'dans les 48 heures';
  if (!c) return `🦈 Pas assez de petites cotes sûres ${esc(when)} pour un coupon Requin (il en faut 3, à une cote de 1,10 ou plus chacune, dans les championnats fiables). Essaie « coupon Requin cette semaine ».`;
  const rows = c.legs.map(l => { const lg = leagueByCode(l.league) || { flag: '⚽' };
    return `<div class="sel"><div class="grow" style="min-width:0"><div class="small muted ellipsis">${lg.flag} ${esc(short(l.home))} - ${esc(short(l.away))} · ${esc(dayLabel(l.date))} ${tFmt.format(new Date(l.date))}</div><div class="ellipsis"><b>${esc(l.label)}</b></div>${l.why ? `<div class="small" style="color:var(--accent)">🧠 ${esc(l.why)}</div>` : ''}<div class="small">🎯 joue à <b>${fmtOdds(1.03 / l.p)} ou plus</b> (cote juste ${fmtOdds(1 / l.p)})</div></div><div style="text-align:right;flex:none"><span class="odd">${l.estimated ? '~' : ''}${fmtOdds(l.odds)}</span><div class="small muted">${pct(l.p)}</div></div></div>`; }).join('');
  return `🦈 <b>Coupon Requin ${esc(when)}</b> : ${c.legs.length} petites cotes calibrées sur 48 482 matchs, cote ${c.estimated ? '~' : ''}<b>${fmtOdds(c.odds)}</b>, chance que tout passe <b>${pct(c.p)}</b>.<div class="card chat-card">${rows}</div>`
    + `<div class="small">👉 Règle d'or : pour chaque sélection, ne la joue que si la cote de ton bookmaker est <b>au moins égale à la cote indiquée</b>. En dessous, c'est une cote piège : retire-la.</div>`
    + `<div class="small muted" style="margin-top:4px">~ = cote estimée par BotBet. Jamais plus de 5 sélections : au-delà, la marge du bookmaker mange le gain. Mise seulement ce que tu peux perdre.</div>`
    + chatPicksHtml(c.legs.map(l => { const e = top.entries.find(x => x.key === l.key); return e && { key: e.key, league: e.league, fixture: e.fixture, pred: e.pred, market: { id: l.marketId, label: l.label, p: l.p }, odds: l.odds, estimated: !!l.estimated }; }).filter(Boolean), 'Mettre ce coupon dans mon coupon');
}
/** Reponse du chat sur le Robot */
async function chatRobot() {
  let h; try { h = await loadRobot(true); } catch { return `${ROBOT} Je n'arrive pas à charger la bankroll du Robot pour le moment. Réessaie dans un instant.`; }
  const st = robotState(h), cur = (h.coupons || []).filter(c => c.status === 'pending'), last = (h.log || []).at(-1);
  return `${ROBOT} <b>Bankroll du Robot : ${money(st.balance)}</b> (départ ${money(st.start)}, ${st.profit >= 0 ? '+' : ''}${money(st.profit)}${st.roi == null ? '' : `, ROI ${pct(st.roi, 1)}`}).<br>`
    + (last ? `Dernier passage : ${esc(last.msg)}<br>` : '')
    + (cur.length ? `<b>En cours :</b>${cur.map(robotCouponCard).join('')}` : 'Aucun coupon en cours.')
    + `<div class="small muted" style="margin-top:6px">Il ne joue que les gros favoris avec un avantage, et ne parie pas quand il n'y a rien de bon.</div><div class="chips" style="margin-top:6px"><a class="chip on" href="#/suivi/robot">${ROBOT} Voir le Robot dans le Suivi</a></div>`;
}
/** A l'ouverture du chat : annonce les nouveaux coupons du Robot */
async function announceRobot() {
  let h; try { h = await loadRobot(); } catch { return; }
  let seen = 0; try { seen = +localStorage.getItem('bs_robot_seen') || 0; } catch { /* */ }
  const fresh = (h.coupons || []).filter(c => c.t > seen && c.status === 'pending');
  try { localStorage.setItem('bs_robot_seen', String(Math.max(seen, ...(h.coupons || []).map(c => c.t)))); } catch { /* */ }
  if (!fresh.length || !location.hash.startsWith('#/chat')) return;
  state.chat.push({ who: 'bot', html: `${ROBOT} <b>Nouveau${fresh.length > 1 ? 'x' : ''} coupon${fresh.length > 1 ? 's' : ''} du Robot</b> (bankroll ${money(robotState(h).balance)}) :${fresh.map(robotCouponCard).join('')}<div class="chips" style="margin-top:6px"><a class="chip on" href="#/suivi/robot">Voir dans le Suivi</a></div>` });
  chatSave(state.chat);
  if (location.hash.startsWith('#/chat')) viewChat();
}

let lastAutoCheck = 0;
function viewSuivi() {
  if (/^#\/suivi\/robot/.test(location.hash)) state.suiviMode = 'robot';
  const modeSeg = `<div class="seg" style="margin-bottom:8px">${[['moi', '👤 Mes paris'], ['robot', `${ROBOT} Robot`]].map(([k, l]) => `<button data-smode="${k}" class="${(state.suiviMode || 'moi') === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const bindMode = () => $view.querySelectorAll('[data-smode]').forEach(b => b.onclick = () => { state.suiviMode = b.dataset.smode; if (/^#\/suivi\/robot/.test(location.hash)) location.hash = '#/suivi'; else viewSuivi(); });
  if (state.suiviMode === 'robot') {
    $view.innerHTML = modeSeg + '<div id="robot-box"></div>'; bindMode();
    clearTimeout(viewSuivi.timer);
    return viewRobotSuivi(document.getElementById('robot-box'));
  }
  const bets = store.bets, s = store.settings;
  state.openBets ||= new Set();
  const settled = bets.filter(b => b.status !== 'pending');
  const staked = settled.reduce((x, b) => x + b.stake, 0);
  const ret = settled.reduce((x, b) => x + betReturn(b), 0);
  const pendingStake = bets.filter(b => b.status === 'pending').reduce((x, b) => x + b.stake, 0);
  const nPending = bets.length - settled.length;
  const tab = state.suiviTab || (nPending ? 'pending' : 'done');
  const list = bets.filter(b => tab === 'pending' ? b.status === 'pending' : tab === 'won' ? b.status === 'won' : b.status !== 'pending');
  const profit = ret - staked;
  $view.innerHTML = modeSeg + `<div class="center"><span class="balance">⊕ ${money(s.bankroll + profit - pendingStake)}</span></div>
    <div class="row suivi-stats"><span>Profit <b style="color:${profit >= 0 ? 'var(--accent)' : 'var(--red)'}">${profit >= 0 ? '+' : ''}${money(profit)}</b></span><span>ROI <b>${staked ? pct(profit / staked, 1) : '-'}</b></span><span>En jeu <b>${money(pendingStake)}</b></span></div>
    ${bankrollCard(s, settled)}
    <div class="chips">${[['pending', `En cours${nPending ? ` (${nPending})` : ''}`], ['done', 'Terminés'], ['won', 'Gagnés']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-st="${k}">${l}</button>`).join('')}</div>
    ${list.length ? list.map(betCard).join('') : `<div class="empty"><div class="big">📒</div><p>${tab === 'pending' ? 'Aucun pari en cours.' : tab === 'won' ? 'Aucun pari gagné pour le moment.' : 'Aucun pari terminé.'}</p><p class="small">Les résultats sont vérifiés automatiquement à partir des scores officiels.</p></div>`}`;
  const rerender = () => viewSuivi();
  bindMode();
  $view.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { state.suiviTab = b.dataset.st; rerender(); });
  $view.querySelectorAll('[data-selan]').forEach(el => el.onclick = (e) => {
    if (e.target.closest('a,button,input')) return;
    const [id, i] = el.dataset.selan.split('|'), b = store.bets.find(x => String(x.id) === id);
    if (b) selAnalysis(byKickoff(b.selections)[+i]);
  });
  $view.querySelectorAll('[data-toggle]').forEach(h => h.onclick = (e) => {
    e.stopPropagation();
    const id = h.dataset.toggle;
    state.openBets.has(id) ? state.openBets.delete(id) : state.openBets.add(id); rerender();
  });
  const check = async (btn) => {
    if (btn) { btn.disabled = true; btn.textContent = 'Vérification...'; }
    await settleBets(); lastAutoCheck = Date.now();
    if (location.hash.startsWith('#/suivi')) { rerender(); if (btn) toast('Résultats mis à jour'); }
  };
  $view.querySelectorAll('[data-check]').forEach(b => b.onclick = () => check(b));
  $view.querySelectorAll('[data-mark]').forEach(b => b.onclick = () => {
    const [id, st] = b.dataset.mark.split(':');
    const all = store.bets; const bet = all.find(x => String(x.id) === id);
    bet.status = st; bet.manual = true; store.saveBets(all); rerender();
  });
  $view.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
    if (!confirm('Supprimer ce pari ?')) return;
    store.saveBets(store.bets.filter(x => String(x.id) !== b.dataset.rm)); rerender();
  });
  $view.querySelectorAll('[data-share]').forEach(b => b.onclick = async () => {
    const bet = store.bets.find(x => String(x.id) === b.dataset.share);
    await shareOrCopy(shareText(bet.selections, { odds: bet.odds, system: bet.system, stake: bet.stake, link: bet.betclic }));
  });
  $view.querySelectorAll('[data-bcopen]').forEach(b => b.onclick = () => openBetclic());
  $view.querySelectorAll('[data-bclink]').forEach(b => b.onclick = async () => {
    let v = '';
    try { v = (await navigator.clipboard.readText()).trim(); } catch { /* pas d'acces */ }
    v = v.match(/https?:\/\/[^\s]*betclic\.[a-z.]+\/bet\/[A-Za-z0-9]+/i)?.[0] || '';
    v = prompt('Colle ici le lien « Copie mon pari ! » donné par Betclic (ex. https://www.betclic.ci/bet/5utiiqff) :', v) ?? null;
    if (v == null) return;
    const m = v.match(/https?:\/\/[^\s]*betclic\.[a-z.]+\/bet\/[A-Za-z0-9]+/i);
    if (v.trim() && !m) { toast('Ce n\'est pas un lien de pari Betclic'); return; }
    const all = store.bets; const bet = all.find(x => String(x.id) === b.dataset.bclink);
    bet.betclic = m ? m[0] : undefined; store.saveBets(all); toast(m ? 'Lien Betclic enregistré ✓' : 'Lien retiré'); rerender();
  });
  $view.querySelectorAll('[data-again]').forEach(b => b.onclick = () => {
    const bet = store.bets.find(x => String(x.id) === b.dataset.again);
    const future = byKickoff(bet.selections).filter(x => x.date > Date.now());
    if (!future.length) { toast('Ces matchs sont déjà joués'); return; }
    store.saveCoupon(future.map(({ status, score, ...x }) => x)); updateBadge();
    toast(future.length < bet.selections.length ? 'Seuls les matchs à venir ont été repris' : 'Coupon rechargé'); location.hash = '#/coupon';
  });
  // verification automatique des resultats (au plus toutes les 10 min)
  if (nPending && settlementDue() && Date.now() - lastAutoCheck > 5 * 60000) { lastAutoCheck = Date.now(); check(null); }
  clearTimeout(viewSuivi.timer);
  updateLive().catch(() => {});
  const anyLive = bets.some(b => b.status === 'pending' && b.selections.some(isLiveSel));
  viewSuivi.timer = setTimeout(() => { if (location.hash.startsWith('#/suivi')) viewSuivi(); }, (anyLive ? 1 : 5) * 60000);
}

// ---------- REGLAGES ----------
function openSettings() {
  const s = store.settings;
  const body = document.getElementById('sheet-body');
  const slider = (id, label, min, max, step, val, fmt) => `<div class="field"><label>${label} : <b id="${id}-v">${fmt(val)}</b></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}" data-fmt="${id}"></div>`;
  const fmts = { halfLife: v => `${v} jours`, eloWeight: v => pct(+v), marketWeight: v => pct(+v), kellyFraction: v => pct(+v), valueEdge: v => pct(+v) };
  const pst = PREM.status();
  body.innerHTML = `<div class="row between"><h2 style="margin:0">⚙️ Réglages</h2><button class="icon-btn" data-close>✕</button></div>
    <a class="card prem-link" href="#/premium" data-close><b>💎 Premium</b><span class="small">${pst.kind === 'paid' ? 'Actif ✅' : pst.kind === 'trial' ? 'Essai gratuit en cours 🎁' : `Dès ${money(minPrice())} ›`}</span></a>
    <h3>Bankroll</h3>
    <div class="grid2"><div class="field"><label>Capital de départ</label><input id="bankroll" inputmode="decimal" value="${s.bankroll}"></div>
    <div class="field"><label>Devise</label><select id="currency">${['€', 'FCFA', '$', '£', 'CHF', 'MAD', 'DA'].map(c => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
    ${slider('kellyFraction', 'Fraction de Kelly (mise conseillée)', 0.05, 1, 0.05, s.kellyFraction, fmts.kellyFraction)}
    <h3>Modèle IA</h3>
    ${slider('halfLife', 'Mémoire (demi-vie des matchs)', 60, 365, 15, s.halfLife, fmts.halfLife)}
    ${slider('eloWeight', 'Poids du classement Elo', 0, 0.6, 0.05, s.eloWeight, fmts.eloWeight)}
    ${slider('marketWeight', 'Poids des cotes du marché', 0, 1, 0.05, s.marketWeight, fmts.marketWeight)}
    <p class="small muted" style="margin-top:-6px">Conseillé : 90 %. Testé sur la saison 2025-26 : plus on suit les cotes des bookmakers, plus les pronostics 1N2 sont justes (30 % → 0,5931 ; 90 % → 0,5892, score de Brier).</p>
    ${slider('valueEdge', 'Seuil value bet (avantage minimum)', 0.02, 0.2, 0.01, s.valueEdge, fmts.valueEdge)}
    <h3>BetBot, ton assistant</h3>
    <div class="field"><label>Ton prénom (BetBot t'appelle par ton nom)</label><input id="s-name" maxlength="20" value="${esc(userName())}" placeholder="Ton prénom"></div>
    <label class="row small" style="gap:8px;font-weight:600;margin:4px 0 10px"><input type="checkbox" id="s-antinul" ${localStorage.getItem('bs_antinul') !== '0' ? 'checked' : ''}> 🛡️ Mode anti-nul : pas de victoire sèche quand le nul dépasse 25 % (remboursé si nul à la place)</label>
    <label class="row small" style="gap:8px;font-weight:600;margin:4px 0 10px"><input type="checkbox" id="s-bigtalk" ${bigTalkOn() ? 'checked' : ''}> 🤖 BetBot en grand quand il parle</label>
    <div class="field"><label>Voix de BetBot</label><select id="s-voice"><option value="">Chargement des voix…</option></select>
      <div class="small muted" style="margin-top:4px">« naturelle » = voix de haute qualité (souvent avec Internet). Essaie-les avec ▶ et garde celle que tu préfères.</div></div>
    ${slider('s-rate', 'Vitesse de la voix', 0.7, 1.3, 0.05, voiceRate(), v => `${Math.round(+v * 100)} %`)}
    <label class="row small" style="gap:8px;font-weight:600;margin:4px 0 10px"><input type="checkbox" id="s-claude" ${claudeOn() ? 'checked' : ''}> 🧠 BetBot intelligent : les questions libres sont confiées à Claude (si le relais est branché)</label>
    <div class="grid2"><button class="btn secondary" id="s-vtest">▶ Tester la voix</button>${nativeTTS() ? '<button class="btn secondary" id="s-vinst">Installer des voix</button>' : ''}</div>
    <h3>Mes championnats</h3>
    <div class="small muted" style="margin-bottom:4px">🏒 NHL, 🏀 NBA ou 🎾 tennis cochés : BetBot les mélange au football dans ses coupons quand tu ne précises pas de sport.</div>
    <div class="chips" style="flex-wrap:wrap">${LEAGUES.map(l => `<button class="chip ${s.favorites.includes(l.code) ? 'on' : ''}" data-fav="${l.code}">${l.flag} ${esc(l.name)}</button>`).join('')}</div>
    <button class="btn block mt" id="s-save">Enregistrer</button>
    <div class="grid2 mt"><button class="btn secondary" id="s-cache">Vider le cache</button><button class="btn secondary" id="s-reset">Réglages par défaut</button></div>
    <h3>Diagnostic</h3>
    <button class="btn secondary block" id="s-diag">🩺 Tester la connexion aux données</button>
    <h3>À propos</h3>
    <p class="small muted">BetBot combine un modèle de Poisson corrigé (Dixon-Coles) entraîné sur 2 saisons avec pondération temporelle, un classement Elo et les cotes du marché. Données : football-data.co.uk, ESPN (coupes d'Europe) et openfootball. Les pronostics sont des probabilités, jamais des certitudes. Interdit aux mineurs. Joue de manière responsable.</p>`;
  document.getElementById('sheet').hidden = false;
  const favs = new Set(s.favorites);
  fmts['s-rate'] = v => `${Math.round(+v * 100)} %`;
  body.querySelectorAll('[data-fmt]').forEach(i => i.oninput = () => { document.getElementById(i.id + '-v').textContent = fmts[i.id](i.value); });
  // voix de BetBot : liste des voix francaises du telephone
  const vsel = document.getElementById('s-voice');
  frVoices().then(async list => {
    let cur = ''; try { cur = localStorage.getItem('bs_voice_name') || ''; } catch { /* */ }
    const auto = (await pickVoice()).v;
    list.sort((a, b) => (b.male - a.male) || (b.natural - a.natural) || a.name.localeCompare(b.name));
    vsel.innerHTML = `<option value="">Automatique${auto ? ' : ' + esc(voiceLabel(auto)) : ''}</option>` + list.map(v => `<option value="${esc(v.name)}" ${v.name === cur ? 'selected' : ''}>${esc(voiceLabel(v))}</option>`).join('')
      + (list.length ? '' : '<option value="" disabled>Aucune voix française trouvée</option>');
  });
  const applyVoice = () => { try { localStorage.setItem('bs_voice_name', vsel.value); localStorage.setItem('bs_voice_rate', document.getElementById('s-rate').value); } catch { /* */ } };
  document.getElementById('s-antinul').onchange = (ev) => { localStorage.setItem('bs_antinul', ev.target.checked ? '1' : '0'); setAntiDraw(ev.target.checked); state.top = null; state.topReset = Date.now(); };
  document.getElementById('s-bigtalk').onchange = (ev) => localStorage.setItem('bs_bigtalk', ev.target.checked ? '1' : '0');
  document.getElementById('s-vtest').onclick = () => { applyVoice(); unlockSpeech(); const n = document.getElementById('s-name').value.trim(); speak(`Salut${n ? ' ' + n : ''} ! Moi, c'est BetBot. Ce soir, Chelsea reçoit Crystal Palace à 19 h 30 : je donne 64 pour cent de chances à Chelsea.`); };
  document.getElementById('s-vinst')?.addEventListener('click', () => globalThis.Capacitor.nativePromise('TextToSpeech', 'openInstall', {}).catch(() => toast('Ouvre Paramètres → Synthèse vocale pour installer une voix')));
  body.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => {
    const c = b.dataset.fav; favs.has(c) ? favs.delete(c) : favs.add(c); b.classList.toggle('on', favs.has(c));
  });
  body.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheet);
  document.getElementById('s-save').onclick = () => {
    const n = { ...s };
    n.bankroll = parseFloat(document.getElementById('bankroll').value.replace(',', '.')) || s.bankroll;
    n.currency = document.getElementById('currency').value;
    ['kellyFraction', 'halfLife', 'eloWeight', 'marketWeight', 'valueEdge'].forEach(k => { n[k] = +document.getElementById(k).value; });
    n.favorites = LEAGUES.map(l => l.code).filter(c => favs.has(c));
    if (!n.favorites.length) n.favorites = ['F1'];
    applyVoice();
    try { localStorage.setItem('bs_claude', document.getElementById('s-claude').checked ? '1' : '0'); } catch { /* */ }
    const nm = document.getElementById('s-name').value.trim().replace(/[<>]/g, '').slice(0, 20);
    try { if (nm) localStorage.setItem('bs_name', nm.charAt(0).toUpperCase() + nm.slice(1)); else localStorage.removeItem('bs_name'); } catch { /* */ }
    const refit = n.halfLife !== s.halfLife;
    store.saveSettings(n);
    if (refit) refitAll(); else state.top = null; state.topReset = Date.now();
    closeSheet(); toast('Réglages enregistres'); route();
  };
  document.getElementById('s-diag').onclick = openDiagnostic;
  document.getElementById('s-cache').onclick = () => { clearCache(); state.leagues = {}; state.top = null; state.topReset = Date.now(); toast('Cache vidé'); };
  document.getElementById('s-reset').onclick = () => { store.saveSettings({ ...DEFAULT_SETTINGS }); refitAll(); closeSheet(); route(); };
}
async function openDiagnostic() {
  const body = document.getElementById('sheet-body');
  document.getElementById('sheet').hidden = false;
  body.innerHTML = `<div class="row between"><h2 style="margin:0">🩺 Diagnostic</h2><button class="icon-btn" data-close>✕</button></div>${loader('Test des sources de données...')}`;
  body.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheet);
  const d = await diagnose();
  const fails = netLog.filter(x => !x.ok).slice(0, 8);
  body.innerHTML = `<div class="row between"><h2 style="margin:0">🩺 Diagnostic</h2><button class="icon-btn" data-close>✕</button></div>
    <p class="small muted">Mode réseau : ${d.native ? 'natif Android' : 'navigateur'} · ${new Date().toLocaleString('fr-FR')}</p>
    <div class="card">${d.results.map(r => `<div class="row" style="padding:6px 0"><span>${r.ok ? '✅' : '❌'}</span><div class="grow"><b class="small">${esc(r.name)}</b>
      <div class="small muted">${r.ok ? `OK · ${(r.size / 1024).toFixed(0)} Ko · ${r.ms} ms` : esc(r.error)}</div></div></div>`).join('')}</div>
    ${fails.length ? `<h3>Dernières erreurs</h3><div class="card small">${fails.map(f => `<div style="padding:4px 0;word-break:break-all"><b>${esc(f.how)}</b> ${esc(f.error)}<div class="muted">${esc(f.url)}</div></div>`).join('')}</div>` : ''}
    <p class="small muted">Fais une capture de cet écran si un test échoue : elle permet de trouver la cause.</p>
    <button class="btn block" id="d-retry">Vider le cache et recharger</button>`;
  body.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheet);
  document.getElementById('d-retry').onclick = () => { clearCache(); state.leagues = {}; state.top = null; state.topReset = Date.now(); closeSheet(); route(); };
}
window.__diag = openDiagnostic;

function closeSheet() { document.getElementById('sheet').hidden = true; }
document.getElementById('btn-settings').onclick = openSettings;
document.querySelector('#sheet .sheet-backdrop').onclick = closeSheet;

// bouton retour Android
document.addEventListener('backbutton', () => {
  if (!document.getElementById('sheet').hidden) closeSheet();
  else if (location.hash.startsWith('#/match/')) history.back();
});

// 🩺 corrections de la sante de l'IA : chargees au demarrage, appliquees aux coupons automatiques
setAntiDraw(localStorage.getItem('bs_antinul') !== '0');
const healthReady = loadPdfHistory('journal-stats.json').then(st => setHealth(st?.health)).catch(() => {});
// ouverture de l'appli : la page d'accueil est BetBot (sauf lien direct vers un match)
if (!/^#\/match\//.test(location.hash) && location.hash !== '#/chat') history.replaceState(null, '', '#/chat');

// premier lancement : avertissement
try {
  if (!localStorage.getItem('bs_ok')) {
    document.getElementById('sheet-body').innerHTML = `<h2>⚽ Bienvenue sur ${APP_NAME}</h2>
      <p>L'application analyse plus de 30 championnats et les 3 coupes d'Europe avec un modèle statistique (Poisson Dixon-Coles + Elo + cotes du marche) pour calculer la probabilite de chaque issue.</p>
      <ul class="small muted"><li>Matchs : pronostics de chaque rencontre</li><li>Top IA : coupons automatiques, MyCombi, paris les plus sûrs et value bets</li><li>Analyse : n'importe quelle affiche</li><li>Suivi : bankroll et vérification auto des résultats</li></ul>
      <div class="warn">Aucun pronostic n'est garanti. Réservé aux majeurs. Ne mise que ce que tu peux te permettre de perdre.</div>
      <button class="btn block" id="ok">J'ai compris</button>`;
    document.getElementById('sheet').hidden = false;
    // le geste « J'ai compris » autorise aussi la voix sur iPhone
    document.getElementById('ok').onclick = () => { try { localStorage.setItem('bs_ok', '1'); } catch { /* */ } closeSheet(); unlockSpeech(); welcomeDuble(); };
  } else if (!localStorage.getItem('bs_welcomed')) setTimeout(welcomeDuble, 300); // appli deja installee : BetBot se presente une fois
  else setTimeout(() => checkUpdate().catch(() => false).then(u => u || announceCoupons()).then(shown => { if (!shown) greetReturn(); }, () => greetReturn()), 1500); // nouvelle version, sinon nouveau coupon, sinon accueil
} catch { /* */ }

// au demarrage : regle en arriere-plan les paris dont un match est termine
setTimeout(() => { try { if (settlementDue()) settleBets().then(() => { if (location.hash.startsWith('#/suivi')) viewSuivi(); }); } catch { /* */ } }, 4000);

// iPhone dans Safari : explique comment installer l'appli sur l'ecran d'accueil
try {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const native = window.Capacitor?.isNativePlatform?.();
  const last = +localStorage.getItem('bs_ios_hint') || 0;
  if (ios && !standalone && !native && Date.now() - last > 3 * 86400000) {
    const d = document.createElement('div');
    d.className = 'ios-hint';
    d.innerHTML = `<div class="grow"><b>Installe BetBot sur ton iPhone</b><div class="small">Touche <b>Partager</b> <svg viewBox="0 0 24 24" width="16" height="16" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9" stroke="#e5263a" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg> en bas de Safari, puis <b>« Sur l'écran d'accueil »</b>.</div></div><button aria-label="Fermer">✕</button>`;
    d.querySelector('button').onclick = () => { d.remove(); try { localStorage.setItem('bs_ios_hint', String(Date.now())); } catch { /* */ } };
    document.body.appendChild(d);
  }
} catch { /* */ }

route();
// des l'ouverture, BetBot prepare les matchs de football en arriere-plan : ses reponses arrivent tout de suite
setTimeout(() => { ensureTop(null, 'foot').catch(() => {}); }, 1200);
