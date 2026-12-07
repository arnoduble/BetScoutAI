// Coupes d'Europe : on part du niveau de chaque club dans son championnat
// national, corrige par la force de ce championnat, puis les resultats
// europeens affinent l'estimation.

// force relative des championnats (inspiree du coefficient UEFA)
export const LEAGUE_FACTOR = {
  E0: 1.16, SP1: 1.12, I1: 1.1, D1: 1.1, F1: 1.04, P1: 1.0, N1: 0.98, B1: 0.96, T1: 0.94,
  G1: 0.92, SC0: 0.9, AUT: 0.92, SWZ: 0.9, DNK: 0.9, NOR: 0.88, POL: 0.88, SWE: 0.86, ROU: 0.85,
};
export const DOMESTIC_FOR_CUPS = Object.keys(LEAGUE_FACTOR);
// club absent de nos championnats (Chypre, Serbie, Croatie, Azerbaidjan...)
const UNKNOWN = { att: 0.82, def: 1.2 };

// noms football-data.co.uk / ESPN -> forme commune
const ALIAS = {
  'man city': 'manchester city', 'man united': 'manchester united', 'nott m forest': 'nottingham forest',
  'paris sg': 'paris saint germain', 'psg': 'paris saint germain', 'ath madrid': 'atletico madrid', 'ath bilbao': 'athletic club',
  'athletic bilbao': 'athletic club', 'sp lisbon': 'sporting cp', 'sporting lisbon': 'sporting cp', 'sp braga': 'braga',
  'sporting braga': 'braga', 'ein frankfurt': 'eintracht frankfurt', 'm gladbach': 'monchengladbach',
  'borussia monchengladbach': 'monchengladbach', 'inter': 'internazionale', 'inter milan': 'internazionale',
  'olympiakos': 'olympiacos', 'olympiakos piraeus': 'olympiacos', 'hearts': 'heart of midlothian',
  'st truiden': 'sint truidense', 'stvv': 'sint truidense', 'st gilloise': 'union st gilloise', 'union sg': 'union st gilloise',
  'rennes': 'stade rennais', 'kobenhavn': 'copenhagen', 'aarhus': 'agf', 'u craiova': 'craiova', 'univ craiova': 'craiova',
  'csu craiova': 'craiova', 'aek athens': 'aek', 'red bull salzburg': 'salzburg', 'bodo glimt': 'bodo glimt',
  'feyenoord rotterdam': 'feyenoord', 'ajax amsterdam': 'ajax', 'psv eindhoven': 'psv', 'racing genk': 'genk',
  'crvena zvezda': 'red star belgrade', 'dinamo zagreb': 'dinamo zagreb', 'tottenham hotspur': 'tottenham',
  'brighton hove albion': 'brighton', 'wolverhampton wanderers': 'wolves', 'bayern munchen': 'bayern munich',
  'rakow czestochowa': 'rakow', 'lech poznan': 'lech', 'jagiellonia bialystok': 'jagiellonia', 'lask linz': 'lask',
  'malmo ff': 'malmo', 'mjallby aif': 'mjallby', 'sk brann': 'brann', 'viking fk': 'viking', 'sk sturm graz': 'sturm graz',
  'fc basel': 'basel', 'fc lugano': 'lugano', 'fc thun': 'thun', 'lausanne sports': 'lausanne', 'kaa gent': 'gent',
  'fc midtjylland': 'midtjylland', 'fc nordsjaelland': 'nordsjaelland', 'fc twente': 'twente', 'fc utrecht': 'utrecht',
  'nec nijmegen': 'nijmegen', 'fc porto': 'porto', 'heart of midlothian': 'heart of midlothian',
  // noms differents entre football-data.co.uk et ESPN (reglement rapide des paris)
  'paris fc': 'paris fc', 'levadeiakos': 'levadiakos', 'asteras tripolis': 'asteras tripoli', 'st etienne': 'saint etienne',
  'espanol': 'espanyol', 'la coruna': 'deportivo', 'deportivo la coruna': 'deportivo', 'cologne': 'koln',
  'for sittard': 'fortuna sittard', 'qpr': 'queens park rangers', 'west brom': 'west bromwich albion',
  'amedspor': 'amed', 'amed sfk': 'amed', 'erzurumspor': 'erzurum', 'erzurum bb': 'erzurum', 'goztep': 'goztepe',
  'buyuksehyr': 'istanbul basaksehir', 'basaksehir': 'istanbul basaksehir', 'oud heverlee leuven': 'oh leuven',
  'sheffield weds': 'sheffield wednesday', 'sheffield united': 'sheffield united', 'wolves': 'wolves',
  'nottingham forest': 'nottingham forest', 'betis': 'real betis', 'sociedad': 'real sociedad', 'vallecano': 'rayo vallecano',
  // noms football-data.co.uk <-> API-Football (audit du 07/12/2026 sur 31 championnats)
  'sheffield utd': 'sheffield united', 'peterboro': 'peterborough', 'bristol rvs': 'bristol rovers', 'raith rvs': 'raith rovers',
  'sp gijon': 'sporting gijon', 'sociedad b': 'real sociedad ii', 'celta b': 'celta vigo ii', 'hamburger': 'hamburg', 'karlsruher': 'karlsruhe',
  'stade brestois 29': 'brest', 'stade brestois': 'brest', 'brestois 29': 'brest', 'vitoria': 'guimaraes', 'vitoria guimaraes': 'guimaraes',
  'inverness c': 'inverness', 'inverness ct': 'inverness', 'inverness caledonian thistle': 'inverness', 'queen s park': 'queens park',
  'wsg wattens': 'tirol', 'wsg tirol': 'tirol', 'a lustenau': 'austria lustenau', 'blau weiss linz': 'bw linz', 'bruk bet termalica': 'termalica', 'termalica b b': 'termalica',
  'u cluj': 'universitatea cluj', 'din bucuresti': 'dinamo bucuresti', 'sepsi sf gheorghe': 'sepsi', 'sepsi osk sfantu gheorghe': 'sepsi', 'sepsi osk': 'sepsi',
  'ham kam': 'hamkam', 'djurgardens': 'djurgarden', 'athletico pr': 'athletico paranaense', 'atletico paranaense': 'athletico paranaense',
  'ind rivadavia': 'independiente rivadavia', 'independ rivadavia': 'independiente rivadavia', 'gimnasia m': 'gimnasia mendoza',
  'atl tucuman': 'atletico tucuman', 'dep riestra': 'deportivo riestra', 'atl san luis': 'atletico san luis', 'unam pumas': 'pumas', 'u n a m pumas': 'pumas',
  'atlanta utd': 'atlanta united',
};
const STOP = new Set(['fc', 'cf', 'ac', 'afc', 'sc', 'fk', 'sk', 'bk', 'as', 'ss', 'ssc', 'us', 'rc', 'cd', 'ud', 'sv', 'vfb', 'vfl',
  'tsg', 'club', 'calcio', 'de', 'the', 'kv', 'krc', 'osc', 'ogc', 'aj', 'rcd', 'sd', 'ca', 'if', 'aif', 'ff', '1', '1899', '1901', '1907', '1909', '04', '05', '96']);

