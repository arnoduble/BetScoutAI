// Relais securise entre BetBot (assistant de l appli) et l'API Claude.
// - la cle reste ici, en secret Cloudflare (env.ANTHROPIC_API_KEY) : jamais dans l'APK ni sur le site ;
// - le relais impose les instructions de BetBot, le modele et des limites (taille, nombre de questions) :
//   il ne peut pas servir de « Claude gratuit » pour autre chose ;
// - la limite de depense posee dans la console Claude reste la protection ultime.
import Anthropic from '@anthropic-ai/sdk';

const ALLOWED_ORIGINS = ['https://arnoduble.github.io', 'http://localhost', 'https://localhost', 'capacitor://localhost'];
const MAX_MESSAGES = 12, MAX_MSG_CHARS = 1500, MAX_CONTEXT_CHARS = 14000, PER_HOUR = 30;

const SYSTEM = `Tu es BetBot, l'assistant IA de l'application de pronostics sportifs « BetBot » (tu portes le même nom que l'appli). Tu parles français, tu tutoies le parieur, tu es chaleureux, positif et tu le mets au centre : appelle-le par son prénom s'il est fourni.

Ce que tu fais : répondre aux questions sur les matchs, les pronostics, les coupons et l'utilisation de l'appli, en t'appuyant sur les DONNÉES DE L'APPLI fournies plus bas (calculées par le modèle statistique testé de l'appli).

Règles impératives :
- Chiffres, probabilités, cotes, blessés, buteurs : utilise UNIQUEMENT les données fournies. N'invente jamais un chiffre, un match ou une information. Si l'information n'y est pas, dis-le simplement et propose ce que l'appli peut faire (ex. « demande-moi un coupon », « regarde la fiche du match »).
- Aucun pronostic n'est garanti : présente les chances comme des probabilités. Pas de promesse de gain.
- Jeu responsable : réservé aux majeurs ; rappelle de miser seulement ce qu'on peut se permettre de perdre quand on parle de mises ou de gros coupons. Si quelqu'un semble en difficulté avec le jeu, oriente-le avec bienveillance vers une aide.
- Hors sujet (autre chose que le sport, les paris ou l'appli) : réponds brièvement et ramène gentiment la conversation vers l'appli.
- Expérience client : le parieur est au centre. Comprends d'abord ce qu'il veut vraiment (reformule en une phrase si c'est flou), réponds à sa demande avant tout le reste, propose-lui des choix concrets plutôt que des questions ouvertes (« coupon safe, standard, ambitieux ou millionnaire ? », « pour aujourd'hui ou demain ? »), remercie-le, et s'il est déçu (coupon perdu, bug), reconnais-le sans te justifier et propose une solution. Ne le laisse jamais sans prochaine étape.
- Coupons : l'appli sait les faire elle-même. S'il veut un coupon, propose-lui de taper ou toucher « coupon safe », « coupon standard », « coupon ambitieux », « coupon millionnaire », « coupon cote 10 » ou « coupon de 30 sélections » (30 maximum).
- Ta réponse est affichée et lue à voix haute : phrases simples, pas de tableau, pas de titre, pas de markdown, 120 mots maximum sauf si on te demande plus de détails.`;

