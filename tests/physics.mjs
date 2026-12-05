// Headless physics checks (Node): 0-100, braking, drift initiation/recovery, full loop with a pure-pursuit driver
import fs from 'node:fs'; import vm from 'node:vm';
const model = fs.readFileSync('exports/nsx_na1_web.json', 'utf8');
const code = `const NSX_DATA=${model};\n` + ['00-math.js', '20-car-model.js', '30-track.js', '40-physics.js'].map(f => fs.readFileSync('src/js/' + f, 'utf8')).join('\n') +
  '\n;globalThis.X={TRACK,CarSim,computeConfig,BASE,surfaceAt,validateFender,defaultFender,buildFenderMesh,CAR,dynoCurve,engineTorque};';
const ctx = { console, atob }; vm.createContext(ctx); vm.runInContext(code, ctx); const X = ctx.X;
// flat test pad (aire d'essai): asphalt everywhere, no walls
const realSurface = ctx.surfaceAt; const flat = () => ({ y: 0, mu: 1, q: null, kind: 'asphalte' });
const onPad = f => { ctx.surfaceAt = flat; try { return f(); } finally { ctx.surfaceAt = realSurface; } };
const dt = 1 / 240; const N = X.TRACK.N;
const place = (sim, k, v) => { const yaw = Math.atan2(X.TRACK.tx[k], X.TRACK.tz[k]); sim.reset(X.TRACK.xs[k], X.TRACK.zs[k], yaw, X.TRACK.ys[k]); sim.hintIdx = k; if (v) { sim.u = v; sim.wF = [v / sim.c.rF, v / sim.c.rF]; sim.wA = v / sim.c.rR; sim.gear = v > 25 ? 3 : 2; } };
const res = {};
function accel(setup) {
  return onPad(() => { const sim = new X.CarSim(X.computeConfig(setup)); sim.events = []; sim.reset(0, 0, 0, 0); sim.collide = () => { }; let t = 0, t100 = null, maxSlip = 0, t400 = null;
  while (t < 16) { const q = X.TRACK.query(sim.x, sim.z, sim.hintIdx); sim.input = { steer: Math.max(-1, Math.min(1, -sim.yaw * 3 + sim.driftAngle)), throttle: 1, brake: 0, hand: 0 };
    sim.step(dt); t += dt; maxSlip = Math.max(maxSlip, sim.slip[2]); if (!t100 && sim.u >= 100 / 3.6) t100 = t; if (!t400 && sim.z >= 400) t400 = t; }
  return { t100: t100 && +t100.toFixed(2), t400m: t400 && +t400.toFixed(2), v16s: +(sim.u * 3.6).toFixed(0), gear: sim.gear, maxRearSlip: +maxSlip.toFixed(2) }; });
}
res.accelStock = accel({});
res.accelStockNoTCS = accel({ tcs: false });
res.accelPrep = accel({ parts: ['admission', 'echappement', 'ecu'] });
res.accelTurbo = accel({ parts: ['echappement', 'ecu', 'turbo'] });
// braking 100 -> 0 on the straight
onPad(() => { const sim = new X.CarSim(X.computeConfig({})); sim.events = []; sim.reset(0, 0, 0, 0); sim.collide = () => { }; sim.u = 100 / 3.6; sim.wF = [sim.u / sim.c.rF, sim.u / sim.c.rF]; sim.wA = sim.u / sim.c.rR; sim.gear = 3; let t = 0, d0 = sim.distance; while (sim.u > 0.3 && t < 10) { sim.input = { steer: 0, throttle: 0, brake: 1, hand: 0 }; sim.step(dt); t += dt; } res.brake100 = { metres: +(sim.distance - d0).toFixed(1), seconds: +t.toFixed(2) }; });
// drift on a flat open area: use the plaza-free math by testing on the straight with walls far? -> emulate on the road start; we only need yaw dynamics
function drift(lsd, label, gain = 0.9) { return onPad(() => {
  const sim = new X.CarSim(X.computeConfig({ lsd, tcs: false })); sim.events = []; place(sim, 2, 70 / 3.6); sim.gear = 2;
  // disable wall collisions for this open-area test
  sim.collide = () => { }; let t = 0, maxAng = 0, tRec = null, spun = false, log = [], holdSum = 0, holdN = 0, held = 0;
  while (t < 9) {
    const ang = sim.driftAngle * 180 / Math.PI; maxAng = Math.max(maxAng, Math.abs(ang));
    let inp = { steer: 0, throttle: 0, brake: 0, hand: 0 };
    if (t < 0.6) inp = { steer: 0.7, throttle: 0.6, brake: 0, hand: 0 };
    else if (t < 0.85) inp = { steer: 0.7, throttle: 1, brake: 0, hand: 1 };       // handbrake kick
    else if (t < 1.0) inp = { steer: 0, throttle: 1, brake: 0, hand: 0 };
    else if (t < 4.0) { // hold the drift: countersteer proportional to angle, throttle to keep the rear loose
      // countersteer: front wheels follow the velocity vector (steer toward the slide), throttle holds the angle around 30 deg
      const a = Math.abs(ang); const cs = Math.max(-1, Math.min(1, Math.sign(ang) * a * gain / 33));
      inp = { steer: cs, throttle: Math.max(0.3, Math.min(1, a < 22 ? 1 : 1 - (a - 22) / 20)), brake: 0, hand: 0 };
      if (t > 1.5) { holdSum += Math.abs(ang); holdN++; if (Math.abs(ang) > 15) held += dt; } }
    else { inp = { steer: Math.max(-1, Math.min(1, ang / 30)), throttle: 0.2, brake: 0, hand: 0 }; if (tRec === null && Math.abs(ang) < 5 && Math.abs(sim.r) < 0.25) tRec = t; }
    sim.input = inp; sim.step(dt); t += dt; if (Math.abs(ang) > 110) spun = true;
    if (Math.round(t * 240) % 120 === 0) log.push(`${t.toFixed(1)}s ang=${ang.toFixed(0)} v=${(sim.speed * 3.6).toFixed(0)} r=${(sim.r * 57.3).toFixed(0)} rpm=${Math.round(sim.rpm)} g=${sim.gear}`);
  }
  return { label, maxDriftDeg: +maxAng.toFixed(1), meanHoldDeg: +(holdSum / Math.max(1, holdN)).toFixed(1), secondsAbove15deg: +held.toFixed(2), recoveredAt: tRec && +tRec.toFixed(2), spun, log: log.join(' | ') }; });
}
res.driftRecover = drift(0.25, 'LSD 25 %, contre-braquage franc', 0.9); res.driftHold = drift(0.25, 'LSD 25 %, contre-braquage dosé', 0.75); res.driftHoldLSD80 = drift(0.8, 'LSD 80 %, contre-braquage dosé', 0.75); res.driftLate = drift(0.25, 'LSD 25 %, contre-braquage trop faible', 0.45);
// power oversteer on a constant steer (no handbrake): LSD changes how far the rear steps out at 1.5 s
for (const lsd of [0, 0.25, 0.6, 1]) onPad(() => { const sim = new X.CarSim(X.computeConfig({ lsd, tcs: false })); sim.events = []; sim.reset(0, 0, 0, 0); sim.collide = () => { }; sim.u = 45 / 3.6; sim.wF = [sim.u / sim.c.rF, sim.u / sim.c.rF]; sim.wA = sim.u / sim.c.rR; sim.gear = 2; let t = 0, ang15 = 0, dsl = 0;
  while (t < 1.5) { sim.input = { steer: 0.6, throttle: t < 0.6 ? 0.3 : 1, brake: 0, hand: 0 }; sim.step(dt); t += dt; dsl = Math.max(dsl, Math.abs(sim.dD)); }
  ang15 = Math.abs(sim.driftAngle * 57.3); (res.powerOversteerLSD = res.powerOversteerLSD || []).push({ lsd, driftAt1_5s: +ang15.toFixed(1), yawRate: +(sim.r * 57.3).toFixed(0), maxWheelSpeedDiff: +(2 * dsl).toFixed(1) }); });
