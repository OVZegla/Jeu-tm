// ---------- vehicle configuration: always recomputed from BASE + installed parts (no cumulative effects)
const BASE = Object.freeze({
  // published (Honda factbook 1990.09, E-NA1 5MT)
  mass: 1350, wheelbase: 2.530, trackF: 1.510, trackR: 1.530,
  gears: [3.071, 1.952, 1.400, 1.033, 0.771], reverse: 3.186, final: 4.062,
  powerPS: 280, powerRpm: 7300, torqueNm: 294, torqueRpm: 5400,
  tyreF: '205/50ZR15', tyreR: '225/50ZR16', rF: 0.293, rR: 0.316,
  // simulation assumptions (game parameters, to be validated)
  frontWeight: 0.42, cgH: 0.46, Iz: 2150, Iwheel: 1.1, Ieng: 0.16, idle: 850, redline: 8000,
  cd: 0.32, area: 1.80, rollRes: 0.013, brakeF: 1700, brakeR: 950, handbrake: 1600, steerMax: 33 * DEG,
  // estimated full-load torque curve (rpm, N·m): only the 294 N·m @ 5400 and 280 PS @ 7300 points are published
  torque: [[800, 175], [1500, 215], [2500, 242], [3500, 260], [4500, 276], [5400, 294], [5900, 283], [6300, 287], [7000, 279], [7300, 270], [8000, 238], [8400, 215]],
  vtec: 5800, mu: 1.0, lsdLock: 0.25,
});
const PARTS = {
  admission: { slot: 'moteur', fam: 'na', name: 'Admission directe', desc: 'Boîte à air ouverte, conduits polis', est: '+4 % au-dessus de 4 000 tr/min' },
  echappement: { slot: 'moteur', fam: 'na', name: 'Échappement inox', desc: 'Ligne complète 70 mm', est: '+5 % au-dessus de 5 000 tr/min, son plus présent' },
  ecu: { slot: 'gestion', name: 'Gestion ECU', desc: 'Cartographie + rupteur 8 300 tr/min', est: '+3 %, rupteur relevé' },
  turbo: { slot: 'suralim', name: 'Kit turbo 0,6 bar', desc: 'Turbo simple + intercooler', est: '+45 % de couple au pic, temps de réponse', needs: ['ecu'], excludes: ['admission'] },
};
const TYRES = {
  origine: { name: 'Origine', desc: '205/50 R15 · 225/50 R16', muF: 1.0, muR: 1.0, wF: 0.205, wR: 0.225 },
  sport: { name: 'Sport larges', desc: '225/45 R15 · 255/40 R16', muF: 1.1, muR: 1.12, wF: 0.225, wR: 0.255 },
  drift: { name: 'Drift (dur arrière)', desc: '205/50 R15 · 225/50 R16 dur', muF: 1.02, muR: 0.86, wF: 0.205, wR: 0.225 },
};
function partProblems(id, installed) {
  const p = PARTS[id]; const msgs = [];
  for (const n of p.needs || []) if (!installed.includes(n)) msgs.push('Nécessite : ' + PARTS[n].name);
  for (const n of p.excludes || []) if (installed.includes(n)) msgs.push('Incompatible avec : ' + PARTS[n].name);
  for (const other of installed) if ((PARTS[other].excludes || []).includes(id)) msgs.push('Incompatible avec : ' + PARTS[other].name);
  return msgs;
}
function computeConfig(setup) {
  const parts = (setup.parts || []).filter(id => PARTS[id]);
  const c = { ...BASE, torque: BASE.torque.map(p => p.slice()), parts };
  let mulLow = 1, mulHigh = 1; c.redline = BASE.redline;
  if (parts.includes('admission')) c.torque.forEach(p => { p[1] *= 1 + 0.04 * smoothstep(3500, 4500, p[0]); });
  if (parts.includes('echappement')) c.torque.forEach(p => { p[1] *= 1 + 0.05 * smoothstep(4500, 5500, p[0]) - 0.015 * (1 - smoothstep(2000, 3500, p[0])); });
  if (parts.includes('ecu')) { c.torque.forEach(p => { p[1] *= 1.03; }); c.redline = 8300; }
  c.turbo = parts.includes('turbo') ? { maxBoost: 0.6, spool: 1.4, rpm0: 2600, rpm1: 4600, gain: 0.75 } : null;
  const t = TYRES[setup.tyres] || TYRES.origine; c.tyres = setup.tyres in TYRES ? setup.tyres : 'origine'; c.muF = t.muF; c.muR = t.muR; c.tyreWF = t.wF; c.tyreWR = t.wR;
  c.final = clamp(+setup.final || BASE.final, 3.4, 5.0);
  c.lsdLock = clamp(setup.lsd ?? BASE.lsdLock, 0, 1);
  c.abs = setup.abs !== false; c.steerAid = setup.steerAid !== false; c.tcs = setup.tcs !== false;
  return c;
}
function engineTorque(c, rpm) {
  const T = c.torque; if (rpm <= T[0][0]) return T[0][1];
  for (let k = 0; k < T.length - 1; k++) if (rpm <= T[k + 1][0]) return lerp(T[k][1], T[k + 1][1], (rpm - T[k][0]) / (T[k + 1][0] - T[k][0]));
  return T[T.length - 1][1];
}
function dynoCurve(c, boost) { // power from torque and angular speed: P = T·ω
  const out = [];
  for (let rpm = 1500; rpm <= c.redline; rpm += 100) {
    let tq = engineTorque(c, rpm); if (c.turbo && boost) tq *= 1 + c.turbo.gain * c.turbo.maxBoost * smoothstep(c.turbo.rpm0, c.turbo.rpm1, rpm);
    out.push({ rpm, tq, ps: tq * rpm * TAU / 60 / 1000 * 1.35962 });
  }
  return out;
}

