// ---------- application
const SAVE_KEY = 'tmt.save.v1';
function defaultSave() {
  return {
    v: 1, paint: 'rouge', setup: { parts: [], tyres: 'origine', final: BASE.final, lsd: BASE.lsdLock, abs: true, steerAid: true },
    fender: { draft: defaultFender(), mounted: null }, tests: [],
    settings: { auto: true, steer: 'buttons', quality: 1, render: 'auto', cam: 'chase', tele: false, vol: 0.8, night: false, smoke: 1 },
  };
}
function validFender(f) {
  return f && f.v === FENDER_FORMAT && Array.isArray(f.pointsL) && f.pointsL.length === 5 && Array.isArray(f.pointsR) && f.pointsR.length === 5 &&
    [...f.pointsL, ...f.pointsR].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) && ['width', 'bulge', 'height', 'lip'].every(k => Number.isFinite(f[k]));
}
function loadSave() {
  const d = defaultSave(); let ok = true, raw = null;
  try { const ls = window.localStorage; raw = ls.getItem(SAVE_KEY); if (raw) { try { JSON.parse(raw); } catch (e) { raw = ls.getItem(SAVE_KEY + '.bak'); } } }
  catch (e) { ok = false; }
  if (raw) {
    try {
      const s = JSON.parse(raw);
      if (s && s.v === 1) {
        if (PAINTS.some(p => p.id === s.paint)) d.paint = s.paint;
        if (s.setup) Object.assign(d.setup, s.setup); d.setup.parts = (d.setup.parts || []).filter(id => PARTS[id]);
        if (s.fender) { if (validFender(s.fender.draft)) d.fender.draft = s.fender.draft; d.fender.mounted = validFender(s.fender.mounted) ? s.fender.mounted : null; }
        if (s.settings) Object.assign(d.settings, s.settings);
        if (Array.isArray(s.tests)) d.tests = s.tests.slice(-8);
      }
    } catch (e) { /* corrupted: defaults */ }
  }
  return { save: d, ok };
}

const G = (() => {
  const L = loadSave();
  return { save: L.save, storageOK: L.ok, mode: 'title', paused: false, cam: new Camera(), audio: new EngineAudio(), nightT: L.save.settings.night ? 1 : 0, popup: 0, particles: [], time: 0, frames: 0, fps: 0, tests: L.save.tests, manual: false };
})();

G.persist = (quiet) => {
  try {
    const ls = window.localStorage; const s = JSON.stringify(G.save); const prev = ls.getItem(SAVE_KEY);
    ls.setItem(SAVE_KEY, s); if (prev && prev !== s) ls.setItem(SAVE_KEY + '.bak', prev); G.storageOK = true;
  } catch (e) { G.storageOK = false; if (!quiet) toast('Stockage refusé : réglages gardés pour cette session'); }
  const el = $('savestate'); if (el) el.textContent = G.storageOK ? 'Sauvegardé sur l’appareil' : 'Sauvegarde indisponible';
};
G.applySetup = () => {
  G.cfg = computeConfig(G.save.setup);
  if (G.sim) { G.sim.setConfig(G.cfg); G.sim.auto = G.save.settings.auto; }
  G.rebuildFenders(); G.persist(true);
};
G.applyPaint = () => {
  const p = (PAINTS.find(x => x.id === G.save.paint) || PAINTS[0]).c;
  repaint(CAR.body, p); repaint(CAR.popupL, p); repaint(CAR.popupR, p); G.rebuildFenders();
};
G.fenderCache = {};
G.rebuildFenders = () => {
  const paint = (PAINTS.find(x => x.id === G.save.paint) || PAINTS[0]).c;
  const tyre = { outerX: G.cfg.trackF / 2 + G.cfg.tyreWF / 2 * Math.cos(G.cfg.steerMax) + CAR.geo.rf * 0.35 * Math.sin(G.cfg.steerMax) };
  const mk = (f, key, bad) => {
    const sig = JSON.stringify(f) + paint.join() + (bad ? [...bad].join() : '');
    const c = G.fenderCache[key]; if (c && c.sig === sig) return c;
    try { const L = buildFenderMesh(f, 1, paint, bad).build(key + 'L'), R = buildFenderMesh(f, -1, paint, bad).build(key + 'R'); const out = { sig, L, R, f: cloneFender(f) }; if (c && c.L.gl) { out.L.gl = c.L.gl; out.R.gl = c.R.gl; } G.fenderCache[key] = out; return out; }
    catch (e) { console.warn('fender rebuild failed, keeping last valid', e); if (c) { G.save.fender[key === 'draft' ? 'draft' : 'mounted'] = cloneFender(c.f); } return c; }
  };
  G.fenderCheck = validateFender(G.save.fender.draft, tyre);
  G.fDraft = mk(G.save.fender.draft, 'draft', G.fenderCheck.bad);
  G.fMounted = G.save.fender.mounted ? mk(G.save.fender.mounted, 'mounted', null) : null;
};

