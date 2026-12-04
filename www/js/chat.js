// Assistant IA gratuit, sans Internet ni cle API : il comprend des questions simples
// sur les paris et repond avec les pronostics calcules par l'appli.
import { canon } from './euro.js';

/** minuscules, sans accents ni ponctuation */
export function norm(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ').replace(/[^a-z0-9.,+\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const has = (q, re) => re.test(q);

// Guide de l'appli : [mots-cles, titre, explication, [bouton, destination]]
// destination : 'top:<onglet>' ou une page ('matchs', 'analyse', 'coupon', 'suivi', 'reglages')
export const GUIDE = [
  [/sous.?coupon|creer (mon|un) coupon|generateur|createur|dose de hasard|nouveau tirage|cote minimum|cote mini/, '🛠️ Créer mon coupon', 'Dans Top IA → « 🛠️ Créer mon coupon » : choisis le type de paris (1N2, 1N2 + double chance ou tous), le nombre d\'équipes (jusqu\'à 30), la cote minimum par match (1,60 par défaut) et, si tu veux, la cote recherchée. Les matchs à fort risque de nul sont écartés. L\'IA fait le coupon principal puis 10 sous-coupons qui gardent 60 % ou 50 % des matchs : chaque match est retiré d\'au moins un sous-coupon, pour qu\'une erreur ne fasse pas tout tomber. La « dose de hasard » mélange les matchs gardés (0 % conseillé, c\'est ce qui a le mieux marché au test) et 🎲 refait un tirage. Le bouton « Utiliser » envoie le coupon dans ton Coupon.', ['Ouvrir Créer mon coupon', 'top:createur']],
  [/buteur|qui marque|passeur|decisif/, '⚽ Buteurs, passeurs et joueurs décisifs', 'Dans chaque fiche de match (« Buteurs probables ») et dans Top IA → « ⚽ Buteurs » : la chance de chaque titulaire probable de marquer, calculée avec les buts attendus de son équipe, sa part des buts, son poste et ses minutes (blessés exclus, composition officielle quand elle est publiée). Même chose pour les passeurs décisifs et les joueurs décisifs (but OU passe) : bouton « Buteurs / Passeurs / Joueurs décisifs ». Testé sur 142 472 titularisations : bien calibré. Demande-moi « qui va marquer ce week-end ? », « les meilleurs passeurs » ou « les joueurs décisifs ». Les paris buteurs se vérifient à la main dans le Suivi.', ['Voir les buteurs', 'top:buteurs']],
  [/\b1n2\b|1 n 2|tous les championnats/, '1N2 de tous les championnats', 'Dans Top IA → « 1N2 » : chaque match de tes championnats avec les chances 1 (domicile), N (nul) et 2 (extérieur), la cote du bookmaker et le pronostic de l\'IA surligné en jaune (double chance si aucun résultat ne dépasse 50 %). Filtres : « Favori à 60 %+ » et « 🟰 Nul probable ». Le + ajoute le pronostic au coupon.', ['Ouvrir 1N2', 'top:1n2']],
  [/bless|suspen|absent|infirmerie|api.?football/, '🚑 Blessés et suspendus', 'Chaque fiche de match montre les joueurs blessés (🚑) ou incertains (❓) de chaque équipe, mis à jour toutes les 3 h grâce à API-Football. Les cartes de match signalent les équipes avec 2 absents ou plus, et je les cite quand tu me demandes l\'analyse d\'un match. Testé sur 5 029 matchs : les NOUVEAUX absents (absents ce match-ci mais pas au précédent) rendent les pronostics 1X2 plus justes, donc l\'IA en tient compte (chaque nouvel absent retire 5 % à l\'attaque de son équipe).', ['Voir les matchs', 'matchs']],
  [/nul probable|risque de nul|fort indice de nul|🟰/, 'Risque de match nul 🟰', 'Le badge « 🟰 Nul probable » apparaît quand l\'IA donne 28 % ou plus au nul. Testé sur 5 675 matchs : ces matchs finissent en nul 29 % du temps, contre 25,5 % en moyenne. Le générateur de coupon les écarte par défaut, et l\'onglet 1N2 a un filtre pour les voir.', ['Voir les nuls probables', 'top:1n2']],
  [/partag|betclic|copie mon pari|lien/, 'Partager et jouer sur Betclic', 'Dans l\'onglet Coupon : « 📋 Copier pour Betclic » copie la liste dans l\'ordre des matchs, « Ouvrir Betclic » lance Betclic pour recopier les sélections. Une fois le pari fait sur Betclic, partage-le là-bas, puis dans le Suivi touche « 🔗 Coller lien Betclic » : ton lien « Copie mon pari ! » sera ajouté quand tu partages.', ['Ouvrir mon coupon', 'coupon']],
  [/suivi|historique|mes paris|bankroll|resultat de mes|verifier/, 'Le Suivi', 'L\'onglet Suivi garde tes paris : en cours, terminés, gagnés. Les résultats sont vérifiés automatiquement (score officiel), avec ton profit, ton ROI et ton solde. Tu peux partager un pari ou le rejouer.', ['Ouvrir le Suivi', 'suivi']],
  [/onglet coupon|(voir|ouvrir|trouve|est) (mon|le) coupon|mettre au coupon|ajouter au coupon|parier un coupon|valider/, 'Le Coupon', 'L\'onglet Coupon rassemble tes sélections : en simple, combiné ou système (1 ou 2 erreurs couvertes). Tu peux corriger chaque cote avec celle de Betclic, voir la vraie chance de gagner et la mise conseillée, puis « Parier » pour l\'enregistrer dans le Suivi.', ['Ouvrir mon coupon', 'coupon']],
  [/analyse|affiche|mes propres cotes/, 'Analyse', 'L\'onglet Analyse calcule n\'importe quelle affiche d\'un championnat, avec tes propres cotes et l\'option terrain neutre. Tu peux aussi me demander directement : « analyse Chelsea Arsenal ».', ['Ouvrir Analyse', 'analyse']],
  [/reglage|parametre|devise|poids|favoris|championnats favoris/, 'Réglages ⚙️', 'Le bouton ⚙️ en haut : bankroll, devise (FCFA…), fraction de Kelly, mémoire du modèle, poids de l\'Elo et des cotes du marché (90 % de cotes conseillé : meilleurs pronostics au test sur 2025-26) et tes championnats favoris.', ['Ouvrir les réglages', 'reglages']],
  [/hockey|basket|tennis|mixte|sport/, 'Les sports', 'En haut de l\'écran : ⚽ Football, 🏒 Hockey (NHL), 🏀 Basket (NBA) et 🎾 Tennis (ATP/WTA). Dans Top IA, « 🔀 Mixte » mélange tous les sports dans les mêmes coupons. Tu peux aussi me dire « pronos NBA demain ».', ['Ouvrir Top IA', 'top:tipster']],
  [/iphone|ios|ecran d accueil|installer/, 'Installer sur iPhone', 'Ouvre https://arnoduble.github.io/BetScoutAI/ dans Safari, touche Partager puis « Sur l\'écran d\'accueil ». L\'appli se met à jour toute seule.', null],
  [/voix|micro|parler|vocal|ecouter|\bson\b/, 'Me parler et m\'écouter', 'Touche 🎤 pour me poser ta question à voix haute, et 🔊 pour écouter une réponse. Le bouton « 🔊 Voix / 🔇 Muet » en haut active ou coupe la lecture automatique.', null],
  [/top ia|coupons ia|plus surs|safe|standard|ambitieux|millionnaire/, 'Top IA', 'Top IA rassemble les sélections de l\'IA : Créer mon coupon, 1N2, Tipster, C10, BTTS, ⚠️ Pièges, Coupons IA (Safe, Standard, Ambitieux, Millionnaire), Synthèse, Montante, MyCombi, Plus sûrs et Value. Choisis la période en haut : aujourd\'hui, 48 h, 3 jours ou 7 jours.', ['Ouvrir Top IA', 'top:tipster']],
  [/fiche|carte de match|matchs du jour|onglet matchs|classement|fiabilite/, 'Les Matchs', 'L\'onglet Matchs montre les rencontres de chaque championnat : chances 1/N/2, pronostic, alertes (0-0, piège, nul probable). Touche un match pour sa fiche complète : plus de 50 marchés, scores exacts, forme, buteurs, cartons, MyCombi. « Fiabilité IA » montre les tests du modèle.', ['Ouvrir les Matchs', 'matchs']],
];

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
  [/synthese/, 'Coupon synthèse', 'De 3 à 30 sélections parmi les plus sûres, avec la vraie chance de gagner, en combiné ou en système.'],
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
  if (num) out.n = Math.max(1, Math.min(30, +num[1]));
  // « combine de 25 », « coupon de 12 », « ticket a 8 », « 30 selections »
  const num2 = !num && q.match(/(?:combines?|coupons?|tickets?|selections?|combinaisons?) (?:de |a |avec )?(\d{1,2})\b(?! ?[.,]\d)/);
  if (num2) out.n = Math.max(1, Math.min(30, +num2[1]));
  out.nAsked = num ? +num[1] : num2 ? +num2[1] : null; // nombre demande (avant la limite de 30)
  const simple = has(q, /\b(pari |paris |un |en )?simples?\b/) && !has(q, /simplement/);
  if (simple && !out.n) out.n = 1;
  const mini = q.match(/cote (?:mini(?:mum|male)?|minimale|d au moins|au moins|superieure? a|plus de) (?:de |a )?(\d(?:[.,]\d{1,2})?)/);
  if (mini) out.minOdds = parseFloat(mini[1].replace(',', '.'));
  // cote visee : « cote de 30 000 », « cote 30000 », « 30.000 », « 30k », « 10 mille », « 2,5 »
  const cote = !mini && q.match(/cotes? (?:totale |globale |total )?(?:de |a |d environ |environ |autour de |vers |~ ?)?(\d{1,3}(?:[ .]\d{3})+|\d+)(?:,(\d{1,2})|\.(\d{1,2})(?!\d))?(?: ?(k|mille|millions?|milliards?|000)\b)?/);
  if (cote) {
    let v = parseFloat(cote[1].replace(/[ .]/g, '') + ((cote[2] || cote[3]) ? '.' + (cote[2] || cote[3]) : ''));
    if (cote[4]) v *= /^milliard/.test(cote[4]) ? 1e9 : /^million/.test(cote[4]) ? 1e6 : 1000;
    if (v >= 1.1) out.target = v;
  }
  out.markets = has(q, /double chance|\bdc\b/) ? 'dc' : has(q, /\b1n2\b|1 n 2|resultat/) ? '1n2' : null;
  out.subs = has(q, /sous.?coupon/);
  const nm = text.match(/(?:je m['’ ]?appelle|appelle[- ]moi|mon (?:pré|pre)?nom (?:c['’ ]?est|est)|moi c['’ ]?est)\s+([A-Za-zÀ-ÿ'-]{2,20})/i);
  if (nm) out.name = nm[1].charAt(0).toUpperCase() + nm[1].slice(1);
  if (out.name) out.intent = 'name';
  else if (has(q, /qui es.?tu|ton (pre)?nom|tu t appelles|presente.?toi|t es qui/)) out.intent = 'about';
  else if (has(q, /comment (utiliser|marche|fonctionne|ca marche).*(appli|application|pronobet|betbot)|(guide|tuto|mode d emploi|fonctionnalites|que (peux|sais).?tu faire|tu (peux|sais) faire quoi)|^aide$|^help$/)) out.intent = 'guide';
  else if (has(q, /whatsapp|chaine|groupe|communaute|rejoindre/)) out.intent = 'whatsapp';
  else if (has(q, /^(bonjour|salut|bonsoir|hello|coucou|yo|cc|slt)\b/) && q.split(' ').length <= 3) out.intent = 'hello';
  else if (has(q, /^(merci|super|top|cool|ok|d accord|parfait)\b/) && q.split(' ').length <= 4) out.intent = 'thanks';
  else if (has(q, /c est quoi|qu est ce|que (veut dire|signifie)|explique|definition|comment (ca )?marche|ca veut dire|comment (on |je )?(fai[st]|utilise|partage|cree|installe|active)|^ou (est|sont|trouver|voir)|ou (je )?(trouve|vois)|a quoi sert/) && !has(q, /fais.?moi|donne.?moi|propose/)) out.intent = 'glossary';
  else if (has(q, /buteur|qui (va )?marque|marquera|scorer|goal ?scorer|qui va scorer|passeur|passe decisive|passes decisives|assist|decisif|decisive|decisifs/)) { out.intent = 'buteurs'; out.playerMode = has(q, /decisif|decisive|decisifs|but ou passe/) && !has(q, /passe decisive|passes decisives/) ? 'd' : has(q, /passeur|passe decisive|passes decisives|assist/) ? 'a' : 'g'; }
  else if (has(q, /piege|truque|suspect|arrange|mouvement de cote/)) out.intent = 'traps';
  else if (has(q, /score exact|scores? exacts?|score final|resultat exact|scores? (les plus )?probables?|quel score|quels scores/)) out.intent = 'score';
  else if (has(q, /(victoire|gagne|gagnant) ou (les )?(2|deux)( equipes)? (se )?marquent|anti.?nuls?|evit\w* (le |les )?nuls?|sans (le |les )?nuls?|pas de nuls?|proteger|protege|remedier|surprises?/)) out.intent = 'antinul';
  else if (has(q, /btts|deux equipes (se )?marquent|2 equipes (se )?marquent|les (deux|2) (se )?marquent|ne marquent pas/)) out.intent = has(q, /\bnon\b|\bno\b|ne marquent pas|pas les (deux|2)/) ? 'bttsn' : 'btts';
  else if (has(q, /value/)) out.intent = 'value';
  else if (has(q, /tipster|tips?\b/)) out.intent = 'tipster';
  else if (has(q, /coupon|combine|ticket|combi\b|\bsimples?\b/) || (out.n && has(q, /match|selection|pari|equipe/)) || out.target) out.intent = 'coupon';
  else if (has(q, /plus de 1.?5|\+ ?1.?5|over 1.?5|au moins 2 buts|1.5 buts/)) out.intent = 'o15';
  else if (has(q, /moins de 4.?5|- ?4.?5|under 4.?5|4.5 buts/)) out.intent = 'u45';
  else if (has(q, /\bnuls?\b|match nul|egalite/)) out.intent = 'draws';
  else if (has(q, /\bsurs?\b|\bsures?\b|fiable|safe|meilleur|conseil|prono|jouer|parier|miser|gagner|quoi prendre|\btop\b|favori|banker|securi/)) out.intent = 'safe';
  else if (has(q, /aide|help|que (peux|sais)|quoi faire|menu/)) out.intent = 'help';
  else out.intent = 'unknown';
  if ((out.intent === 'coupon' || out.intent === 'buteurs') && !out.n) {
    // « coupon mixte de 30 », « 12 hockey » : un nombre de 1 a 30 qui n'est pas une cote
    const rest = q.replace(/cotes? [^ ]*(?: [^ ]*)?|\d+[.,]\d+/g, ' ');
    const m = rest.match(/(?:^| )(\d{1,2})(?= |$)/);
    if (m && +m[1] >= 1) { out.nAsked = +m[1]; out.n = Math.min(30, +m[1]); }
  }
  // coupon sans aucune precision (ou demande explicite) : Dublé pose ses questions
  out.ask = out.intent === 'coupon' && !out.n && !out.target && !out.markets && !out.minOdds
    || has(q, /pose.?moi (des|tes) questions|aide.?moi a (faire|creer|construire)|guide.?moi/);
  if (out.ask) out.intent = 'coupon';
  return out;
}

