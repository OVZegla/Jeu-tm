// Assemble the self-contained game: src/index.html + src/js/*.js + exports/nsx_na1_web.json
// + the three.js renderer (src/r3, bundled by esbuild as a classic IIFE: no module, no network)
// + the Poly Haven asset pack (assets/, listed by assets/manifest.json) embedded as base64 JSON.
// Usage: node tools/build.mjs [--lite]   ->  thon-mayo-touge.html (repo root); --lite skips the realistic renderer
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lite = process.argv.includes('--lite');
const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const jsDir = path.join(root, 'src/js');
const files = fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();
const model = fs.readFileSync(path.join(root, 'exports/nsx_na1_web.json'), 'utf8');
let js = `const NSX_DATA=${model};\n`;
for (const f of files) js += `\n// ---- ${f}\n` + fs.readFileSync(path.join(jsDir, f), 'utf8');

let pre = '';
if (!lite) {
  const b = buildSync({ entryPoints: [path.join(root, 'src/r3/index.js')], bundle: true, format: 'iife', globalName: 'R3LIB', minify: true, target: ['es2020', 'safari15'], write: false, legalComments: 'none' });
  const r3 = b.outputFiles[0].text;
  const adir = path.join(root, 'assets'); const man = JSON.parse(fs.readFileSync(path.join(adir, 'manifest.json'), 'utf8'));
  const list = new Set(['manifest.json']);
  for (const t of Object.values(man.textures)) for (const k of ['diff', 'nor_gl', 'arm']) list.add(t[k]);
  for (const h of Object.values(man.hdr)) list.add(h.file);
  for (const s of Object.values(man.sky)) list.add(s.file);
  for (const i of Object.values(man.impostors)) { list.add(i.albedo); if (i.normal) list.add(i.normal); }
  for (const m of Object.values(man.models)) list.add(m);
  if (man.car) for (const f of Object.values(man.car)) if (typeof f === 'string' && /\.(bin|jpg|png)$/.test(f)) list.add(f);
  const pack = {}; let bytes = 0;
  for (const p of list) { const buf = fs.readFileSync(path.join(adir, p)); bytes += buf.length; pack[p] = buf.toString('base64'); }
  pre = `<script id="tmt-assets" type="application/json">${JSON.stringify(pack)}</script>\n<script>\n${r3.replace(/<\/script/gi, '<\\/script')}\n</script>\n`;
  console.log('r3 bundle', (r3.length / 1024).toFixed(0) + ' KiB', '· assets', list.size, 'files', (bytes / 1048576).toFixed(1) + ' MiB raw');
}
const out = tpl.replace('<script>\n/*__GAME_JS__*/', () => `${pre}<script>\n{\n${js}\n}`);
fs.writeFileSync(path.join(root, 'thon-mayo-touge.html'), out);
console.log('built thon-mayo-touge.html', (out.length / 1048576).toFixed(2) + ' MiB', files.join(' '));
