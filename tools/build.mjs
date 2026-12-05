// Assemble the self-contained prototype: src/index.html + src/js/*.js + exports/nsx_na1_web.json
// Usage: node tools/build.mjs   ->  thon-mayo-touge.html (repo root)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const jsDir = path.join(root, 'src/js');
const files = fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();
const model = fs.readFileSync(path.join(root, 'exports/nsx_na1_web.json'), 'utf8');
let js = `const NSX_DATA=${model};\n`;
for (const f of files) js += `\n// ---- ${f}\n` + fs.readFileSync(path.join(jsDir, f), 'utf8');
const out = tpl.replace('/*__GAME_JS__*/', () => `{\n${js}\n}`);
fs.writeFileSync(path.join(root, 'thon-mayo-touge.html'), out);
console.log('built thon-mayo-touge.html', (out.length / 1024).toFixed(1) + ' KiB', files.join(' '));
