/* Pure logic shared by the UI (and unit-tested in scripts/test.js). Mirrors the SQL in dropsl_place_order. */
(function (g) {
  const rateFor = (n) => (n <= 5 ? 0 : n <= 20 ? 1 : n <= 100 ? 2 : 3); // n = the order number being completed

  // mode: 'chat' (strict) | 'track' / 'waybill' (URLs allowed, only real mobile numbers blocked)
  function checkContact(s0, mode) {
    const s = String(s0 || '').toLowerCase(), d = s.replace(/\D/g, ''), l = s.replace(/[^a-z]/g, '');
    const lenient = mode === 'track' || mode === 'waybill';
    if (/@|\(at\)|\[at\]/.test(s)) return 'email';
    if (!lenient && /https?:|www\.|\b[a-z0-9-]+\s?\.\s?(com|lk|net|org|io|me|co|app|ly|link)\b/.test(s)) return 'url';
    if (/whats\s*app|insta|face\s*book|\bfb\b|tik\s*tok|telegram|\btg\b|viber|snap\s*chat|wa\.me/.test(s) ||
        /whatsapp|instagram|facebook|tiktok|telegram|viber|snapchat/.test(l)) return 'social';
    if (lenient) return /(?:^|\D)(?:\+?94|0)7\d{8}(?:\D|$)/.test(s) ? 'phone' : null;
    if (/\+\s*9\s*4/.test(s) || /(94|0)?7\d{8}/.test(d) || /\b07[\dx]/.test(s) || /947/.test(d) || d.length >= 9) return 'phone';
    return null;
  }

  // Normalises whatever is stored in profiles.city_zone to metro | suburb | out
  const zoneOf = (z) => { z = String(z || '').toLowerCase(); return /metro|colombo|same/.test(z) ? 'metro' : /suburb|nearby/.test(z) ? 'suburb' : 'out'; };

  const AGENTS = {
    pickme:   { n: 'PickMe Flash', sp: 'sp_exp', cv: 'cv_near', eta: 'eta_13', kind: 'x', fee: { metro: 450, suburb: 650 } },
    uber:     { n: 'Uber Connect', sp: 'sp_exp', cv: 'cv_near', eta: 'eta_13', kind: 'x', fee: { metro: 500, suburb: 700 } },
    koombiyo: { n: 'Koombiyo', sp: 'sp_cour', cv: 'cv_cour', eta: 'eta_2448', kind: 'c', fee: { metro: 350, suburb: 400, out: 450 } },
    domex:    { n: 'Domex', sp: 'sp_cour', cv: 'cv_cour', eta: 'eta_2448', kind: 'c', fee: { metro: 380, suburb: 420, out: 480 } },
    local:    { n: null, k: 'a_local', sp: 'sp_loc', cv: 'cv_loc', eta: 'eta_12', kind: 'l', fee: { metro: 250, suburb: 300 } },
  };
  const SIZEFEE = { light: 0, medium: 100, fragile: 200 };
  const SIZE_BY_CAT = { Bakers: 'fragile', Gifts: 'fragile', Clothing: 'light', Essentials: 'medium' };

  // returns null when available, else a translation key
  function avail(a, sellerZone, zone) {
    const A = AGENTS[a];
    if (A.kind === 'c') return null;
    if (zone === 'out' || sellerZone === 'out') return 'unavail_far';
    if (A.kind === 'l' && sellerZone !== zone) return 'unavail_loc';
    return null;
  }
  const delFee = (a, zone, size) => AGENTS[a].fee[zone] + SIZEFEE[size];

  // Live price breakdown. Server (dropsl_place_order) recomputes the same numbers and is authoritative.
  function quote({ price, agent, zone, size, sellerZone, redeem, promo, mode, points, birthdayMonth, completed, month }) {
    const why = avail(agent, sellerZone, zone);
    if (why) return { err: why };
    const code = String(promo || '').trim().toUpperCase();
    let pct = 0, promoErr = null;
    if (code) { if (code === 'DROPSL5') pct = 5; else if (code === 'BOOST10' && mode === 'high') pct = 10; else promoErr = code === 'BOOST10' ? 'promo_high' : 'promo_bad'; }
    const bday = birthdayMonth === month && completed >= 1;
    const pv = bday ? 150 : 100;
    const promoD = Math.round(price * pct / 100);
    const ptsD = redeem && points >= 200 ? pv : 0;
    const dfee = delFee(agent, zone, size);
    const sub = Math.max(0, price - promoD - ptsD);
    return { dfee, promoD, ptsD, sub, total: sub + dfee, bday, promoErr, pct };
  }

  g.L = { rateFor, checkContact, zoneOf, AGENTS, SIZEFEE, SIZE_BY_CAT, avail, delFee, quote };
  if (typeof module !== 'undefined') module.exports = g.L;
})(typeof window !== 'undefined' ? window : globalThis);