// ---------- renderer selection (WebGL, else Canvas 2D perspective)
// order: realistic three.js (WebGL2 + embedded Poly Haven pack) -> simple WebGL1 -> Canvas 2D
const RENDER_NAMES = { three: 'Réaliste (three.js WebGL2, PBR)', webgl: 'WebGL simple', canvas2d: 'Canvas 2D (repli)' };
function pickRenderer(skipThree) {
  const h = location.hash; const want = h === '#canvas2d' ? 'canvas2d' : h === '#webgl' ? 'webgl' : G.save.settings.render;
  const gl = $('gl'), c2 = $('c2d'); let r = null, why = G.renderWhy || '';
  if (want === 'auto' && !skipThree) {
    if (typeof R3LIB === 'undefined') why = 'moteur réaliste absent de ce fichier';
    else try { r = new R3LIB.R3(gl, { TRACK, ROAD, PLAZA, TERRAIN, inPlaza, rng, quality: G.save.settings.quality, nsx: decodeNSX(NSX_DATA), geo: CAR.geo }); } catch (e) { why = e.message; r = null; }
  }
  if (!r && want !== 'canvas2d') { try { r = new GLRenderer(gl); } catch (e) { why = e.message; r = null; } }
  if (!r) r = new Canvas2DRenderer(c2);
  gl.classList.toggle('hidden', r.kind !== 'webgl'); c2.classList.toggle('hidden', r.kind !== 'canvas2d');
  G.renderer = r; G.renderWhy = why; resize();
}
function fallbackRenderer(err) { // realistic renderer failed while loading: drop it, keep playing with the simple one
  console.warn('rendu réaliste indisponible', err); G.renderWhy = 'rendu réaliste indisponible : ' + (err && err.message || err);
  if (G.renderer && G.renderer.destroy) G.renderer.destroy(); pickRenderer(true); buildLegacyWorld();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight; const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const q = G.save.settings.quality; const kind = G.renderer && G.renderer.kind; const scale = kind === 'canvas2d' ? Math.min(1, dpr) * [0.45, 0.6, 0.8][q] : kind === 'three' ? dpr * [0.5, 0.7, 0.9][q] : dpr * [0.55, 0.75, 1][q];
  if (G.renderer) G.renderer.resize(Math.max(64, Math.round(w * scale)), Math.max(64, Math.round(h * scale)));
  G.cam.aspect = w / h;
  const portrait = h > w && Math.min(w, h) < 900; $('rotate').classList.toggle('need', portrait);
  if (portrait && G.mode === 'drive' && !G.paused) setPause(true);
}

// ---------- world
function buildLegacyWorld() { // meshes for the simple WebGL / Canvas 2D renderers
  if (G.world) return;
  G.world = buildWorld(G.save.settings.quality); G.sky = buildSky(); G.room = buildGarageRoom();
  G.worldItems = [];
  for (const m of G.world.opaque) {
    const layer = m.name.startsWith('terrain') ? 1 : (m.name.startsWith('road') || m.name.startsWith('lines')) ? 2 : 3;
    G.worldItems.push({ mesh: m, layer, cull: m.name.startsWith('trees') || m.name.startsWith('garage') || m.name === 'village' });
  }
  for (const m of G.world.far) G.worldItems.push({ mesh: m, layer: 0, far2d: 4000 });
}
function buildAll() {
  if (G.renderer.kind !== 'three') buildLegacyWorld();
  G.cfg = computeConfig(G.save.setup); G.sim = new CarSim(G.cfg); G.sim.events = []; G.sim.auto = G.save.settings.auto;
  G.applyPaint(); G.rebuildFenders();
  spawnAtGarage();
}
function spawnAtGarage() { const s = G.sim; s.setConfig(G.cfg); s.reset(GARAGE_POS.x, GARAGE_POS.z, GARAGE_POS.yaw, 0); s.hintIdx = -1; G.camInit = true; G.timing = { t0: null, lapStart: null, lastI: -1, seen: 0 }; }
function resetOnRoad() {
  const s = G.sim; if (inPlaza(s.x, s.z)) { spawnAtGarage(); return; }
  const q = TRACK.query(s.x, s.z, s.hintIdx); const k = q.i; let yaw = Math.atan2(TRACK.tx[k], TRACK.tz[k]);
  if (Math.cos(yaw - s.yaw) < 0) yaw = wrapAngle(yaw + Math.PI);
  const lat = clamp(q.lat, -1.8, 1.8) || (Math.cos(yaw - Math.atan2(TRACK.tx[k], TRACK.tz[k])) > 0 ? -1.8 : 1.8);
  const x = TRACK.xs[k] + TRACK.tz[k] * lat, z = TRACK.zs[k] - TRACK.tx[k] * lat; const gear = s.gear;
  s.reset(x, z, yaw, TRACK.ys[k]); s.hintIdx = k; s.gear = Math.max(1, Math.min(2, gear)); G.camInit = true; G.timing.t0 = null; G.timing.lapStart = null;
  toast('Remise en piste');
}

