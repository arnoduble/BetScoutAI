// Coupon du père de famille : tâche automatique lancée par le workflow du site.
// 1) règle les coupons en attente avec les scores officiels ;
// 2) à partir de 9 h (Abidjan = UTC), publie le coupon du jour s'il n'existe pas encore.
// Le calcul se fait avec le code de l'appli elle-même (navigateur sans écran), pour que le coupon
// soit exactement celui que l'appli proposerait.
//
// + les coupons du week-end (Safe, Standard, Ambitieux, Millionnaire), publiés le vendredi à partir de 18 h.
//
// Usage : node scripts/pdf-coupon.mjs <dossier du site> <historique père de famille> <historique week-end>
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { addTodayIfDue, couponStatus, dayKey, PDF_HOUR_UTC } from '../www/js/pdf.js';
import { weekendWindow, addWeekendIfDue } from '../www/js/weekend.js';
import { addSnapshot, journalStats, mcResult, MC_PROFILES } from '../www/js/journal.js';
import { settleLeg } from '../www/js/mycombi.js';
import { settleEvent } from '../www/js/event.js';
import { sameClub } from '../www/js/euro.js';
import { buildWeekendGrille, addGrilleIfDue, settleGrille } from '../www/js/grille.js';
import { robotCycle, robotSettle, robotDue, robotState } from '../www/js/robot.js';

const [siteDir = 'site', histFile = 'pdf-history.json', weFile = 'weekend-history.json', jFile = 'journal.json', grFile = '', robotFile = ''] = process.argv.slice(2);
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

const history = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, 'utf8')) : [];
const weHistory = fs.existsSync(weFile) ? JSON.parse(fs.readFileSync(weFile, 'utf8')) : [];
const grHistory = grFile && fs.existsSync(grFile) ? JSON.parse(fs.readFileSync(grFile, 'utf8')) : [];
const journal = fs.existsSync(jFile) ? JSON.parse(fs.readFileSync(jFile, 'utf8')) : [];
// 🤖 robot : bankroll virtuelle de 100 000 F, un passage toutes les 3 h (www/js/robot.js)
const robot = robotFile && fs.existsSync(robotFile) ? JSON.parse(fs.readFileSync(robotFile, 'utf8')) : { coupons: [], log: [] };
const now = Number(process.env.PDF_NOW) || Date.now(); // PDF_NOW : tests uniquement
const allCoupons = () => [...history.filter(c => !c.none), ...weHistory.flatMap(h => h.coupons).filter(c => !c.none), ...(robotFile ? robot.coupons : [])];
const due = (l) => !l.status && now - l.date > 110 * 60000;
const grDue = grHistory.filter(g => !g.none).flatMap(g => g.legs).filter(l => !Array.isArray(l.s) && now - l.date > 110 * 60000 && now - l.date < 10 * 86400000);
const needSettle = allCoupons().some(c => c.legs.some(due)) || grDue.length > 0;
const mcOpen = (j) => j.mc && MC_PROFILES.some(k => j.mc[k] && j.mc[k].ok == null);
const jDue = journal.filter(j => (!j.s || (j.ev && j.ev.ok == null) || mcOpen(j)) && now - j.t > 110 * 60000 && now - j.t < 10 * 86400000);
const needBuild = new Date(now).getUTCHours() >= PDF_HOUR_UTC && !history.some(c => c.day === dayKey(now));
const force = process.env.WE_FORCE === '1'; // publication manuelle en retard du week-end en cours
const win = weekendWindow(now, force);
const needWeekend = !!win && !weHistory.some(h => h.weekend === win.key);
const needGrille = !!grFile && !!win && !grHistory.some(h => h.weekend === win.key);
// le journal des pronostics demande un passage a chaque fois (instantane des matchs a venir)

