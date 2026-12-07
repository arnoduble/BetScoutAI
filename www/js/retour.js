// Matchs retour des coupes d'Europe : effet du score du match aller.
// Test sur 1 216 matchs retour (2021-2026, tours de qualification compris), a niveau d'equipes egal (Elo europeen) :
// - equipe qui recoit MENEE d'1 but : gagne 54,9 % au lieu de 44,6 % attendus (+10 points)
// - EGALITE apres l'aller : l'equipe qui recoit gagne 39,9 % au lieu de 50,1 %, nul 27,6 % au lieu de 22,4 %
// Les autres situations restent dans la marge d'erreur : affichees, sans correction.
// La correction ne touche que l'IA seule (pred.model), jamais le pronostic final (90 % cotes).
const DAY = 86400000;

/** Match aller d'un match de coupe : meme paire d'equipes, terrain inverse, joue dans les 70 jours avant. */
export function firstLeg(results, f) {
  const r = results.filter(m => m.home === f.away && m.away === f.home && m.date < f.date && f.date - m.date < 70 * DAY && Number.isFinite(m.hg) && Number.isFinite(m.ag))
    .sort((a, b) => b.date - a.date)[0];
  if (!r) return null;
  return { hg: r.hg, ag: r.ag, date: r.date, lead: r.ag - r.hg }; // ecart pour l'equipe qui recoit au retour
}

export const RETOUR_EFFECT = {
  '-1': { dh: +0.10, dd: -0.03, da: -0.07, txt: "menée d'1 but : gagne 55 % au lieu de 45 % à niveau égal (1 216 matchs testés)" },
  '0': { dh: -0.10, dd: +0.05, da: +0.05, txt: 'égalité : gagne 40 % au lieu de 50 %, nul 28 % au lieu de 22 % (1 216 matchs testés)' },
};
export function retourInfo(leg) {
  if (!leg) return null;
  const k = String(Math.max(-2, Math.min(2, leg.lead)));
  const e = RETOUR_EFFECT[k];
  const n = Math.abs(leg.lead), buts = n === 1 ? "d'1 but" : `de ${n} buts`;
  const sit = leg.lead > 0 ? `mène ${buts}` : leg.lead < 0 ? `est menée ${buts}` : 'est à égalité';
  return { ...leg, sit, effect: e || null };
}
/** IA seule corrigee de l'effet mesure (probabilites renormalisees). */
export function adjustModel(model, info) {
  if (!model || !info?.effect) return model;
  const e = info.effect, h = Math.max(0.02, model.h + e.dh), d = Math.max(0.02, model.d + e.dd), a = Math.max(0.02, model.a + e.da), s = h + d + a;
  return { ...model, h: h / s, d: d / s, a: a / s };
}