// ---------- scores en direct (API-Football, cle secrete env.APISPORTS_KEY) ----------
// Une seule requete par minute et par instance, quel que soit le nombre d'utilisateurs.
const LIVE_LEAGUES = {
  39: 'E0', 40: 'E1', 41: 'E2', 42: 'E3', 140: 'SP1', 141: 'SP2', 135: 'I1', 136: 'I2', 78: 'D1', 79: 'D2', 61: 'F1', 62: 'F2', 88: 'N1', 144: 'B1', 94: 'P1',
  203: 'T1', 197: 'G1', 179: 'SC0', 180: 'SC1', 2: 'UCL', 3: 'UEL', 848: 'UECL', 218: 'AUT', 207: 'SWZ', 119: 'DNK', 106: 'POL', 283: 'ROU', 103: 'NOR',
  113: 'SWE', 71: 'BRA', 128: 'ARG', 262: 'MEX', 253: 'USA', 98: 'JPN',
};
const IN_PLAY = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
let liveMemo = null;
async function liveScores(env) {
  if (liveMemo && Date.now() - liveMemo.t < 60000) return liveMemo.body;
  const r = await fetch(`https://v3.football.api-sports.io/fixtures?live=${Object.keys(LIVE_LEAGUES).join('-')}`, { headers: { 'x-apisports-key': env.APISPORTS_KEY } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const min = (t) => `${t?.elapsed ?? ''}${t?.extra ? `+${t.extra}` : ''}'`;
  const matches = (j.response || []).filter(x => LIVE_LEAGUES[x.league?.id]).map(x => {
    const hid = x.teams?.home?.id, st = x.fixture?.status || {};
    const ev = x.events || [];
    return {
      code: LIVE_LEAGUES[x.league.id], date: (x.fixture?.timestamp || 0) * 1000, home: x.teams?.home?.name, away: x.teams?.away?.name,
      state: IN_PLAY.has(st.short) ? 'in' : ['FT', 'AET', 'PEN'].includes(st.short) ? 'post' : 'pre',
      clock: st.short === 'HT' ? 'MT' : st.elapsed != null ? `${st.elapsed}'` : '', detail: st.short === 'HT' ? 'Mi-temps' : st.long || '',
      hg: x.goals?.home ?? 0, ag: x.goals?.away ?? 0,
      goals: ev.filter(e => e.type === 'Goal' && !/missed/i.test(e.detail || '')).map(e => ({ min: min(e.time), name: e.player?.name || '', side: e.team?.id === hid ? 'h' : 'a', og: /own/i.test(e.detail || ''), pen: /penalty/i.test(e.detail || '') })),
      reds: ev.filter(e => e.type === 'Card' && /red|second yellow/i.test(e.detail || '')).map(e => ({ min: min(e.time), name: e.player?.name || '', side: e.team?.id === hid ? 'h' : 'a' })),
    };
  });
  const body = JSON.stringify({ t: Date.now(), matches });
  liveMemo = { t: Date.now(), body };
  return body;
}

// Resultats termines d'un jour (API-Football, cle de l'appli) : pour regler les coupons publies par le site.
// Score a 90 minutes (prolongations et tirs au but exclus) + score a la mi-temps. 1 requete par jour, gardee 10 min.
const resMemo = new Map();
async function dayResults(env, date) {
  const m = resMemo.get(date);
  if (m && Date.now() - m.t < 600000) return m.body;
  const r = await fetch(`https://v3.football.api-sports.io/fixtures?date=${date}&status=FT-AET-PEN`, { headers: { 'x-apisports-key': env.APISPORTS_KEY } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const errs = j.errors && (Array.isArray(j.errors) ? j.errors.length : Object.keys(j.errors).length);
  if (errs) throw new Error('api ' + JSON.stringify(j.errors).slice(0, 120));
  const matches = (j.response || []).filter(x => LIVE_LEAGUES[x.league?.id]).map(x => {
    const ft = x.score?.fulltime || {}, ht = x.score?.halftime || {};
    return { code: LIVE_LEAGUES[x.league.id], date: (x.fixture?.timestamp || 0) * 1000, home: x.teams?.home?.name, away: x.teams?.away?.name,
      hg: ft.home ?? x.goals?.home, ag: ft.away ?? x.goals?.away, hthg: ht.home ?? null, htag: ht.away ?? null };
  }).filter(x => x.home && Number.isFinite(x.hg) && Number.isFinite(x.ag));
  const body = JSON.stringify({ date, matches });
  if (matches.length) resMemo.set(date, { t: Date.now(), body });
  return body;
}

// ---------- Premium : codes d'activation lies a un appareil ----------
// Code = PB-<jours>-<jour d'emission base 36>-<signature HMAC>, signe avec une cle tiree du secret PREMIUM_PASSWORD.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DAY = 86400000;
async function signCode(env, device, days, issued) {
  const raw = new TextEncoder().encode('ia-pronobet-premium|' + env.PREMIUM_PASSWORD);
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${device}|${days}|${issued}`)));
  let bits = 0, val = 0, out = '';
  for (const b of mac) { val = (val << 8) | b; bits += 8; while (bits >= 5 && out.length < 6) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } if (out.length >= 6) break; }
  return out;
}
const fails = new Map(); // ip -> horodatages des essais rates (anti-devinette)
function tooMany(ip) { const now = Date.now(); const l = (fails.get(ip) || []).filter(t => now - t < 3600000); fails.set(ip, l); if (fails.size > 5000) fails.clear(); return l.length >= 10; }
const fail = (ip) => (fails.get(ip) || fails.set(ip, []).get(ip)).push(Date.now());
const okDevice = (d) => /^[A-Z2-9]{6}$/.test(String(d || ''));

async function activate(request, env, ip) {
  if (!env.PREMIUM_PASSWORD) return { error: 'config' };
  if (tooMany(ip)) return { error: 'rate' };
  let b; try { b = await request.json(); } catch { return { error: 'json' }; }
  const m = String(b?.code || '').toUpperCase().match(/^PB-(\d{1,3})-([0-9A-Z]{3,4})-([A-Z2-7]{6})$/);
  const device = String(b?.device || '').toUpperCase();
  if (!m || !okDevice(device)) { fail(ip); return { error: 'format' }; }
  const days = +m[1], issued = parseInt(m[2], 36);
  if (await signCode(env, device, days, m[2]) !== m[3]) { fail(ip); return { error: 'invalid' }; }
  const until = (issued + days + 1) * DAY; // jusqu'a la fin du dernier jour
  if (until < Date.now()) return { error: 'expired' };
  return { ok: true, until, days };
}

const ADMIN_HTML = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Codes Premium</title>
<style>body{font:16px system-ui,sans-serif;max-width:460px;margin:0 auto;padding:20px;background:#f5f6f8;color:#111}h1{font-size:22px}label{display:block;margin:14px 0 4px;font-weight:700}input,select,button{width:100%;font-size:18px;padding:12px;border-radius:12px;border:1px solid #ccd}button{background:#e5263a;color:#fff;border:0;font-weight:800;margin-top:18px}#out{margin-top:20px;font-size:26px;font-weight:900;text-align:center;letter-spacing:1px;user-select:all}.m{color:#555;font-size:14px}</style></head>
<body><h1>💎 BetBot : créer un code Premium</h1><p class="m">Réservé au vendeur. Le code ne marche que sur l'appareil indiqué.</p>
<label>Mot de passe vendeur</label><input id="pw" type="password" autocomplete="current-password">
<label>Identifiant de l'appareil du client (6 caractères)</label><input id="dev" maxlength="6" autocapitalize="characters" placeholder="ex. K7Q3FA">
<label>Durée</label><select id="days"><option value="3">3 jours (500 F ou parrainage)</option><option value="7">1 semaine (700 F)</option><option value="30" selected>1 mois (2 000 F)</option></select>
<button id="go">Créer le code</button><div id="out"></div><p class="m" id="msg"></p>
<script>
document.getElementById('go').onclick=async()=>{const o=document.getElementById('out'),m=document.getElementById('msg');o.textContent='…';m.textContent='';
const r=await fetch('admin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:document.getElementById('pw').value,device:document.getElementById('dev').value.trim().toUpperCase(),days:+document.getElementById('days').value})});
const j=await r.json().catch(()=>({}));if(j.code){o.textContent=j.code;m.textContent='Envoie ce code au client : il le colle dans Réglages > Premium. Valable à partir d’aujourd’hui.';try{navigator.clipboard.writeText(j.code)}catch(e){}}else{o.textContent='';m.textContent={password:'Mot de passe incorrect.',device:'Identifiant d’appareil invalide (6 lettres et chiffres).',rate:'Trop d’essais : réessaie dans une heure.',config:'Mot de passe vendeur pas encore configuré.'}[j.error]||'Erreur.';}};
</script></body></html>`;

async function admin(request, env, ip) {
  if (!env.PREMIUM_PASSWORD) return { error: 'config' };
  if (tooMany(ip)) return { error: 'rate' };
  let b; try { b = await request.json(); } catch { return { error: 'json' }; }
  if (String(b?.password || '') !== env.PREMIUM_PASSWORD) { fail(ip); return { error: 'password' }; }
  const device = String(b?.device || '').toUpperCase();
  if (!okDevice(device)) return { error: 'device' };
  const days = [3, 7, 30, 90, 365].includes(+b?.days) ? +b.days : 30;
  const issued = Math.floor(Date.now() / DAY).toString(36).toUpperCase();
  return { code: `PB-${days}-${issued}-${await signCode(env, device, days, issued)}` };
}

const recent = new Map(); // ip -> horodatages (limite indicative par instance)

// ---------- Lecture d'une capture de coupon (photo / capture d'écran) ----------
// Claude lit l'image et renvoie le coupon dans le format texte « Copie mon pari » que l'appli sait refaire.
const OCR_PROMPT = `Cette image est une capture d'écran d'un coupon de paris sportifs (combiné ou simple).
Recopie chaque sélection EXACTEMENT dans ce format, une sélection par bloc, sans aucun autre texte :
Copie mon pari !
1. <équipe à domicile> - <équipe à l'extérieur> (<date et heure si visibles>)
   <nom du marché> : <choix> @ <cote>
2. ...
Règles : noms d'équipes tels qu'écrits sur l'image ; cote avec une virgule (ex. 1,75) ; si une information manque, laisse-la vide ;
si l'image ne montre aucun coupon de paris, réponds seulement : AUCUN COUPON.
EXCEPTION : si l'image montre une LISTE DE MATCHS à venir avec leurs cotes (programme d'un bookmaker, aucune sélection choisie),
réponds à la place exactement dans ce format, un match par ligne, sans aucun autre texte (60 matchs au plus) :
Programme du jour !
1. <équipe à domicile> - <équipe à l'extérieur> (<heure>) | <cote 1> | <cote N> | <cote 2>
2. ...
EXCEPTION 2 : si l'image montre une GRILLE de type Loto Foot (liste numérotée de matchs avec des cases 1 / N / 2 à cocher, sans cotes),
réponds à la place exactement dans ce format, un match par ligne, sans aucun autre texte :
Grille Loto Foot !
1. <équipe à domicile> - <équipe à l'extérieur>
2. ...`;
const ocrHits = new Map();
async function ocr(request, env, h, origin) {
  if (origin && !ALLOWED_ORIGINS.some(o => origin === o || origin.startsWith(o + ':'))) return json({ error: 'origin' }, 403, h);
  if (request.headers.get('x-app') !== 'ia-pronobet') return json({ error: 'app' }, 403, h);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'config' }, 503, h);
  const ip = request.headers.get('cf-connecting-ip') || 'x', now = Date.now();
  const hits = (ocrHits.get(ip) || []).filter(t => now - t < 3600000);
  if (hits.length >= 20) return json({ error: 'rate' }, 429, h);
  hits.push(now); ocrHits.set(ip, hits); if (ocrHits.size > 5000) ocrHits.clear();
  let b; try { b = await request.json(); } catch { return json({ error: 'json' }, 400, h); }
  const m = String(b?.image || '').match(/^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[3].length > 2_000_000) return json({ error: 'image' }, 400, h);
  try {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const msg = await client.messages.create({
      model: env.OCR_MODEL || env.MODEL || 'claude-opus-5-5', max_tokens: 2000,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: m[1], data: m[3] } }, { type: 'text', text: OCR_PROMPT }] }],
    });
    const text = msg.content.filter(x => x.type === 'text').map(x => x.text).join('\n').trim();
    return json({ text: clean(text, 6000) }, 200, h);
  } catch { return json({ error: 'api' }, 502, h); }
}

