// 🧠 Moteur strategie BotBet : les effets mesures sur l'historique corrigent la probabilite de chaque pari
// AVANT le choix des matchs, et chaque selection garde la strategie qui l'a choisie.
// Effets retenus (tous testes, ecart au-dela de 2 marges d'erreur) :
//  - gros favori (>= 75 %) : victoire sous-cotee de 3 a 5 points (48 495 matchs, 2019-2026)
//  - match ferme : nul sous-estime de 2 points (5 044 matchs) -> « 12 » -2, double chance +1, victoire seche exclue
//  - match equilibre (favori 1,85-2,30) : victoire du favori 45 %, « 2 marquent » 55 %, « +2,5 » 51 % -> exclus
//  - match retour : equipe menee d'1 but qui recoit +10 points a niveau egal ; egalite apres l'aller : -10 (1 216 matchs)
//    le marche en integre une partie : on applique la moitie
//  - « gagne au moins une mi-temps » : +3 points (deja dans le marche WH, markets.js)
import { matchType, balanced } from './ouverture.js';

// buts par championnat (test 2019-2026, 20 championnats, 49 000 matchs) : seuls 2 ecarts solides (2 lignes dans le meme sens)
//  Bundesliga : plus de buts que prevu (+1,5 : 83,6 % reels / 80,9 % ; -3,5 : 59,7 % / 62,4 %)
//  Championship : moins de buts que prevu (-3,5 : 76,2 % / 74,0 % ; -4,5 : 89,6 % / 87,9 %)
export const LEAGUE_GOALS = {
  D1: { 'O1.5': 0.025, 'O2.5': 0.015, 'U2.5': -0.015, 'U3.5': -0.025, 'U4.5': -0.01, why: 'Bundesliga : plus de buts que prévu' },
  E1: { 'U3.5': 0.02, 'U4.5': 0.017, 'U2.5': 0.01, 'O2.5': -0.01, why: 'Championship : moins de buts que prévu' },
};
// 🛡️ anti-nul (test 2019-2026, 48 495 matchs) : coupons de 3 favoris avec nul >= 25 %
//  victoire seche : 12,5 % de coupons gagnes ; « rembourse si nul » : 46,4 % gagnes ou rembourses, rendement equivalent (-15 %)
//  au-dela de 28 % de nul, le « rembourse si nul » rapporte meme plus que la victoire seche (-4,8 % contre -6,1 %)
// Championnats fiables pour les coupons sûrs (test 2019-2026, 48 495 matchs, cotes réelles) : le favori en
// double chance à 80 %+ et la victoire du favori à 70 %+ y passent au moins aussi souvent que les cotes l'annoncent
// (ex. Portugal 90,5 %, Écosse 89,7 %, Grèce 90,3 %). Exclus : Championship, LaLiga 2, Ligue 2, Serie B, Scottish
// Championship et League One écossaise (16 à 19 % de ratés), et les championnats non testés (Roumanie, Pologne...).
export const SAFE_LEAGUES = new Set(['P1', 'SC0', 'G1', 'T1', 'N1', 'I1', 'SP1', 'B1', 'D1', 'F1', 'E0', 'E2', 'E3', 'D2']);
export const TESTED_LEAGUES = new Set([...SAFE_LEAGUES, 'E1', 'SP2', 'F2', 'I2', 'SC1', 'SC2']);
/** 'sur' (coupons sûrs autorisés), 'teste' (vérifié mais plus de surprises), 'non' (jamais testé). */
export const leagueTrust = (c) => SAFE_LEAGUES.has(c) ? 'sur' : TESTED_LEAGUES.has(c) ? 'teste' : 'non';

// Match lisible (29/12) : dans les coupons publiés, sélections perdues surtout dans les matchs serrés
// (favori < 45 % : 62 % réussis ; favori 65 %+ : 87 %). Test 2019-2026 (12 891 sélections à 80 %+, championnats
// fiables) : coupons de 2 gagnés 78 % sans règle, 81 % avec un favori à 60 %+ (64 % des jours restent jouables) ;
// à 65 %+ les cotes deviennent trop basses (~1,08 par pari) pour un coupon jouable.
export const LISIBLE_MIN = 0.60;
/** Le match a-t-il un vrai favori (60 %+ de chances de gagner) ? */
export const lisible = (pred) => !pred?.sport && Math.max(pred?.final?.h ?? 0, pred?.final?.a ?? 0) >= LISIBLE_MIN;

export const ANTI_DRAW_LIMIT = 0.25;
let antiDraw = true;
export function setAntiDraw(on) { antiDraw = on !== false; }
export const antiDrawOn = () => antiDraw;
// Serie B : nuls sous-estimes de 2,7 points (2 651 matchs) ; les autres championnats sont justes
export const LEAGUE_DRAWS = { I2: { '12': -0.027, '1X': 0.01, 'X2': 0.01, why: 'Serie B : plus de nuls que prévu' } };
const FAV_SCORES = 0.015, FAV_SCORES2 = 0.025, FAV_DC = 0.02, O15_HIGH = 0.015;
const FAV_WIN_BONUS = 0.035, CLOSED_12 = -0.02, CLOSED_DC = 0.01, RETOUR_HALF = 0.05;

