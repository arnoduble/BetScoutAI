// Sources de donnees :
//  1. football-data.co.uk (resultats + cotes + matchs a venir, mis a jour 2x/semaine)
//  2. openfootball (GitHub) en secours pour les grands championnats
// Dans l'APK, CapacitorHttp remplace fetch() par une requete native (pas de CORS).

// le site redirige desormais www.football-data.co.uk -> football-data.co.uk
const FD = 'https://football-data.co.uk';
const FD_ALT = 'https://www.football-data.co.uk';
const OF = 'https://raw.githubusercontent.com/openfootball/football.json/master';
const DAY = 86400000;

import { loadHockey, normalizeHockeyEvent } from './hockey.js';
import { loadBasket, normalizeBasketEvent } from './basket.js';
import { loadTennis, normalizeTennisEvents } from './tennis.js';

export const LEAGUES = [
  // hockey sur glace (source ESPN)
  { code: 'NHL', name: 'NHL', country: 'Amérique du Nord', flag: '🏒', sport: 'hockey', hockey: 'nhl' },
  // basket et tennis (source ESPN)
  { code: 'NBA', name: 'NBA', country: 'États-Unis', flag: '🏀', sport: 'basket', basket: 'nba' },
  { code: 'ATP', name: 'ATP (hommes)', country: 'Circuit mondial', flag: '🎾', sport: 'tennis', tennis: 'atp' },
  { code: 'WTA', name: 'WTA (femmes)', country: 'Circuit mondial', flag: '🎾', sport: 'tennis', tennis: 'wta' },
  // coupes d'Europe (source ESPN : calendrier, resultats, cotes)
  { code: 'UCL', name: 'Ligue des Champions', country: 'Europe', flag: '🏆', cup: 'uefa.champions' },
  { code: 'UEL', name: 'Ligue Europa', country: 'Europe', flag: '🥈', cup: 'uefa.europa' },
  { code: 'UECL', name: 'Conference League', country: 'Europe', flag: '🥉', cup: 'uefa.europa.conf' },
  { code: 'F1', name: 'Ligue 1', country: 'France', flag: '🇫🇷', of: 'fr.1' },
  { code: 'F2', name: 'Ligue 2', country: 'France', flag: '🇫🇷' },
  { code: 'E0', name: 'Premier League', country: 'Angleterre', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', of: 'en.1' },
  { code: 'E1', name: 'Championship', country: 'Angleterre', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', of: 'en.2' },
  { code: 'E2', name: 'League One', country: 'Angleterre', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { code: 'E3', name: 'League Two', country: 'Angleterre', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { code: 'SP1', name: 'LaLiga', country: 'Espagne', flag: '🇪🇸', of: 'es.1' },
  { code: 'SP2', name: 'LaLiga 2', country: 'Espagne', flag: '🇪🇸' },
  { code: 'I1', name: 'Serie A', country: 'Italie', flag: '🇮🇹', of: 'it.1' },
  { code: 'I2', name: 'Serie B', country: 'Italie', flag: '🇮🇹' },
  { code: 'D1', name: 'Bundesliga', country: 'Allemagne', flag: '🇩🇪', of: 'de.1' },
  { code: 'D2', name: '2. Bundesliga', country: 'Allemagne', flag: '🇩🇪' },
  { code: 'N1', name: 'Eredivisie', country: 'Pays-Bas', flag: '🇳🇱', of: 'nl.1' },
  { code: 'B1', name: 'Pro League', country: 'Belgique', flag: '🇧🇪' },
  { code: 'P1', name: 'Liga Portugal', country: 'Portugal', flag: '🇵🇹', of: 'pt.1' },
  { code: 'T1', name: 'Super Lig', country: 'Turquie', flag: '🇹🇷' },
  { code: 'G1', name: 'Super League', country: 'Grece', flag: '🇬🇷' },
  { code: 'SC0', name: 'Premiership', country: 'Ecosse', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  { code: 'SC1', name: 'Championship', country: 'Ecosse', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  // ligues "extra" (format different, fichier unique toutes saisons)
  { code: 'AUT', name: 'Bundesliga', country: 'Autriche', flag: '🇦🇹', extra: true },
  { code: 'SWZ', name: 'Super League', country: 'Suisse', flag: '🇨🇭', extra: true },
  { code: 'DNK', name: 'Superliga', country: 'Danemark', flag: '🇩🇰', extra: true },
  { code: 'POL', name: 'Ekstraklasa', country: 'Pologne', flag: '🇵🇱', extra: true },
  { code: 'ROU', name: 'Liga 1', country: 'Roumanie', flag: '🇷🇴', extra: true },
  { code: 'NOR', name: 'Eliteserien', country: 'Norvege', flag: '🇳🇴', extra: true },
  { code: 'SWE', name: 'Allsvenskan', country: 'Suede', flag: '🇸🇪', extra: true },
  { code: 'BRA', name: 'Serie A', country: 'Bresil', flag: '🇧🇷', extra: true },
  { code: 'ARG', name: 'Liga Profesional', country: 'Argentine', flag: '🇦🇷', extra: true },
  { code: 'MEX', name: 'Liga MX', country: 'Mexique', flag: '🇲🇽', extra: true },
  { code: 'USA', name: 'MLS', country: 'Etats-Unis', flag: '🇺🇸', extra: true },
  { code: 'JPN', name: 'J1 League', country: 'Japon', flag: '🇯🇵', extra: true },
];
export const leagueByCode = (c) => LEAGUES.find(l => l.code === c);

// ---------- CSV ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, '').replace(/\r/g, '');
  const lines = text.split('\n').filter(l => l.trim().length);
  if (!lines.length) return [];
  const split = (line) => {
    const out = []; let cur = '', q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur); return out;
  };
  const head = split(lines[0]).map(h => h.trim());
  return lines.slice(1).map(l => {
    const v = split(l); const o = {};
    head.forEach((h, i) => { if (h) o[h] = (v[i] ?? '').trim(); });
    return o;
  });
}

export function parseDate(d, t) {
  if (!d) return NaN;
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  let y, mo, da;
  if (m) { da = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
  else {
    const m2 = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m2) return NaN;
    y = +m2[1]; mo = +m2[2]; da = +m2[3];
  }
  let hh = 12, mm = 0;
  const tm = (t || '').match(/^(\d{1,2}):(\d{2})/);
  if (tm) { hh = +tm[1]; mm = +tm[2]; }
  return Date.UTC(y, mo - 1, da, hh, mm);
}

const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) ? n : null; };
const first = (r, keys) => { for (const k of keys) { const n = num(r[k]); if (n && n > 1) return n; } return null; };

/** Ligne CSV football-data -> match normalise. */
export function normalizeRow(r) {
  const home = r.HomeTeam ?? r.Home, away = r.AwayTeam ?? r.Away;
  if (!home || !away) return null;
  const hg = num(r.FTHG ?? r.HG), ag = num(r.FTAG ?? r.AG);
  return {
    div: r.Div ?? null,
    date: parseDate(r.Date, r.Time),
    home, away,
    hg: hg, ag: ag,
    hthg: num(r.HTHG), htag: num(r.HTAG),
    hc: num(r.HC), ac: num(r.AC), // corners
    hst: num(r.HST), ast: num(r.AST), // tirs cadres
    hs: num(r.HS), as: num(r.AS), // tirs totaux
    hy: num(r.HY), ay: num(r.AY), hr: num(r.HR), ar: num(r.AR), ref: r.Referee || null, // cartons, arbitre
    hf: num(r.HF), af: num(r.AF), // fautes
    odds: {
      h: first(r, ['AvgH', 'B365H', 'PSH', 'AvgCH', 'PSCH', 'BbAvH']),
      d: first(r, ['AvgD', 'B365D', 'PSD', 'AvgCD', 'PSCD', 'BbAvD']),
      a: first(r, ['AvgA', 'B365A', 'PSA', 'AvgCA', 'PSCA', 'BbAvA']),
      o25: first(r, ['Avg>2.5', 'B365>2.5', 'P>2.5', 'BbAv>2.5']),
      u25: first(r, ['Avg<2.5', 'B365<2.5', 'P<2.5', 'BbAv<2.5']),
      // cotes de cloture (pour le backtest)
      ch: first(r, ['AvgCH', 'PSCH', 'B365CH']), cd: first(r, ['AvgCD', 'PSCD', 'B365CD']), ca: first(r, ['AvgCA', 'PSCA', 'B365CA']),
    },
  };
}

// ---------- saisons ----------
export function seasonCode(date = new Date(), offset = 0) {
  let y = date.getUTCFullYear();
  if (date.getUTCMonth() < 6) y -= 1; // avant juillet -> saison commencee l'annee d'avant
  y += offset;
  const a = String(y % 100).padStart(2, '0'), b = String((y + 1) % 100).padStart(2, '0');
  return { fd: a + b, of: `${y}-${String(y + 1).slice(2)}` };
}

// ---------- cache ----------
const CACHE_PREFIX = 'bs_c5_';
const TTL = 4 * 3600 * 1000;
// nettoyage de l'ancien format de cache (sans corners)
try { Object.keys(localStorage).filter(k => /^bs_c[1234]?_/.test(k)).forEach(k => localStorage.removeItem(k)); } catch { /* */ }

function cacheGet(key) {
  try { const v = localStorage.getItem(CACHE_PREFIX + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
function cacheSet(key, data) {
  const val = JSON.stringify({ t: Date.now(), data });
  for (let tries = 0; tries < 8; tries++) {
    try { localStorage.setItem(CACHE_PREFIX + key, val); return; } catch {
      // quota depasse : on supprime l'entree la plus ancienne
      let oldest = null, ot = Infinity;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k.startsWith(CACHE_PREFIX) || k === CACHE_PREFIX + key) continue;
        try { const t = JSON.parse(localStorage.getItem(k)).t; if (t < ot) { ot = t; oldest = k; } } catch { oldest = k; break; }
      }
      if (!oldest) return;
      localStorage.removeItem(oldest);
    }
  }
}
export function clearCache() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(CACHE_PREFIX)).forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// compacte un match pour le cache
const pack = (m) => [m.date, m.home, m.away, m.hg, m.ag, m.hthg, m.htag, m.odds.h, m.odds.d, m.odds.a, m.odds.o25, m.odds.u25, m.odds.ch, m.odds.cd, m.odds.ca, m.div, m.id, m.hc, m.ac, m.hst, m.ast, m.hy, m.ay, m.hr, m.ar, m.ref, m.hs, m.as, m.hf, m.af];
const unpack = (a) => ({ date: a[0], home: a[1], away: a[2], hg: a[3], ag: a[4], hthg: a[5], htag: a[6], odds: { h: a[7], d: a[8], a: a[9], o25: a[10], u25: a[11], ch: a[12], cd: a[13], ca: a[14] }, div: a[15], id: a[16], hc: a[17] ?? null, ac: a[18] ?? null, hst: a[19] ?? null, ast: a[20] ?? null, hy: a[21] ?? null, ay: a[22] ?? null, hr: a[23] ?? null, ar: a[24] ?? null, ref: a[25] ?? null, hs: a[26] ?? null, as: a[27] ?? null, hf: a[28] ?? null, af: a[29] ?? null });

// journal des derniers telechargements (affiche dans Reglages > Diagnostic)
export const netLog = [];
function logNet(entry) { netLog.unshift({ t: Date.now(), ...entry }); netLog.length = Math.min(netLog.length, 40); }

const isNative = () => {
  const cap = globalThis.Capacitor;
  try { return !!(cap && cap.nativePromise && (cap.isNativePlatform ? cap.isNativePlatform() : cap.getPlatform?.() !== 'web')); } catch { return false; }
};

// requete HTTP native Android (sans passer par la WebView : pas de CORS, suit les redirections)
async function nativeGet(url, timeout) {
  const r = await globalThis.Capacitor.nativePromise('CapacitorHttp', 'request', {
    url, method: 'GET', headers: { Accept: 'text/csv, application/json, */*' },
    responseType: 'text', connectTimeout: timeout, readTimeout: timeout,
  });
  if (!(r.status >= 200 && r.status < 300)) throw new Error(`HTTP ${r.status}`);
  return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
}

async function webGet(url, timeout) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(url, { signal: ctrl?.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error(`delai depasse (${timeout / 1000} s)`);
    throw new Error(e?.message || 'connexion impossible');
  } finally { if (timer) clearTimeout(timer); }
}

/** Telecharge un fichier texte : natif d'abord, puis fetch ; ancienne adresse du site en secours. */
// version web (navigateur / iPhone) : copie des fichiers football-data publiee avec le site
const isWeb = () => !isNative() && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
const mirrorUrl = (url) => new URL('data/fd/' + url.slice(FD.length + 1), document.baseURI).href;

async function fetchText(url, timeout = 25000) {
  const urls = [url];
  if (url.startsWith(FD + '/')) {
    urls.push(FD_ALT + url.slice(FD.length));
    if (isWeb()) urls.unshift(mirrorUrl(url));
  }
  const errors = [];
  for (const u of urls) {
    const t0 = Date.now();
    const ways = isNative() ? [['natif', nativeGet], ['web', webGet]] : [['web', webGet]];
    for (const [how, get] of ways) {
      try {
        const text = await get(u, timeout);
        if (!text || text.length < 20) throw new Error('reponse vide');
        if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('page HTML recue au lieu des donnees');
        logNet({ url: u, ok: true, how, ms: Date.now() - t0, size: text.length });
        return text;
      } catch (e) {
        const msg = e?.message || String(e);
        errors.push(`${how}: ${msg}`);
        logNet({ url: u, ok: false, how, ms: Date.now() - t0, error: msg });
      }
    }
  }
  throw new Error(errors[0] || 'telechargement impossible');
}

/** Teste chaque source de donnees (ecran Diagnostic). */
export async function diagnose() {
  const y = new Date().getUTCFullYear();
  const cur = seasonCode().fd;
  const tests = [
    ['football-data : matchs à venir', `${FD}/fixtures.csv`],
    ['football-data : Ligue 1', `${FD}/mmz4281/${cur}/F1.csv`],
    ['ESPN : Ligue des Champions', `https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=${y}&limit=1000`],
    ['GitHub openfootball (secours)', `${OF}/${seasonCode().of}/fr.1.json`],
  ];
  const out = [];
  for (const [name, url] of tests) {
    const t0 = Date.now();
    try { const txt = await fetchText(url, 20000); out.push({ name, ok: true, ms: Date.now() - t0, size: txt.length }); }
    catch (e) { out.push({ name, ok: false, ms: Date.now() - t0, error: e.message }); }
  }
  return { native: isNative(), results: out };
}

/** Telecharge (avec cache) une liste de matchs. loader() -> Promise<match[]> */
async function cached(key, loader, force = false) {
  let c = cacheGet(key);
  if (c && !(c.data?.length > 0)) c = null; // un cache vide ne compte pas
  if (c && !force && Date.now() - c.t < TTL) return { matches: c.data.map(unpack), t: c.t, fromCache: true };
  try {
    const matches = await loader();
    cacheSet(key, matches.map(pack));
    return { matches, t: Date.now(), fromCache: false };
  } catch (e) {
    if (c) return { matches: c.data.map(unpack), t: c.t, fromCache: true, stale: true, error: e.message };
    throw e;
  }
}

async function loadFDSeason(code, season) {
  const text = await fetchText(`${FD}/mmz4281/${season}/${code}.csv`);
  return parseCSV(text).map(normalizeRow).filter(m => m && Number.isFinite(m.date));
}

async function loadExtra(code) {
  const text = await fetchText(`${FD}/new/${code}.csv`);
  const since = Date.now() - 500 * DAY;
  return parseCSV(text).map(normalizeRow).filter(m => m && m.date >= since);
}

async function loadOpenFootball(ofCode, season) {
  const json = JSON.parse(await fetchText(`${OF}/${season}/${ofCode}.json`));
  return (json.matches || []).map(m => {
    const ft = m.score?.ft;
    return {
      date: parseDate(m.date, m.time), home: m.team1, away: m.team2,
      hg: ft ? ft[0] : null, ag: ft ? ft[1] : null,
      hthg: m.score?.ht?.[0] ?? null, htag: m.score?.ht?.[1] ?? null,
      odds: {},
    };
  });
}

/**
 * Charge un championnat : resultats (saison en cours + precedente) et matchs a venir.
 * Renvoie { results, fixtures, source, updated, stale }
 */
export async function loadLeague(code, { force = false } = {}) {
  const lg = leagueByCode(code);
  if (!lg) throw new Error('Championnat inconnu');
  if (lg.sport === 'hockey') return loadHockey(lg, { fetchText, cacheGet, cacheSet }, force);
  if (lg.sport === 'basket') return loadBasket(lg, { fetchText, cacheGet, cacheSet }, force);
  if (lg.sport === 'tennis') return loadTennis(lg, { fetchText, cacheGet, cacheSet, isNative }, force);
  if (lg.cup) return loadCup(lg, force);
  const cur = seasonCode(), prev = seasonCode(new Date(), -1);
  let all = [], source = 'football-data.co.uk', updated = 0, stale = false;

  try {
    if (lg.extra) {
      const r = await cached(`x_${code}`, () => loadExtra(code), force);
      all = r.matches; updated = r.t; stale = !!r.stale;
    } else {
      const [a, b] = await Promise.allSettled([
        cached(`fd_${code}_${cur.fd}`, () => loadFDSeason(code, cur.fd), force),
        cached(`fd_${code}_${prev.fd}`, () => loadFDSeason(code, prev.fd), false),
      ]);
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
      if (a.status === 'fulfilled') { all.push(...a.value.matches); updated = a.value.t; stale = !!a.value.stale; }
      if (b.status === 'fulfilled') all.push(...b.value.matches);
      if (a.status === 'rejected') stale = true;
    }
  } catch (e) {
    if (!lg.of) throw new Error(`Donnees indisponibles (${e.message}). Verifie ta connexion.`);
    // secours openfootball
    const [a, b] = await Promise.allSettled([
      cached(`of_${lg.of}_${cur.of}`, () => loadOpenFootball(lg.of, cur.of), force),
      cached(`of_${lg.of}_${prev.of}`, () => loadOpenFootball(lg.of, prev.of), false),
    ]);
    if (a.status === 'rejected' && b.status === 'rejected') throw new Error(`Donnees indisponibles (${e.message}). Verifie ta connexion.`);
    if (a.status === 'fulfilled') { all.push(...a.value.matches); updated = a.value.t; }
    if (b.status === 'fulfilled') all.push(...b.value.matches);
    source = 'openfootball';
  }

  const now = Date.now();
  const results = all.filter(m => Number.isFinite(m.hg) && Number.isFinite(m.ag)).sort((a, b) => a.date - b.date);
  let fixtures = all.filter(m => !Number.isFinite(m.hg) && m.date > now - 3 * 3600 * 1000 && m.date < now + 14 * DAY);

  // matchs a venir + cotes du fichier fixtures de football-data
  try {
    const fx = await loadFixtures(force);
    const mine = fx.filter(m => m.div === code);
    if (mine.length) {
      const key = (m) => `${m.home}|${m.away}`;
      const seen = new Set(mine.map(key));
      fixtures = [...mine, ...fixtures.filter(m => !seen.has(key(m)))];
    }
  } catch { /* pas bloquant */ }

  // ne garde pas les matchs deja joues
  const done = new Set(results.filter(r => r.date > now - 10 * DAY).map(r => `${r.home}|${r.away}`));
  fixtures = fixtures.filter(f => !done.has(`${f.home}|${f.away}`)).sort((a, b) => a.date - b.date);
  return { league: lg, results, fixtures, source, updated, stale };
}

let fixturesMemo = null;
/** Fichier des matchs a venir (toutes ligues) avec cotes. */
export async function loadFixtures(force = false) {
  if (fixturesMemo && !force && Date.now() - fixturesMemo.t < 600000) return fixturesMemo.list;
  const [main, extra] = await Promise.allSettled([
    cached('fixtures', async () => parseCSV(await fetchText(`${FD}/fixtures.csv`)).map(normalizeRow).filter(Boolean), force),
    cached('fixtures_x', async () => parseCSV(await fetchText(`${FD}/new_league_fixtures.csv`)).map(r => {
      const m = normalizeRow(r); if (m) m.div = extraCode(r.Country, r.League); return m;
    }).filter(Boolean), force),
  ]);
  const list = [];
  if (main.status === 'fulfilled') list.push(...main.value.matches);
  if (extra.status === 'fulfilled') list.push(...extra.value.matches);
  if (!list.length && main.status === 'rejected') throw main.reason;
  // matchs annonces par API-Football mais pas encore publies par football-data
  for (const m of await loadApiFixtures()) {
    if (!list.some(k => k.div === m.div && k.home === m.home && k.away === m.away && Math.abs(k.date - m.date) < 2 * 86400000)) list.push(m);
  }
  const now = Date.now();
  const res = list.filter(m => Number.isFinite(m.date) && m.date > now - 3 * 3600 * 1000);
  fixturesMemo = { t: Date.now(), list: res };
  return res;
}

const EXTRA_MAP = {
  Austria: 'AUT', Switzerland: 'SWZ', Denmark: 'DNK', Poland: 'POL', Romania: 'ROU', Norway: 'NOR',
  Sweden: 'SWE', Brazil: 'BRA', Argentina: 'ARG', Mexico: 'MEX', USA: 'USA', Japan: 'JPN',
};
export function extraCode(country) { return EXTRA_MAP[country] ?? null; }

// ---------- coupes d'Europe (ESPN) ----------
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const CUPS = LEAGUES.filter(l => l.cup);

/** Cote americaine (+160 / -115) -> cote decimale. */
export function americanToDecimal(a) {
  const n = parseFloat(String(a ?? '').replace(/[^0-9.+-]/g, ''));
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
}

/** Evenement ESPN -> match normalise. */
export function normalizeEspnEvent(ev, comp) {
  const c = ev.competitions?.[0];
  if (!c) return null;
  const home = c.competitors?.find(t => t.homeAway === 'home'), away = c.competitors?.find(t => t.homeAway === 'away');
  if (!home || !away) return null;
  const st = ev.status?.type ?? {};
  const done = st.completed === true && st.state === 'post';
  const odds = {};
  const o = c.odds?.[0];
  if (o) {
    const ml = o.moneyline ?? {};
    const pick = (x) => americanToDecimal(x?.close?.odds ?? x?.open?.odds);
    odds.h = pick(ml.home) ?? americanToDecimal(o.homeTeamOdds?.moneyLine);
    odds.a = pick(ml.away) ?? americanToDecimal(o.awayTeamOdds?.moneyLine);
    odds.d = pick(ml.draw) ?? americanToDecimal(o.drawOdds?.moneyLine);
    if (o.overUnder === 2.5 && o.total) {
      odds.o25 = pick(o.total.over); odds.u25 = pick(o.total.under);
    }
    Object.keys(odds).forEach(k => { if (!(odds[k] > 1)) delete odds[k]; });
  }
  const score = (t) => { const n = parseInt(t.score, 10); return Number.isFinite(n) ? n : null; };
  return {
    id: ev.id, div: comp, date: Date.parse(ev.date),
    home: home.team.displayName, away: away.team.displayName,
    hg: done ? score(home) : null, ag: done ? score(away) : null,
    hthg: null, htag: null, odds,
    // tirs au but / prolongation : on garde le score affiche
    stage: ev.season?.slug ?? '',
  };
}

async function loadEspnComp(lg, force) {
  const y = new Date().getUTCFullYear();
  const years = [y - 1, y, y + 1];
  const parts = await Promise.allSettled(years.map(yr => cached(`espn_${lg.code}_${yr}`, async () => {
    const json = JSON.parse(await fetchText(`${ESPN}/${lg.cup}/scoreboard?dates=${yr}&limit=1000`));
    return (json.events || []).map(e => normalizeEspnEvent(e, lg.code)).filter(m => m && Number.isFinite(m.date));
  }, force || yr === y)));
  const ok = parts.filter(p => p.status === 'fulfilled');
  if (!ok.length) throw parts[0].reason;
  return { matches: ok.flatMap(p => p.value.matches), t: Math.max(...ok.map(p => p.value.t)), stale: ok.some(p => p.value.stale) };
}

/**
 * Charge une coupe d'Europe. Les resultats des 3 coupes sont combines
 * (les clubs passent d'une coupe a l'autre) pour mieux estimer chaque equipe.
 */
async function loadCup(lg, force) {
  const own = await loadEspnComp(lg, force);
  const others = await Promise.allSettled(CUPS.filter(c => c.code !== lg.code).map(c => loadEspnComp(c, false)));
  const all = [...own.matches, ...others.filter(p => p.status === 'fulfilled').flatMap(p => p.value.matches)];
  const seen = new Set();
  const results = all.filter(m => Number.isFinite(m.hg) && Number.isFinite(m.ag))
    .filter(m => (seen.has(m.id) ? false : seen.add(m.id)))
    .sort((a, b) => a.date - b.date);
  const now = Date.now();
  const fixtures = own.matches
    .filter(m => !Number.isFinite(m.hg) && m.date > now - 3 * 3600 * 1000 && m.date < now + 21 * DAY)
    .sort((a, b) => a.date - b.date);
  return { league: lg, results, fixtures, source: 'ESPN', updated: own.t, stale: own.stale };
}

// ---------- resultats rapides (ESPN, quelques minutes apres la fin du match) ----------
export const ESPN_SLUG = {
  F1: 'fra.1', F2: 'fra.2', E0: 'eng.1', E1: 'eng.2', E2: 'eng.3', E3: 'eng.4', SP1: 'esp.1', SP2: 'esp.2', I1: 'ita.1', I2: 'ita.2',
  D1: 'ger.1', D2: 'ger.2', N1: 'ned.1', B1: 'bel.1', P1: 'por.1', T1: 'tur.1', G1: 'gre.1', SC0: 'sco.1', SC1: 'sco.2',
  AUT: 'aut.1', SWZ: 'sui.1', DNK: 'den.1', ROU: 'rou.1', NOR: 'nor.1', SWE: 'swe.1', BRA: 'bra.1', ARG: 'arg.1', MEX: 'mex.1',
  USA: 'usa.1', JPN: 'jpn.1', UCL: 'uefa.champions', UEL: 'uefa.europa', UECL: 'uefa.europa.conf',
};
// ---------- scores en direct (football, ESPN, gratuit) ----------
const liveMemo = new Map();
/** Matchs du jour d'un championnat avec etat (avant / en cours / termine), score, minute et buteurs. */
export async function espnLive(code) {
  const slug = ESPN_SLUG[code];
  if (!slug) return [];
  const m = liveMemo.get(code);
  if (m && Date.now() - m.t < 45000) return m.list;
  const list = [];
  const day = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };
  for (const ymd of [...new Set([day(Date.now() - 6 * 3600000), day(Date.now())])]) {
    try {
      const j = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${ymd}`, 12000));
      for (const e of j.events || []) {
        const c = e.competitions?.[0]; if (!c) continue;
        const H = c.competitors?.find(x => x.homeAway === 'home'), A = c.competitors?.find(x => x.homeAway === 'away');
        if (!H || !A) continue;
        const st = c.status || e.status || {};
        const goals = (c.details || []).filter(d => d.scoringPlay || /goal/i.test(d.type?.text || '')).map(d => ({
          min: d.clock?.displayValue || '', name: d.athletesInvolved?.[0]?.displayName || '', side: d.team?.id === H.team?.id ? 'h' : 'a',
          og: /own/i.test(d.type?.text || ''), pen: /penalty/i.test(d.type?.text || ''),
        }));
        const reds = (c.details || []).filter(d => d.redCard).map(d => ({ min: d.clock?.displayValue || '', name: d.athletesInvolved?.[0]?.displayName || '', side: d.team?.id === H.team?.id ? 'h' : 'a' }));
        list.push({ id: e.id, date: Date.parse(e.date), home: H.team?.displayName || H.team?.name, away: A.team?.displayName || A.team?.name,
          state: st.type?.state || 'pre', clock: st.displayClock || '', detail: st.type?.shortDetail || '', hg: +H.score || 0, ag: +A.score || 0, goals, reds });
      }
    } catch { /* hors ligne */ }
  }
  liveMemo.set(code, { t: Date.now(), list });
  return list;
}

const espnDayMemo = new Map();
/** Matchs termines d'un championnat pour un jour donne (score + corners). */
export async function espnResults(code, date) {
  const lgx = leagueByCode(code);
  const slug = ESPN_SLUG[code] || lgx?.hockey || lgx?.basket || lgx?.tennis || null;
  if (!slug) return [];
  const d = new Date(date);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const key = slug + ymd;
  const memo = espnDayMemo.get(key);
  if (memo && Date.now() - memo.t < 5 * 60000) return memo.list;
  if (lgx?.sport === 'tennis') {
    const json = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/tennis/${slug}/scoreboard?dates=${ymd}`, 15000));
    const list = normalizeTennisEvents(json, slug, code).filter(m => m.status);
    espnDayMemo.set(key, { t: Date.now(), list });
    return list;
  }
  if (lgx?.sport === 'basket') {
    const prevB = new Date(d.getTime() - 86400000);
    const ymdB = `${prevB.getUTCFullYear()}${String(prevB.getUTCMonth() + 1).padStart(2, '0')}${String(prevB.getUTCDate()).padStart(2, '0')}`;
    const list = [];
    for (const day of [ymdB, ymd]) {
      const json = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/basketball/${slug}/scoreboard?dates=${day}`, 15000));
      list.push(...(json.events || []).map(e => normalizeBasketEvent(e, code)).filter(m => m && Number.isFinite(m.hg)));
    }
    espnDayMemo.set(key, { t: Date.now(), list });
    return list;
  }
  if (lgx?.sport === 'hockey') {
    // les matchs du soir (heure americaine) tombent sur le jour suivant en UTC : on lit aussi la veille
    const prev = new Date(d.getTime() - 86400000);
    const ymd0 = `${prev.getUTCFullYear()}${String(prev.getUTCMonth() + 1).padStart(2, '0')}${String(prev.getUTCDate()).padStart(2, '0')}`;
    const list = [];
    for (const day of [ymd0, ymd]) {
      const json = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/hockey/${slug}/scoreboard?dates=${day}`, 15000));
      list.push(...(json.events || []).map(e => normalizeHockeyEvent(e, code)).filter(m => m && Number.isFinite(m.hg)));
    }
    espnDayMemo.set(key, { t: Date.now(), list });
    return list;
  }
  const json = JSON.parse(await fetchText(`${ESPN}/${slug}/scoreboard?dates=${ymd}`, 15000));
  const list = (json.events || []).filter(e => e.status?.type?.completed).map(e => {
    const c = e.competitions?.[0];
    const t = (side) => c?.competitors?.find(x => x.homeAway === side);
    const h = t('home'), a = t('away');
    const corners = (x) => { const v = x?.statistics?.find(s => s.name === 'wonCorners')?.displayValue; const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
    return { date: Date.parse(e.date), home: h?.team?.displayName, away: a?.team?.displayName, hg: parseInt(h?.score, 10), ag: parseInt(a?.score, 10),
      hthg: null, htag: null, hc: corners(h), ac: corners(a) };
  }).filter(m => m.home && Number.isFinite(m.hg) && Number.isFinite(m.ag));
  espnDayMemo.set(key, { t: Date.now(), list });
  return list;
}