// petit serveur local pour le site
const root = path.resolve(siteDir);
let RELAY = '';
try { RELAY = (JSON.parse(fs.readFileSync(path.join(root, 'relay.json'), 'utf8')).url || '').replace(/\/$/, ''); } catch { /* pas de relais */ }
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
let changed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('Erreur page :', e.message));
  // Les sources externes (ESPN...) refusent les appels venant de localhost (CORS) : Node les recupere
  // a la place du navigateur, comme l'appli le fait sur le vrai site.
  await page.route(u => !/^https?:\/\/localhost/.test(u.href), async (route) => {
    const req = route.request();
    if (req.method() !== 'GET') return route.continue();
    try {
      const r = await fetch(req.url(), { headers: { 'user-agent': 'Mozilla/5.0 BetBot' }, signal: AbortSignal.timeout(20000) });
      route.fulfill({ status: r.status, body: Buffer.from(await r.arrayBuffer()), headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' } });
    } catch { route.abort(); }
  });
  // diagnostic du reglement : requetes ESPN qui echouent
  page.on('requestfailed', r => { if (/espn/.test(r.url())) console.log('ESPN échec :', r.url().slice(0, 140), r.failure()?.errorText); });
  page.on('response', r => { if (/espn/.test(r.url()) && r.status() !== 200) console.log('ESPN statut', r.status(), r.url().slice(0, 140)); });
  await page.goto(`http://localhost:${port}/index.html#/chat`);
  await page.waitForFunction(() => typeof window.__pdfBuild === 'function', null, { timeout: 60000 });

  // Journal : resultats officiels d'API-Football avec la cle de la tache (score, mi-temps, corners, cartons)
  if (jDue.length && process.env.APISPORTS_KEY) {
    const api = (q) => fetch(`https://v3.football.api-sports.io/${q}`, { headers: { 'x-apisports-key': process.env.APISPORTS_KEY }, signal: AbortSignal.timeout(20000) }).then(r => r.json());
    const fx = [];
    for (const d of [...new Set(jDue.map(j => new Date(j.t).toISOString().slice(0, 10)))]) {
      try { fx.push(...((await api(`fixtures?date=${d}&status=FT-AET-PEN`)).response || [])); } catch (e) { console.log(`Journal API ${d} : ${e.message}`); }
    }
    let nS = 0, nE = 0;
    for (const j of jDue) {
      const x = fx.find(m => sameClub(m.teams?.home?.name || '', j.h) && sameClub(m.teams?.away?.name || '', j.a) && Math.abs(m.fixture.timestamp * 1000 - j.t) < 2 * 86400000);
      if (!x) continue;
      const ft = x.score?.fulltime || {}, ht = x.score?.halftime || {};
      if (!Number.isFinite(ft.home) || !Number.isFinite(ft.away)) continue;
      if (!j.s) { j.s = [ft.home, ft.away]; nS++; changed = true; }
      if ((j.ev && j.ev.ok == null) || mcOpen(j)) {
        const r = { hg: ft.home, ag: ft.away, hthg: ht.home, htag: ht.away };
        if (mcOpen(j) || ['ct', 'kt', 'sh'].includes(j.ev?.f)) {
          try {
            const st = (await api(`fixtures/statistics?fixture=${x.fixture.id}`)).response || [];
            const v = (team, type) => { const t = st.find(s => s.team?.id === team); const o = t?.statistics?.find(s => s.type === type); return o ? Number(o.value || 0) : NaN; };
            const hid = x.teams.home.id, aid = x.teams.away.id;
            Object.assign(r, { hc: v(hid, 'Corner Kicks'), ac: v(aid, 'Corner Kicks'), hy: v(hid, 'Yellow Cards'), ay: v(aid, 'Yellow Cards'), hr: v(hid, 'Red Cards'), ar: v(aid, 'Red Cards'), hsh: v(hid, 'Total Shots'), ash: v(aid, 'Total Shots') });
          } catch { /* statistiques pas encore disponibles */ }
        }
        if (j.ev && j.ev.ok == null) { const ok = settleEvent(j.ev.id, r); if (ok != null) { j.ev.ok = ok; nE++; changed = true; } }
        // MyCombi IA : resultat de chaque selection, puis du combine entier
        if (j.mc) for (const k of MC_PROFILES) { const c = j.mc[k]; if (!c || c.ok != null) continue;
          c.r = c.l.map(id => settleLeg(id, r)); const ok = mcResult(c.r); if (ok != null) { c.ok = ok; changed = true; } }
      }
    }
    console.log(`Journal (API-Football) : ${nS} score(s), ${nE} événement(s) réglé(s) sur ${jDue.length} en attente.`);
  }
  if (needSettle || jDue.length) {
    const legs = allCoupons().flatMap(c => c.legs).filter(due);
    // 1) resultats officiels d'API-Football (via le relais de l'appli) ; 2) puis ESPN / football-data par le code de l'appli
    let apiRes = [];
    if (RELAY) for (const d of [...new Set([...legs.map(l => l.date), ...grDue.map(l => l.date), ...jDue.map(j => j.t)].map(t => new Date(t).toISOString().slice(0, 10)))]) {
      try { const j = await (await fetch(`${RELAY}/results?date=${d}`, { signal: AbortSignal.timeout(20000) })).json(); apiRes.push(...(j.matches || [])); if (j.error) console.log(`API-Football ${d} : ${j.error}`); }
      catch (e) { console.log(`API-Football ${d} : indisponible (${e.message})`); }
    }
    if (process.env.APISPORTS_KEY) for (const d of [...new Set([...legs, ...grDue].map(l => new Date(l.date).toISOString().slice(0, 10)))]) {
      try {
        const j = await (await fetch(`https://v3.football.api-sports.io/fixtures?date=${d}&status=FT-AET-PEN`, { headers: { 'x-apisports-key': process.env.APISPORTS_KEY }, signal: AbortSignal.timeout(20000) })).json();
        for (const x of j.response || []) { const ft = x.score?.fulltime || {}, ht = x.score?.halftime || {};
          if (Number.isFinite(ft.home) && Number.isFinite(ft.away)) apiRes.push({ code: null, date: x.fixture.timestamp * 1000, home: x.teams.home.name, away: x.teams.away.name, hg: ft.home, ag: ft.away, hthg: ht.home ?? null, htag: ht.away ?? null }); }
      } catch (e) { console.log(`API-Football direct ${d} : ${e.message}`); }
    }
    console.log(`API-Football : ${apiRes.length} résultat(s) lus.`);
    const done = await page.evaluate(([s, res]) => window.__pdfSettle(s, res), [legs.map(l => ({ league: l.league, home: l.home, away: l.away, date: l.date, marketId: l.marketId })), apiRes]);
    done.forEach((d, i) => { if (d.status) { legs[i].status = d.status; legs[i].score = d.score; changed = true; } });
    if (robotFile && robotSettle(robot, now)) changed = true; // avant le statut commun : date et gain du reglement
    for (const c of allCoupons()) { const st = couponStatus(c); if (st !== c.status) { c.status = st; changed = true; } }
    // Grille IA 12 : score final de chaque match, puis bilan de la grille
    if (grDue.length) {
      const gs = await page.evaluate(([s, res]) => window.__pdfSettle(s, res), [grDue.map(l => ({ league: l.league, home: l.home, away: l.away, date: l.date, marketId: '1' })), apiRes]);
      gs.forEach((d, i) => { if (Array.isArray(d.score)) { grDue[i].s = d.score; changed = true; } });
      grHistory.forEach(settleGrille);
      console.log(`Grille IA 12 : ${gs.filter(d => Array.isArray(d.score)).length}/${grDue.length} score(s) ajouté(s).`);
    }
    // journal : score final de chaque match enregistre
    const jLeft = jDue.filter(j => !j.s);
    if (jLeft.length) {
      const js = await page.evaluate(([s, res]) => window.__pdfSettle(s, res), [jLeft.map(j => ({ league: j.lg, home: j.h, away: j.a, date: j.t, marketId: '1' })), apiRes]);
      js.forEach((d, i) => { if (Array.isArray(d.score)) { jLeft[i].s = d.score; changed = true; if (jLeft[i].ev && !['ct', 'kt', 'sh'].includes(jLeft[i].ev.f)) { const ok = settleLeg(jLeft[i].ev.id, { hg: d.score[0], ag: d.score[1] }); if (ok != null) jLeft[i].ev.ok = ok; } } });
      console.log(`Journal (secours) : ${js.filter(d => Array.isArray(d.score)).length}/${jLeft.length} score(s) ajouté(s).`);
    }
    console.log(`Réglage : ${done.filter(d => d.status).length}/${legs.length} ligne(s) réglée(s).`);
    for (const [i, d] of done.entries()) if (!d.status) console.log(`  non réglé : ${legs[i].league} ${legs[i].home} - ${legs[i].away} (${new Date(legs[i].date).toISOString().slice(0, 16)})`);
    const diag = await page.evaluate((s) => window.__pdfDiag?.(s), legs.filter((l, i) => !done[i].status).slice(0, 4).map(l => ({ league: l.league, date: l.date })));
    if (diag) console.log('  diagnostic ESPN :', JSON.stringify(diag).slice(0, 1500));
  }
  if (needBuild) {
    const coupon = await page.evaluate((t) => window.__pdfBuild(t), now);
    if (addTodayIfDue(history, coupon, now)) {
      changed = true;
      console.log(coupon.none ? `Pas de coupon aujourd'hui (${coupon.candidates} match(s) éligible(s)).` : `Coupon du ${coupon.day} : ${coupon.legs.map(l => `${l.home}-${l.away} ${l.label} @${l.odds}`).join(' | ')} -> @${coupon.odds}`);
    }
  }
  {
    const snap = await page.evaluate((t) => window.__journalSnap(t), now);
    const n = addSnapshot(journal, snap);
    if (n) { changed = true; console.log(`Journal : ${n} pronostic(s) enregistré(s) avant match.`); }
  }
  if (process.env.PDF_PREVIEW === '1') { // apercu du coupon du jour, sans rien publier
    const c = await page.evaluate((t) => window.__pdfBuild(t), now);
    console.log('APERÇU père de famille :', c.none ? `aucun (${c.candidates} candidat(s))` : c.legs.map(l => `${l.home}-${l.away} ${l.label} @${l.odds} (${Math.round(l.p * 100)} %)`).join(' | ') + ` -> @${c.odds}`);
  }
  if (needWeekend) {
    const built = await page.evaluate((a) => window.__weekendBuild(a[0], a[1]), [now, force]);
    if (addWeekendIfDue(weHistory, built)) {
      changed = true;
      console.log(`Coupons du week-end ${built.weekend} : ` + built.coupons.map(c => `${c.profile} ${c.none ? 'aucun' : '@' + c.odds + ' (' + c.legs.length + ' matchs)'}`).join(' | '));
    }
  }
  if (needGrille) {
    const g = await page.evaluate((a) => window.__grilleBuild?.(a[0], a[1]), [now, force]);
    if (g && addGrilleIfDue(grHistory, g)) {
      changed = true;
      console.log(`Grille IA 12 du ${g.weekend} : ` + (g.none ? 'aucune' : g.legs.map(l => `${l.home}-${l.away} ${l.pick}`).join(' | ') + ` (${g.draws} nuls, ${g.wins} victoires)`));
    }
  }
  if (robotFile && robotDue(robot, now)) {
    const legs = await page.evaluate((t) => window.__robotLegs?.(t), now);
    if (Array.isArray(legs)) {
      const rq = (await page.evaluate((t) => window.__robotRequin?.(t), now)) || [];
      const added = robotCycle(robot, legs, now, rq);
      changed = true;
      const st = robotState(robot, now);
      console.log(`Robot : ${robot.log.at(-1).msg} | bankroll ${st.balance} F, en jeu ${st.inPlay} F, ${legs.length} gros favori(s), ${rq.length} petite(s) cote(s) Requin possible(s).`);
      added.forEach(c => console.log('  ' + c.legs.map(l => `${l.home}-${l.away} ${l.label} @${l.odds} (${l.fair ? `juste ${Math.round(l.fair * 100)} %, ` : ''}BotBet ${Math.round(l.p * 100)} %)`).join(' + ') + ` -> @${c.odds}, mise ${c.stake} F`));
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (changed) { fs.writeFileSync(histFile, JSON.stringify(history, null, 1)); fs.writeFileSync(weFile, JSON.stringify(weHistory, null, 1)); fs.writeFileSync(jFile, JSON.stringify(journal)); if (grFile) fs.writeFileSync(grFile, JSON.stringify(grHistory, null, 1)); if (robotFile) fs.writeFileSync(robotFile, JSON.stringify(robot, null, 1)); }
fs.writeFileSync(path.join(path.dirname(jFile), 'journal-stats.json'), JSON.stringify(journalStats(journal)));
console.log(changed ? 'Historique mis à jour.' : 'Historique inchangé.');