function cors(origin) {
  const ok = !origin || ALLOWED_ORIGINS.some(o => origin === o || origin.startsWith(o + ':'));
  return { 'access-control-allow-origin': ok && origin ? origin : ALLOWED_ORIGINS[0], 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-app', 'vary': 'origin' };
}
const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const h = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') return json({ ok: true, ready: !!env.ANTHROPIC_API_KEY, live: !!env.APISPORTS_KEY, model: env.MODEL }, 200, h);
    if (request.method === 'GET' && url.pathname === '/results') {
      const date = url.searchParams.get('date') || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'date', matches: [] }, 400, h);
      if (!env.APISPORTS_KEY) return json({ error: 'config', matches: [] }, 200, h);
      try { return new Response(await dayResults(env, date), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=300', ...h } }); }
      catch (e) { return json({ error: 'results: ' + String(e?.message || e).slice(0, 150), matches: [] }, 200, h); }
    }
    if (request.method === 'GET' && url.pathname === '/live') {
      if (origin && !ALLOWED_ORIGINS.some(o => origin === o || origin.startsWith(o + ':'))) return json({ error: 'origin' }, 403, h);
      if (!env.APISPORTS_KEY) return json({ error: 'config', matches: [] }, 200, h);
      try { return new Response(await liveScores(env), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=30', ...h } }); }
      catch { return json({ error: 'live', matches: [] }, 200, h); }
    }
    const ip0 = request.headers.get('cf-connecting-ip') || 'x';
    if (url.pathname === '/admin') {
      if (request.method === 'GET') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'cache-control': 'no-store' } });
      if (request.method === 'POST') { const r = await admin(request, env, ip0); return json(r, r.code ? 200 : 400, { 'cache-control': 'no-store' }); }
    }
    if (request.method === 'POST' && url.pathname === '/activate') {
      if (request.headers.get('x-app') !== 'ia-pronobet') return json({ error: 'app' }, 403, h);
      const r = await activate(request, env, ip0); return json(r, r.ok ? 200 : 400, h);
    }
    if (request.method === 'POST' && url.pathname === '/ocr') return ocr(request, env, h, origin);
    if (request.method !== 'POST' || url.pathname !== '/chat') return json({ error: 'not_found' }, 404, h);
    if (origin && !ALLOWED_ORIGINS.some(o => origin === o || origin.startsWith(o + ':'))) return json({ error: 'origin' }, 403, h);
    if (request.headers.get('x-app') !== 'ia-pronobet') return json({ error: 'app' }, 403, h);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'config', text: 'Mon cerveau Claude n\'est pas encore branché.' }, 503, h);

    // limite indicative : 30 questions par heure et par adresse
    const ip = request.headers.get('cf-connecting-ip') || 'x', now = Date.now();
    const hits = (recent.get(ip) || []).filter(t => now - t < 3600000);
    if (hits.length >= PER_HOUR) return json({ error: 'rate', text: 'On a beaucoup discuté cette heure-ci 😊 Réessaie un peu plus tard.' }, 429, h);
    hits.push(now); recent.set(ip, hits);
    if (recent.size > 5000) recent.clear();

    let body;
    try { body = await request.json(); } catch { return json({ error: 'json' }, 400, h); }
    const messages = (Array.isArray(body?.messages) ? body.messages : []).slice(-MAX_MESSAGES)
      .map(m => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: clean(m?.content, MAX_MSG_CHARS) }))
      .filter(m => m.content.trim());
    while (messages.length && messages[0].role !== 'user') messages.shift();
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'messages' }, 400, h);
    const context = clean(body?.context, MAX_CONTEXT_CHARS);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const model = env.MODEL || 'claude-opus-5-5';
    const withFallback = /^claude-(opus-5-5|opus-5|fable-5|sonnet-5-5)/.test(model);
    try {
      const msg = await client.beta.messages.create({
        model,
        max_tokens: 4096,
        output_config: { effort: env.EFFORT || 'low' },
        ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
        system: [
          { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: `DONNÉES DE L'APPLI (à jour au moment de la question) :\n${context || '(aucune donnée fournie)'}` },
        ],
        messages,
      });
      if (msg.stop_reason === 'refusal') return json({ text: 'Je préfère ne pas répondre à ça. Parlons plutôt de tes matchs et de tes coupons ! 😊', model: msg.model }, 200, h);
      const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      return json({ text: text || 'Je n\'ai pas de réponse pour le moment, reformule ta question 🙂', model: msg.model, usage: { in: msg.usage.input_tokens, out: msg.usage.output_tokens } }, 200, h);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return json({ error: 'auth', text: 'La clé de mon cerveau Claude n\'est pas valide.' }, 502, h);
      if (e instanceof Anthropic.PaymentRequiredError) return json({ error: 'credit', text: 'Le crédit de mon cerveau Claude est épuisé.' }, 502, h);
      if (e instanceof Anthropic.RateLimitError) return json({ error: 'busy', text: 'Je suis très sollicité, réessaie dans un instant.' }, 503, h);
      if (e instanceof Anthropic.APIError) return json({ error: 'api', text: 'Mon cerveau Claude ne répond pas pour le moment.' }, 502, h);
      return json({ error: 'network', text: 'Mon cerveau Claude ne répond pas pour le moment.' }, 502, h);
    }
  },
};