// ---------- possession de balle (fichier publie avec le site, voir scripts/mirror-possession.mjs) ----------
let possMemo = null;
export async function loadPossession(force = false) {
  if (possMemo && !force && Date.now() - possMemo.t < 3600000) return possMemo.data;
  const c = cacheGet('poss');
  if (c?.data && !force && Date.now() - c.t < 12 * 3600000) { possMemo = { t: Date.now(), data: c.data }; return c.data; }
  const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/poss.json'] : ['data/poss.json', 'https://arnoduble.github.io/BetScoutAI/data/poss.json'];
  for (const u of urls) {
    try {
      const j = JSON.parse(await fetchText(u, 15000));
      if (j?.leagues) { try { localStorage.setItem(CACHE_PREFIX + 'poss', JSON.stringify({ t: Date.now(), data: j })); } catch { /* */ } possMemo = { t: Date.now(), data: j }; return j; }
    } catch { /* source suivante */ }
  }
  return c?.data || null;
}

// ---------- statistiques des joueurs (API-Football, plan payant, 1 fois par jour) : modele buteur ----------
let plMemo = null;
export async function loadPlayers(force = false) {
  if (plMemo && !force && Date.now() - plMemo.t < 3600000) return plMemo.data;
  const c = cacheGet('players');
  if (c?.data && !force && Date.now() - c.t < 6 * 3600000) { plMemo = { t: Date.now(), data: c.data }; return c.data; }
  const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/players.json'] : ['data/players.json', 'https://arnoduble.github.io/BetScoutAI/data/players.json'];
  for (const u of urls) {
    try {
      const j = JSON.parse(await fetchText(u, 20000));
      if (j?.leagues) { try { localStorage.setItem(CACHE_PREFIX + 'players', JSON.stringify({ t: Date.now(), data: j.leagues })); } catch { /* trop gros : memoire seulement */ } plMemo = { t: Date.now(), data: j.leagues }; return j.leagues; }
    } catch { /* source suivante */ }
  }
  return c?.data || {};
}

