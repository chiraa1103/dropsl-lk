const rawC = g.DROPSL_CONFIG || {};
  const C = {
    SUPABASE_URL: rawC.SUPABASE_URL || rawC.supabaseUrl || '',
    SUPABASE_ANON_KEY: rawC.SUPABASE_ANON_KEY || rawC.supabaseAnonKey || '',
  };
  const ready = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && g.supabase);
  const sb = ready ? g.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
  const ready = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && g.supabase);
  const sb = ready ? g.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;

  async function run(where, p) {
    try {
      const { data, error } = await p;
      if (error) { console.error('[Supabase]', where, error); return { ok: false, error: { where, message: error.message, code: error.code, details: error.details, hint: error.hint } }; }
      return { ok: true, data };
    } catch (e) { console.error('[Supabase]', where, e); return { ok: false, error: { where, message: (e && e.message) || 'Network error' } }; }
  }
  const errText = (r) => `${r.error.where}: ${r.error.message}` + (r.error.code ? ` (${r.error.code})` : '') +
    (r.error.details ? ` — ${r.error.details}` : '') + (r.error.hint ? ` Hint: ${r.error.hint}` : '');
  const rpc = (name, args) => run('rpc.' + name, sb.rpc(name, args));
  const here = () => location.origin + location.pathname;

  // NOTE: delivery_pin is deliberately NOT in this list. Buyers fetch their PIN through rpc dropsl_my_pin.
  const OC = 'id,buyer_id,seller_id,item_id,delivery_agent,delivery_zone,item_price_lkr,delivery_fee_lkr,points_discount_lkr,promo_discount_lkr,promo_code,total_payable_lkr,commission_rate,dispatch_photo_url,tracking_link,waybill,escrow_status,order_status,created_at,dispute_status,dispute_reason,unboxing_proof_url';
  const IC = 'id,seller_id,title,category,price_lkr,delivery_speed,image_url,is_active,created_at';

  const DB = {
    ready, errText, sb,
    auth: {
      google: () => run('auth.google', sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here() } })),
      apple: () => run('auth.apple', sb.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: here() } })),
      sendPhone: (nine) => run('auth.sendPhoneCode', sb.auth.signInWithOtp({ phone: '+94' + nine })),       // needs an SMS provider in Supabase
      verifyPhone: (nine, token) => run('auth.verifyPhone', sb.auth.verifyOtp({ phone: '+94' + nine, token, type: 'sms' })),
      emailLink: (email) => run('auth.emailLink', sb.auth.signInWithOtp({ email, options: { emailRedirectTo: here() } })),
      session: async () => { const { data } = await sb.auth.getSession(); return data.session; },
      onChange: (cb) => sb.auth.onAuthStateChange((_e, s) => cb(s)),
      signOut: () => run('auth.signOut', sb.auth.signOut()),
    },
    profile: {
      get: (uid) => run('profiles.get', sb.from('profiles').select('*').eq('id', uid).maybeSingle()),
      save: (p) => rpc('dropsl_save_profile', { p_role: p.role ?? null, p_zone: p.zone ?? null, p_birthday_month: p.month ?? null }),
      byIds: (ids) => run('profiles.byIds', sb.from('profiles').select('id,seller_code,fraud_strikes,is_banned').in('id', ids)),
    },
    items: {
      async list() {
        const a = await run('items.list', sb.from('items').select(IC).eq('is_active', true).order('created_at', { ascending: false }));
        if (!a.ok) return a;
        const b = await run('public_sellers.list', sb.from('public_sellers').select('*'));
        if (!b.ok) return b;
        const m = Object.fromEntries(b.data.map((s) => [s.id, s]));
        return { ok: true, data: a.data.map((i) => ({ ...i, seller: m[i.seller_id] || null })), sellers: b.data };
      },
      byIds: (ids) => run('items.byIds', sb.from('items').select(IC).in('id', ids)),
      mine: (uid) => run('items.mine', sb.from('items').select(IC).eq('seller_id', uid).order('created_at', { ascending: false })),
      add: (row) => run('items.add', sb.from('items').insert(row).select().single()),
      setActive: (id, v) => run('items.setActive', sb.from('items').update({ is_active: v }).eq('id', id)),
    },
    settings: {
      mode: async () => { const r = await run('app_settings.mode', sb.from('app_settings').select('value').eq('key', 'profit_mode').maybeSingle()); return r.ok ? { ok: true, data: (r.data && r.data.value) || 'standard' } : r; },
      setMode: (m) => rpc('dropsl_set_profit_mode', { p_mode: m }),
    },
    orders: {
      all: () => run('orders.all', sb.from('orders').select(OC).order('created_at', { ascending: false }).limit(300)),
      place: (a) => rpc('dropsl_place_order', { p_item_id: a.itemId, p_agent: a.agent, p_zone: a.zone, p_size: a.size, p_redeem: !!a.redeem, p_promo: a.promo || null }),
      myPin: (id) => rpc('dropsl_my_pin', { p_order_id: id }),
      dispatch: (id, photo, tracking, waybill) => rpc('dropsl_dispatch_order', { p_order_id: id, p_photo: photo, p_tracking: tracking || null, p_waybill: waybill || null }),
      dispute: (id, reason, unboxing) => rpc('dropsl_open_dispute', { p_order_id: id, p_reason: reason, p_unboxing: unboxing || null }),
      resolve: (id) => rpc('dropsl_resolve_dispute', { p_order_id: id }),
      strike: (uid) => rpc('dropsl_admin_strike', { p_user: uid }),
      // Your existing settlement RPC
      async confirm(orderId, pin, high) {
        const r = await rpc('confirm_delivery_and_settle_order', { p_order_id: orderId, p_entered_pin: pin, p_birthday_bonus_points: high ? 1000 : 100 });
        if (!r.ok) return r;
        if (!r.data || r.data.success !== true) return { ok: false, error: { where: 'rpc.confirm_delivery_and_settle_order', message: (r.data && (r.data.message || r.data.error)) || 'Settlement was not successful' } };
        return r;
      },
    },
    messages: {
      list: (orderId) => run('order_messages.list', sb.from('order_messages').select('id,order_id,sender_id,message_text,was_flagged,created_at').eq('order_id', orderId).eq('was_flagged', false).order('created_at')),
      send: (orderId, uid, text) => run('order_messages.send', sb.from('order_messages').insert({ order_id: orderId, sender_id: uid, message_text: text, was_flagged: false }).select().single()),
      // blocked attempts are logged WITHOUT the offending text, e.g. '[blocked:phone]'
      flag: (orderId, uid, reason) => run('order_messages.flag', sb.from('order_messages').insert({ order_id: orderId, sender_id: uid, message_text: '[blocked:' + reason + ']', was_flagged: true })),
      flagged: () => run('order_messages.flagged', sb.from('order_messages').select('id,order_id,sender_id,message_text,created_at').eq('was_flagged', true).order('created_at', { ascending: false }).limit(50)),
      subscribe: (orderId, cb) => sb.channel('msgs-' + orderId + '-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_messages', filter: 'order_id=eq.' + orderId }, (p) => cb(p.new)).subscribe(),
      unsubscribe: (ch) => sb.removeChannel(ch),
    },
    requests: {
      add: (row) => run('custom_requests.add', sb.from('custom_requests').insert(row).select().single()),
      list: () => run('custom_requests_public.list', sb.from('custom_requests_public').select('*').order('created_at', { ascending: false }).limit(30)),
    },
    storage: {
      async upload(orderId, kind, file) {       // kind: 'dispatch' (seller) | 'unboxing' (buyer)
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${orderId}/${kind}/${Date.now()}-${safe}`;
        const r = await run('storage.upload', sb.storage.from('dispatch-proofs').upload(path, file, { contentType: file.type, upsert: false }));
        return r.ok ? { ok: true, data: path } : r;
      },
      async signed(path) {
        if (/^https?:/.test(path)) return { ok: true, data: path };
        const r = await run('storage.signedUrl', sb.storage.from('dispatch-proofs').createSignedUrl(path, 3600));
        return r.ok ? { ok: true, data: r.data.signedUrl } : r;
      },
    },
    realtimeOrders: (cb) => sb.channel('orders-live').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, cb).subscribe(),
  };
  g.DB = DB;
})(window);
