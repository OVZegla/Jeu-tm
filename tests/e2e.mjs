// End-to-end browser checks (Chromium/SwiftShader): play, garage edit + mount, multi-touch drive, drift, night, reload persistence, Canvas 2D fallback
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp'; const URL = 'file://' + path.resolve('thon-mayo-touge.html') + (process.argv[3] || '');
const report = {}; const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const p = await ctx.newPage(); const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('pageerror: ' + e.message));
await p.goto(URL); await p.waitForFunction(() => window.TMT && TMT.G.ready, null, { timeout: 120000 });
report.renderer = await p.evaluate(() => TMT.G.renderer.kind);
await p.click('#play'); await p.waitForTimeout(400);
report.audioState = await p.evaluate(() => TMT.G.audio.ctx ? TMT.G.audio.ctx.state : 'none');
// --- garage: drag fender handle #2 (top) outward/up in profile view, then a bad drag into the tyre, undo, mount
await p.evaluate(() => { TMT.G.manual = true; }); // deterministic frames
const frame = n => p.evaluate(n => { const R = TMT.G.renderer, real = R.render; R.render = () => {}; for (let k = 0; k < n; k++) { if (k === n - 1) R.render = real; TMT.tick(1 / 30); } R.render = real; }, n);
await frame(30);
const hpos = async i => p.evaluate(i => { const h = document.querySelectorAll('#handles .hd')[i]; const r = h.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, n: document.querySelectorAll('#handles .hd').length }; }, i);
const drag = async (i, dx, dy) => { const h = await hpos(i); await p.evaluate(({ h, dx, dy, i }) => {
  const el = document.querySelectorAll('#handles .hd')[i]; const layer = document.getElementById('handles');
  const ev = (t, x, y) => new PointerEvent(t, { pointerId: 11, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: true });
  el.dispatchEvent(ev('pointerdown', h.x, h.y)); for (let k = 1; k <= 8; k++) layer.dispatchEvent(ev('pointermove', h.x + dx * k / 8, h.y + dy * k / 8)); layer.dispatchEvent(ev('pointerup', h.x + dx, h.y + dy)); }, { h, dx, dy, i }); await frame(4); };
const before = await p.evaluate(() => JSON.stringify(TMT.G.save.fender.draft.pointsL));
report.handles = (await hpos(0)).n;
await p.evaluate(() => { const w = document.getElementById('f-w'); w.value = 0.06; w.dispatchEvent(new Event('pointerdown')); w.dispatchEvent(new Event('input')); w.dispatchEvent(new Event('change')); });
await drag(2, 0, -6); await drag(1, 4, -5); await drag(3, -4, -5);
const after = await p.evaluate(() => JSON.stringify(TMT.G.save.fender.draft.pointsL));
report.fenderPointsChanged = before !== after;
report.fenderValidAfterEdit = await p.evaluate(() => TMT.G.fenderCheck.ok);
await frame(2); await shot(p, '10-garage-fender-edit');
await drag(2, 0, 40); // pull the top point into the tyre
report.interferenceDetected = await p.evaluate(() => ({ ok: TMT.G.fenderCheck.ok, msgs: TMT.G.fenderCheck.summary, mountDisabled: document.getElementById('f-mount').disabled }));
await frame(2); await shot(p, '11-garage-interference');
await p.click('#f-undo'); await frame(2);
report.afterUndo = await p.evaluate(() => ({ ok: TMT.G.fenderCheck.ok, mirrorR: JSON.stringify(TMT.G.save.fender.draft.pointsR) === JSON.stringify(TMT.G.save.fender.draft.pointsL) }));
await p.click('#f-mount'); await frame(2);
report.mounted = await p.evaluate(() => !!TMT.G.save.fender.mounted && TMT.G.fMounted.L.idx.length / 3);
await p.click('[data-view="34"]'); await frame(30); await shot(p, '12-garage-34-mounted');
// moteur + châssis
await p.click('[data-tab="moteur"]'); await frame(5);
await p.click('[data-part="admission"]'); await p.click('[data-part="echappement"]'); await p.click('[data-part="ecu"]'); await frame(5);
report.turboBlockedReason = await p.evaluate(() => [...document.querySelectorAll('.part em')].map(e => e.textContent));
await shot(p, '13-garage-moteur');
await p.click('[data-tab="chassis"]'); await frame(3);
await p.evaluate(() => { const l = document.getElementById('c-lsd'); l.value = 0.6; l.dispatchEvent(new Event('input')); l.dispatchEvent(new Event('change')); });
report.cfg = await p.evaluate(() => ({ parts: TMT.G.cfg.parts, lsd: TMT.G.cfg.lsdLock, redline: TMT.G.cfg.redline }));
await shot(p, '14-garage-chassis');
// --- drive: multi-touch (left steer + gas + handbrake simultaneously via distinct pointer ids)
await p.click('#g-drive'); await frame(5);
const tp = async (sel, id, type) => p.evaluate(({ sel, id, type }) => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
  (type === 'pointerdown' ? el : document.getElementById('app')).dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); }, { sel, id, type });
