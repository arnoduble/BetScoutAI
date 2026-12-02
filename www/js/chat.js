// Assistant IA gratuit, sans Internet ni cle API : il comprend des questions simples
// sur les paris et repond avec les pronostics calcules par l'appli.
import { canon } from './euro.js';

/** minuscules, sans accents ni ponctuation */
export function norm(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ').replace(/[^a-z0-9.,+\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const has = (q, re) => re.test(q);

export const GLOSSARY = [
  [/btts|deux (equipes )?marquent|2 equipes marquent/, 'BTTS (les deux équipes marquent)', 'Tu gagnes si chaque équipe marque au moins un but. « BTTS Oui » : 1-1, 2-1, 3-2… gagnent ; 1-0 ou 0-0 perdent. Dans l\'appli, quand l\'IA donne au moins 60 % au BTTS et moins de 50 % au favori, le BTTS Oui passe 61,6 % du temps contre 48,7 % pour la victoire du favori.'],
  [/brier/, 'Score de Brier', 'Il mesure la précision des probabilités : plus il est bas, mieux c\'est. 0 = parfait ; environ 0,58 pour un bon modèle en 1N2. Tu le trouves dans Matchs → Fiabilité IA.'],
  [/montante/, 'Montante', 'Tu remises tout le gain de la veille sur un nouveau pari à cote ~1,50, étape après étape. Un seul échec et tout est perdu : c\'est spectaculaire mais risqué. Onglet Top IA → Montante.'],
  [/systeme/, 'Pari système', 'Un combiné qui reste gagnant même si 1 ou 2 matchs sont perdus. Exemple : système 8/10 = gagnant si 8 matchs sur 10 passent. La mise est répartie sur toutes les combinaisons, donc le gain est plus petit.'],
  [/kelly/, 'Critère de Kelly', 'Une formule qui conseille la mise selon ton avantage : plus la proba IA dépasse celle de la cote, plus la mise conseillée est grande. L\'appli en prend seulement un quart (réglable) pour limiter les risques.'],
  [/value/, 'Value bet', 'Un pari où l\'IA voit plus de chances que ce que la cote laisse croire. En théorie rentable sur la durée ; dans nos tests, les value bets n\'ont pas été rentables, donc prudence.'],
  [/mycombi|meme match/, 'MyCombi', 'Plusieurs paris sur le même match (ex. victoire + plus de 1,5 buts + corners). L\'appli calcule la vraie chance que tout passe, en tenant compte des liens entre les événements.'],
  [/double chance|1x|x2/, 'Double chance', 'Tu couvres deux résultats sur trois : 1X = victoire de l\'équipe à domicile ou nul, X2 = nul ou victoire de l\'équipe à l\'extérieur, 12 = pas de nul.'],
  [/handicap/, 'Handicap', 'On ajoute ou retire des buts à une équipe avant le match. « -1 » : l\'équipe doit gagner par 2 buts ou plus. « +1 » : elle ne doit pas perdre par 2 buts ou plus.'],
  [/piege|truque/, 'Match piège', 'Un match où la cote du favori monte avant le coup d\'envoi : le marché doute (blessure, rotation, information). Testé : ces favoris gagnent 57,8 % du temps au lieu de 66,7 %. Une hausse de 15 % ou plus est un mouvement anormal. Liste : Top IA → ⚠️ Pièges.'],
  [/c10/, 'Coupon C10', '10 matchs de football qui mélangent résultat ou double chance à cote ~1,40, « plus de 1,5 buts » et « moins de 4,5 buts ». Testé sur 28 semaines : la répartition Sécurité a gagné 7 semaines sur 28.'],
  [/tipster/, 'Tipster IA', 'Il ne garde que les pronostics où la proba IA, l\'indice de confiance et les cotes sont d\'accord. Testé : 82 % de réussite (86 % pour les 3 étoiles).'],
  [/synthese/, 'Coupon synthèse', 'De 3 à 20 sélections parmi les plus sûres, avec la vraie chance de gagner, en combiné ou en système.'],
  [/confiance/, 'Indice de confiance', 'Une note de 0 à 100 : netteté du favori, quantité de données et accord entre l\'IA et les bookmakers.'],
  [/cote/, 'Cote', 'Ce que rapporte 1 franc misé. Cote 1,50 : 1 000 F misés rapportent 1 500 F. La chance « juste » d\'une cote est environ 1 ÷ cote (1,50 → 67 %), un peu moins à cause de la marge du bookmaker.'],
  [/elo/, 'Elo', 'Une note de niveau des équipes qui monte quand elles gagnent et baisse quand elles perdent, plus vite si l\'adversaire était fort.'],
];

/** Periode demandee -> [debut, fin] (ms) */
export function periodRange(q, now = Date.now()) {
  const d = new Date(now), start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), DAY = 864e5;
  if (has(q, /apres[- ]demain/)) return { from: start + 2 * DAY, to: start + 3 * DAY, label: 'après-demain' };
  if (has(q, /demain/)) return { from: start + DAY, to: start + 2 * DAY, label: 'demain' };
  if (has(q, /aujourd ?hui|ce soir|today|du jour/)) return { from: now, to: start + DAY, label: "aujourd'hui" };
  if (has(q, /week.?end/)) {
    const dow = d.getDay(); const sat = start + ((6 - dow + 7) % 7) * DAY;
    return { from: Math.max(now, dow === 0 ? start : sat), to: (dow === 0 ? start : sat) + (dow === 0 ? 1 : 2) * DAY, label: 'ce week-end' };
  }
  if (has(q, /semaine|7 jours/)) return { from: now, to: now + 7 * DAY, label: 'cette semaine' };
  return null;
}

