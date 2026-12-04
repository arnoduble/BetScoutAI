// Offre Premium : essai de 3 jours, limites du gratuit, activation par code.
// Le paiement se fait par Mobile Money (Wave, Orange Money, MTN MoMo, Moov Money) ; le vendeur
// envoie ensuite un code lie a l'appareil, verifie par le relais Cloudflare (la cle de signature n'est jamais dans l'appli).

export const TRIAL_DAYS = 3;
export const FREE = { pronos: 3, duble: 5, creatorMax: 5, scorers: 3 };
export const PLANS = [
  { id: '3', days: 3, label: '3 jours', price: 500 },
  { id: '7', days: 7, label: '1 semaine', price: 1000 },
  { id: '30', days: 30, label: '1 mois', price: 3000, best: true },
];
export const PAY_METHODS = [
  { id: 'wave', name: 'Wave', color: '#1dc4ff' },
  { id: 'orange', name: 'Orange Money', color: '#ff7900' },
  { id: 'mtn', name: 'MTN MoMo', color: '#ffcb05' },
  { id: 'moov', name: 'Moov Money', color: '#0066b3' },
];
const DAY = 86400000;
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein */ } };

/** Identifiant court de l'appareil (a envoyer au vendeur avec la preuve de paiement). */
export function deviceId() {
  let id = get('bs_dev', null);
  if (!id) {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const r = new Uint32Array(6); (globalThis.crypto || { getRandomValues: (a) => a.map(() => Math.random() * 2 ** 32) }).getRandomValues(r);
    id = Array.from(r, x => A[x % A.length]).join('');
    set('bs_dev', id);
  }
  return id;
}

function trialStart() {
  let t = get('bs_trial', null);
  if (!t) { t = Date.now(); set('bs_trial', t); }
  return t;
}
export const trialEnd = () => trialStart() + TRIAL_DAYS * DAY;
export const paidUntil = () => get('bs_prem', null)?.until || 0;
export function isPremium(now = Date.now()) { return now < paidUntil() || now < trialEnd(); }
export function status(now = Date.now()) {
  if (now < paidUntil()) return { kind: 'paid', until: paidUntil() };
  if (now < trialEnd()) return { kind: 'trial', until: trialEnd() };
  return { kind: 'free', until: 0 };
}

// ---------- compteurs du jour (gratuit) ----------
const today = () => new Date().toISOString().slice(0, 10);
function usage() {
  const u = get('bs_usage', null);
  return u?.d === today() ? u : { d: today(), pronos: [], duble: 0 };
}
export function isRevealed(key) { return isPremium() || usage().pronos.includes(key); }
export const pronosLeft = () => Math.max(0, FREE.pronos - usage().pronos.length);
/** Debloque le pronostic d'un match (gratuit : 3 par jour). Renvoie true si c'est fait. */
export function reveal(key) {
  if (isRevealed(key)) return true;
  const u = usage();
  if (u.pronos.length >= FREE.pronos) return false;
  u.pronos.push(key); set('bs_usage', u); return true;
}
export const dubleLeft = () => (isPremium() ? Infinity : Math.max(0, FREE.duble - usage().duble));
export function countDuble() { if (isPremium()) return; const u = usage(); u.duble++; set('bs_usage', u); }

// ---------- activation ----------
/** Format du code : PB-<jours>-<jour d'emission en base 36>-<signature>, ex. PB-30-K7Q-3F9X2A */
export function parseCode(code) {
  const m = String(code || '').toUpperCase().replace(/\s+/g, '').match(/^PB-?(\d{1,3})-?([0-9A-Z]{3,4})-?([A-Z2-7]{6})$/);
  return m ? { days: +m[1], issued: m[2], sig: m[3], code: `PB-${+m[1]}-${m[2]}-${m[3]}` } : null;
}
export async function activate(relayUrl, code) {
  const c = parseCode(code);
  if (!c) return { ok: false, error: 'format' };
  if (!relayUrl) return { ok: false, error: 'offline' };
  const r = await fetch(relayUrl + '/activate', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'ia-pronobet' }, body: JSON.stringify({ code: c.code, device: deviceId() }) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) return { ok: false, error: j.error || 'invalid' };
  // un code plus court n'efface pas un abonnement plus long deja actif
  const until = Math.max(j.until, paidUntil());
  set('bs_prem', { until, code: c.code, days: c.days, at: Date.now() });
  return { ok: true, until };
}