// ---------- lighting presets
const DAY = { sunDir: norm3([0.45, 0.75, 0.35]), sunCol: [1.15, 1.08, 0.95], sky: [0.5, 0.58, 0.7], ground: [0.3, 0.28, 0.24], fog: [0.66, 0.74, 0.84], fogDen: 0.0013, zenith: [0.24, 0.44, 0.78], horizon: [0.72, 0.8, 0.9], stars: 0 };
const NIGHT = { sunDir: norm3([-0.3, 0.75, -0.45]), sunCol: [0.1, 0.12, 0.2], sky: [0.045, 0.06, 0.1], ground: [0.015, 0.015, 0.02], fog: [0.02, 0.03, 0.055], fogDen: 0.0032, zenith: [0.005, 0.01, 0.03], horizon: [0.035, 0.05, 0.09], stars: 1 };
const INDOOR = { sunDir: norm3([0.2, 1, 0.3]), sunCol: [0.75, 0.73, 0.7], sky: [0.42, 0.44, 0.5], ground: [0.22, 0.22, 0.24], fog: [0.06, 0.09, 0.16], fogDen: 0.0001, zenith: [0.06, 0.09, 0.16], horizon: [0.06, 0.09, 0.16], stars: 0 };
function norm3(v) { const l = Math.hypot(...v); return v.map(x => x / l); }
function mixLight(a, b, t) { const o = {}; for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t); o.sunDir = norm3(o.sunDir); return o; }

// ---------- car drawing
const carOriginOffset = () => -CAR.geo.wb / 2 + G.cfg.frontWeight * CAR.geo.wb; // CG z in model space (negative = behind the mid-wheelbase)
function carMatrix(s, garage) {
  if (garage) return M4.trs(0, 0, 0, 0, 0, 0);
  const cgz = carOriginOffset(); const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  return M4.trs(s.x - fx * cgz, s.y + 0.01, s.z - fz * cgz, s.yaw, -s.groundPitch + s.pitch, s.groundRoll + s.roll);
}
function carItems(s, garage, fender) {
  const M = carMatrix(s, garage); const out = [{ mesh: CAR.body, model: M, cull: true, layer: 3 }];
  const ang = -G.popup * 82 * DEG;
  for (const p of [CAR.popupL, CAR.popupR]) out.push({ mesh: p, model: M4.mul(M, M4.trs(p.pivot[0], p.pivot[1], p.pivot[2], 0, ang, 0)), layer: 3 });
  const g = CAR.geo; const st = garage ? (G.garageSteer || 0) : s.steerAng; const sp = garage ? [0, 0, 0, 0] : s.spin;
  const W = [[g.tf / 2, g.rf, g.zf, st, sp[0], 1, CAR.wheelF], [-g.tf / 2, g.rf, g.zf, st, sp[1], -1, CAR.wheelF], [g.tr / 2, g.rr, g.zr, 0, sp[2], 1, CAR.wheelR], [-g.tr / 2, g.rr, g.zr, 0, sp[3], -1, CAR.wheelR]];
  for (const w of W) out.push({ mesh: w[6], model: M4.mul(M, M4.trs(w[0], w[1], w[2], w[3], w[4], 0, w[5])), cull: true, layer: 3 });
  if (fender) { out.push({ mesh: fender.L, model: M, layer: 3 }); out.push({ mesh: fender.R, model: M, layer: 3 }); }
  return out;
}

// ---------- alpha quads (shadow + smoke)
const AQ = { data: new Float32Array(260 * 42), n: 0 };
function aquad(p0, p1, p2, p3, c) {
  if (AQ.n >= 260) return; const d = AQ.data; let o = AQ.n * 42;
  for (const p of [p0, p1, p2, p0, p2, p3]) { d[o++] = p[0]; d[o++] = p[1]; d[o++] = p[2]; d[o++] = c[0]; d[o++] = c[1]; d[o++] = c[2]; d[o++] = c[3]; }
  AQ.n++;
}
function buildAlpha(s, cam, garage) {
  AQ.n = 0;
  // blob shadow
  const M = carMatrix(s, garage); const P = (x, z) => M4.xform(M, x, 0.03, z);
  aquad(P(1.0, 2.3), P(-1.0, 2.3), P(-1.0, -2.35), P(1.0, -2.35), [0, 0, 0, garage ? 0.5 : lerp(0.45, 0.3, G.nightT)]);
  if (garage) return;
  // smoke billboards
  const r = [cam.view[0], cam.view[4], cam.view[8]], u = [cam.view[1], cam.view[5], cam.view[9]];
  const lit = lerp(0.78, 0.22, G.nightT);
  for (const p of G.particles) {
    const a = p.life / p.max; const sz = p.size * (1.6 - a); const al = Math.min(0.35, a * 0.5) * (G.save.settings.smoke ? 1 : 0);
    const Q = (i, j) => [p.x + (r[0] * i + u[0] * j) * sz, p.y + (r[1] * i + u[1] * j) * sz, p.z + (r[2] * i + u[2] * j) * sz];
    aquad(Q(-1, -1), Q(1, -1), Q(1, 1), Q(-1, 1), [lit, lit, lit * 1.02, al]);
  }
}
function updateParticles(dt) {
  const s = G.sim; const ps = G.particles; const M = carMatrix(s, false); const dens = [0.4, 0.8, 1][G.save.settings.quality];
  if (G.save.settings.smoke && s.speed > 1.5) for (const k of [2, 3]) {
    const sl = s.smoke[k]; if (sl < 4.5 || s.surface && s.surface.kind === 'herbe') continue;
    G.smokeAcc = (G.smokeAcc || 0) + dt * clamp((sl - 4) * 6, 0, 60) * dens;
    while (G.smokeAcc > 1 && ps.length < 150) {
      G.smokeAcc -= 1; const w = s.W[k]; const lp = M4.xform(M, (k === 2 ? 1 : -1) * CAR.geo.tr / 2, 0.15, CAR.geo.zr);
      ps.push({ x: lp[0], y: lp[1], z: lp[2], vx: (Math.random() - 0.5) * 1.5, vy: 0.6 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 1.5, life: 1.6, max: 1.6, size: 0.6 + Math.random() * 0.4 });
    }
  }
  for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.life -= dt; if (p.life <= 0) { ps.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 0.98; p.vz *= 0.98; p.vy *= 0.99; p.size += dt * 0.9; }
}