export function parseSport(q) {
  if (has(q, /hockey|nhl/)) return 'hockey';
  if (has(q, /basket|nba/)) return 'basket';
  if (has(q, /tennis|atp|wta/)) return 'tennis';
  if (has(q, /mixte|tous (les )?sports/)) return 'mixte';
  return null;
}

/** Comprend la question : renvoie { intent, n, target } */
export function parseQuery(text) {
  const q = norm(text);
  const out = { q, intent: 'help', n: null, target: null };
  const num = q.match(/\b(\d{1,2})\s*(matchs?|selections?|paris|equipes|events?|evenements?)\b/);
  if (num) out.n = Math.max(1, Math.min(20, +num[1]));
  const cote = q.match(/cote (?:de |a |totale de |d environ |~)?(\d{1,3}(?:[.,]\d{1,2})?)/);
  if (cote) out.target = parseFloat(cote[1].replace(',', '.'));
  if (has(q, /qui es.?tu|ton (pre)?nom|tu t appelles|presente.?toi|t es qui/)) out.intent = 'about';
  else if (has(q, /whatsapp|chaine|groupe|communaute|rejoindre/)) out.intent = 'whatsapp';
  else if (has(q, /^(bonjour|salut|bonsoir|hello|coucou|yo|cc|slt)\b/) && q.split(' ').length <= 3) out.intent = 'hello';
  else if (has(q, /^(merci|super|top|cool|ok|d accord|parfait)\b/) && q.split(' ').length <= 4) out.intent = 'thanks';
  else if (has(q, /c est quoi|qu est ce|que (veut dire|signifie)|explique|definition|comment (ca )?marche|ca veut dire/)) out.intent = 'glossary';
  else if (has(q, /piege|truque|suspect|arrange|mouvement de cote/)) out.intent = 'traps';
  else if (has(q, /btts|deux equipes marquent|2 equipes marquent|les deux marquent/)) out.intent = 'btts';
  else if (has(q, /value/)) out.intent = 'value';
  else if (has(q, /tipster|tips?\b/)) out.intent = 'tipster';
  else if (has(q, /coupon|combine|ticket|combi\b/) || (out.n && has(q, /match|selection|pari/))) out.intent = 'coupon';
  else if (has(q, /plus de 1.?5|\+ ?1.?5|over 1.?5|au moins 2 buts|1.5 buts/)) out.intent = 'o15';
  else if (has(q, /moins de 4.?5|- ?4.?5|under 4.?5|4.5 buts/)) out.intent = 'u45';
  else if (has(q, /\bnuls?\b|match nul|egalite/)) out.intent = 'draws';
  else if (has(q, /\bsurs?\b|\bsures?\b|fiable|safe|meilleur|conseil|prono|jouer|parier|miser|gagner|quoi prendre|\btop\b|favori|banker|securi/)) out.intent = 'safe';
  else if (has(q, /aide|help|que (peux|sais)|quoi faire|menu/)) out.intent = 'help';
  else out.intent = 'unknown';
  return out;
}

/** Definition demandee (ou null) */
export function glossaryFor(q) {
  for (const [re, title, text] of GLOSSARY) if (re.test(q)) return { title, text };
  return null;
}

// surnoms courants -> nom utilise par les donnees
const NICK = {
  barca: 'barcelona', psg: 'paris saint germain', om: 'marseille', ol: 'lyon', losc: 'lille', asse: 'st etienne', ogcn: 'nice', rcl: 'lens',
  juve: 'juventus', bayern: 'bayern munich', atletico: 'ath madrid', atleti: 'ath madrid', spurs: 'tottenham', gunners: 'arsenal',
  reds: 'liverpool', citizens: 'man city', mu: 'man united', manu: 'man united', bvb: 'dortmund', leverkusen: 'leverkusen',
  benfica: 'benfica', sporting: 'sp lisbon', ajax: 'ajax', celtic: 'celtic', rangers: 'rangers', napoli: 'napoli', naples: 'napoli',
  rome: 'roma', milan: 'milan', interiste: 'inter', seville: 'sevilla', valence: 'valencia', marseille: 'marseille',
};
const GENERIC = new Set(['paris', 'pari', 'match', 'matchs', 'buts', 'cote', 'plus', 'jour', 'soir', 'real', 'united', 'city', 'club', 'sporting', 'athletic', 'atletico', 'inter', 'olympique', 'racing', 'union', 'saint', 'red', 'young', 'boys', 'rangers', 'town', 'county', 'west', 'north', 'south', 'east']);

/**
 * Cherche dans la question les equipes d'un match a venir.
 * fixtures : [{ home, away, ...}] ; renvoie le meilleur match ou null.
 */
export function findFixture(text, fixtures) {
  const plain = norm(text).replace(/[.,+\-]/g, ' ').split(' ').map(w => NICK[w] || w).join(' ');
  // chaque mot passe aussi par les alias (psg -> paris saint germain, inter -> internazionale...)
  const q = ' ' + canon(plain) + ' ' + plain.split(' ').map(w => canon(w)).join(' ') + ' ';
  const qn = ' ' + plain + ' ';
  const score = (team) => {
    const c = canon(team);
    if (c.length >= 3 && (q.includes(' ' + c + ' ') || qn.includes(' ' + norm(team) + ' '))) return 3;
    const words = c.split(' ').filter(w => w.length >= 4 && !GENERIC.has(w));
    return words.some(w => q.includes(' ' + w + ' ')) ? 2 : 0;
  };
  let best = null;
  for (const f of fixtures) {
    const s = score(f.home) + score(f.away);
    if (!s) continue;
    if (!best || s > best.s || (s === best.s && f.date < best.f.date)) best = { f, s };
  }
  return best?.f ?? null;
}
