// ---------- Canvas 2D fallback: same scene, same camera, painter's algorithm with near-plane clipping
class Canvas2DRenderer {
  constructor(canvas) {
    this.kind = 'canvas2d'; this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Canvas 2D indisponible');
    this.maxDist = 230; this.budget = 5200; this.stats = { tris: 0, calls: 0 };
    this.polys = []; this.pool = [];
  }
  resize(w, h) { this.canvas.width = w; this.canvas.height = h; }
  shade(light, cam, px, py, pz, nx, ny, nz, cr, cg, cb, emit, gloss, out) {
    if (emit > 3.5 && emit < 4.5) { out[0] = cr * light.stars; out[1] = cg * light.stars; out[2] = cb * light.stars; return; }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    let vx = cam.eye[0] - px, vy = cam.eye[1] - py, vz = cam.eye[2] - pz; const dist = Math.hypot(vx, vy, vz) || 1; vx /= dist; vy /= dist; vz /= dist;
    if (nx * vx + ny * vy + nz * vz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const S = light.sunDir; const ndl = Math.max(0, nx * S[0] + ny * S[1] + nz * S[2]); const t = ny * 0.5 + 0.5;
    let r = cr * (lerp(light.ground[0], light.sky[0], t) + light.sunCol[0] * ndl), g = cg * (lerp(light.ground[1], light.sky[1], t) + light.sunCol[1] * ndl), b = cb * (lerp(light.ground[2], light.sky[2], t) + light.sunCol[2] * ndl);
    if (gloss > 0) { const f = Math.pow(1 - Math.max(0, nx * vx + ny * vy + nz * vz), 4) * gloss * 0.6; r += light.sky[0] * f; g += light.sky[1] * f; b += light.sky[2] * f; }
    if (light.hlOn > 0.5) {
      const L0 = light.hl0, D = light.hld; let dx = px - L0[0], dy = py - L0[1], dz = pz - L0[2]; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
      const c = dx * D[0] + dy * D[1] + dz * D[2]; const k = (smoothstep(0.8, 0.94, c) + smoothstep(0.35, 0.9, c) * 0.18) / (1 + d * d * 0.0016) * 5.2 * (Math.max(0, -(nx * dx + ny * dy + nz * dz)) * 0.85 + 0.15);
      r += cr * k; g += cg * k * 0.95; b += cb * k * 0.82;
      if (emit > 4.5 && emit < 5.5) { const fac = smoothstep(0.75, 0.95, c) / (1 + d * 0.02) * 3; r += fac; g += fac * 0.6; b += fac * 0.15; }
    }
    if (emit > 0.5 && emit < 1.5) { r += light.tail; g += light.tail * 0.08; b += light.tail * 0.05; }
    if (emit > 1.5 && emit < 2.5) { r += light.head; g += light.head * 0.97; b += light.head * 0.9; }
    if (emit > 4.5 && emit < 5.5) { r += 0.08 * light.night; g += 0.05 * light.night; }
    if (emit > 5.5 && emit < 6.5) { r += cr * light.lamp; g += cg * light.lamp; b += cb * light.lamp; }
    const f = clamp(1 - Math.exp(-Math.pow(dist * light.fogDen, 1.5)), 0, 1);
    out[0] = lerp(r, light.fog[0], f); out[1] = lerp(g, light.fog[1], f); out[2] = lerp(b, light.fog[2], f);
  }
  render(cam, light, items, alphaQuads) {
    const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
    // sky gradient
    const grd = ctx.createLinearGradient(0, 0, 0, H * 0.65); const c3 = a => `rgb(${a.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
    grd.addColorStop(0, c3(light.zenith)); grd.addColorStop(1, c3(light.horizon)); ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    const vp = cam.vp; const polys = this.polys; let np = 0; let tris = 0;
    const col = [0, 0, 0]; const near = 0.3;
    const ex = cam.eye[0], ey = cam.eye[1], ez = cam.eye[2];
    for (const it of items) {
      const m = it.mesh; if (m.name === 'sky') continue;
      if (!it.always && !cam.visible(m, it.model)) continue;
      const far = it.far2d || this.maxDist;
      let cc = m.center; if (it.model) cc = M4.xform(it.model, cc[0], cc[1], cc[2]);
      if (Math.hypot(cc[0] - ex, cc[1] - ey, cc[2] - ez) - m.radius > far) continue;
      const M = it.model || IDENT; const P = m.pos, Nn = m.nrm, C = m.col, MT = m.mat, I = m.idx;
      const nv = P.length / 3; if (!m._w || m._w.length < nv * 4) { m._w = new Float32Array(nv * 4); m._p = new Float32Array(nv * 3); }
      const cw = m._w, wp = m._p;
      for (let v = 0; v < nv; v++) {
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        const wx = M[0] * x + M[4] * y + M[8] * z + M[12], wy = M[1] * x + M[5] * y + M[9] * z + M[13], wz = M[2] * x + M[6] * y + M[10] * z + M[14];
        wp[v * 3] = wx; wp[v * 3 + 1] = wy; wp[v * 3 + 2] = wz;
        cw[v * 4] = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]; cw[v * 4 + 1] = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]; cw[v * 4 + 3] = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      }
      const layer = it.layer || 3; const cull = it.cull;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        const wa = cw[a * 4 + 3], wb = cw[b * 4 + 3], wc = cw[c * 4 + 3];
        if (wa < near && wb < near && wc < near) continue;
        const cx = (wp[a * 3] + wp[b * 3] + wp[c * 3]) / 3, cy = (wp[a * 3 + 1] + wp[b * 3 + 1] + wp[c * 3 + 1]) / 3, cz = (wp[a * 3 + 2] + wp[b * 3 + 2] + wp[c * 3 + 2]) / 3;
        const dd = (cx - ex) * (cx - ex) + (cy - ey) * (cy - ey) + (cz - ez) * (cz - ez); if (dd > far * far) continue;
        let nx = Nn[a * 3] + Nn[b * 3] + Nn[c * 3], ny = Nn[a * 3 + 1] + Nn[b * 3 + 1] + Nn[c * 3 + 1], nz = Nn[a * 3 + 2] + Nn[b * 3 + 2] + Nn[c * 3 + 2];
        const wnx = M[0] * nx + M[4] * ny + M[8] * nz, wny = M[1] * nx + M[5] * ny + M[9] * nz, wnz = M[2] * nx + M[6] * ny + M[10] * nz;
        if (cull && (wnx * (cx - ex) + wny * (cy - ey) + wnz * (cz - ez)) > 0) continue;
        // screen polygon (with near clipping)
        const pts = this.clip(cw, a, b, c, near, W, H); if (!pts) continue;
        this.shade(light, cam, cx, cy, cz, wnx, wny, wnz, (C[a * 3] + C[b * 3] + C[c * 3]) / 3, (C[a * 3 + 1] + C[b * 3 + 1] + C[c * 3 + 1]) / 3, (C[a * 3 + 2] + C[b * 3 + 2] + C[c * 3 + 2]) / 3, MT[a * 2], MT[a * 2 + 1], col);
        let p = polys[np]; if (!p) p = polys[np] = {}; np++;
        p.pts = pts; p.key = layer * 1e7 - Math.sqrt(dd); p.fill = `rgb(${(clamp(col[0], 0, 1) * 255) | 0},${(clamp(col[1], 0, 1) * 255) | 0},${(clamp(col[2], 0, 1) * 255) | 0})`;
        tris++;
      }
    }
    const list = polys.slice(0, np); list.sort((p, q) => p.key - q.key);
    const start = Math.max(0, list.length - this.budget);
    ctx.lineJoin = 'round'; ctx.lineWidth = 1;
    for (let k = start; k < list.length; k++) {
      const p = list[k]; const s = p.pts; ctx.beginPath(); ctx.moveTo(s[0], s[1]); for (let j = 2; j < s.length; j += 2) ctx.lineTo(s[j], s[j + 1]); ctx.closePath();
      ctx.fillStyle = p.fill; ctx.strokeStyle = p.fill; ctx.fill(); ctx.stroke();
    }
    // alpha quads (shadow, smoke)
    if (alphaQuads && alphaQuads.n) {
      const d = alphaQuads.data;
      for (let q = 0; q < alphaQuads.n; q++) {
        const o = q * 42; const s = [];
        for (const v of [0, 1, 2, 5]) { const pr = cam.project([d[o + v * 7], d[o + v * 7 + 1], d[o + v * 7 + 2]]); if (!pr) { s.length = 0; break; } s.push(pr[0] * W, pr[1] * H); }
        if (!s.length) continue;
        ctx.globalAlpha = d[o + 6]; ctx.fillStyle = `rgb(${(d[o + 3] * 255) | 0},${(d[o + 4] * 255) | 0},${(d[o + 5] * 255) | 0})`;
        ctx.beginPath(); ctx.moveTo(s[0], s[1]); for (let j = 2; j < s.length; j += 2) ctx.lineTo(s[j], s[j + 1]); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    this.stats.tris = list.length - start; this.stats.calls = items.length;
  }
  clip(cw, a, b, c, near, W, H) {
    const V = [a, b, c]; let poly = V.map(i => [cw[i * 4], cw[i * 4 + 1], cw[i * 4 + 3]]);
    if (poly.some(p => p[2] < near)) {
      const out = [];
      for (let k = 0; k < 3; k++) {
        const P = poly[k], Q = poly[(k + 1) % 3]; const pin = P[2] >= near, qin = Q[2] >= near;
        if (pin) out.push(P);
        if (pin !== qin) { const t = (near - P[2]) / (Q[2] - P[2]); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t, near]); }
      }
      if (out.length < 3) return null; poly = out;
    }
    const s = []; let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const p of poly) { const x = (p[0] / p[2] + 1) * 0.5 * W, y = (1 - p[1] / p[2]) * 0.5 * H; s.push(x, y); minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    if (maxx < 0 || minx > W || maxy < 0 || miny > H) return null;
    return s;
  }
}
