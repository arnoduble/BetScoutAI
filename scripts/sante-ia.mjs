// 🩺 Sante de l'IA : rapport hebdomadaire. Echoue (e-mail GitHub) si un defaut prouve est detecte.
import fs from 'node:fs';
const url = 'https://raw.githubusercontent.com/arnoduble/BetScoutAI/pdf-history/journal-stats.json';
const st = await (await fetch(url + '?t=' + Date.now())).json();
const H = st.health || { groups: [], alerts: [] };
const pc = (x) => Math.round(x * 100) + ' %';
const lines = H.groups.filter(g => g.status !== 'wait').map(g => `- ${g.status === 'bad' ? (g.excluded ? '🚫' : '🔧') : g.status === 'good' ? '🟢' : '✅'} ${g.label} (${g.key}) : ${pc(g.obs)} réussis pour ${pc(g.ann)} annoncés sur ${g.n} cas (z = ${g.z})`);
const wait = H.groups.filter(g => g.status === 'wait').length;
const report = `## 🩺 Santé de l'IA — ${H.cases || 0} matchs réglés depuis le ${st.since || '?'}\n\n${lines.join('\n') || '_Pas encore 100 cas dans aucune famille._'}\n\n${wait} famille(s) en attente de 100 cas.\n\n`
  + (H.alerts.length ? `### ⚠️ ${H.alerts.length} défaut(s) prouvé(s)\nCorrigés automatiquement dans l'appli (10 points max, ou retrait des coupons automatiques). À examiner pour une vraie correction du modèle : ${H.alerts.join(', ')}` : '### ✅ Aucun défaut prouvé');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (H.alerts.length) process.exit(1);
