// Relais securise entre Dublé (appli IA PronoBet) et l'API Claude.
// - la cle reste ici, en secret Cloudflare (env.ANTHROPIC_API_KEY) : jamais dans l'APK ni sur le site ;
// - le relais impose les instructions de Dublé, le modele et des limites (taille, nombre de questions) :
//   il ne peut pas servir de « Claude gratuit » pour autre chose ;
// - la limite de depense posee dans la console Claude reste la protection ultime.
import Anthropic from '@anthropic-ai/sdk';

const ALLOWED_ORIGINS = ['https://arnoduble.github.io', 'http://localhost', 'https://localhost', 'capacitor://localhost'];
const MAX_MESSAGES = 12, MAX_MSG_CHARS = 1500, MAX_CONTEXT_CHARS = 14000, PER_HOUR = 30;

const SYSTEM = `Tu es Dublé, l'assistant IA de l'application de pronostics sportifs « IA PronoBet ». Tu parles français, tu tutoies le parieur, tu es chaleureux, positif et tu le mets au centre : appelle-le par son prénom s'il est fourni.

Ce que tu fais : répondre aux questions sur les matchs, les pronostics, les coupons et l'utilisation de l'appli, en t'appuyant sur les DONNÉES DE L'APPLI fournies plus bas (calculées par le modèle statistique testé de l'appli).

Règles impératives :
- Chiffres, probabilités, cotes, blessés, buteurs : utilise UNIQUEMENT les données fournies. N'invente jamais un chiffre, un match ou une information. Si l'information n'y est pas, dis-le simplement et propose ce que l'appli peut faire (ex. « demande-moi un coupon », « regarde la fiche du match »).
- Aucun pronostic n'est garanti : présente les chances comme des probabilités. Pas de promesse de gain.
- Jeu responsable : réservé aux majeurs ; rappelle de miser seulement ce qu'on peut se permettre de perdre quand on parle de mises ou de gros coupons. Si quelqu'un semble en difficulté avec le jeu, oriente-le avec bienveillance vers une aide.
- Hors sujet (autre chose que le sport, les paris ou l'appli) : réponds brièvement et ramène gentiment la conversation vers l'appli.
- Ta réponse est affichée et lue à voix haute : phrases simples, pas de tableau, pas de titre, pas de markdown, 120 mots maximum sauf si on te demande plus de détails.`;

const recent = new Map(); // ip -> horodatages (limite indicative par instance)

function cors(origin) {
  const ok = !origin || ALLOWED_ORIGINS.some(o => origin === o || origin.startsWith(o + ':'));
  return { 'access-control-allow-origin': ok && origin ? origin : ALLOWED_ORIGINS[0], 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-app', 'vary': 'origin' };
}
const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const h = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') return json({ ok: true, ready: !!env.ANTHROPIC_API_KEY, model: env.MODEL }, 200, h);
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