// ---------- blesses et suspendus (API-Football, recuperes toutes les 3 h par le site) ----------
let injMemo = null;
/** Comparateur de cotes : meilleure cote de chaque pari parmi tous les bookmakers (API-Football, toutes les 3 h). */
let cmpMemo = null;
export async function loadOddsCompare() {
  if (cmpMemo && Date.now() - cmpMemo.t < 1800000) return cmpMemo.list;
  const c = cacheGet('oddscmp');
  let data = c?.data && Date.now() - c.t < 3 * 3600000 ? c.data : null;
  if (!data) {
    const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/odds-compare.json'] : ['data/odds-compare.json', 'https://arnoduble.github.io/BetScoutAI/data/odds-compare.json'];
    for (const u of urls) {
      try { const j = JSON.parse(await fetchText(u, 15000)); if (Array.isArray(j?.matches)) { data = j.matches; try { localStorage.setItem(CACHE_PREFIX + 'oddscmp', JSON.stringify({ t: Date.now(), data })); } catch { /* */ } break; } } catch { /* source suivante */ }
    }
    data ||= c?.data || [];
  }
  cmpMemo = { t: Date.now(), list: data };
  return data;
}
/** Matchs des 7 prochains jours (API-Football, copie du site mise a jour toutes les 3 h). */
let apiFxMemo = null;
export async function loadApiFixtures() {
  if (apiFxMemo && Date.now() - apiFxMemo.t < 1800000) return apiFxMemo.list;
  const c = cacheGet('apifx');
  let data = c?.data && Date.now() - c.t < 3 * 3600000 ? c.data : null;
  if (!data) {
    const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/apifx.json'] : ['data/apifx.json', 'https://arnoduble.github.io/BetScoutAI/data/apifx.json'];
    for (const u of urls) {
      try { const j = JSON.parse(await fetchText(u, 15000)); if (Array.isArray(j?.matches)) { data = j.matches; try { localStorage.setItem(CACHE_PREFIX + 'apifx', JSON.stringify({ t: Date.now(), data })); } catch { /* */ } break; } } catch { /* source suivante */ }
    }
    data ||= c?.data || [];
  }
  const NA = null;
  const list = data.filter(m => m?.div && m.home && m.away && Number.isFinite(m.date)).map(m => ({
    div: m.div, date: m.date, home: m.home, away: m.away, hg: NA, ag: NA, hthg: NA, htag: NA, hc: NA, ac: NA, hst: NA, ast: NA, hs: NA, as: NA,
    hy: NA, ay: NA, hr: NA, ar: NA, ref: null, api: true,
    odds: { h: m.odds?.h || NA, d: m.odds?.d || NA, a: m.odds?.a || NA, o25: m.odds?.o25 || NA, u25: m.odds?.u25 || NA, ch: NA, cd: NA, ca: NA },
  }));
  apiFxMemo = { t: Date.now(), list };
  return list;
}