// ---------- tyre: normalised combined slip, Pacejka-like shape (peak at s=1, ~85 % when sliding)
function tyreForce(sx, tanA, Fz, mu, sxP, aP, out) {
  const nx = sx / sxP, ny = tanA / aP; const s = Math.hypot(nx, ny);
  if (s < 1e-6) { out[0] = 0; out[1] = 0; return; }
  const muEff = mu * (1 - 0.1 * (Fz / 3300 - 1));
  const F = muEff * Fz * Math.sin(1.35 * Math.atan(2.33 * s));
  out[0] = F * nx / s; out[1] = -F * ny / s;
}

// ---------- car simulation (planar body, 4 wheels with spin, load transfer, engine/clutch/gearbox, clutch-type LSD)
class CarSim {
  constructor(cfg) { this.setConfig(cfg); this.reset(0, 0, 0); this.input = { steer: 0, throttle: 0, brake: 0, hand: 0, shiftUp: false, shiftDown: false }; this.auto = true; this.hintIdx = -1; }
  setConfig(cfg) {
    this.c = cfg; const L = cfg.wheelbase; this.b = cfg.frontWeight * L; this.a = L - this.b;
    this.W = [ // x fwd from CG, y left
      { x: this.a, y: cfg.trackF / 2, r: cfg.rF, front: true }, { x: this.a, y: -cfg.trackF / 2, r: cfg.rF, front: true },
      { x: -this.b, y: cfg.trackR / 2, r: cfg.rR, front: false }, { x: -this.b, y: -cfg.trackR / 2, r: cfg.rR, front: false },
    ];
  }
  reset(x, z, yaw, y) {
    Object.assign(this, { x, z, y: y || 0, yaw, u: 0, v: 0, r: 0, ax: 0, ay: 0, steerAng: 0, steerIn: 0, gear: 1, shiftT: 0, rpm: this.c.idle, wEng: this.c.idle * TAU / 60, wF: [0, 0], wA: 0, dD: 0, boost: 0, clutch: 0, pitch: 0, roll: 0, spin: [0, 0, 0, 0], impact: 0, revCut: 0, load: 0, distance: 0, offroad: 0 });
    this.Fz = [0, 0, 0, 0]; this.slip = [0, 0, 0, 0]; this.slipAng = [0, 0, 0, 0]; this.smoke = [0, 0, 0, 0]; this.surface = null; this.surfMu = 1;
  }
  get speed() { return Math.hypot(this.u, this.v); }
  get driftAngle() { return this.speed > 2 ? Math.atan2(this.v, Math.abs(this.u)) : 0; }
  gearRatio(g) { return g > 0 ? this.c.gears[g - 1] * this.c.final : g < 0 ? -this.c.reverse * this.c.final : 0; }
  step(dt) {
    const c = this.c, inp = this.input, m = c.mass, g = 9.81;
    // ---- steering (rate limited, optional speed-sensitive range = explicit aid)
    const target = clamp(inp.steer, -1, 1);
    const rate = Math.abs(target) < Math.abs(this.steerIn) || target * this.steerIn < 0 ? 6 : 3.2;
    this.steerIn += clamp(target - this.steerIn, -rate * dt, rate * dt);
    // explicit aid: steering range shrinks with speed when turning in, full lock stays available for countersteer
    const v = this.speed; const counter = this.steerIn * this.driftAngle > 0 && Math.abs(this.driftAngle) > 0.06;
    const range = c.steerAid && !counter ? 1 / (1 + v / 55) : 1;
    this.steerAng = this.steerIn * c.steerMax * range;
    // ---- surface under the car
    const surf = surfaceAt(this.x, this.z, this.hintIdx); this.surface = surf; if (surf.q) this.hintIdx = surf.q.i;
    this.surfMu = surf.mu;
    // slope from the surface ahead/behind and left/right
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw);
    const hF = surfaceAt(this.x + fx * 1.2, this.z + fz * 1.2, this.hintIdx).y, hB = surfaceAt(this.x - fx * 1.2, this.z - fz * 1.2, this.hintIdx).y;
    const hL = surfaceAt(this.x + lx * 0.8, this.z + lz * 0.8, this.hintIdx).y, hR = surfaceAt(this.x - lx * 0.8, this.z - lz * 0.8, this.hintIdx).y;
    const slopeF = (hF - hB) / 2.4, slopeL = (hL - hR) / 1.6;
    this.groundPitch = Math.atan(slopeF); this.groundRoll = Math.atan(slopeL); this.y = surf.y;
    // ---- loads (static + filtered longitudinal / lateral transfer)
    const L = c.wheelbase; const Wt = m * g;
    const dLong = m * this.ax * c.cgH / L; const dLatF = 0.55 * m * this.ay * c.cgH / c.trackF, dLatR = 0.45 * m * this.ay * c.cgH / c.trackR;
    const sF = Wt * this.b / L / 2, sR = Wt * this.a / L / 2;
    const Fz = this.Fz; Fz[0] = sF - dLong / 2 - dLatF; Fz[1] = sF - dLong / 2 + dLatF; Fz[2] = sR + dLong / 2 - dLatR; Fz[3] = sR + dLong / 2 + dLatR;
    for (let k = 0; k < 4; k++) Fz[k] = Math.max(60, Fz[k]);
    // ---- gearbox / clutch
    if (this.shiftT > 0) this.shiftT -= dt;
    const fwdSpeed = this.u;
    if (this.auto) {
      this.sinceShift = (this.sinceShift || 0) + dt;
      const roadRpm = g => this.speed / c.rR * Math.abs(this.gearRatio(g)) * 60 / TAU; // engine speed the car's road speed asks for
      if (this.gear > 0 && this.shiftT <= 0 && inp.hand < 0.5) {
        if (this.rpm > c.redline - 250 && roadRpm(this.gear) > c.redline * 0.72 && this.gear < 5 && inp.throttle > 0.1) this.shift(1);
        else if (this.gear > 1 && this.sinceShift > 1.0 && roadRpm(this.gear) < (this.gear === 2 ? 1500 : inp.throttle > 0.5 ? 2600 : 2200) && roadRpm(this.gear - 1) < c.redline - 1200) this.shift(-1);
      }
      if (inp.brake > 0.5 && Math.abs(fwdSpeed) < 0.6 && this.gear >= 0 && inp.throttle < 0.1) { this.revHold = (this.revHold || 0) + dt; if (this.revHold > 0.35) { this.gear = -1; this.revHold = 0; } }
      else if (this.gear === -1 && inp.throttle > 0.1 && fwdSpeed > -0.5) { this.gear = 1; }
      else this.revHold = 0;
    } else {
      if (inp.shiftUp) { inp.shiftUp = false; if (this.gear < 5) this.shift(1); }
      if (inp.shiftDown) { inp.shiftDown = false; if (this.gear > -1) this.shift(-1); }
    }
    // in auto, reverse uses the brake pedal as throttle
    let thr = inp.throttle, brk = inp.brake;
    if (this.auto && this.gear === -1) { thr = inp.brake; brk = inp.throttle; }
    const G = this.gearRatio(this.gear);
    const engaged = G !== 0 && this.shiftT <= 0 && inp.hand < 0.5;
    // turbo
    if (c.turbo) {
      const tb = c.turbo; const tgt = thr * tb.maxBoost * smoothstep(tb.rpm0, tb.rpm1, this.rpm);
      this.boost += (tgt - this.boost) * Math.min(1, dt * (tgt > this.boost ? tb.spool * (0.3 + this.rpm / 8000) : 6));
      if (thr < 0.1 && this.boost > 0.25 && !this.bov) { this.bov = true; this.events && this.events.push('bov'); } if (thr > 0.3) this.bov = false;
    }
    const torqueAt = rpm => { let t = engineTorque(c, rpm); if (c.turbo) t *= 1 + c.turbo.gain * this.boost; return t; };
    const Ie = c.Ieng; const Iw = c.Iwheel; let Tdrive = 0; let IaxleExtra = 0;
    const idleW = c.idle * TAU / 60; const limW = c.redline * TAU / 60;
    if (engaged && this.wantSync) { // re-engagement: the clutch absorbs most of the speed difference; a handbrake release behaves like a clutch kick
      const Ia0 = 2 * Iw; const ex = (Ia0 * this.wA + Ie * G * this.wEng) / (Ia0 + Ie * G * G); this.wA += (ex - this.wA) * (this.kickSync ? 0.45 : 0.1); this.wantSync = false; this.kickSync = false;
    }
    const engFromWheels = Math.abs(this.wA * G);
    let cut = this.wEng > limW; if (cut) this.revCut = 0.08; if (this.revCut > 0) { this.revCut -= dt; cut = true; }
    // explicit aid (toggle in Châssis): traction control trims throttle when the rear spins past ~0.3 slip ratio
    let tcsCut = 0; if (c.tcs && inp.hand < 0.5 && this.speed > 2) { const rs = Math.max(this.slip[2], this.slip[3]); tcsCut = clamp((rs - 0.3) / 0.35, 0, 0.85); }
    this.tcsActive = tcsCut > 0.05;
    const thrEff = cut || this.shiftT > 0 ? 0 : thr * (1 - tcsCut);
    const frictionT = w => 18 + w * 0.045 + (w > idleW ? 0 : 0);
    if (engaged) {
      const launchW = (1100 + 2600 * thr) * TAU / 60;
      if (engFromWheels < launchW && (thr > 0.05 || engFromWheels < idleW)) { // slipping clutch (launch / creep)
        this.clutch = 1 - engFromWheels / launchW;
        const wE = Math.max(engFromWheels, thr > 0.05 ? lerp(this.wEng, launchW, Math.min(1, dt * 8)) : idleW);
        this.wEng = wE; const Te = torqueAt(wE * 60 / TAU) * thrEff; const Tc = Math.min(Te + 30, 330 + 40 * thr);
        Tdrive = thr > 0.05 ? Tc * G : 0;
      } else { // locked: engine follows the axle
        this.clutch = 0; this.wEng = engFromWheels; IaxleExtra = Ie * G * G;
        const Te = torqueAt(this.wEng * 60 / TAU) * thrEff - frictionT(this.wEng) * (1 - thrEff);
        Tdrive = Te * G * 0.92;
      }
    } else { // free engine (handbrake declutch, shifting, neutral)
      this.clutch = 1;
      const Te = torqueAt(this.wEng * 60 / TAU) * thrEff - frictionT(this.wEng);
      this.wEng += Te / (Ie + 0.05) * dt; this.wEng = clamp(this.wEng, idleW * 0.98, limW + 30);
      if (thr < 0.05) this.wEng += (idleW - this.wEng) * Math.min(1, dt * 1.5) * (this.wEng < idleW * 1.3 ? 1 : 0.1);
      this.wantSync = G !== 0; if (inp.hand >= 0.5) this.kickSync = true;
    }
    this.rpm = this.wEng * 60 / TAU; this.load = thr;
    // ---- wheel kinematics and tyre forces
    const u = this.u, vl = this.v, r = this.r; const cd = Math.cos(this.steerAng), sd = Math.sin(this.steerAng);
    const Fxw = [0, 0, 0, 0], Fyw = [0, 0, 0, 0], kx = [0, 0, 0, 0], vlong = [0, 0, 0, 0];
    const omega = [this.wF[0], this.wF[1], this.wA + this.dD, this.wA - this.dD];
    const tmp = [0, 0], tmp2 = [0, 0];
    for (let k = 0; k < 4; k++) {
      const w = this.W[k]; let vx = u - r * w.y, vy = vl + r * w.x;
      if (w.front) { const a = vx * cd + vy * sd, b = -vx * sd + vy * cd; vx = a; vy = b; }
      vlong[k] = vx; const den = Math.max(Math.abs(vx), 3.0);
      const sx = (omega[k] * w.r - vx) / den; const tanA = vy / den;
      const mu = (w.front ? c.muF : c.muR) * this.surfMu; const sxP = 0.11, aP = w.front ? 0.135 : 0.12;
      tyreForce(sx, tanA, Fz[k], mu, sxP, aP, tmp); Fxw[k] = tmp[0]; Fyw[k] = tmp[1];
      tyreForce(sx + 0.01, tanA, Fz[k], mu, sxP, aP, tmp2); kx[k] = Math.max(0, (tmp2[0] - tmp[0]) / 0.01) * w.r / den; // dFx/domega
      this.slip[k] = sx; this.slipAng[k] = Math.atan(tanA);
      this.smoke[k] = Math.hypot(omega[k] * w.r - vx, vy);
    }
    // ---- wheel spin integration (semi-implicit on the tyre slope)
    const brakeT = [c.brakeF * brk, c.brakeF * brk, c.brakeR * brk + c.handbrake * inp.hand, c.brakeR * brk + c.handbrake * inp.hand];
    if (c.abs) for (let k = 0; k < 4; k++) if (this.slip[k] < -0.13 && brk > 0 && !(k > 1 && inp.hand > 0.5)) brakeT[k] = c.brakeR * brk * 0.25 * (k < 2 ? c.brakeF / c.brakeR : 1);
    const applyBrake = (w, T, I) => { const d = T * dt / I; return Math.abs(w) <= d ? 0 : w - Math.sign(w) * d; };
    for (let k = 0; k < 2; k++) {
      const w = this.W[k]; let wn = this.wF[k] + dt * (-Fxw[k] * w.r) / (Iw + dt * kx[k] * w.r);
      this.wF[k] = applyBrake(wn, brakeT[k], Iw);
    }
    // rear axle (average) + differential (difference)
    const rr = c.rR; const Ia = 2 * Iw + IaxleExtra;
    let wa = this.wA + dt * (Tdrive - (Fxw[2] + Fxw[3]) * rr) / (Ia + dt * (kx[2] + kx[3]) * rr);
    const braking = (brakeT[2] + brakeT[3]);
    wa = applyBrake(wa, braking, Ia);
    // engine braking can't spin the wheels backwards past zero when locked
    this.wA = wa;
    // LSD: clutch-pack torque capacity = preload + ramp * input torque, scaled by the lock setting
    const tauNeed = this.dD * Iw / dt - (Fxw[2] - Fxw[3]) * rr / 2;
    const cap = c.lsdLock >= 0.999 ? 1e6 : c.lsdLock * (50 + 0.35 * Math.abs(Tdrive) + 0.3 * braking) + 6;
    const tau = clamp(tauNeed, -cap, cap);
    this.dD += dt * (-tau - (Fxw[2] - Fxw[3]) * rr / 2) / (Iw + dt * (kx[2] + kx[3]) * 0.5 * rr);
    if (inp.hand > 0.5) this.dD *= 0.5;
    this.spin[0] += this.wF[0] * dt; this.spin[1] += this.wF[1] * dt; this.spin[2] += (this.wA + this.dD) * dt; this.spin[3] += (this.wA - this.dD) * dt;
    // ---- body forces
    let FX = 0, FY = 0, MZ = 0;
    for (let k = 0; k < 4; k++) {
      const w = this.W[k]; let fx = Fxw[k], fy = Fyw[k];
      if (w.front) { const a = fx * cd - fy * sd, b = fx * sd + fy * cd; fx = a; fy = b; }
      FX += fx; FY += fy; MZ += w.x * fy - w.y * fx;
    }
    const sp = Math.hypot(u, vl);
    const drag = 0.5 * 1.2 * c.cd * c.area * sp; FX -= drag * u; FY -= drag * vl * 2;
    if (sp > 0.3) FX -= c.rollRes * Wt * Math.sign(u) * Math.min(1, sp);
    FX -= m * g * Math.sin(this.groundPitch); FY -= m * g * Math.sin(this.groundRoll) * 0.6;
    const axB = FX / m, ayB = FY / m;
    this.u += (axB + r * vl) * dt; this.v += (ayB - r * u) * dt; this.r += MZ / c.Iz * dt;
    // standstill damping (avoids jitter when parked)
    if (sp < 0.6 && thr < 0.05 && Math.abs(Tdrive) < 1) { this.u *= 0.9; this.v *= 0.85; this.r *= 0.85; }
    const fl = Math.min(1, dt / 0.09); this.ax += (axB - this.ax) * fl; this.ay += (ayB - this.ay) * fl;
    // ---- integrate pose
    this.yaw = wrapAngle(this.yaw + this.r * dt);
    const fx2 = Math.sin(this.yaw), fz2 = Math.cos(this.yaw), lx2 = Math.cos(this.yaw), lz2 = -Math.sin(this.yaw);
    this.x += (fx2 * this.u + lx2 * this.v) * dt; this.z += (fz2 * this.u + lz2 * this.v) * dt;
    this.distance += sp * dt;
    this.collide();
    // visual body motion (suspension feel)
    this.pitch += (clamp(-this.ax * 0.007, -0.05, 0.05) - this.pitch) * Math.min(1, dt * 8);
    this.roll += (clamp(this.ay * 0.009, -0.07, 0.07) - this.roll) * Math.min(1, dt * 8);
    if (this.impact > 0) this.impact = Math.max(0, this.impact - dt * 2);
  }
  shift(d) {
    const ng = this.gear + d; if (ng > 5 || ng < -1) return;
    this.gear = ng; this.shiftT = ng === 0 ? 0 : 0.13; this.wantSync = true; this.kickSync = false; this.sinceShift = 0; this.events && this.events.push('shift');
  }
  collide() {
    // allowed area: plaza rectangle or the road corridor (|lat| <= wall)
    if (inPlaza(this.x, this.z)) {
      // garage building walls inside the plaza (x > 29.5 blocked)
      if (this.x > PLAZA.x1 - 1.2) this.hitWall(PLAZA.x1 - 1.2, this.z, -1, 0);
      if (this.z > PLAZA.z1 - 1.2 && TRACK.query(this.x, this.z, this.hintIdx).dist > ROAD.wall) this.hitWall(this.x, PLAZA.z1 - 1.2, 0, -1);
      if (this.z < PLAZA.z0 + 1.2 && TRACK.query(this.x, this.z, this.hintIdx).dist > ROAD.wall) this.hitWall(this.x, PLAZA.z0 + 1.2, 0, 1);
      return;
    }
    const q = TRACK.query(this.x, this.z, this.hintIdx); this.hintIdx = q.i;
    const lim = ROAD.wall - 1.0;
    if (Math.abs(q.lat) > lim) {
      const lx = q.tz, lz = -q.tx; const s = Math.sign(q.lat); const over = Math.abs(q.lat) - lim;
      // if inside the plaza margin, allow
      if (inPlaza(this.x - lx * s * over, this.z - lz * s * over) && inPlaza(this.x + 0, this.z)) return;
      this.hitWall(this.x - lx * s * over, this.z - lz * s * over, -lx * s, -lz * s);
    }
  }
  hitWall(px, pz, nx, nz) {
    this.x = px; this.z = pz;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw);
    let vx = fx * this.u + lx * this.v, vz = fz * this.u + lz * this.v; const vn = vx * nx + vz * nz;
    if (vn < 0) {
      // normal: small restitution on real impacts only; tangential: Coulomb friction proportional to the normal impulse,
      // so a car resting against the rail can still slide along it, steer away or reverse out (no "glue")
      const e = -vn > 2 ? 0.3 : 0, dvn = -(1 + e) * vn;
      const tx = vx - vn * nx, tz = vz - vn * nz, vt = Math.hypot(tx, tz), fr = vt > 1e-6 ? Math.max(0, 1 - 0.6 * dvn / vt) : 0;
      vx = tx * fr + (-e * vn) * nx; vz = tz * fr + (-e * vn) * nz;
      if (-vn > 2) this.r *= 0.6;
      this.impact = Math.min(1, this.impact + Math.abs(vn) / 12); if (Math.abs(vn) > 3 && this.events) this.events.push('hit');
      this.u = vx * fx + vz * fz; this.v = vx * lx + vz * lz;
    }
  }
}
