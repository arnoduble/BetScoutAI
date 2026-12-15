// Service worker de la version web : l'appli s'ouvre meme sans reseau,
// les donnees de matchs sont toujours prises en ligne en priorite.
const VERSION = 'pronobet-v102';
const SHELL = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icons/apple-touch-icon.png', './icons/icon-192.png',
  './js/app.js', './js/data.js', './js/model.js', './js/markets.js', './js/stats.js', './js/picks.js', './js/store.js',
  './js/euro.js', './js/mycombi.js', './js/systems.js', './js/hockey.js', './js/basket.js', './js/tennis.js', './js/chat.js', './js/premium.js', './js/recoupon.js', './js/pdf.js', './js/weekend.js', './js/regle.js', './js/version.js', './js/journal.js', './js/event.js', './js/retour.js', './js/noms-fr.js', './js/ouverture.js', './js/share-img.js', './js/special.js', './js/health.js', './js/cartons.js', './js/strategy.js', './js/grille.js', './js/robot.js', './js/cotes.js', './js/longcoupon.js', './js/montante.js', './img/duble-avatar.jpg', './img/wave.png', './img/duble-face.jpg', './img/duble.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // ESPN, GitHub : direct
  if (url.pathname.includes('/data/')) return; // donnees : toujours le reseau (cache gere par l'appli)
  // fichiers de l'appli : reseau d'abord (mises a jour immediates), cache si hors ligne
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(VERSION).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