// ---------- cameras
function updateDriveCamera(dt) {
  const s = G.sim, cam = G.cam; const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); cam.shiftX = 0;
  const pos = M4.xform(carMatrix(s, false), 0, 0, 0);
  if (G.save.settings.cam === 'capot') {
    const M = carMatrix(s, false); cam.eye = M4.xform(M, 0, 1.08, 0.35); cam.target = M4.xform(M, 0, 0.95, 12); cam.fov = 68 * DEG; return;
  }
  let dx = fx, dz = fz; const sp = s.speed;
  if (sp > 3) { const vx = (fx * s.u + Math.cos(s.yaw) * s.v) / sp, vz = (fz * s.u - Math.sin(s.yaw) * s.v) / sp; const k = clamp((sp - 3) / 8, 0, 1) * 0.45; dx = lerp(fx, vx, k); dz = lerp(fz, vz, k); const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
  if (s.gear === -1 && s.u < -1) { dx = fx; dz = fz; }
  const dist = 5.6 + sp * 0.02, hgt = 1.7;
  const want = [pos[0] - dx * dist, pos[1] + hgt, pos[2] - dz * dist];
  if (G.camInit || !G.camPos) { G.camPos = want.slice(); G.camInit = false; }
  const k = Math.min(1, dt * 7); for (let i = 0; i < 3; i++) G.camPos[i] += (want[i] - G.camPos[i]) * k;
  const ground = surfaceAt(G.camPos[0], G.camPos[2], s.hintIdx).y; G.camPos[1] = Math.max(G.camPos[1], ground + 0.7);
  const shake = s.impact * 0.15; cam.eye = [G.camPos[0] + (Math.random() - 0.5) * shake, G.camPos[1] + (Math.random() - 0.5) * shake, G.camPos[2]];
  cam.target = [pos[0] + fx * 2.0, pos[1] + 0.9, pos[2] + fz * 2.0]; cam.fov = (60 + clamp(sp * 0.25, 0, 12)) * DEG;
}