export function canon(name) {
  let n = String(name).toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').replace(/ß/g, 'ss').replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/đ/g, 'd')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (ALIAS[n]) return ALIAS[n];
  const stripped = n.split(' ').filter(w => !STOP.has(w)).join(' ') || n;
  return ALIAS[stripped] ?? stripped;
}

/** Score de ressemblance entre deux noms deja canonises (0 a 1). */
export function similarity(a, b) {
  if (a === b) return 1;
  const ta = a.split(' '), tb = b.split(' ');
  const [s, l] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (s.every(w => l.includes(w))) return 0.6 + 0.3 * (s.length / l.length);
  return 0;
}

/**
 * Associe chaque club europeen a son club national.
 * domestic = { code: model } ; renvoie { teamEuro: { code, team, att, def, elo } }
 */
export function matchClubs(euroTeams, domestic) {
  const index = [];
  for (const [code, model] of Object.entries(domestic)) {
    model.teams.forEach(t => { if ((model.games[t] ?? 0) >= 5) index.push({ code, team: t, c: canon(t), model }); });
  }
  const best = {};
  for (const et of euroTeams) {
    const c = canon(et);
    let top = null;
    for (const d of index) {
      const s = similarity(c, d.c);
      if (s > 0 && (!top || s > top.s)) top = { ...d, s };
    }
    if (top) best[et] = top;
  }
  // un club national ne peut correspondre qu'a un seul club europeen
  const owner = {};
  for (const [et, m] of Object.entries(best)) {
    const k = `${m.code}|${m.team}`;
    if (!owner[k] || best[owner[k]].s < m.s) owner[k] = et;
  }
  const out = {};
  for (const [k, et] of Object.entries(owner)) {
    const m = best[et];
    out[et] = { code: m.code, team: m.team, att: m.model.att[m.team], def: m.model.def[m.team], elo: m.model.elo[m.team] };
  }
  return out;
}

/** Niveaux de depart des clubs europeens + Elo initial. */
export function euroPriors(euroTeams, domestic) {
  const links = matchClubs(euroTeams, domestic);
  const priorRatings = {}, eloInit = {};
  for (const t of euroTeams) {
    const l = links[t];
    const f = l ? LEAGUE_FACTOR[l.code] ?? 0.85 : null;
    const r = l ? { att: l.att * f, def: l.def / f } : UNKNOWN;
    priorRatings[t] = r;
    eloInit[t] = 1500 + 250 * Math.log(r.att / r.def);
  }
  return { priorRatings, eloInit, links };
}

/** Deux noms designent-ils le meme club ? (sources differentes : football-data, ESPN...) */
export function sameClub(a, b) {
  return similarity(canon(a), canon(b)) >= 0.6;
}