// leave the plaza: gas + steer to reach the road (pure-pursuit helper on top of real touch for the long part)
await tp('#c-gas', 1, 'pointerdown'); await tp('#c-left', 2, 'pointerdown');
await frame(3); report.multiTouch = await p.evaluate(() => ({ state: TMT.G.input.state, read: TMT.G.input.read() }));
await tp('#c-hand', 3, 'pointerdown'); await frame(2);
report.multiTouch3 = await p.evaluate(() => TMT.G.input.read());
await tp('#c-hand', 3, 'pointerup'); await tp('#c-left', 2, 'pointerup'); await tp('#c-gas', 1, 'pointerup'); await frame(1);
report.released = await p.evaluate(() => TMT.G.input.read());
// visibility interruption releases touches
await tp('#c-gas', 4, 'pointerdown'); await p.evaluate(() => { window.dispatchEvent(new Event('blur')); }); report.afterBlur = await p.evaluate(() => TMT.G.input.read());
// place the car on the col straight (sample 140) and drive with scripted inputs through the frame loop
await p.evaluate(() => { const T = TMT.TRACK, k = 110; const s = TMT.G.sim; s.reset(T.xs[k], T.zs[k], Math.atan2(T.tx[k], T.tz[k]), T.ys[k]); s.hintIdx = k; TMT.G.camInit = true; });
const drive = (secs, fn) => p.evaluate(({ secs, fn }) => { const f = new Function('s', 't', 'T', fn); const s = TMT.G.sim; let t = 0; let maxD = 0; const n = Math.round(secs * 30);
  const R = TMT.G.renderer, real = R.render; R.render = () => {}; // simulate without drawing every frame (SwiftShader is CPU-only), draw the last one
  for (let i = 0; i < n; i++) { const inp = f(s, t, TMT.TRACK); TMT.G.input.read = () => inp; if (i === n - 1) R.render = real; TMT.tick(1 / 30); t += 1 / 30; maxD = Math.max(maxD, Math.abs(s.driftAngle * 57.3)); }
  R.render = real;
  return { kmh: +(s.speed * 3.6).toFixed(0), gear: s.gear, rpm: Math.round(s.rpm), drift: +(s.driftAngle * 57.3).toFixed(1), maxDrift: +maxD.toFixed(1), idx: s.hintIdx, lat: +TMT.surfaceAt(s.x, s.z, s.hintIdx).q?.lat.toFixed(2) }; }, { secs, fn });
