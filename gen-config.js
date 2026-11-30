// Generates public/config.js from environment variables at build time (Vercel) or locally.
// Optional repo-root file config.overrides.json can override STATUS / ESCROW / ROLE values to match your database.
const fs = require('fs'), path = require('path');
const env = process.env;
const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
if (/service_role/i.test(key) || (key.split('.')[1] && (() => { try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString()).role === 'service_role'; } catch (e) { return false; } })())) {
  console.error('REFUSING TO BUILD: that looks like a service_role key. Use the anon/public key only.'); process.exit(1);
}
if (!url || !key) console.warn('WARNING: SUPABASE_URL / SUPABASE_ANON_KEY not set - the app will show a "not configured" screen.');
let overrides = {};
const op = path.join(__dirname, '..', 'config.overrides.json');
if (fs.existsSync(op)) overrides = JSON.parse(fs.readFileSync(op, 'utf8'));
const cfg = { SUPABASE_URL: url, SUPABASE_ANON_KEY: key, SHOW_ROLE_SWITCHER: env.SHOW_ROLE_SWITCHER !== 'false', ...overrides };
fs.writeFileSync(path.join(__dirname, '..', 'public', 'config.js'), 'window.DROPSL_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n');
console.log('public/config.js written (url set: ' + !!url + ', key set: ' + !!key + ')');
