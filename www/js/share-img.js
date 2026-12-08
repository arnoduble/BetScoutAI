// Image de coupon a partager (WhatsApp...) : aux couleurs de BetBot, faite a partir des vraies donnees du coupon.
// Elle porte la mention « Pronostic BetBot, pas un ticket de pari » : ce n'est pas un recu de bookmaker.
const W = 1080, PAD = 48, RED = '#e5263a', GREEN = '#0a9a50', GREY = '#6b7280', INK = '#111827', LINE = '#e5e7eb';
const ST = { won: ['✓', GREEN], lost: ['✕', RED], void: ['↺', GREY] };
const fmtO = (o) => (o > 1 ? o.toFixed(2).replace('.', ',') : '-');
const fmtF = (n) => Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ') + ' F';

function loadImg(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
function fit(ctx, text, max) {
  let t = String(text);
  if (ctx.measureText(t).width <= max) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
const dayTxt = (t) => {
  const d = new Date(t), now = new Date(), same = (a, b) => a.toDateString() === b.toDateString();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (same(d, now)) return `Aujourd'hui ${hm}`;
  const y = new Date(now); y.setDate(y.getDate() - 1); if (same(d, y)) return `Hier ${hm}`;
  const tm = new Date(now); tm.setDate(tm.getDate() + 1); if (same(d, tm)) return `Demain ${hm}`;
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + hm;
};

/**
 * coupon : { title, legs: [{ home, away, date, label, odds, estimated, status, score, legs? }], odds, stake, status, sub }
 * Renvoie un Blob PNG.
 */
export async function couponImage(coupon, { logo = 'icons/icon-192.png', site = 'arnoduble.github.io/BetScoutAI' } = {}) {
  const legs = coupon.legs || [], LEG_H = 250;
  const H = 190 + 110 + legs.reduce((a, l) => a + LEG_H + (l.legs?.length ? 56 * l.legs.length : 0), 0) + 900;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), F = (w, s) => `${w} ${s}px system-ui, -apple-system, Roboto, sans-serif`;
  // fond + bandeau BetBot
  ctx.fillStyle = RED; ctx.fillRect(0, 0, W, H);
  const img = await loadImg(logo);
  ctx.save(); ctx.beginPath(); ctx.arc(PAD + 50, 95, 50, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip();
  if (img) ctx.drawImage(img, PAD, 45, 100, 100); ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = F('italic 900', 76); ctx.textBaseline = 'middle'; ctx.fillText('BETBOT', PAD + 125, 98);
  ctx.font = F('600', 30); ctx.textAlign = 'right'; ctx.fillText('Coupon IA', W - PAD, 98); ctx.textAlign = 'left';
  // carte blanche
  const top = 190; round(ctx, 24, top, W - 48, H - top - 24, 36); ctx.fillStyle = '#fff'; ctx.fill();
  let y = top + 60;
  ctx.fillStyle = INK; ctx.font = F('800', 40); ctx.fillText(fit(ctx, coupon.title || 'Mon coupon', W - 2 * PAD - 260), PAD + 20, y);
  const cst = coupon.status && coupon.status !== 'pending' ? coupon.status : null;
  ctx.textAlign = 'right'; ctx.font = F('700', 34);
  ctx.fillStyle = cst === 'won' ? GREEN : cst === 'lost' ? RED : GREY;
  ctx.fillText(cst === 'won' ? '✅ Gagné' : cst === 'lost' ? '❌ Perdu' : cst === 'void' ? '↩️ Remboursé' : '⏳ En cours', W - PAD - 20, y); ctx.textAlign = 'left';
  y += 50;
  for (const l of legs) {
    ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
    y += 58;
    // pastille de statut
    const s = ST[l.status]; ctx.beginPath(); ctx.arc(PAD + 38, y, 20, 0, 7);
    if (s) { ctx.fillStyle = s[1]; ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = F('900', 26); ctx.textAlign = 'center'; ctx.fillText(s[0], PAD + 38, y + 1); ctx.textAlign = 'left'; }
    else { ctx.strokeStyle = GREY; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.fillStyle = l.status === 'lost' ? RED : l.status === 'won' ? GREEN : INK; ctx.font = F('800', 40); // vert seulement quand c'est gagne
    ctx.fillText(fit(ctx, l.label, W - 2 * PAD - 300), PAD + 80, y);
    ctx.fillStyle = INK; ctx.font = F('800', 44); ctx.textAlign = 'right'; ctx.fillText((l.estimated ? '~' : '') + fmtO(l.odds), W - PAD - 20, y); ctx.textAlign = 'left';
    if (l.legs?.length) for (const g of l.legs) { y += 56; ctx.fillStyle = GREY; ctx.font = F('600', 32); ctx.fillText(fit(ctx, '• ' + (g.label || g.marketId), W - 2 * PAD - 200), PAD + 100, y); }
    y += 46;
    ctx.fillStyle = GREY; ctx.font = F('600', 28); ctx.textAlign = 'center'; ctx.fillText(dayTxt(l.date), W / 2, y); ctx.textAlign = 'left';
    y += 24;
    round(ctx, PAD, y, W - 2 * PAD, 96, 22); ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke();
    const cy = y + 48, sc = l.score ? `${l.score[0]} - ${l.score[1]}` : 'vs';
    ctx.font = F('800', 34); const sw = Math.max(110, ctx.measureText(sc).width + 40);
    round(ctx, W / 2 - sw / 2, cy - 30, sw, 60, 14); ctx.fillStyle = '#f1f2f5'; ctx.fill();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(sc, W / 2, cy + 1);
    ctx.font = F('600', 34); const half = W / 2 - sw / 2 - PAD - 40;
    ctx.textAlign = 'right'; ctx.fillText(fit(ctx, l.home, half), W / 2 - sw / 2 - 20, cy + 1);
    ctx.textAlign = 'left'; ctx.fillText(fit(ctx, l.away, half), W / 2 + sw / 2 + 20, cy + 1);
    y += 96 + 26;
  }
  // pied : cote, mise, gains
  ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke(); y += 62;
  ctx.fillStyle = GREY; ctx.font = F('600', 34); ctx.fillText('Cote totale', PAD + 20, y);
  ctx.font = F('900', 44); const ot = fmtO(coupon.odds), ow = ctx.measureText(ot).width + 48;
  round(ctx, W - PAD - 20 - ow, y - 36, ow, 72, 16); ctx.fillStyle = '#ffd400'; ctx.fill();
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(ot, W - PAD - 20 - ow / 2, y + 2); ctx.textAlign = 'left';
  if (coupon.stake) {
    y += 64; ctx.fillStyle = GREY; ctx.font = F('600', 32); ctx.fillText('Mise', PAD + 20, y);
    ctx.fillStyle = INK; ctx.textAlign = 'right'; ctx.font = F('700', 32); ctx.fillText(fmtF(coupon.stake), W - PAD - 20, y); ctx.textAlign = 'left';
    y += 54; ctx.fillStyle = GREY; ctx.font = F('600', 32); ctx.fillText(cst === 'won' ? 'Gains' : 'Gains possibles', PAD + 20, y);
    ctx.fillStyle = cst === 'lost' ? GREY : GREEN; ctx.textAlign = 'right'; ctx.font = F('italic 900', 42);
    ctx.fillText(cst === 'lost' ? '0 F' : fmtF(coupon.stake * coupon.odds), W - PAD - 20, y); ctx.textAlign = 'left';
  }
  y += 66; ctx.fillStyle = GREY; ctx.font = F('500', 24); ctx.textAlign = 'center';
  ctx.fillText(`Pronostic BetBot, pas un ticket de pari · ${coupon.sub || new Date().toLocaleDateString('fr-FR')} · 18+`, W / 2, y);
  y += 34; ctx.fillStyle = RED; ctx.font = F('700', 26); ctx.fillText(site, W / 2, y); ctx.textAlign = 'left';
  // recadrage a la hauteur utile
  const out = document.createElement('canvas'); out.width = W; out.height = Math.min(H, y + 84);
  const o = out.getContext('2d'); o.drawImage(cv, 0, 0);
  o.fillStyle = RED; o.fillRect(0, out.height - 24, W, 24);
  return new Promise((res) => out.toBlob(res, 'image/png'));
}

const toB64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

/** Partage l'image : feuille de partage Android (WhatsApp...), partage du navigateur, sinon telechargement. */
export async function shareCouponImage(coupon, text = '') {
  const blob = await couponImage(coupon);
  if (!blob) throw new Error('image');
  const name = `BetBot-coupon-${Date.now()}.png`, C = globalThis.Capacitor;
  if (C?.isNativePlatform?.() && C.isPluginAvailable?.('Share') && C.isPluginAvailable?.('Filesystem')) {
    const w = await C.nativePromise('Filesystem', 'writeFile', { path: name, data: await toB64(blob), directory: 'CACHE' });
    await C.nativePromise('Share', 'share', { title: 'Coupon BetBot', text, files: [w.uri], dialogTitle: 'Partager le coupon' });
    return 'shared';
  }
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return 'shared'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
