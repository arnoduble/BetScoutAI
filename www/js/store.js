// Etat persistant : reglages, coupon en cours, historique des paris.
const K = { settings: 'bs_settings', coupon: 'bs_coupon', bets: 'bs_bets', montante: 'bs_montante', tipster: 'bs_tipster' };

export const DEFAULT_SETTINGS = {
  bankroll: 10000,
  kellyFraction: 0.25,
  halfLife: 180,
  eloWeight: 0.2,
  marketWeight: 1, // test 2025-26 (jamais vue, scripts/test-pro-poids.mjs) : Brier 1X2 0,5927 a 30 %, 0,5888 a 90 %, 0,5885 a 100 %
  valueEdge: 0.05,
  favorites: ['UCL', 'UEL', 'UECL', 'F1', 'E0', 'SP1', 'I1', 'D1', 'F2', 'N1', 'P1', 'B1', 'T1', 'E1'],
  currency: 'FCFA',
};

function read(key, def) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch { return def; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* stockage plein */ }
}

export const store = {
  get settings() {
    const s = { ...DEFAULT_SETTINGS, ...read(K.settings, {}) };
    // migration : ajoute les coupes d'Europe aux favoris existants (une seule fois)
    if (!s.cupsAdded) {
      s.favorites = ['UCL', 'UEL', 'UECL', ...s.favorites.filter(c => !['UCL', 'UEL', 'UECL'].includes(c))];
      s.cupsAdded = true;
      write(K.settings, s);
    }
    // migration : l'ancien reglage par defaut (30 % de cotes) passe a 90 % (une seule fois, si l'utilisateur ne l'avait pas change)
    if (!s.mw90) {
      if (s.marketWeight === 0.3 || s.marketWeight === 0.9) s.marketWeight = 1; // anciens reglages par defaut
      s.mw90 = true;
      write(K.settings, s);
    }
    // migration : le franc CFA devient la devise par defaut (une seule fois)
    if (!s.fcfa) {
      if (s.currency === '€') { s.currency = 'FCFA'; if (s.bankroll === 100) s.bankroll = 10000; }
      s.fcfa = true;
      write(K.settings, s);
    }
    return s;
  },
  saveSettings(s) { write(K.settings, s); },

  get coupon() { return read(K.coupon, []); },
  // ordre chronologique : le match qui commence le plus tot en premier
  saveCoupon(c) { write(K.coupon, [...c].sort((x, y) => x.date - y.date)); },
  addToCoupon(sel) {
    const c = this.coupon.filter(x => x.matchKey !== sel.matchKey); // 1 selection par match
    c.push(sel); this.saveCoupon(c); return c;
  },
  removeFromCoupon(matchKey) { const c = this.coupon.filter(x => x.matchKey !== matchKey); this.saveCoupon(c); return c; },

  get tipster() { return read(K.tipster, { log: [] }); },
  saveTipster(t) { write(K.tipster, t); },

  get montante() { return read(K.montante, { active: false, history: [] }); },
  saveMontante(m) { write(K.montante, m); },

  get bets() { return read(K.bets, []); },
  saveBets(b) { write(K.bets, b); },
};

export const matchKey = (league, m) => `${league}|${m.home}|${m.away}|${new Date(m.date).toISOString().slice(0, 10)}`;