const PP = `const q=T.query(s.x,s.z,s.hintIdx);const v=s.speed;const k=(q.i+Math.max(4,Math.round((5+v*0.55)/2)))%T.N;let e=Math.atan2(T.xs[k]-s.x,T.zs[k]-s.z)-s.yaw;e=Math.atan2(Math.sin(e),Math.cos(e));let c=0;for(let m=0;m<Math.round((10+v*1.6)/2);m++)c=Math.max(c,Math.abs(T.curv[(q.i+m)%T.N]));const vt=Math.min(40,Math.sqrt(0.85*9.81/Math.max(c,1e-3)));`;
report.climb = await drive(14, PP + `return {steer:Math.max(-1,Math.min(1,e*2.2+s.driftAngle*1.2)),throttle:v<vt-1?1:v<vt?0.3:0,brake:v>vt+2?1:0,hand:0};`);
await shot(p, '20-drive-day-col');
// drift on a straight: handbrake kick + countersteer
await p.evaluate(() => { const T = TMT.TRACK, k = 70; const s = TMT.G.sim; s.reset(T.xs[k], T.zs[k], Math.atan2(T.tx[k], T.tz[k]), T.ys[k]); s.hintIdx = k; const v = 65 / 3.6; s.u = v; s.wF = [v / s.c.rF, v / s.c.rF]; s.wA = v / s.c.rR; s.gear = v > 10 ? 2 : 1; TMT.G.camInit = true; });
report.drift = await drive(3.2, `if(t<0.5)return{steer:0.7,throttle:0.6,brake:0,hand:0};if(t<0.75)return{steer:0.7,throttle:1,brake:0,hand:1};const a=s.driftAngle*57.3;return{steer:Math.max(-1,Math.min(1,a*0.9/33)),throttle:Math.abs(a)>30?0.5:1,brake:0,hand:0};`);
await shot(p, '21-drive-drift');
await p.evaluate(() => TMT.resetOnRoad()); await frame(2);
report.afterReset = await p.evaluate(() => ({ lat: +TMT.surfaceAt(TMT.G.sim.x, TMT.G.sim.z, TMT.G.sim.hintIdx).q.lat.toFixed(2), kmh: TMT.G.sim.speed }));
// night
await p.click('#b-night'); await frame(90);
// restart at the foot of the col, uphill, for the night climb
await p.evaluate(() => { const T = TMT.TRACK, k = 110; const s = TMT.G.sim; s.reset(T.xs[k], T.zs[k], Math.atan2(T.tx[k], T.tz[k]), T.ys[k]); s.hintIdx = k; const v = 0; s.u = v; s.wF = [v / s.c.rF, v / s.c.rF]; s.wA = v / s.c.rR; s.gear = v > 10 ? 2 : 1; TMT.G.camInit = true; });
report.climbNight = await drive(10, PP + `return {steer:Math.max(-1,Math.min(1,e*2.2+s.driftAngle*1.2)),throttle:v<vt-1?1:v<vt?0.3:0,brake:v>vt+2?1:0,hand:0};`);
report.night = await p.evaluate(() => ({ nightT: TMT.G.nightT, popup: TMT.G.popup }));
await shot(p, '22-drive-night-headlights');
await p.click('#b-pause'); await shot(p, '23-pause'); await p.click('#p-resume');
// back to the garage
await p.click('#b-garage'); await frame(10);
report.modeAfterGarage = await p.evaluate(() => TMT.G.mode);
// --- reload: persistence
const saved = await p.evaluate(() => localStorage.getItem('tmt.save.v1'));
await p.reload(); await p.waitForFunction(() => window.TMT && TMT.G.ready, null, { timeout: 120000 });
report.persisted = await p.evaluate(() => ({ mounted: !!TMT.G.save.fender.mounted, parts: TMT.G.save.setup.parts, lsd: TMT.G.save.setup.lsd, night: TMT.G.save.settings.night, draftEditable: TMT.G.fDraft.L.idx.length > 0 }));
report.saveBytes = saved && saved.length;
// --- storage refused: game still usable
const p2 = await ctx.newPage(); await p2.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } }); });
const errs2 = []; p2.on('pageerror', e => errs2.push(e.message));
await p2.goto(URL); await p2.waitForFunction(() => window.TMT && TMT.G.ready, null, { timeout: 120000 }); await p2.click('#play'); await p2.waitForTimeout(300); await p2.click('#g-drive'); await p2.waitForTimeout(300);
report.noStorage = { storageOK: await p2.evaluate(() => TMT.G.storageOK), mode: await p2.evaluate(() => TMT.G.mode), info: await p2.evaluate(() => document.getElementById('tinfo').textContent), errors: errs2 };
// --- Canvas 2D fallback
const p3 = await ctx.newPage(); const errs3 = []; p3.on('pageerror', e => errs3.push(e.message));
await p3.goto(URL + '#canvas2d'); await p3.waitForFunction(() => window.TMT && TMT.G.ready, null, { timeout: 120000 });
await p3.click('#play'); await p3.waitForTimeout(500); await p3.screenshot({ path: `${OUT}/30-canvas2d-garage.png` });
await p3.click('#g-drive'); await p3.evaluate(() => { const T = TMT.TRACK, k = 300; const s = TMT.G.sim; s.reset(T.xs[k], T.zs[k], Math.atan2(T.tx[k], T.tz[k]), T.ys[k]); s.hintIdx = k; TMT.G.camInit = true; }); await p3.waitForTimeout(1500);
await p3.screenshot({ path: `${OUT}/31-canvas2d-drive.png` });
report.canvas2d = { kind: await p3.evaluate(() => TMT.G.renderer.kind), fps: await p3.evaluate(() => Math.round(TMT.G.fps)), errors: errs3 };
// --- portrait prompt
const p4 = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await p4.goto(URL); await p4.waitForTimeout(800);
report.portraitPrompt = await p4.evaluate(() => getComputedStyle(document.getElementById('rotate')).display);
await p4.screenshot({ path: `${OUT}/32-portrait.png` });
report.consoleErrors = errs;
console.log(JSON.stringify(report, null, 1));
await b.close();