/** Reponses courtes de l'assistant guide : oui / non / nombre / cote */
export function parseAnswer(text) {
  const q = norm(text);
  const yes = /^(oui|ouais|yes|ok|d accord|ouii|bien sur|carrement|vas.?y|exact)\b/.test(q);
  const no = /^(non|nan|no|pas besoin|peu importe|comme tu veux|je sais pas|aucune?)\b/.test(q);
  let num = null;
  const m = q.match(/(\d{1,3}(?:[ .]\d{3})+|\d+)(?:,(\d{1,2}))?(?: ?(k|mille|millions?))?/);
  if (m) { num = parseFloat(m[1].replace(/[ .]/g, '') + (m[2] ? '.' + m[2] : '')); if (m[3]) num *= /^million/.test(m[3]) ? 1e6 : 1000; }
  const skip = /^(fais.?le|choisis|a toi de voir|surprends.?moi|peu importe|comme tu veux|par defaut)/.test(q);
  return { q, yes, no, num, skip };
}

/** Explication demandee : guide de l'appli d'abord, puis definitions (ou null) */
export function glossaryFor(q) {
  for (const [re, title, text, link] of GUIDE) if (re.test(q)) return { title, text, link };
  for (const [re, title, text] of GLOSSARY) if (re.test(q)) return { title, text, link: null };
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
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function findFixture(text, fixtures, { fuzzy = false } = {}) {
  const plain = norm(text).replace(/[.,+\-]/g, ' ').split(' ').map(w => NICK[w] || w).join(' ');
  // chaque mot passe aussi par les alias (psg -> paris saint germain, inter -> internazionale...)
  const q = ' ' + canon(plain) + ' ' + plain.split(' ').map(w => canon(w)).join(' ') + ' ';
  const qn = ' ' + plain + ' ';
  const score = (team) => {
    const c = canon(team);
    if (c.length >= 3 && (q.includes(' ' + c + ' ') || qn.includes(' ' + norm(team) + ' '))) return 3;
    const words = c.split(' ').filter(w => w.length >= 4 && !GENERIC.has(w));
    if (words.some(w => q.includes(' ' + w + ' '))) return 2;
    // fautes de frappe (« arsnal », « chelse ») : une lettre de difference, mots de 5 lettres ou plus
    if (fuzzy) { const qw = q.split(' ').filter(w => w.length >= 5 && !GENERIC.has(w)); if (words.some(w => w.length >= 5 && qw.some(x => lev(x, w) <= 1))) return 1; }
    return 0;
  };
  let best = null;
  for (const f of fixtures) {
    const s = score(f.home) + score(f.away);
    if (!s) continue;
    if (!best || s > best.s || (s === best.s && f.date < best.f.date)) best = { f, s };
  }
  return best?.f ?? null;
}