// ---------- HUD
const miniCtx = $('mini').getContext('2d');
function drawMini() {
  const c = miniCtx, W = 300, s = G.sim; c.clearRect(0, 0, W, W); c.save(); c.beginPath(); c.arc(W / 2, W / 2, W / 2 - 2, 0, TAU); c.clip();
  const sc = 0.55; c.translate(W / 2, W / 2 + 40); c.rotate(s.yaw - Math.PI); c.scale(-sc, sc); c.translate(-s.x, -s.z);
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 22; c.beginPath(); for (let k = 0; k <= TRACK.N; k += 2) { const i = k % TRACK.N; k ? c.lineTo(TRACK.xs[i], TRACK.zs[i]) : c.moveTo(TRACK.xs[i], TRACK.zs[i]); } c.stroke();
  c.strokeStyle = '#c9d3e2'; c.lineWidth = 9; c.stroke();
  c.fillStyle = '#f5c400'; c.fillRect(PLAZA.x0 + 4, PLAZA.z0, PLAZA.x1 - PLAZA.x0 - 4, PLAZA.z1 - PLAZA.z0);
  c.restore();
  c.fillStyle = '#f5c400'; c.beginPath(); c.moveTo(W / 2, W / 2 + 40 - 22); c.lineTo(W / 2 + 14, W / 2 + 40 + 12); c.lineTo(W / 2, W / 2 + 40 + 4); c.lineTo(W / 2 - 14, W / 2 + 40 + 12); c.closePath(); c.fill();
  c.fillStyle = '#fff'; c.font = 'bold 26px -apple-system,sans-serif'; c.textAlign = 'center';
  const nAng = s.yaw - Math.PI; c.fillText('N', W / 2 + Math.sin(-nAng) * (W / 2 - 26) * -1, W / 2 - Math.cos(nAng) * (W / 2 - 26) * 1 + 9);
}
function updateHUD() {
  const s = G.sim; const kmh = Math.abs(s.u) * 3.6;
  $('spd').firstChild.nodeValue = Math.round(kmh);
  $('gear').textContent = s.gear === -1 ? 'R' : s.gear === 0 ? 'N' : s.gear;
  const tc = $('tcs'); tc.className = !G.cfg.tcs ? 'off' : s.tcsActive ? 'on' : '';
  $('rpmbar').firstChild.style.width = clamp(s.rpm / G.cfg.redline * 100, 0, 100) + '%';
  const da = Math.abs(s.driftAngle / DEG); const dr = $('drift');
  if (da > 12 && kmh > 20) { dr.textContent = `Dérive ${Math.round(da)}°`; dr.style.opacity = 1; } else dr.style.opacity = 0;
  const atGarage = inPlaza(s.x, s.z) && s.speed < 4 && s.x > 8; $('enter').classList.toggle('hidden', !atGarage);
  if (G.frames % 3 === 0) drawMini();
  if (G.save.settings.tele) {
    const f = k => fmt(s.Fz[k] / 1000, 2), sl = k => fmt(s.slip[k], 2), sa = k => fmt(s.slipAng[k] / DEG, 1);
    $('tele').textContent = `régime ${fmt(s.rpm)} tr/min  rapport ${s.gear}  ${fmt(kmh)} km/h\nangle de dérive ${fmt(s.driftAngle / DEG, 1)}°  lacet ${fmt(s.r / DEG)}°/s\ngaz ${fmt(s.load, 1)}  embrayage ${s.clutch > 0.02 ? 'patine' : 'serré'}${G.cfg.turbo ? `  boost ${fmt(s.boost, 2)} bar` : ''}\n        AVG    AVD    ARG    ARD\ncharge  ${f(0)}  ${f(1)}  ${f(2)}  ${f(3)} kN\nglis.   ${sl(0)}  ${sl(1)}  ${sl(2)}  ${sl(3)}\nangle   ${sa(0)}  ${sa(1)}  ${sa(2)}  ${sa(3)}°\nsol ${s.surface ? s.surface.kind : '-'}  LSD ${fmt(G.cfg.lsdLock * 100)} %  pont ${fmt(G.cfg.final, 3)}`;
  }
}
function setupLabel() {
  const s = G.save.setup; const parts = s.parts.map(p => ({ admission: 'Adm', echappement: 'Éch', ecu: 'ECU', turbo: 'Turbo' }[p])).join('+') || 'Origine';
  return `${parts} · LSD ${fmt((s.lsd ?? BASE.lsdLock) * 100)} % · pont ${fmt(s.final || BASE.final, 2)} · ${TYRES[G.cfg.tyres].name}`;
}
function recordTest(kind, v) {
  const label = setupLabel(); let t = G.tests[G.tests.length - 1];
  if (!t || t.label !== label) { t = { label }; G.tests.push(t); if (G.tests.length > 8) G.tests.shift(); }
  if (kind === 't100') t.t100 = t.t100 ? Math.min(t.t100, v) : v; else t.lap = t.lap ? Math.min(t.lap, v) : v;
  G.save.tests = G.tests; G.persist(true);
}
function updateTiming(dt) {
  const s = G.sim, T = G.timing; const v = s.u;
  if (s.speed < 0.3) { T.t0 = null; T.armed = true; }
  else if (T.armed && v > 0.3) { T.armed = false; T.t0 = 0; T.clean = true; }
  if (T.t0 !== null) { T.t0 += dt; if (s.input.brake > 0) T.clean = false; if (v >= 100 / 3.6) { if (T.clean) { recordTest('t100', T.t0); toast(`0-100 km/h : ${fmt(T.t0, 2)} s`); } T.t0 = null; } if (T.t0 > 30) T.t0 = null; }
  if (s.hintIdx >= 0 && !inPlaza(s.x, s.z)) {
    const i = s.hintIdx, N = TRACK.N; if (T.lastI >= 0) {
      const d = i - T.lastI;
      if (T.lastI > N - 40 && i < 40) { if (T.lapStart !== null && T.seen > N * 0.85) { const lap = G.time - T.lapStart; recordTest('lap', lap); toast(`Tour : ${fmt(lap, 1)} s`); } T.lapStart = G.time; T.seen = 0; }
      else if (d > 0 && d < 20) T.seen += d;
    }
    T.lastI = i;
  }
}

