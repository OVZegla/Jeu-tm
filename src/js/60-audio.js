// ---------- synthesised engine sound (approximation, not a C30A recording)
// layers: V6 firing pulse (rpm/20 Hz) + harmonics, intake noise, VTEC high-cam layer, tyres, wind, turbo whistle / blow-off
class EngineAudio {
  constructor() { this.ctx = null; this.on = false; this.vol = 0.8; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { }); return true; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { this.ctx = new AC(); } catch (e) { return false; }
    const c = this.ctx; const now = c.currentTime;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master); this.bus = comp;
    const osc = (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(now); return o; };
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    // engine body
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 1.4; this.lp.connect(this.bus);
    this.gBody = gain(0.0, this.lp);
    this.o1 = osc('sawtooth', 40); this.o2 = osc('square', 20); this.o3 = osc('sawtooth', 80);
    const g1 = gain(0.5, this.gBody), g2 = gain(0.32, this.gBody), g3 = gain(0.18, this.gBody); this.o1.connect(g1); this.o2.connect(g2); this.o3.connect(g3);
    // waveshaper for rasp under load
    this.shaper = c.createWaveShaper(); const curve = new Float32Array(256); for (let k = 0; k < 256; k++) { const x = k / 128 - 1; curve[k] = Math.tanh(x * 2.2); } this.shaper.curve = curve;
    this.gRasp = gain(0, this.bus); const bpR = c.createBiquadFilter(); bpR.type = 'bandpass'; bpR.Q.value = 0.9; bpR.connect(this.gRasp); this.bpR = bpR; this.shaper.connect(bpR);
    const gs = gain(0.6, this.shaper); this.o1.connect(gs);
    // VTEC high-cam layer (brighter, 2nd/3rd order)
    this.oV = osc('sawtooth', 120); this.bpV = c.createBiquadFilter(); this.bpV.type = 'bandpass'; this.bpV.Q.value = 2.5; this.gV = gain(0, this.bus); this.oV.connect(this.bpV); this.bpV.connect(this.gV);
    // noise sources
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    const noise = () => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(now); return s; };
    this.bpI = c.createBiquadFilter(); this.bpI.type = 'bandpass'; this.bpI.Q.value = 1.2; this.gI = gain(0, this.bus); noise().connect(this.bpI); this.bpI.connect(this.gI);
    this.bpT = c.createBiquadFilter(); this.bpT.type = 'bandpass'; this.bpT.Q.value = 6; this.bpT.frequency.value = 950; this.gT = gain(0, this.bus); noise().connect(this.bpT); this.bpT.connect(this.gT);
    this.bpT2 = c.createBiquadFilter(); this.bpT2.type = 'bandpass'; this.bpT2.Q.value = 9; this.bpT2.frequency.value = 1450; this.bpT.connect(this.bpT2); this.bpT2.connect(this.gT);
    this.lpW = c.createBiquadFilter(); this.lpW.type = 'lowpass'; this.lpW.frequency.value = 500; this.gW = gain(0, this.bus); noise().connect(this.lpW); this.lpW.connect(this.gW);
    // turbo whistle
    this.oTb = osc('sine', 3000); this.gTb = gain(0, this.bus); this.oTb.connect(this.gTb);
    this.bovNoise = noise; this.on = true;
    this.master.gain.setTargetAtTime(this.vol, now, 0.3);
    return true;
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => { }); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => { }); }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  // profile: 'origine' | 'prepa' | 'turbo'
  update(s) {
    if (!this.on || !this.ctx) return; const c = this.ctx, t = c.currentTime, k = 0.03;
    const rpm = clamp(s.rpm, 600, 9000), load = s.load, f = rpm / 20; // V6 four-stroke: 3 pulses / rev
    const prep = s.profile !== 'origine'; const exh = s.exhaust ? 1.35 : 1;
    this.o1.frequency.setTargetAtTime(f, t, k); this.o2.frequency.setTargetAtTime(f / 2, t, k); this.o3.frequency.setTargetAtTime(f * 1.5, t, k);
    this.oV.frequency.setTargetAtTime(f * 2, t, k); this.bpV.frequency.setTargetAtTime(f * 2.2, t, k);
    const cut = 380 + rpm * 0.22 + load * 1700 + (prep ? 400 : 0);
    this.lp.frequency.setTargetAtTime(cut, t, k);
    const body = (0.16 + load * 0.34 + rpm / 9000 * 0.12) * exh * (s.cut ? 0.35 : 1);
    this.gBody.gain.setTargetAtTime(body, t, k);
    this.bpR.frequency.setTargetAtTime(f * 3, t, k); this.gRasp.gain.setTargetAtTime((0.02 + load * 0.09) * exh * smoothstep(2000, 7000, rpm), t, k);
    const vt = smoothstep(s.vtec - 150, s.vtec + 250, rpm) * (0.25 + load * 0.75);
    this.gV.gain.setTargetAtTime(vt * 0.11 * (s.intake ? 1.4 : 1), t, 0.05);
    this.bpI.frequency.setTargetAtTime(500 + rpm * 0.35, t, k); this.gI.gain.setTargetAtTime(load * (0.04 + rpm / 8000 * 0.08) * (s.intake ? 1.8 : 1), t, k);
    this.gT.gain.setTargetAtTime(clamp((s.slip - 2.5) / 7, 0, 1) * 0.5, t, 0.04); this.bpT.frequency.setTargetAtTime(850 + clamp(s.slip, 0, 15) * 25, t, 0.05);
    this.gW.gain.setTargetAtTime(clamp(s.speed / 50, 0, 1) ** 2 * 0.22, t, 0.1); this.lpW.frequency.setTargetAtTime(300 + s.speed * 12, t, 0.1);
    this.oTb.frequency.setTargetAtTime(2200 + s.boost * 9000, t, 0.05); this.gTb.gain.setTargetAtTime(s.turbo ? s.boost * 0.035 : 0, t, 0.05);
  }
  blowoff() {
    if (!this.on) return; const c = this.ctx, t = c.currentTime; const src = this.bovNoise(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 1.5;
    const g = c.createGain(); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.45); src.connect(bp); bp.connect(g); g.connect(this.bus); src.stop(t + 0.5);
  }
  thump(v) {
    if (!this.on) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const g = c.createGain(); g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.3);
  }
}