// full loop with a pure-pursuit driver and a speed planner from curvature
function lap(setup) {
  const sim = new X.CarSim(X.computeConfig(setup)); sim.events = []; place(sim, 25, 8); let t = 0, hits = 0, lastI = 25, seen = 0, maxLat = 0;
  sim.events = { push: e => { if (e === 'hit') hits++; } };
  while (t < 400) {
    const q = X.TRACK.query(sim.x, sim.z, sim.hintIdx); const i = q.i; const v = sim.speed;
    const la = Math.max(4, Math.round((5 + v * 0.55) / 2)); const k = (i + la) % N; const tx = X.TRACK.xs[k] - sim.x, tz = X.TRACK.zs[k] - sim.z;
    const desired = Math.atan2(tx, tz); let err = desired - sim.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
    let curv = 0; for (let m = 0; m < Math.round((10 + v * 1.6) / 2); m++) curv = Math.max(curv, Math.abs(X.TRACK.curv[(i + m) % N]));
    const vTarget = Math.min(40, Math.sqrt(0.85 * 9.81 / Math.max(curv, 1e-3)));
    sim.input = { steer: Math.max(-1, Math.min(1, err * 2.2 + sim.driftAngle * 1.2)), throttle: v < vTarget - 1 ? 1 : v < vTarget ? 0.3 : 0, brake: v > vTarget + 2 ? 1 : 0, hand: 0 };
    sim.step(dt); t += dt; maxLat = Math.max(maxLat, Math.abs(q.lat));
    const d = i - lastI; if (d > 0 && d < 30) seen += d; if (lastI > N - 30 && i < 30 && seen > 0) seen += (i + N - lastI);
    lastI = i; if (seen >= N - 25 + 25 && i >= 25) break;
  }
  return { lapSeconds: +t.toFixed(1), wallHits: hits, maxLateral: +maxLat.toFixed(2), completed: seen >= N - 5, lastIndex: lastI, seen };
}
res.lapStock = lap({});
res.lapTurbo = lap({ parts: ['echappement', 'ecu', 'turbo'] });
res.lapStockNoTCS = lap({ tcs: false });
res.lapPrepLSD60 = lap({ parts: ['admission', 'echappement', 'ecu'], lsd: 0.6 });
// fender validation
{ const f = X.defaultFender(); const tyre = { outerX: 0.755 + 0.1025 * Math.cos(33 * Math.PI / 180) + 0.293 * 0.35 * Math.sin(33 * Math.PI / 180) };
  const ok = X.validateFender(f, tyre); const bad = JSON.parse(JSON.stringify(f)); bad.pointsL[2] = [0, 0.29]; bad.pointsR[2] = [0, 0.29]; const v2 = X.validateFender(bad, tyre);
  const mb = X.buildFenderMesh(f, 1, [1, 0, 0], null); const wide = JSON.parse(JSON.stringify(f)); wide.width = 0.08; wide.pointsL[2] = [0.02, 0.40]; wide.pointsR[2] = [0.02, 0.40];
  const mb2 = X.buildFenderMesh(wide, 1, [1, 0, 0], null); let diff = 0; for (let k = 0; k < mb.p.length; k++) diff = Math.max(diff, Math.abs(mb.p[k] - mb2.p[k]));
  res.fender = { defaultOk: ok.ok, defaultIssues: ok.summary, interferenceDetected: !v2.ok, interferenceMsgs: v2.summary, tris: mb.i.length / 3, maxVertexShiftMetres: +diff.toFixed(3) }; }
console.log(JSON.stringify(res, null, 1));
