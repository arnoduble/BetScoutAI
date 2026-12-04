// Coupon du père de famille : tâche automatique lancée par le workflow du site.
// 1) règle les coupons en attente avec les scores officiels ;
// 2) à partir de 9 h (Abidjan = UTC), publie le coupon du jour s'il n'existe pas encore.
// Le calcul se fait avec le code de l'appli elle-même (navigateur sans écran), pour que le coupon
// soit exactement celui que l'appli proposerait.
//
// Usage : node scripts/pdf-coupon.mjs <dossier du site> <fichier historique>
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { addTodayIfDue, couponStatus, dayKey, PDF_HOUR_UTC } from '../www/js/pdf.js';

const [siteDir = 'site', histFile = 'pdf-history.json'] = process.argv.slice(2);
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

const history = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, 'utf8')) : [];
const now = Number(process.env.PDF_NOW) || Date.now(); // PDF_NOW : tests uniquement
const needSettle = history.some(c => !c.none && c.legs.some(l => !l.status && now - l.date > 110 * 60000));
const needBuild = new Date(now).getUTCHours() >= PDF_HOUR_UTC && !history.some(c => c.day === dayKey(now));
if (!needSettle && !needBuild) { console.log('Coupon du père de famille : rien à faire.'); process.exit(0); }

// petit serveur local pour le site
const root = path.resolve(siteDir);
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
  await page.goto(`http://localhost:${port}/index.html#/chat`);
  await page.waitForFunction(() => typeof window.__pdfBuild === 'function', null, { timeout: 60000 });

  if (needSettle) {
    const legs = history.filter(c => !c.none).flatMap(c => c.legs).filter(l => !l.status && now - l.date > 110 * 60000);
    const done = await page.evaluate((s) => window.__pdfSettle(s), legs.map(l => ({ league: l.league, home: l.home, away: l.away, date: l.date, marketId: l.marketId })));
    done.forEach((d, i) => { if (d.status) { legs[i].status = d.status; legs[i].score = d.score; changed = true; } });
    for (const c of history) if (!c.none) { const st = couponStatus(c); if (st !== c.status) { c.status = st; changed = true; } }
    console.log(`Réglage : ${done.filter(d => d.status).length}/${legs.length} ligne(s) réglée(s).`);
  }
  if (needBuild) {
    const coupon = await page.evaluate((t) => window.__pdfBuild(t), now);
    if (addTodayIfDue(history, coupon, now)) {
      changed = true;
      console.log(coupon.none ? `Pas de coupon aujourd'hui (${coupon.candidates} match(s) éligible(s)).` : `Coupon du ${coupon.day} : ${coupon.legs.map(l => `${l.home}-${l.away} ${l.label} @${l.odds}`).join(' | ')} -> @${coupon.odds}`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (changed) fs.writeFileSync(histFile, JSON.stringify(history, null, 1));
console.log(changed ? 'Historique mis à jour.' : 'Historique inchangé.');
