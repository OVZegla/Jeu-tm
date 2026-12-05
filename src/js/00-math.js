'use strict';
// ---------- math helpers (column-major 4x4 matrices, WebGL convention)
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const M4 = {
  ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b, out) {
    const o = out || new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m;
  },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const m = new Float32Array(16);
    m[0] = xx; m[4] = xy; m[8] = xz; m[1] = yx; m[5] = yy; m[9] = yz; m[2] = zx; m[6] = zy; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); m[15] = 1;
    return m;
  },
  // translate * Ry(yaw) * Rx(pitch) * Rz(roll) * scale(sx,1,1)
  trs(x, y, z, yaw, pitch, roll, sx) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0), cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
    // R = Ry*Rx*Rz
    const r00 = cy * cr + sy * sp * sr, r01 = -cy * sr + sy * sp * cr, r02 = sy * cp;
    const r10 = cp * sr, r11 = cp * cr, r12 = -sp;
    const r20 = -sy * cr + cy * sp * sr, r21 = sy * sr + cy * sp * cr, r22 = cy * cp;
    const s = sx || 1, m = new Float32Array(16);
    m[0] = r00 * s; m[1] = r10 * s; m[2] = r20 * s;
    m[4] = r01; m[5] = r11; m[6] = r21;
    m[8] = r02; m[9] = r12; m[10] = r22;
    m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
    return m;
  },
  rotX(a) { const m = M4.ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  invert(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5];
    const b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12];
    const b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!d) return M4.ident(); d = 1 / d;
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  },
  xform(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; },
};

// ---------- mesh builder (shared by both renderers)
// vertex: pos3 nrm3 col3 mat2 (emit code, gloss)
class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, col, emit = 0, gloss = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.m.push(emit, gloss); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // flat quad from 4 points (computes normal)
  fquad(A, B, C, D, col, emit = 0, gloss = 0) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = this.v(...A, nx, ny, nz, col, emit, gloss), b = this.v(...B, nx, ny, nz, col, emit, gloss), c = this.v(...C, nx, ny, nz, col, emit, gloss), d = this.v(...D, nx, ny, nz, col, emit, gloss);
    this.quad(a, b, c, d);
  }
  box(x0, x1, y0, y1, z0, z1, col, emit = 0, gloss = 0) {
    const P = (x, y, z) => [x, y, z];
    this.fquad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), col, emit, gloss);
    this.fquad(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), col, emit, gloss);
    this.fquad(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), col, emit, gloss);
    this.fquad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), col, emit, gloss);
    this.fquad(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), col, emit, gloss);
  }
  // oriented box: centre, half sizes along (right r, up u, fwd f) vectors
  obox(c, r, u, f, hr, hu, hf, col, emit = 0, gloss = 0) {
    const P = (a, b, d) => [c[0] + r[0] * a * hr + u[0] * b * hu + f[0] * d * hf, c[1] + r[1] * a * hr + u[1] * b * hu + f[1] * d * hf, c[2] + r[2] * a * hr + u[2] * b * hu + f[2] * d * hf];
    this.fquad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), col, emit, gloss);
    this.fquad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), col, emit, gloss);
    this.fquad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), col, emit, gloss);
    this.fquad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), col, emit, gloss);
    this.fquad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), col, emit, gloss);
  }
  cone(x, y, z, r, h, seg, col, colTop) {
    const top = this.count; this.v(x, y + h, z, 0, 1, 0, colTop || col);
    const s = Math.hypot(r, h);
    for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, cx = Math.cos(a), cz = Math.sin(a); this.v(x + cx * r, y, z + cz * r, cx * h / s, r / s, cz * h / s, col); }
    for (let k = 0; k < seg; k++) this.tri(top, top + 2 + k, top + 1 + k);
  }
  append(mb, mat) { // append another builder, optional transform
    const base = this.count;
    for (let k = 0; k < mb.p.length; k += 3) {
      if (mat) { const q = M4.xform(mat, mb.p[k], mb.p[k + 1], mb.p[k + 2]); this.p.push(q[0], q[1], q[2]); const nn = [mat[0] * mb.n[k] + mat[4] * mb.n[k + 1] + mat[8] * mb.n[k + 2], mat[1] * mb.n[k] + mat[5] * mb.n[k + 1] + mat[9] * mb.n[k + 2], mat[2] * mb.n[k] + mat[6] * mb.n[k + 1] + mat[10] * mb.n[k + 2]]; this.n.push(...nn); }
      else { this.p.push(mb.p[k], mb.p[k + 1], mb.p[k + 2]); this.n.push(mb.n[k], mb.n[k + 1], mb.n[k + 2]); }
    }
    this.c.push(...mb.c); this.m.push(...mb.m);
    for (const ix of mb.i) this.i.push(ix + base);
  }
  build(name) {
    const nv = this.count;
    const mesh = { name, pos: new Float32Array(this.p), nrm: new Float32Array(this.n), col: new Float32Array(this.c), mat: new Float32Array(this.m), idx: nv > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), dirty: true };
    computeBounds(mesh);
    return mesh;
  }
}
function computeBounds(mesh) {
  const p = mesh.pos; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let k = 0; k < p.length; k += 3) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); z0 = Math.min(z0, p[k + 2]); z1 = Math.max(z1, p[k + 2]); }
  mesh.center = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  mesh.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
}
// split a big builder into spatial chunks (for culling, both renderers)
function chunked(mb, size, name) {
  const groups = new Map();
  for (let t = 0; t < mb.i.length; t += 3) {
    const a = mb.i[t] * 3; const key = Math.floor(mb.p[a] / size) + ',' + Math.floor(mb.p[a + 2] / size);
    let g = groups.get(key); if (!g) { g = []; groups.set(key, g); } g.push(mb.i[t], mb.i[t + 1], mb.i[t + 2]);
  }
  const out = [];
  for (const [key, tris] of groups) {
    const sub = new MeshBuilder(); const remap = new Map();
    for (const ix of tris) {
      let j = remap.get(ix);
      if (j === undefined) { j = sub.count; remap.set(ix, j); sub.p.push(mb.p[ix * 3], mb.p[ix * 3 + 1], mb.p[ix * 3 + 2]); sub.n.push(mb.n[ix * 3], mb.n[ix * 3 + 1], mb.n[ix * 3 + 2]); sub.c.push(mb.c[ix * 3], mb.c[ix * 3 + 1], mb.c[ix * 3 + 2]); sub.m.push(mb.m[ix * 2], mb.m[ix * 2 + 1]); }
      sub.i.push(j);
    }
    out.push(sub.build(name + ':' + key));
  }
  return out;
}
