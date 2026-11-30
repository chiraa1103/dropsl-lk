const fs = require('fs');
const path = require('path');

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || '';

if (/service_role/i.test(supabaseAnonKey)) {
  console.error('Refusing to embed service_role key in public config.');
  process.exit(1);
}

const outDir = path.join(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });

const content = `window.DROPSL_CONFIG = ${JSON.stringify({
  supabaseUrl,
  supabaseAnonKey,
}, null, 2)};\n`;

fs.writeFileSync(path.join(outDir, 'config.js'), content, 'utf8');
console.log('Generated public/config.js');
