(function () {
const { useState, useEffect, useMemo, useRef } = React;
const html = htm.bind(React.createElement);
const { T, LANGS, L, DB } = window;
const C = window.DROPSL_CONFIG || {};
const S = { placed: 'placed', out: 'out_for_delivery', delivered: 'delivered', ...(C.STATUS || {}) };
const E = { held: 'held', released: 'released', ...(C.ESCROW || {}) };
const R = { buyer: 'buyer', seller: 'seller', admin: 'admin', ...(C.ROLE || {}) };

let LI = 0;
const t = (k, v) => { const e = T[k]; if (!e) return k; let s = e[LI]; if (v) for (const x in v) s = s.replace('{' + x + '}', v[x]); return s; };
const fmt = (n) => Math.round(+n || 0).toLocaleString('en-LK');
const errText = DB.errText;
const aName = (a) => (L.AGENTS[a] ? L.AGENTS[a].n || t(L.AGENTS[a].k) : a || '—');
const stKey = (s) => (s === S.out ? 'st_OutforDelivery' : s === S.delivered ? 'st_Delivered' : 'st_Placed');
const stColor = (s) => (s === S.out ? 'bg-sky-100 text-sky-700' : s === S.delivered ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600');
const hasDispute = (o) => o.ds && o.ds !== 'none';
const isOpen = (o) => o.ds === 'open';
const released = (o) => o.escrow === E.released;
const subOf = (o) => o.total - o.dfee;                     // item amount after discounts (commission base)
const catLabel = (c) => (T['c_' + c] ? t('c_' + c) : c);
const EMOJI = { Bakers: '🎂', Gifts: '🎁', Clothing: '👘', Essentials: '🍵' };
const GRAD = { Bakers: 'from-amber-200 to-orange-300', Gifts: 'from-sky-200 to-indigo-300', Clothing: 'from-fuchsia-200 to-purple-300', Essentials: 'from-emerald-200 to-teal-300' };
const CATS = ['All', 'Bakers', 'Gifts', 'Clothing', 'Essentials'];
const dTag = { d_same: 'bg-emerald-100 text-emerald-700', d_3h: 'bg-rose-100 text-rose-700', d_12: 'bg-sky-100 text-sky-700' };
const speedKey = (s) => { s = String(s || '').toLowerCase(); return /same/.test(s) ? 'd_same' : /3\s*h|hour|within/.test(s) ? 'd_3h' : /1.?2|day/.test(s) ? 'd_12' : null; };
const ord = (r) => ({ id: r.id, buyer: r.buyer_id, seller: r.seller_id, itemId: r.item_id, agent: r.delivery_agent, zone: r.delivery_zone, price: +r.item_price_lkr || 0, dfee: +r.delivery_fee_lkr || 0, pdisc: +r.points_discount_lkr || 0, promo: +r.promo_discount_lkr || 0, total: +r.total_payable_lkr || 0, rate: r.commission_rate, proof: r.dispatch_photo_url, track: r.tracking_link, waybill: r.waybill, escrow: r.escrow_status, status: r.order_status, ds: r.dispute_status, dr: r.dispute_reason, unbox: r.unboxing_proof_url, at: r.created_at });
const itm = (r) => { const s = r.seller; return { id: r.id, title: r.title, category: r.category, price: +r.price_lkr, speed: r.delivery_speed, img: r.image_url, sellerId: r.seller_id, code: s && s.seller_code, sz: L.zoneOf(s && s.city_zone), done: (s && s.completed_orders) || 0, top: !!(s && s.is_top_seller) }; };

/* ---------- small UI pieces ---------- */
const Btn = ({ c = '', ...p }) => html`<button ...${p} class=${'rounded-xl px-4 py-2 text-sm font-semibold active:scale-95 transition disabled:opacity-40 ' + c}/>`;
const Modal = ({ title, onClose, children }) => html`<div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40" onClick=${onClose}><div class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto p-5" onClick=${(e) => e.stopPropagation()}><div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg">${title}</h3><button onClick=${onClose} class="text-2xl leading-none text-slate-400" aria-label="close">×</button></div>${children}</div></div>`;
const Chip = ({ c, children }) => html`<span class=${'inline-block text-[10px] font-bold rounded-full px-2 py-0.5 ' + c}>${children}</span>`;
const Alert = ({ m }) => (m ? html`<div role="alert" class="text-xs bg-red-50 border border-red-300 text-red-700 rounded-xl p-2 break-words">⚠️ ${m}</div>` : null);
const Protect = () => html`<div class="rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium p-3">🛡️ <b>${t('prot1')}</b>${t('prot2')}</div>`;
const Warn = ({ w }) => (w ? html`<p class="text-xs text-red-600 mt-1">🚫 ${t('blocked', { r: t('b_' + w) })}</p>` : null);
function Safe({ value, onChange, area, mode, ...r }) {
  const w = L.checkContact(value, mode), T_ = area ? 'textarea' : 'input';
  return html`<div><${T_} ...${r} value=${value} onInput=${(e) => onChange(e.target.value)} class=${'w-full rounded-xl border px-3 py-2 text-sm ' + (w ? 'border-red-400 bg-red-50' : 'border-slate-300')}/><${Warn} w=${w}/></div>`;
}
function Photo({ path, cls }) {
  const [u, setU] = useState(null), [e, setE] = useState(null);
  useEffect(() => { let on = true; setU(null); if (path) DB.storage.signed(path).then((r) => { if (on) r.ok ? setU(r.data) : setE(errText(r)); }); return () => { on = false; }; }, [path]);
  return e ? html`<${Alert} m=${e}/>` : u ? html`<img src=${u} class=${cls || 'rounded-xl h-28'} alt=""/>` : html`<p class="text-xs text-slate-400">${t('loading')}</p>`;
}
function PinConfirm({ o, confirm, big }) {
  const [pin, setPin] = useState(''), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const blocked = isOpen(o);
  return html`<div class=${'space-y-2 bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3 ' + (big ? '' : 'mt-2')}>
    <p class="text-sm font-bold text-emerald-800">🔐 ${t('enter_pin')}</p>
    <input inputmode="numeric" maxlength="4" placeholder="••••" value=${pin} disabled=${blocked} onInput=${(e) => { setPin(e.target.value.replace(/\D/g, '')); setErr(null); }} class="w-full rounded-xl border-2 border-emerald-400 bg-white px-3 py-3 text-center text-2xl font-mono font-bold tracking-[0.5em]"/>
    <${Btn} c="w-full bg-emerald-600 text-white !py-3" disabled=${pin.length < 4 || busy || blocked} onClick=${async () => { setBusy(true); const r = await confirm(o.id, pin); setBusy(false); if (!r.ok) { setErr(r.msg); setPin(''); } }}>${busy ? t('processing') : t('confirm_del')}<//>
    ${blocked && html`<p class="text-xs text-amber-700">${t('dispute_blocks')}</p>`}
    ${err && html`<div role="alert" class="text-xs bg-red-50 border border-red-300 text-red-700 rounded-xl p-2 break-words">⚠️ <b>${t('err_title')}:</b> ${err}</div>`}</div>`;
}

/* ---------- Auth (real Supabase) ---------- */
function AuthModal({ onClose }) {
  const [step, setStep] = useState('login'), [tab, setTab] = useState('phone'), [ph, setPh] = useState(''), [em, setEm] = useState(''), [otp, setOtp] = useState(''), [err, setErr] = useState(null), [busy, setBusy] = useState(false), [sent, setSent] = useState(false);
  const digits = ph.replace(/\D/g, '').replace(/^0/, ''), okPh = /^7\d{8}$/.test(digits), okEm = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em);
  const eq = 'w-full rounded-xl border py-3 text-sm font-semibold flex items-center justify-center gap-2 bg-white active:scale-95 transition disabled:opacity-50';
  const go = async (p) => { setBusy(true); setErr(null); const r = await p; setBusy(false); if (!r.ok) setErr(errText(r)); return r; };
  const note = html`<p class="text-[11px] text-slate-400 mt-3">${t('privacy_note')}</p>`;
  if (step === 'otp') return html`<${Modal} title=${t('otp_t')} onClose=${onClose}><div class="space-y-3">
    <p class="text-xs text-slate-500">+94 ${digits}</p>
    <input inputmode="numeric" maxlength="6" value=${otp} onInput=${(e) => { setOtp(e.target.value.replace(/\D/g, '')); setErr(null); }} class="w-full rounded-xl border px-3 py-3 text-center text-xl font-mono tracking-widest" placeholder="••••••"/>
    <${Alert} m=${err}/>
    <div class="grid grid-cols-2 gap-2"><${Btn} c="bg-white border" onClick=${() => setStep('contact')}>${t('back')}<//><${Btn} c="bg-indigo-600 text-white" disabled=${otp.length < 4 || busy} onClick=${async () => { const r = await go(DB.auth.verifyPhone(digits, otp)); if (r.ok) onClose(); }}>${t('verify')}<//></div></div><//>`;
  if (step === 'contact') return html`<${Modal} title=${t('login_t')} onClose=${onClose}><div class="space-y-3">
    <div class="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">${[['phone', 'tab_phone'], ['email', 'tab_email']].map(([k, l]) => html`<button key=${k} onClick=${() => { setTab(k); setErr(null); setSent(false); }} class=${'rounded-lg py-1.5 text-sm font-semibold ' + (tab === k ? 'bg-white shadow text-indigo-700' : 'text-slate-500')}>${t(l)}</button>`)}</div>
    ${tab === 'phone' ? html`<div class="flex gap-2"><span class="rounded-xl border bg-slate-50 px-3 py-2 text-sm font-semibold">+94</span><input inputmode="numeric" placeholder="7X XXX XXXX" value=${ph} onInput=${(e) => { setPh(e.target.value); setErr(null); }} class="flex-1 rounded-xl border px-3 py-2 text-sm"/></div>`
      : html`<input type="email" placeholder="you@example.com" value=${em} onInput=${(e) => { setEm(e.target.value); setErr(null); }} class="w-full rounded-xl border px-3 py-2 text-sm"/>`}
    ${tab === 'phone' && ph && !okPh && html`<p class="text-xs text-red-600">${t('bad_phone')}</p>`}
    ${tab === 'email' && em && !okEm && html`<p class="text-xs text-red-600">${t('bad_email')}</p>`}
    ${sent && html`<p class="text-xs bg-emerald-50 text-emerald-700 rounded-xl p-2">${t('check_email')}</p>`}
    <${Alert} m=${err}/>
    <div class="grid grid-cols-2 gap-2"><${Btn} c="bg-white border" onClick=${() => setStep('login')}>${t('back')}<//>
      <${Btn} c="bg-indigo-600 text-white" disabled=${busy || (tab === 'phone' ? !okPh : !okEm)} onClick=${async () => { if (tab === 'phone') { const r = await go(DB.auth.sendPhone(digits)); if (r.ok) setStep('otp'); } else { const r = await go(DB.auth.emailLink(em)); if (r.ok) setSent(true); } }}>${t('send_code')}<//></div>${note}</div><//>`;
  return html`<${Modal} title=${t('login_t')} onClose=${onClose}><div class="space-y-2">
    <button class=${eq} disabled=${busy} onClick=${() => go(DB.auth.google())}><span class="font-bold text-blue-600 text-base">G</span>${t('c_google')}</button>
    <button class=${eq} disabled=${busy} onClick=${() => go(DB.auth.apple())}><span class="text-base">🍎</span>${t('c_apple')}</button>
    <button class=${eq} onClick=${() => setStep('contact')}><span class="text-base">📱</span>${t('c_phone')}</button>
    <${Alert} m=${err}/>${note}</div><//>`;
}
function Onboard({ profile, onClose, onSaved }) {
  const M = t('months'), [role, setRole] = useState(profile && profile.role === R.seller ? R.seller : R.buyer), [zone, setZone] = useState((profile && profile.city_zone) || 'metro'), [bm, setBm] = useState(''), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const locked = profile && profile.birthday_locked;
  return html`<${Modal} title=${t('ob_t')} onClose=${onClose}><div class="space-y-3">
    <p class="text-xs font-semibold">${t('ob_role')}</p>
    <div class="grid grid-cols-2 gap-2">${[[R.buyer, 'role_buyer', '🛍️'], [R.seller, 'role_seller', '🏪']].map(([k, l, i]) => html`<button key=${k} onClick=${() => setRole(k)} class=${'rounded-xl border py-3 text-sm font-semibold ' + (role === k ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'bg-white')}>${i} ${t(l)}</button>`)}</div>
    <p class="text-xs font-semibold">${t('ob_zone')}</p>
    <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${zone} onChange=${(e) => setZone(e.target.value)}>${['metro', 'suburb', 'out'].map((z) => html`<option key=${z} value=${z}>${t('z_' + z)}</option>`)}</select>
    ${!locked && html`<p class="text-xs font-semibold">${t('ob_bday')}</p>
    <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${bm} onChange=${(e) => setBm(e.target.value)}><option value="">${t('ob_skip')}</option>${M.map((m, i) => html`<option key=${i} value=${i + 1}>${m}</option>`)}</select>`}
    <p class="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3">${t('ob_notice')}</p>
    <${Alert} m=${err}/>
    <${Btn} c="w-full bg-indigo-600 text-white" disabled=${busy} onClick=${async () => { setBusy(true); const r = await DB.profile.save({ role, zone, month: bm ? +bm : null }); setBusy(false); if (!r.ok) return setErr(errText(r)); onSaved(role); }}>${t('ob_done')}<//></div><//>`;
}
function UserBar({ sess, profile, onLogin, onOut }) {
  const u = sess && sess.user, prov = u && u.app_metadata && u.app_metadata.provider;
  const acct = !u ? '' : prov === 'google' ? t('acct_google') : prov === 'apple' ? t('acct_apple') : u.phone ? '+' + u.phone.slice(0, 2) + ' ' + u.phone.slice(2, 4) + ' ••• ' + u.phone.slice(-4) : u.email ? u.email[0] + '•••' + u.email.slice(u.email.indexOf('@')) : '';
  const verified = u && (u.email_confirmed_at || u.phone_confirmed_at);
  const rk = profile && profile.role === R.seller ? 'r_Seller' : profile && profile.role === R.admin ? 'r_Admin' : 'r_Customer';
  return html`<div class="mt-2 flex items-center justify-between gap-2">
    ${u ? html`<div class="flex items-center gap-2 min-w-0"><span class="h-8 w-8 shrink-0 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">${(prov || 'u')[0].toUpperCase()}</span>
      <div class="min-w-0"><p class="text-xs font-semibold truncate">${acct}</p><div class="flex flex-wrap gap-1"><${Chip} c=${verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}>${verified ? t('u_verified') : t('u_unver')}<//>${profile && html`<${Chip} c="bg-indigo-100 text-indigo-700">${t(rk)}<//>`}${profile && profile.is_priority_buyer && html`<${Chip} c="bg-amber-100 text-amber-700">${t('priority')}<//>`}${profile && profile.is_top_seller && html`<${Chip} c="bg-amber-100 text-amber-700">${t('top_seller')}<//>`}</div></div></div>`
      : html`<${Btn} c="bg-indigo-600 text-white !py-1.5" onClick=${onLogin}>${t('login_btn')}<//>`}
    <div class="flex items-center gap-2 shrink-0">${profile && html`<span class="text-xs bg-indigo-50 text-indigo-700 rounded-full px-2 py-1 font-semibold whitespace-nowrap">⭐ ${fmt(profile.loyalty_points)}</span>`}${u && html`<button class="text-[11px] text-slate-400 underline" onClick=${onOut}>${t('u_out')}</button>`}</div></div>`;
}

/* ---------- Marketplace, custom request, checkout ---------- */
function Market({ items, onBuy, onReq }) {
  const [cat, setCat] = useState('All');
  const list = useMemo(() => items.filter((i) => cat === 'All' || i.category === cat).sort((a, b) => (b.top - a.top) || (b.done - a.done)), [items, cat]);
  return html`<div>
    <div class="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4">${CATS.map((c) => html`<button key=${c} onClick=${() => setCat(c)} class=${'shrink-0 rounded-full px-4 py-1.5 text-sm font-medium border ' + (cat === c ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white')}>${catLabel(c)}</button>`)}</div>
    <button onClick=${onReq} class="w-full my-3 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold py-3 text-sm">✨ ${t('custom_t')}</button>
    ${!list.length && html`<p class="text-sm text-slate-500 text-center py-8">${t('no_items')}</p>`}
    <div class="grid grid-cols-2 gap-3 mt-2">${list.map((i) => { const sk = speedKey(i.speed); return html`<div key=${i.id} class="bg-white rounded-2xl border p-3 flex flex-col">
      ${i.top && html`<${Chip} c="self-start bg-amber-100 text-amber-700 mb-1">${t('top_seller')}<//>`}
      ${i.img ? html`<img src=${i.img} alt="" loading="lazy" class="h-24 w-full object-cover rounded-xl"/>` : html`<div class=${'text-4xl text-center py-4 rounded-xl bg-gradient-to-br ' + (GRAD[i.category] || 'from-slate-200 to-slate-300')}>${EMOJI[i.category] || '🛍️'}</div>`}
      <p class="font-semibold text-sm mt-2 leading-tight">${i.title}</p><p class="text-xs text-slate-500">${t('seller', { id: i.code || '—' })}</p>
      ${i.speed && html`<span class=${'self-start mt-1 text-[10px] font-semibold rounded-full px-2 py-0.5 ' + (sk ? dTag[sk] : 'bg-slate-100 text-slate-600')}>🚚 ${sk ? t(sk) : i.speed}</span>`}
      <p class="font-bold mt-1">LKR ${fmt(i.price)}</p><${Btn} c="bg-slate-900 text-white mt-2 !py-1.5" onClick=${() => onBuy(i)}>${t('buy')}<//></div>`; })}</div></div>`;
}
function Custom({ uid, onClose, onDone }) {
  const [f, setF] = useState({ title: '', cat: 'Bakers', budget: '', desc: '' }), [err, setErr] = useState(null), [busy, setBusy] = useState(false), bad = L.checkContact(f.title + ' ' + f.desc);
  return html`<${Modal} title=${t('custom_t')} onClose=${onClose}><div class="space-y-3">
    <${Safe} placeholder=${t('cr_title')} value=${f.title} onChange=${(v) => setF({ ...f, title: v })}/>
    <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${f.cat} onChange=${(e) => setF({ ...f, cat: e.target.value })}>${CATS.slice(1).map((c) => html`<option key=${c} value=${c}>${catLabel(c)}</option>`)}</select>
    <input placeholder=${t('cr_budget')} inputmode="numeric" value=${f.budget} onInput=${(e) => setF({ ...f, budget: e.target.value.replace(/\D/g, '').slice(0, 7) })} class="w-full rounded-xl border px-3 py-2 text-sm"/>
    <${Safe} area=${true} rows="3" placeholder=${t('cr_desc')} value=${f.desc} onChange=${(v) => setF({ ...f, desc: v })}/>
    <${Alert} m=${err}/>
    <${Btn} c="w-full bg-indigo-600 text-white" disabled=${!f.title.trim() || !!bad || busy} onClick=${async () => { setBusy(true); const r = await DB.requests.add({ buyer_id: uid, title: f.title.trim(), category: f.cat, budget_lkr: f.budget ? +f.budget : null, details: f.desc.trim() || null }); setBusy(false); if (!r.ok) return setErr(errText(r)); onDone(); onClose(); }}>${t('cr_send')}<//></div><//>`;
}
function Checkout({ item, profile, mode, zone0, onClose, onPlaced }) {
  const [code, setCode] = useState(''), [red, setRed] = useState(false), [dz, setDz] = useState(zone0 || item.sz), [size, setSize] = useState(L.SIZE_BY_CAT[item.category] || 'medium'), [agent, setAgent] = useState('pickme'), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const ok = (a) => !L.avail(a, item.sz, dz), ag = ok(agent) ? agent : 'koombiyo', A = L.AGENTS[ag];
  const q = L.quote({ price: item.price, agent: ag, zone: dz, size, sellerZone: item.sz, redeem: red, promo: code, mode, points: (profile && profile.loyalty_points) || 0, birthdayMonth: profile && profile.birthday_month, completed: (profile && profile.completed_orders) || 0, month: new Date().getMonth() + 1 });
  const pts = (profile && profile.loyalty_points) || 0;
  return html`<${Modal} title=${t('checkout')} onClose=${onClose}>
    <p class="text-sm">${EMOJI[item.category] || '🛍️'} <b>${item.title}</b> · ${t('seller', { id: item.code || '—' })}</p>
    <div class="space-y-2 my-3">
      <p class="text-xs font-semibold">${t('d_zone')} <span class="font-normal text-slate-400">· ${t('seller_zone', { z: t('z_' + item.sz) })}</span></p>
      <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${dz} onChange=${(e) => setDz(e.target.value)}>${['metro', 'suburb', 'out'].map((z) => html`<option key=${z} value=${z}>${t('z_' + z)}</option>`)}</select>
      <p class="text-xs font-semibold">${t('d_size')}</p>
      <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${size} onChange=${(e) => setSize(e.target.value)}>${['light', 'medium', 'fragile'].map((z) => html`<option key=${z} value=${z}>${t('sz_' + z)}</option>`)}</select>
      <p class="text-xs font-semibold">${t('d_agent')}</p>
      ${!ok('pickme') && !ok('uber') && html`<p class="text-xs bg-amber-50 text-amber-800 rounded-xl p-2">⚠️ ${t('suggest', { a: 'Koombiyo / Domex' })}</p>`}
      ${ag !== agent && html`<p class="text-xs text-sky-700">${t('auto_sw', { a: aName(ag) })}</p>`}
      ${Object.keys(L.AGENTS).map((a) => { const why = L.avail(a, item.sz, dz); return html`<button key=${a} disabled=${!!why} onClick=${() => setAgent(a)} class=${'w-full text-left rounded-xl border p-2 ' + (ag === a ? 'border-indigo-600 bg-indigo-50' : 'bg-white') + (why ? ' opacity-50' : '')}>
        <div class="flex justify-between text-sm font-semibold"><span>${aName(a)}</span>${!why && html`<span>LKR ${fmt(L.delFee(a, dz, size))}</span>`}</div>
        <div class="flex flex-wrap gap-1 mt-1"><${Chip} c="bg-sky-100 text-sky-700">${t(L.AGENTS[a].sp)}<//><${Chip} c="bg-slate-100 text-slate-600">${t(L.AGENTS[a].cv)}<//></div>${why && html`<p class="text-[11px] text-red-600 mt-1">${t(why)}</p>`}</button>`; })}
    </div>
    <div class="space-y-2 my-3"><input placeholder=${t('promo_ph', { codes: 'DROPSL5' + (mode === 'high' ? ' · BOOST10' : '') })} value=${code} onInput=${(e) => setCode(e.target.value)} class="w-full rounded-xl border px-3 py-2 text-sm"/>
      ${code && html`<p class=${'text-xs ' + (q.promoErr ? 'text-red-600' : 'text-emerald-600')}>${q.promoErr ? t(q.promoErr) : t('promo_ok', { p: q.pct })}</p>`}
      <label class="text-sm flex gap-2 items-center"><input type="checkbox" disabled=${pts < 200} checked=${red} onChange=${(e) => setRed(e.target.checked)}/> ${t('redeem', { v: q.bday ? 150 : 100 })} <span class="text-xs text-slate-400">${t('have', { n: fmt(pts) })}</span></label></div>
    ${!q.err && html`<div class="bg-slate-50 rounded-xl p-3 text-sm space-y-1 mb-3">
      <div class="flex justify-between"><span>${t('bd_sub')}</span><span>LKR ${fmt(item.price)}</span></div>
      <div class="flex justify-between"><span>${t('bd_del')} · ${aName(ag)}</span><span>LKR ${fmt(q.dfee)}</span></div>
      <p class="text-xs text-slate-500">${t('bd_eta', { e: t(A.eta) })}</p>
      ${q.promoD > 0 && html`<div class="flex justify-between text-emerald-700"><span>${t('bd_promo')}</span><span>− LKR ${fmt(q.promoD)}</span></div>`}
      ${q.ptsD > 0 && html`<div class="flex justify-between text-emerald-700"><span>${t('bd_pts')}${q.bday ? t('bd_bday') : ''}</span><span>− LKR ${fmt(q.ptsD)}</span></div>`}
      <div class="flex justify-between font-bold border-t pt-1"><span>${t('bd_total')}</span><span>LKR ${fmt(q.total)}</span></div></div>`}
    <${Alert} m=${err}/>
    <div class="mt-2"><${Protect}/></div>
    <${Btn} c="w-full bg-indigo-600 text-white mt-3" disabled=${busy || !!q.err || !!q.promoErr} onClick=${async () => { setBusy(true); setErr(null); const r = await DB.orders.place({ itemId: item.id, agent: ag, zone: dz, size, redeem: red, promo: code }); setBusy(false); if (!r.ok) return setErr(errText(r)); onPlaced(); onClose(); }}>${busy ? t('processing') : t('place')}<//><//>`;
}

/* ---------- Chat ---------- */
function Chat({ o, uid, peer, onClose }) {
  const [msgs, setMsgs] = useState([]), [x, setX] = useState(''), [err, setErr] = useState(null), end = useRef(), w = L.checkContact(x);
  useEffect(() => { let on = true; DB.messages.list(o.id).then((r) => { if (on) r.ok ? setMsgs(r.data) : setErr(errText(r)); }); const ch = DB.messages.subscribe(o.id, (m) => { if (m.was_flagged) return; setMsgs((a) => (a.some((z) => z.id === m.id) ? a : [...a, m])); }); return () => { on = false; DB.messages.unsubscribe(ch); }; }, [o.id]);
  useEffect(() => { end.current && end.current.scrollIntoView(); }, [msgs.length]);
  const send = async () => {
    if (!x.trim()) return; setErr(null);
    if (w) { const r = await DB.messages.flag(o.id, uid, w); if (!r.ok) setErr(errText(r)); return; }   // blocked: logged as '[blocked:phone]', never stored
    const r = await DB.messages.send(o.id, uid, x.trim()); if (!r.ok) return setErr(errText(r));
    setMsgs((a) => (a.some((z) => z.id === r.data.id) ? a : [...a, r.data])); setX('');
  };
  return html`<${Modal} title=${t('chat_title') + ' · ' + peer} onClose=${onClose}>
    <div class="h-60 overflow-y-auto space-y-2 bg-slate-50 rounded-xl p-3 mb-2">${msgs.map((m) => html`<div key=${m.id} class=${'flex ' + (m.sender_id === uid ? 'justify-end' : '')}><span class=${'max-w-[80%] px-3 py-2 rounded-2xl text-sm break-words ' + (m.sender_id === uid ? 'bg-indigo-600 text-white' : 'bg-white border')}>${m.message_text}</span></div>`)}<div ref=${end}/></div>
    <div class="flex gap-2"><input value=${x} onInput=${(e) => setX(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && send()} placeholder=${t('type_msg')} class=${'flex-1 rounded-xl border px-3 py-2 text-sm ' + (w ? 'border-red-400 bg-red-50' : 'border-slate-300')}/><${Btn} c="bg-indigo-600 text-white" onClick=${send}>${t('send')}<//></div>
    <${Warn} w=${w}/><div class="mt-1"><${Alert} m=${err}/></div><//>`;
}

/* ---------- Customer: orders, report, rewards ---------- */
function Report({ o, onClose, onDone }) {
  const [reason, setReason] = useState(''), [file, setFile] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false), bad = L.checkContact(reason);
  return html`<${Modal} title=${t('report')} onClose=${onClose}><div class="space-y-3">
    <${Safe} area=${true} rows="3" placeholder=${t('reason_ph')} value=${reason} onChange=${setReason}/>
    <label class="text-xs text-slate-500 block">${t('unbox')}<input type="file" accept="image/jpeg,image/png,image/webp" onChange=${(e) => setFile(e.target.files[0] || null)} class="block mt-1 text-xs w-full"/></label>
    <${Alert} m=${err}/>
    <${Btn} c="w-full bg-red-600 text-white" disabled=${reason.trim().length < 5 || !!bad || busy} onClick=${async () => {
      setBusy(true); setErr(null); let path = null;
      if (file) { if (file.size > 5242880) { setBusy(false); return setErr('Max 5 MB'); } const u = await DB.storage.upload(o.id, 'unboxing', file); if (!u.ok) { setBusy(false); return setErr(errText(u)); } path = u.data; }
      const r = await DB.orders.dispute(o.id, reason.trim(), path); setBusy(false); if (!r.ok) return setErr(errText(r)); onDone(); onClose(); }}>${busy ? t('processing') : t('submit_report')}<//></div><//>`;
}
function CustOrders({ orders, itemMap, sellers, onChat, onReport }) {
  const [pins, setPins] = useState({}), [perr, setPerr] = useState({});
  const reveal = async (o) => { if (pins[o.id]) return setPins({ ...pins, [o.id]: null }); const r = await DB.orders.myPin(o.id); if (!r.ok) return setPerr({ ...perr, [o.id]: errText(r) }); setPins({ ...pins, [o.id]: r.data }); };
  if (!orders.length) return html`<p class="text-sm text-slate-500 text-center py-10">${t('no_orders')}</p>`;
  return html`<div class="space-y-3"><${Protect}/>${orders.map((o) => { const it = itemMap[o.itemId], code = sellers[o.seller] && sellers[o.seller].seller_code; return html`<div key=${o.id} class="bg-white border rounded-2xl p-4 space-y-2">
    <div class="flex justify-between gap-2"><b class="text-sm">#${o.id.slice(0, 8)} · ${EMOJI[it && it.category] || '🛍️'} ${it ? it.title : ''}</b><${Chip} c=${stColor(o.status) + ' shrink-0 self-start'}>${t(stKey(o.status))}<//></div>
    <p class="text-xs text-slate-500">${t('seller', { id: code || '—' })} · LKR ${fmt(o.total)} · <b class=${released(o) ? 'text-emerald-600' : 'text-amber-600'}>${released(o) ? t('e_rel') : t('e_held')}</b></p>
    <p class="text-xs text-sky-700">🚚 ${aName(o.agent)} · ${t('z_' + o.zone)} · ${t('bd_eta', { e: L.AGENTS[o.agent] ? t(L.AGENTS[o.agent].eta) : '' })} · ${t('bd_del')} LKR ${fmt(o.dfee)}</p>
    ${o.status !== S.delivered ? html`<div class="bg-indigo-50 rounded-xl p-3 flex justify-between items-center gap-2"><div><p class="text-xs font-bold text-indigo-700">${t('pin_label')}</p><p class="text-2xl font-mono font-bold tracking-widest">${pins[o.id] || '••••'}</p></div><${Btn} c="bg-white border" onClick=${() => reveal(o)}>${pins[o.id] ? t('hide') : t('reveal')}<//></div><p class="text-xs text-amber-700 font-medium">${t('pin_hint')}</p>${perr[o.id] && html`<${Alert} m=${perr[o.id]}/>`}` : html`<p class="text-xs text-emerald-700">${t('pin_ok')}</p>`}
    ${o.proof ? html`<div><p class="text-xs font-semibold">${t('proof_from')}</p><${Photo} path=${o.proof}/>${o.waybill && html`<p class="text-xs mt-1 font-mono">${t('waybill_lbl')} ${o.waybill}</p>`}${o.track && html`<p class="text-xs break-all mt-1">${t('tracking')} <span class="text-indigo-600">${o.track}</span></p>`}</div>` : o.status === S.placed && html`<p class="text-xs text-slate-400">${t('wait_proof')}</p>`}
    ${isOpen(o) && html`<p class="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-2">${t('dispute_open')}</p>`}${o.ds === 'resolved' && html`<p class="text-xs text-emerald-700">${t('dispute_done')}</p>`}
    <div class="flex gap-2 flex-wrap"><${Btn} c="bg-slate-900 text-white" onClick=${() => onChat(o)}>${t('chat_btn')}<//>${!released(o) && !hasDispute(o) && html`<${Btn} c="bg-white border text-red-600" onClick=${() => onReport(o)}>${t('report')}<//>`}</div></div>`; })}</div>`;
}
function Rewards({ profile, mode, onSetMonth }) {
  const M = t('months'), [pick, setPick] = useState(11), [err, setErr] = useState(null);
  const bm = profile.birthday_month, pri = profile.is_priority_buyer, bonus = mode === 'high' ? 1000 : 100, isBM = bm === new Date().getMonth() + 1;
  const msg = !bm ? t('w_set') : isBM && profile.completed_orders < 1 ? t('w_first') : !isBM ? t('w_notbm', { m: M[bm - 1] }) : t('bday_auto');
  return html`<div class="space-y-3">
    <div class="rounded-2xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white p-5"><p class="text-sm opacity-80">${t('pts_label')}</p><p class="text-4xl font-bold">${fmt(profile.loyalty_points)}</p>
      ${pri && html`<span class="inline-block mt-2 text-xs font-bold bg-amber-300 text-amber-900 rounded-full px-3 py-1">${t('priority')}</span>`}
      <p class="text-xs opacity-80 mt-2">${t('rw_info', { n: profile.completed_orders })}</p></div>
    <div class="bg-white border rounded-2xl p-4 space-y-2"><p class="font-semibold">${t('bd_title')}</p>
      ${!bm ? html`<div class="flex gap-2"><select class="flex-1 rounded-xl border px-3 py-2 text-sm" value=${pick} onChange=${(e) => setPick(+e.target.value)}>${M.map((m, i) => html`<option key=${i} value=${i + 1}>${m}</option>`)}</select><${Btn} c="bg-indigo-600 text-white" onClick=${async () => { const r = await onSetMonth(pick); if (r) setErr(r); }}>${t('lock')}<//></div><p class="text-xs text-slate-500">${t('lock_hint')}</p>`
        : html`<p class="text-sm">${t('locked', { m: M[bm - 1] })} <span class="text-xs text-slate-500">${t('locked_note')}</span></p>`}
      <p class="text-sm">${t('bonus_line', { n: fmt(bonus), m: mode === 'high' ? t('m_high') : t('m_std'), p: '' })}</p>
      <p class=${'text-xs rounded-xl p-3 ' + (isBM && profile.completed_orders < 1 ? 'bg-fuchsia-50 text-fuchsia-700 text-sm' : 'bg-slate-50 text-slate-600')}>${isBM && profile.completed_orders < 1 ? '🎁 ' : ''}${msg}</p><${Alert} m=${err}/></div>
    <div class="bg-white border rounded-2xl p-4 text-sm"><p class="font-semibold">${t('promo_t')}</p><p class="text-xs">${mode === 'high' ? t('promo_hi') : t('promo_std')}</p></div></div>`;
}

/* ---------- Seller ---------- */
function SellerOrder({ o, itemMap, onChat, onChanged, confirm }) {
  const [track, setTrack] = useState(''), [wb, setWb] = useState(''), [path, setPath] = useState(null), [prev, setPrev] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const tw = L.checkContact(track, 'track'), ww = L.checkContact(wb, 'waybill'), A = L.AGENTS[o.agent], cour = A && A.kind === 'c', it = itemMap[o.itemId];
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return; setErr(null);
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr('JPG, PNG or WebP only');
    if (f.size > 5242880) return setErr('Max 5 MB');
    const rd = new FileReader(); rd.onload = () => setPrev(rd.result); rd.readAsDataURL(f);
    setBusy(true); const r = await DB.storage.upload(o.id, 'dispatch', f); setBusy(false); if (!r.ok) { setPrev(null); return setErr(errText(r)); } setPath(r.data);
  };
  const net = subOf(o) - Math.round(subOf(o) * (+o.rate || 0) / 100);
  return html`<div class="bg-white border rounded-2xl p-4 space-y-2">
    <div class="flex justify-between gap-2"><b class="text-sm">#${o.id.slice(0, 8)} · ${EMOJI[it && it.category] || '🛍️'} ${it ? it.title : ''}</b><${Chip} c=${stColor(o.status) + ' shrink-0 self-start'}>${t(stKey(o.status))}<//></div>
    <p class="text-xs text-slate-500">${t('buyer', { id: o.buyer.slice(0, 4).toUpperCase() })} · LKR ${fmt(subOf(o))} · ${released(o) ? html`<b class="text-emerald-600">${t('rel_line', { n: fmt(net), r: o.rate ?? 0 })}</b>` : html`<b class="text-amber-600">${t('e_held')}</b>`}</p>
    <div class="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs space-y-1"><p class="font-semibold">🚚 ${t('sd_choice')}</p><p>${t('d_agent')}: <b>${aName(o.agent)}</b></p>
      ${A && html`<div class="flex flex-wrap gap-1"><${Chip} c="bg-sky-100 text-sky-700">${t(A.sp)}<//><${Chip} c="bg-white text-slate-600">${t(A.cv)}<//></div>`}
      <p>${t('d_zone')}: ${t('z_' + o.zone)}</p>${A && html`<p>${t('bd_eta', { e: t(A.eta) })}</p>`}${o.waybill && html`<p class="font-mono">${t('waybill_lbl')} ${o.waybill}</p>`}<p class="text-slate-500">${t('dfee_note', { n: fmt(o.dfee) })}</p></div>
    ${isOpen(o) && html`<p class="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-2">${t('dispute_open')}</p>`}
    ${o.status === S.placed && !isOpen(o) && html`<div class="space-y-2"><p class="text-xs font-semibold">${t('proof_req')}</p>
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange=${pick} class="text-xs w-full"/>
      ${prev && html`<img src=${prev} class="rounded-xl h-24" alt=""/>`}${path && html`<p class="text-xs text-emerald-700">${t('proof_ready')}</p>`}
      <${Safe} placeholder=${t('waybill_ph')} value=${wb} onChange=${setWb} mode="waybill"/>
      <${Safe} placeholder=${t('track_ph')} value=${track} onChange=${setTrack} mode="track"/>
      <${Alert} m=${err}/>
      <${Btn} c="w-full bg-sky-600 text-white" disabled=${!path || busy || !!tw || !!ww || (cour && !wb.trim())} onClick=${async () => { setBusy(true); setErr(null); const r = await DB.orders.dispatch(o.id, path, track.trim(), wb.trim()); setBusy(false); if (!r.ok) return setErr(errText(r)); onChanged(); }}>${t('mark_out')}<//>
      ${!path ? html`<p class="text-[11px] text-red-500">${t('upload_first')}</p>` : cour && !wb.trim() && html`<p class="text-[11px] text-red-500">${t('waybill_req')}</p>`}</div>`}
    ${o.status === S.out && html`<${PinConfirm} o=${o} confirm=${confirm} big=${true}/>`}
    <${Btn} c="bg-slate-900 text-white" onClick=${() => onChat(o)}>${t('prot_chat')}<//></div>`;
}
function SellerView({ uid, profile, orders, itemMap, onChat, onChanged, confirm, reloadItems }) {
  const [mine, setMine] = useState([]), [reqs, setReqs] = useState([]), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ title: '', category: 'Bakers', price: '', speed: 'Same-Day', img: '' });
  const load = async () => { const a = await DB.items.mine(uid); a.ok ? setMine(a.data) : setErr(errText(a)); const b = await DB.requests.list(); if (b.ok) setReqs(b.data); };
  useEffect(() => { load(); }, [uid]);
  const done = profile.completed_orders || 0, next = L.rateFor(done + 1);
  const held = orders.filter((o) => !released(o)).reduce((s, o) => s + subOf(o), 0), rel = orders.filter(released).reduce((s, o) => s + subOf(o) - Math.round(subOf(o) * (+o.rate || 0) / 100), 0);
  const bad = L.checkContact(f.title);
  const T4 = [['tier1', 0, next === 0], ['tier2', 1, next === 1], ['tier3', 2, next === 2], ['tier4', 3, next === 3]];
  return html`<div class="space-y-3">
    ${!profile.seller_code && html`<${Alert} m="No seller code yet — finish setup (role: Sell) from the sign-in bar."/>`}
    <div class="grid grid-cols-2 gap-2 text-center">
      <div class="bg-white border rounded-2xl p-3"><p class="text-2xl font-bold">${done}</p><p class="text-xs text-slate-500">${t('completed')}</p></div>
      <div class="bg-white border rounded-2xl p-3"><p class="text-2xl font-bold text-indigo-600">${next}%</p><p class="text-xs text-slate-500">${t('next_rate')} ${done < 5 ? t('founding') : ''}</p></div>
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3"><p class="text-lg font-bold">LKR ${fmt(held)}</p><p class="text-xs text-slate-500">${t('e_held')}</p></div>
      <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3"><p class="text-lg font-bold">LKR ${fmt(rel)}</p><p class="text-xs text-slate-500">${t('released')}</p></div></div>
    <div class="bg-white border rounded-2xl divide-y">${T4.map((x) => html`<div key=${x[0]} class=${'flex justify-between px-4 py-2 text-sm ' + (x[2] ? 'bg-indigo-50 font-semibold' : '')}><span>${t(x[0])}</span><span>${x[1]}%</span></div>`)}</div>
    <p class="font-semibold text-sm">${t('my_orders_sell')}</p>
    ${orders.length ? orders.map((o) => html`<${SellerOrder} key=${o.id} o=${o} itemMap=${itemMap} onChat=${onChat} onChanged=${onChanged} confirm=${confirm}/>`) : html`<p class="text-sm text-slate-500 text-center py-4">${t('no_orders')}</p>`}
    <p class="font-semibold text-sm">${t('my_items')}</p>
    <div class="bg-white border rounded-2xl p-4 space-y-2"><p class="text-xs font-semibold">${t('add_item')}</p>
      <${Safe} placeholder=${t('item_title')} value=${f.title} onChange=${(v) => setF({ ...f, title: v })}/>
      <div class="grid grid-cols-2 gap-2"><select class="rounded-xl border px-3 py-2 text-sm" value=${f.category} onChange=${(e) => setF({ ...f, category: e.target.value })}>${CATS.slice(1).map((c) => html`<option key=${c} value=${c}>${catLabel(c)}</option>`)}</select>
        <input placeholder=${t('item_price')} inputmode="numeric" value=${f.price} onInput=${(e) => setF({ ...f, price: e.target.value.replace(/\D/g, '').slice(0, 7) })} class="rounded-xl border px-3 py-2 text-sm"/></div>
      <select class="w-full rounded-xl border px-3 py-2 text-sm" value=${f.speed} onChange=${(e) => setF({ ...f, speed: e.target.value })}>${['Same-Day', 'Within 3 Hours', '1–2 Days'].map((s) => html`<option key=${s} value=${s}>${t(speedKey(s))}</option>`)}</select>
      <input placeholder=${t('item_img')} value=${f.img} onInput=${(e) => setF({ ...f, img: e.target.value })} class="w-full rounded-xl border px-3 py-2 text-sm"/>
      <${Alert} m=${err}/>
      <${Btn} c="w-full bg-indigo-600 text-white" disabled=${!f.title.trim() || !f.price || !!bad || busy || !profile.seller_code} onClick=${async () => { setBusy(true); setErr(null); const r = await DB.items.add({ seller_id: uid, title: f.title.trim(), category: f.category, price_lkr: +f.price, delivery_speed: f.speed, image_url: /^https:\/\//.test(f.img) ? f.img : null, is_active: true }); setBusy(false); if (!r.ok) return setErr(errText(r)); setF({ ...f, title: '', price: '', img: '' }); load(); reloadItems(); }}>${t('item_save')}<//></div>
    ${mine.map((i) => html`<div key=${i.id} class="bg-white border rounded-xl p-3 text-sm flex justify-between items-center gap-2"><span class=${i.is_active ? '' : 'opacity-50'}>${i.title} · LKR ${fmt(i.price_lkr)}</span><${Btn} c="bg-white border !py-1 text-xs" onClick=${async () => { const r = await DB.items.setActive(i.id, !i.is_active); r.ok ? (load(), reloadItems()) : setErr(errText(r)); }}>${i.is_active ? t('hide') : t('show')}<//></div>`)}
    ${reqs.length > 0 && html`<p class="font-semibold text-sm">${t('open_reqs')}</p>${reqs.map((r) => html`<div key=${r.id} class="text-xs bg-white border rounded-xl px-3 py-2">📝 <b>${r.title}</b> · ${catLabel(r.category)}${r.budget_lkr ? ' · LKR ' + fmt(r.budget_lkr) : ''}${r.details ? html`<br/>${r.details}` : ''}</div>`)}`}
    <p class="text-xs text-slate-400">${t('seller_priv')}</p></div>`;
}

/* ---------- Admin ---------- */
function Admin({ orders, sellers, itemMap, mode, onMode, confirm, onChanged, toast }) {
  const [flagged, setFlagged] = useState([]), [err, setErr] = useState(null);
  useEffect(() => { DB.messages.flagged().then((r) => (r.ok ? setFlagged(r.data) : setErr(errText(r)))); }, [orders.length]);
  const held = orders.filter((o) => !released(o)).reduce((s, o) => s + o.total, 0), fee = orders.filter(released).reduce((s, o) => s + Math.round(subOf(o) * (+o.rate || 0) / 100), 0);
  const act = async (p) => { setErr(null); const r = await p; if (!r.ok) return setErr(errText(r)); if (r.data && r.data.fraud_strikes !== undefined) toast({ info: `Strikes: ${r.data.fraud_strikes}${r.data.is_banned ? ' · banned' : ''}` }); onChanged(); };
  return html`<div class="space-y-3"><${Alert} m=${err}/>
    <div class=${'rounded-2xl p-4 border ' + (mode === 'high' ? 'bg-fuchsia-50 border-fuchsia-300' : 'bg-white')}><p class="font-semibold">${t('scal')}</p>
      <div class="grid grid-cols-2 gap-1 mt-2 bg-slate-100 rounded-xl p-1">${[['standard', 'm_std'], ['high', 'm_hb']].map(([k, l]) => html`<button key=${k} onClick=${async () => { const r = await DB.settings.setMode(k); r.ok ? onMode(k) : setErr(errText(r)); }} class=${'rounded-lg py-1.5 text-sm font-semibold ' + (mode === k ? 'bg-white shadow text-indigo-700' : 'text-slate-500')}>${t(l)}</button>`)}</div>
      <p class="text-xs mt-2">${t('ad_info', { a: mode === 'high' ? 1000 : 100, b: mode === 'high' ? 1000 : 100, p: 'DROPSL5' + (mode === 'high' ? ' + BOOST10 (10%)' : '') })}<br/>${t('ad_req')}</p></div>
    <div class="grid grid-cols-3 gap-2 text-center text-xs"><div class="bg-white border rounded-xl p-2"><b class="text-base">${orders.length}</b><br/>${t('s_orders')}</div><div class="bg-amber-50 border rounded-xl p-2"><b class="text-base">${fmt(held)}</b><br/>${t('s_escrow')}</div><div class="bg-emerald-50 border rounded-xl p-2"><b class="text-base">${fmt(fee)}</b><br/>${t('s_fees')}</div></div>
    <p class="font-semibold text-sm">${t('all_orders')}</p>
    ${orders.map((o) => { const it = itemMap[o.itemId], sc = sellers[o.seller]; return html`<div key=${o.id} class="bg-white border rounded-xl p-3 text-xs space-y-1">
      <div class="flex gap-2 items-center">${o.proof ? html`<${Photo} path=${o.proof} cls="h-12 w-16 rounded-lg object-cover"/>` : html`<div class="h-12 w-16 shrink-0 rounded-lg bg-slate-100 text-[10px] flex items-center justify-center">${t('no_proof')}</div>`}
        <div class="flex-1"><b>#${o.id.slice(0, 8)}</b> ${it ? it.title : ''} · ${sc ? sc.seller_code : '—'} → #${o.buyer.slice(0, 4).toUpperCase()}<br/>LKR ${fmt(o.total)} · 🚚 ${aName(o.agent)} · ${t(stKey(o.status))} · <b class=${released(o) ? 'text-emerald-600' : 'text-amber-600'}>${released(o) ? t('released') : t('e_adm')}</b><br/>${t('comm')}: ${released(o) ? (o.rate ?? 0) + '%' : t('comm_will', { r: L.rateFor(((sc && sc.completed_orders) || 0) + 1) })}</div></div>
      ${hasDispute(o) && html`<div class="bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-1"><p><b>${t('disputes_t')}</b> · ${o.ds}</p><p class="break-words">${o.dr}</p>${o.unbox && html`<${Photo} path=${o.unbox} cls="h-20 rounded-lg"/>`}
        <div class="flex gap-1 flex-wrap">${isOpen(o) && html`<${Btn} c="bg-emerald-600 text-white !py-1 text-xs" onClick=${() => act(DB.orders.resolve(o.id))}>${t('resolve')}<//>`}<${Btn} c="bg-white border !py-1 text-xs" onClick=${() => act(DB.orders.strike(o.seller))}>${t('strike_seller')}<//><${Btn} c="bg-white border !py-1 text-xs" onClick=${() => act(DB.orders.strike(o.buyer))}>${t('strike_buyer')}<//></div></div>`}
      ${o.status === S.out && html`<${PinConfirm} o=${o} confirm=${confirm}/>`}</div>`; })}
    <p class="font-semibold text-sm">${t('flags_t', { n: flagged.length })}</p>
    ${flagged.length ? flagged.map((f) => html`<div key=${f.id} class="bg-red-50 border border-red-200 rounded-xl p-2 text-xs">#${f.order_id.slice(0, 8)} · #${f.sender_id.slice(0, 4).toUpperCase()} · ${f.message_text}</div>`) : html`<p class="text-xs text-slate-400">${t('no_flags')}</p>`}
    <p class="font-semibold text-sm">${t('sellers_t')}</p>
    <div class="bg-white border rounded-2xl divide-y">${Object.values(sellers).map((s) => html`<div key=${s.id} class="flex justify-between gap-2 px-4 py-2 text-sm"><span>${s.seller_code} ${s.is_top_seller ? '⭐' : ''}</span><span>${t('next', { n: s.completed_orders || 0, r: L.rateFor((s.completed_orders || 0) + 1) })}</span></div>`)}</div></div>`;
}

/* ---------- App ---------- */
function App() {
  const [lang, setLang] = useState(() => Number(localStorage.getItem('dropsl_lang')) || 0); LI = lang;
  const [sess, setSess] = useState(null), [profile, setProfile] = useState(null), [items, setItems] = useState([]), [sellers, setSellers] = useState({}), [itemMap, setItemMap] = useState({}), [orders, setOrders] = useState([]), [mode, setMode] = useState('standard');
  const [role, setRole] = useState('Customer'), [tab, setTab] = useState('market'), [loadErr, setLoadErr] = useState(null), [booting, setBooting] = useState(true);
  const [auth, setAuth] = useState(false), [onb, setOnb] = useState(false), [buy, setBuy] = useState(null), [chat, setChat] = useState(null), [custom, setCustom] = useState(false), [report, setReport] = useState(null), [toast, setToast] = useState(null);
  const uid = sess && sess.user.id;
  useEffect(() => { document.documentElement.lang = LANGS[lang][0]; localStorage.setItem('dropsl_lang', lang); }, [lang]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 7000); return () => clearTimeout(id); }, [toast]);

  const loadPublic = async () => {
    const a = await DB.items.list(); if (!a.ok) return setLoadErr(errText(a));
    setItems(a.data.map(itm)); setSellers(Object.fromEntries(a.sellers.map((s) => [s.id, s])));
    const m = await DB.settings.mode(); if (m.ok) setMode(m.data);
  };
  const loadPrivate = async (first) => {
    if (!uid) return;
    const p = await DB.profile.get(uid); if (!p.ok) return setLoadErr(errText(p));
    setProfile(p.data);
    if (first) { if (!p.data || !p.data.city_zone) setOnb(true); if (p.data) setRole(p.data.role === R.seller ? 'Seller' : p.data.role === R.admin ? 'Admin' : 'Customer'); }
    const o = await DB.orders.all(); if (!o.ok) return setLoadErr(errText(o));
    setOrders(o.data.map(ord));
    const ids = [...new Set(o.data.map((r) => r.item_id))].filter(Boolean);
    if (ids.length) { const it = await DB.items.byIds(ids); if (it.ok) setItemMap(Object.fromEntries(it.data.map((i) => [i.id, i]))); }
  };
  const reloadAll = async () => { setLoadErr(null); await loadPublic(); await loadPrivate(false); };

  useEffect(() => {
    if (!DB.ready) { setBooting(false); return; }
    DB.auth.session().then((s) => { setSess(s); setBooting(false); });
    const { data } = DB.auth.onChange((s) => setSess(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (DB.ready) loadPublic(); }, []);
  useEffect(() => {
    if (!uid) { setProfile(null); setOrders([]); return; }
    loadPrivate(true);
    const ch = DB.realtimeOrders(() => loadPrivate(false));
    return () => { DB.sb.removeChannel(ch); };
  }, [uid]);

  const confirm = async (id, pin) => {
    const r = await DB.orders.confirm(id, pin, mode === 'high');
    if (!r.ok) return { ok: false, msg: errText(r) };
    setToast(r.data); await loadPrivate(false); return { ok: true };
  };
  const needLogin = () => setAuth(true);
  const myOrders = orders.filter((o) => o.buyer === uid), sellOrders = orders.filter((o) => o.seller === uid);
  const pri = profile && profile.is_priority_buyer;

  if (!DB.ready) return html`<div class="max-w-md mx-auto p-6"><h1 class="text-xl font-bold text-red-600">Supabase is not configured</h1><p class="text-sm mt-2">Set <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code> (see README), then rebuild so <code>public/config.js</code> is generated.</p></div>`;
  if (profile && profile.is_banned) return html`<div class="max-w-md mx-auto p-6 text-center l-${LANGS[lang][0]}"><h1 class="text-xl font-bold text-red-600">${t('banned')}</h1><${Btn} c="mt-4 bg-slate-900 text-white" onClick=${() => DB.auth.signOut()}>${t('u_out')}<//></div>`;

  return html`<div class=${'max-w-md mx-auto min-h-screen pb-10 l-' + LANGS[lang][0]}>
    <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b shadow-sm px-4 pt-3 pb-2" style=${{ top: 'env(safe-area-inset-top,0px)' }}>
      <div class="flex justify-between items-center gap-2"><h1 class="text-xl font-extrabold text-indigo-700 shrink-0">Drop<span class="text-fuchsia-600">SL</span>.lk</h1>
        <div class="flex bg-slate-100 rounded-lg p-0.5">${LANGS.map(([k, l], i) => html`<button key=${k} onClick=${() => setLang(i)} class=${'px-2 py-1 rounded-md text-xs font-semibold ' + (lang === i ? 'bg-white shadow text-indigo-700' : 'text-slate-500')}>${l}</button>`)}</div></div>
      ${C.SHOW_ROLE_SWITCHER !== false && html`<div class="grid grid-cols-3 gap-1 mt-2 bg-slate-100 rounded-xl p-1">${['Customer', 'Seller', 'Admin'].map((r) => html`<button key=${r} onClick=${() => setRole(r)} class=${'rounded-lg py-1.5 text-sm font-semibold ' + (role === r ? 'bg-white shadow text-indigo-700' : 'text-slate-500')}>${t('r_' + r)}</button>`)}</div>`}
      <${UserBar} sess=${sess} profile=${profile} onLogin=${needLogin} onOut=${() => DB.auth.signOut()}/></header>
    <main class="px-4 pt-6">
      ${loadErr && html`<div class="mb-3 space-y-2"><${Alert} m=${loadErr}/><${Btn} c="bg-white border text-xs" onClick=${reloadAll}>${t('retry')}<//></div>`}
      ${booting && html`<p class="text-sm text-slate-400">${t('loading')}</p>`}
      ${role === 'Customer' && html`<div>
        <div class="rounded-2xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white p-5 mb-3"><h2 class="text-2xl font-extrabold">${t('hero_h')}</h2><p class="text-sm opacity-90 mt-1">${t('hero_p')}</p>
          <div class="flex flex-wrap gap-2 mt-3"><${Chip} c="bg-white text-emerald-700">${t('hero_prot')}<//><${Chip} c="bg-amber-300 text-amber-900">${t('hero_found')}<//>${pri && html`<${Chip} c="bg-white text-amber-700">${t('priority')}<//>`}</div></div>
        <div class="flex gap-4 mb-3 text-sm font-semibold border-b overflow-x-auto">${[['market', t('tab_m')], ['orders', t('tab_o', { n: myOrders.filter((o) => o.status !== S.delivered).length })], ['rewards', t('tab_r')]].map(([k, l]) => html`<button key=${k} onClick=${() => setTab(k)} class=${'pb-2 whitespace-nowrap ' + (tab === k ? 'border-b-2 border-indigo-600 text-indigo-700' : 'text-slate-400')}>${l}</button>`)}</div>
        ${tab === 'market' && html`<${Market} items=${items} onBuy=${(i) => (uid ? setBuy(i) : needLogin())} onReq=${() => (uid ? setCustom(true) : needLogin())}/>`}
        ${tab === 'orders' && (uid ? html`<${CustOrders} orders=${myOrders} itemMap=${itemMap} sellers=${sellers} onChat=${(o) => setChat({ o, peer: t('seller', { id: (sellers[o.seller] && sellers[o.seller].seller_code) || '—' }) })} onReport=${setReport}/>` : html`<p class="text-sm text-slate-500 text-center py-10">${t('signin_first')}</p>`)}
        ${tab === 'rewards' && (profile ? html`<${Rewards} profile=${profile} mode=${mode} onSetMonth=${async (m) => { const r = await DB.profile.save({ month: m }); if (!r.ok) return errText(r); await loadPrivate(false); return null; }}/>` : html`<p class="text-sm text-slate-500 text-center py-10">${t('signin_first')}</p>`)}</div>`}
      ${role === 'Seller' && (profile && profile.role === R.seller ? html`<${SellerView} uid=${uid} profile=${profile} orders=${sellOrders} itemMap=${itemMap} onChat=${(o) => setChat({ o, peer: t('buyer', { id: o.buyer.slice(0, 4).toUpperCase() }) })} onChanged=${() => loadPrivate(false)} confirm=${confirm} reloadItems=${loadPublic}/>` : html`<p class="text-sm text-slate-500 text-center py-10">${uid ? t('role_seller') + ' → ' + t('login_btn') : t('signin_first')}</p>`)}
      ${role === 'Admin' && (profile && profile.role === R.admin ? html`<${Admin} orders=${orders} sellers=${sellers} itemMap=${itemMap} mode=${mode} onMode=${setMode} confirm=${confirm} onChanged=${() => loadPrivate(false)} toast=${setToast}/>` : html`<p class="text-sm text-slate-500 text-center py-10">${t('admin_only')}</p>`)}
    </main>
    ${toast && html`<div role="status" onClick=${() => setToast(null)} class="fixed inset-x-3 z-[60] max-w-md mx-auto bg-emerald-600 text-white rounded-2xl shadow-lg p-4 text-sm" style=${{ top: 'calc(env(safe-area-inset-top,0px) + 12px)' }}>
      ${toast.info ? html`<p class="font-bold">${toast.info}</p>` : html`<p class="font-bold">✅ ${t('toast_ok')}</p><p>${t('toast_payout')}: LKR ${fmt(toast.seller_payout_lkr)}</p><p>${t('comm')}: ${toast.commission_rate}%</p><p>${t('toast_pts')}: ${fmt(toast.buyer_points_awarded)}</p>`}</div>`}
    ${auth && html`<${AuthModal} onClose=${() => setAuth(false)}/>`}
    ${onb && uid && html`<${Onboard} profile=${profile} onClose=${() => setOnb(false)} onSaved=${async (r) => { setOnb(false); setRole(r === R.seller ? 'Seller' : 'Customer'); await loadPrivate(false); }}/>`}
    ${buy && html`<${Checkout} item=${buy} profile=${profile} mode=${mode} zone0=${profile && profile.city_zone} onClose=${() => setBuy(null)} onPlaced=${async () => { setTab('orders'); await loadPrivate(false); }}/>`}
    ${custom && html`<${Custom} uid=${uid} onClose=${() => setCustom(false)} onDone=${() => {}}/>`}
    ${report && html`<${Report} o=${report} onClose=${() => setReport(null)} onDone=${() => loadPrivate(false)}/>`}
    ${chat && uid && html`<${Chat} o=${chat.o} uid=${uid} peer=${chat.peer} onClose=${() => setChat(null)}/>`}
  </div>`;
}
ReactDOM.createRoot(document.getElementById('root')).render(html`<${App}/>`);
})();
window.confirmOrderReceivedByBuyer = async function (orderId) {
  try {
    const client = typeof sb !== 'undefined' ? sb : (typeof supabase !== 'undefined' ? supabase : null);
    if (!client) throw new Error('Supabase client not found');

    const { error } = await client.rpc('confirm_delivery_and_settle_order', {
      p_order_id: orderId,
      p_entered_pin: null,
      p_birthday_bonus_points: 0
    });

    if (error) throw error;

    alert('Delivery confirmed! Seller payment released and loyalty points updated.');
    window.location.reload();
  } catch (err) {
    alert('Failed to confirm delivery: ' + (err?.message || err));
  }
};
