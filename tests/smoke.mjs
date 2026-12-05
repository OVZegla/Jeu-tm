// Playwright smoke test: load, play, garage, drive, screenshots, console errors
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import path from 'node:path';
const file = 'file://' + path.resolve('thon-mayo-touge.html') + (process.argv[3] || '');
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); }); p.on('pageerror', e => errs.push('pageerror: ' + e.message));
await p.goto(file); await p.waitForFunction(() => window.TMT && window.TMT.G.ready, null, { timeout: 30000 });
console.log(await p.evaluate(() => document.getElementById('tinfo').textContent));
await p.screenshot({ path: out + '/01-title.png' });
await p.click('#play'); await p.waitForTimeout(600);
await p.screenshot({ path: out + '/02-garage.png' });
await p.click('#g-drive'); await p.waitForTimeout(400);
await p.screenshot({ path: out + '/03-drive-start.png' });
console.log('errors:', errs.slice(0, 20));
await b.close();