// ---------- modes
function show(id, on) { $(id).classList.toggle('hidden', !on); }
function setMode(m) {
  G.mode = m; show('title', m === 'title'); show('hud', m === 'drive'); show('garage', m === 'garage');
  if (m === 'garage') { Garage.open(); G.particles.length = 0; }
  if (m === 'drive') { applyControlLayout(); G.camInit = true; }
  G.input.releaseAll();
}
function applyControlLayout() {
  const st = G.save.settings; const pad = st.steer === 'glisser';
  show('c-left', !pad); show('c-right', !pad); show('c-pad', pad); show('c-up', !st.auto); show('c-down', !st.auto); show('tele', st.tele);
  $('b-night').innerHTML = G.save.settings.night ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/></svg>';
}
function setPause(p) {
  G.paused = p; show('pause', p); G.input.releaseAll();
  if (p) { G.audio.suspend(); buildPauseMenu(); } else { G.audio.start(); G.audio.resume(); }
}
function toggleNight() { G.save.settings.night = !G.save.settings.night; G.persist(true); applyControlLayout(); toast(G.save.settings.night ? 'Nuit : phares allumés' : 'Jour'); }
function buildPauseMenu() {
  const st = G.save.settings;
  const seg = (key, opts) => `<div class="seg" data-set="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(st[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  $('pgrid').innerHTML = [
    ['Boîte', seg('auto', [[true, 'Auto'], [false, 'Manuelle']])], ['Direction', seg('steer', [['buttons', 'Boutons'], ['glisser', 'Glisser']])],
    ['Caméra', seg('cam', [['chase', 'Poursuite'], ['capot', 'Capot']])], ['Heure', seg('night', [[false, 'Jour'], [true, 'Nuit']])],
    ['Qualité 3D', seg('quality', [[0, 'Légère'], [1, 'Standard'], [2, 'Haute']])], ['Rendu', seg('render', [['auto', 'Réaliste'], ['webgl', 'Simple'], ['canvas2d', 'Canvas 2D']])],
    ['Fumée', seg('smoke', [[1, 'Oui'], [0, 'Non']])], ['Télémétrie', seg('tele', [[false, 'Non'], [true, 'Oui']])],
    ['Volume', `<input type="range" id="p-vol" min="0" max="1" step="0.05" value="${st.vol}" style="width:46%;accent-color:#f5c400">`],
  ].map(([l, c]) => `<div class="mrow"><span>${l}</span>${c}</div>`).join('');
  for (const sg of document.querySelectorAll('#pgrid [data-set]')) for (const b of sg.querySelectorAll('button')) b.onclick = () => {
    const key = sg.dataset.set; let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v;
    const prevQ = st.quality, prevR = st.render; st[key] = v; G.persist(true);
    if (key === 'auto') { G.sim.auto = v; if (v && G.sim.gear === 0) G.sim.gear = 1; }
    if (key === 'quality' && v !== prevQ) { resize(); toast('Résolution appliquée (ombres et densité de forêt au prochain lancement)'); }
    if (key === 'render' && v !== prevR) toast('Mode de rendu appliqué au prochain lancement de la page');
    applyControlLayout(); buildPauseMenu();
  };
  $('p-vol').oninput = e => { st.vol = +e.target.value; G.audio.setVolume(st.vol); G.persist(true); };
  $('pinfo').textContent = `Rendu : ${RENDER_NAMES[G.renderer.kind]}${G.renderWhy ? ' — ' + G.renderWhy : ''}${G.renderer.kind === 'three' ? ' · Textures, HDRI, arbres, rochers et accessoires : Poly Haven (CC0)' : ''} · Modèle : NSX NA1 Blender ${G.renderer.carTris ? 'HD' : 'léger'} (${G.renderer.carTris || CAR.tris} triangles, ${CAR.source}) · Son : synthèse (approximation, pas un enregistrement C30A) · Clavier : flèches/ZQSD, Espace frein à main, R remise en piste, N nuit, P pause, E/C rapports (boîte manuelle), T télémétrie.`;
}

// ---------- frame
function frame(now) {
  requestAnimationFrame(frame);
  if (G.manual) return;
  const t = now / 1000; let dt = G.last ? Math.min(0.1, t - G.last) : 0.016; G.last = t;
  tick(dt);
}
function tick(dt) {
  G.frames++; G.fpsAcc = (G.fpsAcc || 0) + dt; G.fpsN = (G.fpsN || 0) + 1; if (G.fpsAcc > 0.5) { G.fps = G.fpsN / G.fpsAcc; G.fpsAcc = 0; G.fpsN = 0; $('fps').textContent = G.mode === 'title' ? '' : `${Math.round(G.fps)} i/s · ${G.renderer.kind} · ${G.renderer.stats.tris} tri`; }
  if (G.mode === 'title' || !G.sim) return;
  const s = G.sim;
  // day / night blend + pop-ups
  const nightTarget = G.mode === 'garage' ? 0 : G.save.settings.night ? 1 : 0; G.nightT += clamp(nightTarget - G.nightT, -dt * 0.8, dt * 0.8);
  const lightsOn = G.mode === 'garage' ? Garage.lights : G.nightT > 0.35;
  G.popup = clamp(G.popup + (lightsOn ? dt : -dt) * 1.6, 0, 1);
  if (G.mode === 'drive' && !G.paused) {
    // pedals from buttons are on/off: ramp them like a foot would (0 -> 100 % in ~0.3 s), release faster
    const inp = G.input.read(); s.input.steer = inp.steer; s.input.hand = inp.hand;
    s.input.throttle = clamp(s.input.throttle + clamp(inp.throttle - s.input.throttle, -dt * 6, dt * 3.3), 0, 1);
    s.input.brake = clamp(s.input.brake + clamp(inp.brake - s.input.brake, -dt * 8, dt * 5), 0, 1);
    const h = 1 / 240; G.acc = (G.acc || 0) + dt; let n = 0; while (G.acc >= h && n < 30) { s.step(h); G.acc -= h; n++; } if (n >= 30) G.acc = 0;
    G.time += dt; updateTiming(dt); updateParticles(dt);
    for (const ev of s.events.splice(0)) { if (ev === 'bov') G.audio.blowoff(); if (ev === 'hit') G.audio.thump(s.impact); }
    updateDriveCamera(dt); updateHUD();
  }
  if (G.mode === 'garage') { Garage.camera(G.cam, dt); }
  // audio
  const parts = G.save.setup.parts;
  const slipMax = Math.max(Math.abs(s.smoke[2]), Math.abs(s.smoke[3]), Math.abs(s.smoke[0]) * 0.7);
  if (G.mode === 'drive' && !G.paused) G.audio.update({ rpm: s.rpm, load: s.load, speed: s.speed, slip: s.surface && s.surface.kind === 'herbe' ? 0 : slipMax, vtec: G.cfg.vtec, intake: parts.includes('admission'), exhaust: parts.includes('echappement'), profile: parts.includes('turbo') ? 'turbo' : parts.length ? 'prepa' : 'origine', turbo: !!G.cfg.turbo, boost: s.boost, cut: s.revCut > 0 });
  else if (G.mode === 'garage') G.audio.update({ rpm: G.cfg.idle, load: 0, speed: 0, slip: 0, vtec: G.cfg.vtec, intake: false, exhaust: parts.includes('echappement'), profile: 'origine', turbo: false, boost: 0 });
  render();
}
function render() {
  const s = G.sim, cam = G.cam; cam.update(); if (cam.shiftX) { cam.proj[8] = cam.shiftX; cam.vp = M4.mul(cam.proj, cam.view); }
  if (G.renderer.kind === 'three') { renderThree(s, cam); if (G.mode === 'garage') Garage.updateHandles(false); return; }
  let light, items;
  if (G.mode === 'garage') {
    light = { ...INDOOR, tail: 0.15, head: Garage.lights ? 1.0 : 0, night: 0, lamp: 1.0, hlOn: 0, hl0: [0, 0, 0], hl1: [0, 0, 0], hld: [0, 0, 1] };
    items = [{ mesh: G.room, always: true, layer: 1 }, ...carItems(s, true, G.fDraft)];
  } else {
    light = mixLight(DAY, NIGHT, G.nightT);
    const M = carMatrix(s, false); const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    light.hl0 = M4.xform(M, 0.6, 0.72, 2.0); light.hl1 = M4.xform(M, -0.6, 0.72, 2.0); light.hld = norm3([fx, -0.07, fz]);
    light.hlOn = G.popup > 0.8 ? 1 : 0; light.head = G.popup > 0.8 ? 1.3 : 0;
    light.tail = (G.nightT > 0.35 ? 0.35 : 0) + (s.input.brake > 0 && s.gear !== -1 ? 0.9 : 0); light.night = G.nightT; light.lamp = G.nightT * 1.4;
    items = [{ mesh: G.sky, model: M4.trs(cam.eye[0], cam.eye[1] - 30, cam.eye[2], 0, 0, 0), always: true, noDepth: true, layer: 0 }, ...G.worldItems, ...carItems(s, false, G.fMounted)];
  }
  buildAlpha(s, cam, G.mode === 'garage');
  G.renderer.render(cam, light, items, AQ);
  if (G.mode === 'garage') Garage.updateHandles(false);
}

function renderThree(s, cam) {
  const garage = G.mode === 'garage'; const it = carItems(s, garage, garage ? G.fDraft : G.fMounted);
  const p = PAINTS.find(x => x.id === G.save.paint) || PAINTS[0];
  const fender = it.length > 7 ? { L: it[7].mesh, R: it[8].mesh } : null;
  const head = G.popup > 0.8 ? 1 : 0; const brake = !garage && s.input.brake > 0 && s.gear !== -1;
  const tail = garage ? (Garage.lights ? 0.35 : 0) : (G.nightT > 0.35 ? 0.35 : 0) + (brake ? 0.9 : 0);
  G.renderer.render({
    mode: G.mode, cam, night: garage ? 0 : G.nightT, time: G.time, particles: G.particles, smoke: !!G.save.settings.smoke, paint: { id: p.id, rgb: p.c },
    car: { M: it[0].model, pop: [it[1].model, it[2].model], popup: G.popup, wheels: [it[3].model, it[4].model, it[5].model, it[6].model], fender, brake, tail, head },
  });
}

// ---------- boot
function boot() {
  G.input = new Input($('app'));
  const tp = tornPath(3, 9); document.documentElement.style.setProperty('--torn', tp);
  pickRenderer();
  window.addEventListener('resize', resize); if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { G.persist(true); if (G.mode === 'drive') setPause(true); else G.audio.suspend(); } else if (G.mode === 'garage') G.audio.resume(); });
  window.addEventListener('pagehide', () => G.persist(true));
  $('tinfo').textContent = 'Construction de la vallée…'; $('play').disabled = true;
  setTimeout(async () => {
    try { buildAll(); }
    catch (e) { $('tinfo').textContent = 'Erreur de chargement : ' + e.message; throw e; }
    if (G.renderer.kind === 'three') {
      try { G.r3info = await G.renderer.init(msg => { if (msg) $('tinfo').textContent = msg; }); }
      catch (e) { fallbackRenderer(e); }
    }
    G.ready = true; $('play').disabled = false;
    $('tinfo').textContent = `${RENDER_NAMES[G.renderer.kind]}${G.renderer.kind === 'three' ? ' · textures, ciel et modèles Poly Haven (CC0)' : ''} · ${G.renderer.carSource ? `NSX « Honda NSX 1990 » par Lexyc16 (Sketchfab, CC BY 4.0, ${G.renderer.carTris} tri)` : `NSX NA1 modèle Blender (${G.renderer.carTris || CAR.tris} tri)`} · ${G.storageOK ? 'sauvegarde locale active' : 'sauvegarde indisponible : jeu utilisable sans'}${G.renderWhy ? ' · ' + G.renderWhy : ''}`;
    requestAnimationFrame(frame);
  }, 30);
  $('play').onclick = () => { G.audio.start(); G.audio.setVolume(G.save.settings.vol); if (!G.sim || !G.ready) return; setMode('garage'); };
  $('g-drive').onclick = $('g-drive2').onclick = () => { G.audio.start(); spawnAtGarage(); setMode('drive'); toast('Sors de l’atelier et prends la route du col'); };
  $('g-lights').onclick = () => { Garage.lights = !Garage.lights; $('g-lights').classList.toggle('primary', Garage.lights); };
  $('b-pause').onclick = () => setPause(true); $('p-resume').onclick = () => setPause(false);
  $('b-reset').onclick = resetOnRoad; $('p-reset').onclick = () => { setPause(false); resetOnRoad(); };
  $('b-night').onclick = toggleNight;
  $('b-garage').onclick = $('p-garage').onclick = $('enter').onclick = () => { setPause(false); G.paused = false; show('pause', false); setMode('garage'); };
  for (const b of document.querySelectorAll('#gtabs .tab')) b.onclick = () => { Garage.tab = b.dataset.tab; Garage.setView(Garage.tab === 'carrosserie' ? 'profilG' : '34'); Garage.render(); };
  $('views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) Garage.setView(b.dataset.view); });
  // garage: handles + orbit + pinch
  const hl = $('handles');
  hl.addEventListener('pointerdown', e => { const h = e.target.closest('.hd'); if (h) Garage.handleDown(e, h); });
  hl.addEventListener('pointermove', e => Garage.handleMove(e)); hl.addEventListener('pointerup', e => Garage.handleUp(e)); hl.addEventListener('pointercancel', e => Garage.handleUp(e));
  const gl = $('garage'); const orb = new Map();
  gl.addEventListener('pointerdown', e => { if (e.target !== gl && e.target.id !== 'handles') return; orb.set(e.pointerId, [e.clientX, e.clientY]); Garage.dragOrbit = true; try { gl.setPointerCapture(e.pointerId); } catch (_) { } });
  gl.addEventListener('pointermove', e => {
    if (!orb.has(e.pointerId)) return; const p = orb.get(e.pointerId); const o = Garage.orbit;
    if (orb.size === 1) { o.yaw -= (e.clientX - p[0]) * 0.008; o.pitch = clamp(o.pitch + (e.clientY - p[1]) * 0.005, -0.05, 1.1); Garage.orbitTarget = { ...o }; }
    else if (orb.size === 2) { const [a, b] = [...orb.values()]; const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); orb.set(e.pointerId, [e.clientX, e.clientY]); const [c, d] = [...orb.values()]; const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]); o.dist = clamp(o.dist * d0 / Math.max(1, d1), 2.8, 10); Garage.orbitTarget = { ...o }; return; }
    orb.set(e.pointerId, [e.clientX, e.clientY]);
  });
  const endO = e => { orb.delete(e.pointerId); if (!orb.size) Garage.dragOrbit = false; };
  gl.addEventListener('pointerup', endO); gl.addEventListener('pointercancel', endO);
  gl.addEventListener('wheel', e => { Garage.orbit.dist = clamp(Garage.orbit.dist * (1 + e.deltaY * 0.001), 2.8, 10); Garage.orbitTarget = { ...Garage.orbit }; }, { passive: true });
  G.input.onShift = d => { if (G.sim.auto) return; if (d > 0) G.sim.input.shiftUp = true; else G.sim.input.shiftDown = true; };
  G.input.onKey = (code) => {
    if (G.mode !== 'drive') return;
    if (code === 'KeyR') resetOnRoad(); if (code === 'KeyN') toggleNight(); if (code === 'KeyP' || code === 'Escape') setPause(!G.paused);
    if (code === 'KeyE' || code === 'ShiftLeft') G.input.onShift(1); if (code === 'KeyC' || code === 'ControlLeft') G.input.onShift(-1);
    if (code === 'KeyT') { G.save.settings.tele = !G.save.settings.tele; applyControlLayout(); }
  };
  // test hooks (Playwright)
  window.TMT = { G, TRACK, CAR, Garage, setMode, resetOnRoad, toggleNight, spawnAtGarage, tick, surfaceAt, render, step(n, inp) { const s = G.sim; Object.assign(s.input, inp || {}); for (let k = 0; k < n; k++) s.step(1 / 240); } };
}
boot();