/** Probabilite corrigee + strategies, ou null si la strategie interdit ce pari sur ce match. */
export function stratAdjust(mk, pred, odds = {}, league = null) {
  if (!pred || pred.sport) return { p: mk.p, tags: [] };
  const id = mk.id, tags = [];
  let p = mk.p;
  const f = pred.final || {}, favH = (f.h ?? 0) >= (f.a ?? 0);
  // match equilibre : les paris « pile ou face » sont exclus
  if (balanced(odds) && ['1', '2', 'BTTS_Y', 'O2.5'].includes(id)) return null;
  // anti-nul : pas de victoire seche quand le nul depasse 25 % -> l'appli prend « rembourse si nul » ou la double chance
  if (antiDraw && (id === '1' || id === '2') && (f.d ?? 0) >= ANTI_DRAW_LIMIT) return null;
  if ((id === 'DNB1' || id === 'DNB2') && (f.d ?? 0) >= ANTI_DRAW_LIMIT) tags.push(`🛡️ anti-nul : remboursé si nul (risque de nul ${Math.round(f.d * 100)} %)`);
  // gros favori sous-cote
  if ((id === '1' && favH) || (id === '2' && !favH)) {
    if (mk.p >= 0.75) { p += FAV_WIN_BONUS; tags.push('📈 gros favori sous-coté par les bookmakers'); }
  }
  // match ferme
  const mt = matchType(pred, odds);
  if (mt?.type === 'ferme') {
    if (id === '1' || id === '2') return null;
    if (id === '12') { p += CLOSED_12; tags.push('🔒 match fermé : nul plus fréquent'); }
    if (id === '1X' || id === 'X2') { p += CLOSED_DC; tags.push('🔒 match fermé : double chance renforcée'); }
    if (/^U[34]\.5$/.test(id)) tags.push('🔒 match fermé : peu de buts');
  } else if (mt?.type === 'ouvert' && /^O1\.5$|^O0\.5$/.test(id)) tags.push('🔓 match ouvert : buts attendus');
  // match retour (coupes d'Europe) : equipe qui recoit = pred.home
  const r = pred.retour;
  if (r && r.effect) {
    const homeUp = r.lead === -1 ? 1 : r.lead === 0 ? -1 : 0;
    if (homeUp && ['1', '1X', 'DNB1', 'WH_H'].includes(id)) { p += homeUp * RETOUR_HALF; tags.push(`🔁 match retour : ${homeUp > 0 ? 'l\'équipe menée qui reçoit pousse' : 'égalité, l\'équipe qui reçoit gagne moins'}`); }
    if (homeUp && ['2', 'X2', 'DNB2', 'WH_A'].includes(id)) { p -= homeUp * RETOUR_HALF * 0.6; tags.push('🔁 match retour'); }
  }
  if (id === 'WH_H' || id === 'WH_A') tags.push('⏱️ gagne une mi-temps : sous-estimé de 3 points');
  // 🦈 paris a petites cotes (test 2019-2026, 48 482 matchs, scripts/test-pro-requin.mjs) : cote du FAVORI sous-estimee
  //  favori marque 1 but ou + : +1,7 pt ; 2 buts ou + : +3 pts ; double chance du favori : +2,2 pts ; plus de 1,5 but (80 %+) : +1,7 pt
  //  (memes ecarts sur 2019-23 et 2023-26). Moins de buts (match ou equipe), outsider et « gagne une mi-temps » : justes.
  if (mk.p >= 0.7) {
    const favId = (h, a) => id === (favH ? h : a);
    if (favId('H_O0.5', 'A_O0.5')) { p += FAV_SCORES; tags.push('🦈 le favori marque plus souvent que prévu'); }
    else if (favId('H_O1.5', 'A_O1.5')) { p += FAV_SCORES2; tags.push('🦈 le favori marque 2 buts plus souvent que prévu'); }
    else if (favId('1X', 'X2')) { p += FAV_DC; tags.push('🦈 double chance du favori sous-estimée'); }
    else if (id === 'O1.5' && mk.p >= 0.8) { p += O15_HIGH; tags.push('🦈 plus de 1,5 but sous-estimé'); }
  }
  const lgd = league && LEAGUE_DRAWS[league];
  if (lgd && lgd[id]) { p += lgd[id]; tags.push(`⚠️ ${lgd.why}`); }
  const lgc = league && LEAGUE_GOALS[league];
  if (lgc && lgc[id]) { p += lgc[id]; tags.push(`${lgc[id] > 0 ? '⚽' : '⚠️'} ${lgc.why}`); }
  return { p: Math.max(0.01, Math.min(0.98, p)), tags };
}
