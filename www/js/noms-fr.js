// Noms de clubs tels qu'on les dit en francais (ou chez les bookmakers africains) -> nom de nos donnees.
// Sert a la recherche ecrite ou vocale, au chat Dublé et aux coupons colles ou photographies.
// Ajouter une ligne : 'nom en minuscules sans accent': 'nom de nos donnees'.
export const FR_NAMES = {
  // Italie
  naples: 'napoli', 'ssc naples': 'napoli', rome: 'roma', 'as rome': 'roma', 'lazio rome': 'lazio', turin: 'torino', 'fc turin': 'torino',
  'juventus turin': 'juventus', juve: 'juventus', florence: 'fiorentina', genes: 'genoa', venise: 'venezia', bergame: 'atalanta', 'atalanta bergame': 'atalanta',
  verone: 'verona', 'hellas verone': 'verona', 'ac milan': 'milan', 'inter milan': 'inter', bologne: 'bologna', parme: 'parma', pise: 'pisa',
  cremone: 'cremonese', palerme: 'palermo', sampdoria: 'sampdoria', udinese: 'udinese',
  // Espagne
  seville: 'sevilla', 'fc seville': 'sevilla', 'betis seville': 'betis', 'real betis': 'betis', valence: 'valencia', barcelone: 'barcelona', 'fc barcelone': 'barcelona',
  barca: 'barcelona', 'atletico madrid': 'ath madrid', 'atletico de madrid': 'ath madrid', atletico: 'ath madrid', atleti: 'ath madrid',
  bilbao: 'ath bilbao', 'athletic bilbao': 'ath bilbao', 'saint sebastien': 'sociedad', 'real sociedad': 'sociedad', saragosse: 'zaragoza',
  'la corogne': 'la coruna', majorque: 'mallorca', gerone: 'girona', cadix: 'cadiz', grenade: 'granada', 'celta vigo': 'celta', vigo: 'celta',
  pampelune: 'osasuna', 'espanyol barcelone': 'espanol', espanyol: 'espanol', 'rayo vallecano': 'vallecano',
  // Angleterre
  'manchester city': 'man city', citizens: 'man city', 'manchester united': 'man united', manu: 'man united', mu: 'man united',
  spurs: 'tottenham', gunners: 'arsenal', reds: 'liverpool', nottingham: "nott'm forest", 'nottingham forest': "nott'm forest",
  wolverhampton: 'wolves', 'sheffield united': 'sheffield united', 'west bromwich': 'west brom',
  // Allemagne
  munich: 'bayern munich', 'bayern munich': 'bayern munich', bayern: 'bayern munich', cologne: 'koln', 'fc cologne': 'koln', mayence: 'mainz',
  francfort: 'ein frankfurt', 'eintracht francfort': 'ein frankfurt', gladbach: "m'gladbach", monchengladbach: "m'gladbach", hambourg: 'hamburg',
  breme: 'werder bremen', 'werder breme': 'werder bremen', fribourg: 'freiburg', augsbourg: 'augsburg', leipzig: 'rb leipzig', bvb: 'dortmund',
  'borussia dortmund': 'dortmund', 'bayer leverkusen': 'leverkusen', nuremberg: 'nurnberg', hanovre: 'hannover', brunswick: 'braunschweig',
  dusseldorf: 'fortuna dusseldorf', schalke: 'schalke 04', 'hertha berlin': 'hertha',
  // France
  psg: 'paris saint germain', om: 'marseille', 'olympique de marseille': 'marseille', ol: 'lyon', 'olympique lyonnais': 'lyon', losc: 'lille',
  asse: 'st etienne', 'saint etienne': 'st etienne', ogcn: 'nice', rcl: 'lens', 'stade rennais': 'rennes', 'stade brestois': 'brest', 'racing strasbourg': 'strasbourg',
  // Portugal
  lisbonne: 'sp lisbon', 'sporting lisbonne': 'sp lisbon', 'sporting portugal': 'sp lisbon', sporting: 'sp lisbon', 'benfica lisbonne': 'benfica',
  'fc porto': 'porto', 'sporting braga': 'sp braga', braga: 'sp braga', 'vitoria guimaraes': 'guimaraes',
  // Pays-Bas, Belgique
  eindhoven: 'psv eindhoven', psv: 'psv eindhoven', 'ajax amsterdam': 'ajax', 'feyenoord rotterdam': 'feyenoord', 'la haye': 'den haag', alkmaar: 'az alkmaar',
  nimegue: 'nijmegen', arnhem: 'vitesse', bruges: 'club brugge', 'club bruges': 'club brugge', gand: 'gent', 'la gantoise': 'gent',
  'standard de liege': 'standard', 'standard liege': 'standard', liege: 'standard', anvers: 'antwerp', 'royal antwerp': 'antwerp', louvain: 'oh leuven',
  malines: 'mechelen', 'union saint gilloise': 'st gilloise', 'saint gilloise': 'st gilloise',
  // Turquie, Grece, Ecosse
  'galatasaray sk': 'galatasaray', 'fenerbahce sk': 'fenerbahce', 'besiktas jk': 'besiktas', 'istanbul basaksehir': 'basaksehir',
  'olympiakos le piree': 'olympiakos', olympiacos: 'olympiakos', 'aek athenes': 'aek', 'paok salonique': 'paok', 'panathinaikos athenes': 'panathinaikos',
  'glasgow rangers': 'rangers', 'celtic glasgow': 'celtic', hearts: 'hearts',
  // Autres championnats et coupes d'Europe
  salzbourg: 'salzburg', 'rb salzbourg': 'salzburg', 'rapid vienne': 'rapid vienna', 'austria vienne': 'austria vienna', 'sturm graz': 'sturm graz',
  bale: 'basel', 'fc bale': 'basel', geneve: 'servette', 'servette geneve': 'servette', berne: 'young boys', 'young boys berne': 'young boys',
  lucerne: 'luzern', 'saint gall': 'st gallen', copenhague: 'fc copenhagen', 'fc copenhague': 'fc copenhagen', 'legia varsovie': 'legia', varsovie: 'legia',
  cracovie: 'cracovia', 'etoile rouge': 'red star belgrade', 'etoile rouge belgrade': 'red star belgrade', 'dinamo zagreb': 'dinamo zagreb',
  'dynamo kiev': 'dynamo kyiv', kiev: 'dynamo kyiv', chakhtar: 'shakhtar', 'chakhtar donetsk': 'shakhtar', bodo: 'bodo glimt', 'slavia prague': 'slavia praha',
  'sparta prague': 'sparta praha', 'ferencvaros budapest': 'ferencvaros',
};

const KEYS1 = Object.keys(FR_NAMES).filter(k => !k.includes(' ') && k.length >= 5);
const PHRASES = Object.keys(FR_NAMES).filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);

/** Distance d'edition (fautes de frappe ou de dictee), plafonnee a 3. */
export function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Texte deja normalise (minuscules, sans accent) -> noms de nos donnees. « naple » -> napoli, « glasgow rangers » -> rangers. */
export function frToData(plain) {
  let s = ' ' + plain + ' ';
  for (const p of PHRASES) if (s.includes(' ' + p + ' ')) s = s.split(' ' + p + ' ').join(' ' + FR_NAMES[p] + ' ');
  return s.trim().split(' ').map(w => {
    if (FR_NAMES[w]) return FR_NAMES[w];
    if (w.length < 5) return w;
    const k = KEYS1.find(k => lev(w, k) <= (k.length >= 8 ? 2 : 1));
    return k ? FR_NAMES[k] : w;
  }).join(' ');
}