export async function loadInjuries(force = false) {
  if (injMemo && !force && Date.now() - injMemo.t < 1800000) return injMemo.data;
  const c = cacheGet('injuries');
  if (c?.data && !force && Date.now() - c.t < 3 * 3600000) { injMemo = { t: Date.now(), data: c.data }; return c.data; }
  const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/injuries.json'] : ['data/injuries.json', 'https://arnoduble.github.io/BetScoutAI/data/injuries.json'];
  for (const u of urls) {
    try {
      const j = JSON.parse(await fetchText(u, 15000));
      if (j?.fixtures) { try { localStorage.setItem(CACHE_PREFIX + 'injuries', JSON.stringify({ t: Date.now(), data: j.fixtures })); } catch { /* */ } injMemo = { t: Date.now(), data: j.fixtures }; return j.fixtures; }
    } catch { /* source suivante */ }
  }
  return c?.data || {};
}

// ---------- cotes d'ouverture (premiere cote vue, relevee toutes les 3 h par le site) ----------
let openMemo = null;
export async function loadOddsOpen(force = false) {
  if (openMemo && !force && Date.now() - openMemo.t < 3600000) return openMemo.data;
  const c = cacheGet('oddsopen');
  if (c?.data && !force && Date.now() - c.t < 3 * 3600000) { openMemo = { t: Date.now(), data: c.data }; return c.data; }
  const urls = isNative() ? ['https://arnoduble.github.io/BetScoutAI/data/odds-open.json'] : ['data/odds-open.json', 'https://arnoduble.github.io/BetScoutAI/data/odds-open.json'];
  for (const u of urls) {
    try {
      const j = JSON.parse(await fetchText(u, 15000));
      if (j?.m) { try { localStorage.setItem(CACHE_PREFIX + 'oddsopen', JSON.stringify({ t: Date.now(), data: j.m })); } catch { /* */ } openMemo = { t: Date.now(), data: j.m }; return j.m; }
    } catch { /* source suivante */ }
  }
  return c?.data || {};
}

