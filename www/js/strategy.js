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

const FAV_WIN_BONUS = 0.035, CLOSED_12 = -0.02, CLOSED_DC = 0.01, RETOUR_HALF = 0.05;

/** Probabilite corrigee + strategies, ou null si la strategie interdit ce pari sur ce match. */
export function stratAdjust(mk, pred, odds = {}) {
  if (!pred || pred.sport) return { p: mk.p, tags: [] };
  const id = mk.id, tags = [];
  let p = mk.p;
  const f = pred.final || {}, favH = (f.h ?? 0) >= (f.a ?? 0);
  // match equilibre : les paris « pile ou face » sont exclus
  if (balanced(odds) && ['1', '2', 'BTTS_Y', 'O2.5'].includes(id)) return null;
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
  return { p: Math.max(0.01, Math.min(0.98, p)), tags };
}
