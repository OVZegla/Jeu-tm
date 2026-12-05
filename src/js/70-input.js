// ---------- inputs: independent multi-touch with Pointer Events + keyboard / mouse
class Input {
  constructor(root) {
    this.root = root; this.ptr = new Map(); this.keys = new Set();
    this.state = { left: 0, right: 0, gas: 0, brake: 0, hand: 0, pad: 0 }; this.padX = 0; this.mode = 'buttons';
    this.onShift = null;
    const down = e => this.down(e), move = e => this.move(e), up = e => this.up(e);
    root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('lostpointercapture', up);
    root.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => { if (e.repeat) return; this.keys.add(e.code); this.keyAction(e); });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    const rel = () => this.releaseAll();
    window.addEventListener('blur', rel); window.addEventListener('pagehide', rel); document.addEventListener('visibilitychange', rel);
    window.addEventListener('orientationchange', rel);
  }
  ctlAt(x, y) { const el = document.elementFromPoint(x, y); const c = el && el.closest && el.closest('[data-ctl]'); return c && this.root.contains(c) ? c.dataset.ctl : null; }
  down(e) {
    const ctl = e.target.closest && e.target.closest('[data-ctl]'); if (!ctl) return;
    e.preventDefault();
    try { this.root.setPointerCapture(e.pointerId); } catch (_) { }
    const p = { ctl: ctl.dataset.ctl, x0: e.clientX, latchGas: false };
    if (p.ctl === 'up' || p.ctl === 'down') { this.onShift && this.onShift(p.ctl === 'up' ? 1 : -1); }
    this.ptr.set(e.pointerId, p); this.refresh();
  }
  move(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return; e.preventDefault();
    if (p.ctl === 'pad') { this.padX = clamp((e.clientX - p.x0) / Math.max(50, window.innerWidth * 0.09), -1, 1); this.refresh(); return; }
    const c = this.ctlAt(e.clientX, e.clientY);
    if (c && c !== p.ctl && c !== 'pad' && c !== 'up' && c !== 'down') {
      // sliding the thumb from the throttle onto the handbrake keeps the throttle (gas + handbrake together)
      if (p.ctl === 'gas' && c === 'hand') p.latchGas = true;
      if (c === 'gas') p.latchGas = false;
      p.ctl = c;
      this.refresh();
    }
  }
  up(e) { if (this.ptr.delete(e.pointerId)) { if (![...this.ptr.values()].some(p => p.ctl === 'pad')) this.padX = 0; this.refresh(); } }
  releaseAll() { this.ptr.clear(); this.keys.clear(); this.padX = 0; this.refresh(); }
  refresh() {
    const s = { left: 0, right: 0, gas: 0, brake: 0, hand: 0, pad: 0 };
    for (const p of this.ptr.values()) { if (p.ctl in s) s[p.ctl] = 1; if (p.latchGas && p.ctl === 'hand') s.gas = 1; }
    this.state = s;
    for (const el of this.root.querySelectorAll('[data-ctl]')) el.classList.toggle('on', !!s[el.dataset.ctl] || (el.dataset.ctl === 'pad' && s.pad));
    const knob = document.getElementById('c-knob'); if (knob) knob.style.transform = `translateX(${this.padX * 60}px)`;
  }
  keyAction(e) { if (this.onKey) this.onKey(e.code, e); }
  read() {
    const k = this.keys, s = this.state;
    const kl = k.has('ArrowLeft') || k.has('KeyA') || k.has('KeyQ'), kr = k.has('ArrowRight') || k.has('KeyD');
    let steer = (s.right || kr ? -1 : 0) + (s.left || kl ? 1 : 0); // + = left
    if (s.pad) steer = -this.padX;
    return {
      steer, throttle: (s.gas || k.has('ArrowUp') || k.has('KeyW') || k.has('KeyZ')) ? 1 : 0,
      brake: (s.brake || k.has('ArrowDown') || k.has('KeyS')) ? 1 : 0, hand: (s.hand || k.has('Space')) ? 1 : 0,
    };
  }
}