// ---------- compositions officielles et meilleurs buteurs (ESPN) ----------
const lineupMemo = new Map();
/**
 * Pour un match a venir : meilleurs buteurs de la saison de chaque equipe et,
 * quand la composition est publiee (~1 h avant), la liste des titulaires.
 * Renvoie null si le match n'est pas trouve chez ESPN.
 */
export async function espnLineup(code, fx, sameClub) {
  const slug = ESPN_SLUG[code];
  if (!slug) return null;
  const key = `${code}|${fx.home}|${fx.away}|${fx.date}`;
  const memo = lineupMemo.get(key);
  if (memo && Date.now() - memo.t < 8 * 60000) return memo.data;
  const day = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };
  let ev = null;
  for (const t of [fx.date, fx.date - 86400000]) {
    const j = JSON.parse(await fetchText(`${ESPN}/${slug}/scoreboard?dates=${day(t)}`, 15000));
    ev = (j.events || []).find(e => {
      const c = e.competitions?.[0]?.competitors || [];
      const h = c.find(x => x.homeAway === 'home'), a = c.find(x => x.homeAway === 'away');
      return h && a && sameClub(h.team.displayName, fx.home) && sameClub(a.team.displayName, fx.away);
    });
    if (ev) break;
  }
  if (!ev) { lineupMemo.set(key, { t: Date.now(), data: null }); return null; }
  const d = JSON.parse(await fetchText(`${ESPN}/${slug}/summary?event=${ev.id}`, 15000));
  const side = (homeAway) => {
    const r = (d.rosters || []).find(x => x.homeAway === homeAway);
    const teamName = r?.team?.displayName || ev.competitions[0].competitors.find(x => x.homeAway === homeAway).team.displayName;
    const ld = (d.leaders || []).find(x => x.team?.displayName === teamName);
    const goals = (ld?.leaders || []).find(x => x.name === 'goalsLeaders')?.leaders || [];
    return {
      team: teamName,
      starters: (r?.roster || []).filter(p => p.starter).map(p => p.athlete?.displayName),
      scorers: goals.map(x => ({ name: x.athlete?.displayName, goals: parseInt(String(x.displayValue).match(/Goals:\s*(\d+)/)?.[1] ?? x.value ?? 0, 10) || 0 })).filter(x => x.name),
    };
  };
  const data = { home: side('home'), away: side('away') };
  data.published = data.home.starters.length >= 11 && data.away.starters.length >= 11;
  lineupMemo.set(key, { t: Date.now(), data });
  return data;
}
