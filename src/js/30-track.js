// ---------- world: original mountain loop "Col de Thon Mayo" (fictional)
// axes: x / z horizontal, y up. Heading th: dir = (sin th, cos th); th increases = turn left.
const ROAD = { half: 3.6, laneLine: 3.3, shoulder: 4.8, wall: 6.6, step: 2 };
const PLAZA = { x0: -4, x1: 30, z0: -18, z1: 18, h: 0 };
const GARAGE_POS = { x: 22, z: 0, yaw: -Math.PI / 2 }; // car spawn in front of the door, facing the road (-x)

const TRACK = (() => {
  // [S, length, grade] | [A, radius, angleDeg(+left), grade]
  const segs = [
    ['S', 70, 0], ['A', 40, -90, 0.03], ['S', 110, 0.065],
    ['A', 15, 165, 0.06], ['S', 150, 0.08],                  // hairpin 1
    ['A', 14, -150, 0.06], ['S', 150, 0.08],                 // hairpin 2
    ['A', 16, 155, 0.06], ['S', 140, 0.06], ['S', 60, 0.01], // hairpin 3, viewpoint straight
    ['A', 50, 100, -0.02], ['S', 80, -0.06], ['A', 60, -40, -0.065], ['A', 60, 40, -0.065],
    ['S', 60, -0.06], ['A', 40, 50, -0.06], ['S', 40, -0.06], ['A', 50, -50, -0.06], ['S', 70, -0.05],
    ['A', 45, 90, -0.04], ['S', 40, -0.03],
  ];

  const st = ROAD.step; const P = []; let x = 0, z = -40, h = 0, th = 0;
  P.push([x, z, h]);
  const move = (g) => { x += Math.sin(th) * st; z += Math.cos(th) * st; h += g * st; P.push([x, z, h]); };
  for (const s of segs) {
    if (s[0] === 'S') { const n = Math.round(s[1] / st); for (let k = 0; k < n; k++) move(s[2]); }
    else { const L = s[1] * Math.abs(s[2]) * DEG; const n = Math.max(2, Math.round(L / st)); const d = s[2] * DEG / n; for (let k = 0; k < n; k++) { th += d / 2; move(s[3]); th += d / 2; } }
  }
  // close the loop with a Hermite curve back to the start, arriving heading north
  const E = [x, z], T1 = [Math.sin(th), Math.cos(th)], S0 = [0, -40], T0 = [0, 1];
  const dist = Math.hypot(S0[0] - E[0], S0[1] - E[1]);
  const k1 = dist * 1.1, k0 = dist * 1.1; const nC = Math.round(dist * 1.35 / st); const hE = h;
  for (let k = 1; k < nC; k++) {
    const t = k / nC, t2 = t * t, t3 = t2 * t; const a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, d = t3 - t2;
    P.push([a * E[0] + b * k1 * T1[0] + c * S0[0] + d * k0 * T0[0], a * E[1] + b * k1 * T1[1] + c * S0[1] + d * k0 * T0[1], lerp(hE, 0, t)]);
  }
  // resample at constant spacing
  const raw = P; const cum = [0];
  for (let k = 1; k < raw.length; k++) cum.push(cum[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
  const total0 = cum[cum.length - 1] + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  const N = Math.round(total0 / st); const pts = []; let j = 0;
  for (let k = 0; k < N; k++) {
    const s = k * total0 / N; while (j < raw.length - 1 && cum[j + 1] < s) j++;
    const a = raw[j], b = j + 1 < raw.length ? raw[j + 1] : raw[0]; const segL = (j + 1 < raw.length ? cum[j + 1] : total0) - cum[j];
    const t = segL > 0 ? (s - cum[j]) / segL : 0; pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
  }
  // smooth heights (circular), keep plaza flat
  let hs = pts.map(p => p[2]);
  for (let it = 0; it < 6; it++) { const o = hs.slice(); for (let k = 0; k < N; k++) { let sum = 0; for (let m = -6; m <= 6; m++) sum += o[(k + m + N) % N]; hs[k] = sum / 13; } }
  const xs = new Float32Array(N), zs = new Float32Array(N), ys = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N), bank = new Float32Array(N), curv = new Float32Array(N);
  for (let k = 0; k < N; k++) { xs[k] = pts[k][0]; zs[k] = pts[k][1]; const flat = smoothstep(30, 60, Math.hypot(xs[k], zs[k])); ys[k] = hs[k] * flat; }
  for (let k = 0; k < N; k++) {
    const a = (k - 1 + N) % N, b = (k + 1) % N; let dx = xs[b] - xs[a], dz = zs[b] - zs[a]; const l = Math.hypot(dx, dz) || 1; tx[k] = dx / l; tz[k] = dz / l;
  }
  for (let k = 0; k < N; k++) {
    const a = (k - 3 + N) % N, b = (k + 3) % N; const ha = Math.atan2(tx[a], tz[a]), hb = Math.atan2(tx[b], tz[b]);
    curv[k] = wrapAngle(hb - ha) / (6 * st); // + = turning left
  }
  for (let k = 0; k < N; k++) { let s = 0; for (let m = -5; m <= 5; m++) s += curv[(k + m + N) % N]; bank[k] = clamp(s / 11 * 2.2, -0.06, 0.06); } // banking toward the inside (dévers)
  const length = N * st;
  // spatial hash of samples
  const CELL = 24; const grid = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  for (let k = 0; k < N; k++) { const kk = key(Math.floor(xs[k] / CELL), Math.floor(zs[k] / CELL)); let a = grid.get(kk); if (!a) grid.set(kk, a = []); a.push(k); }
  function near(x, z, rad) {
    const out = []; const r = Math.ceil(rad / CELL); const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -r; i <= r; i++) for (let j2 = -r; j2 <= r; j2++) { const a = grid.get(key(cx + i, cz + j2)); if (a) for (const k of a) out.push(k); }
    return out;
  }
  // project a point on segment k..k+1, returns {d2, t, lat}
  function projSeg(k, x, z) {
    const b = (k + 1) % N; const ax = xs[k], az = zs[k], dx = xs[b] - ax, dz = zs[b] - az; const L2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / L2; t = clamp(t, 0, 1);
    const px = ax + dx * t, pz = az + dz * t; const ex = x - px, ez = z - pz;
    const l = Math.sqrt(L2); const lat = (ex * dz - ez * dx) / l; // + = left of travel direction (left = (tz,-tx))
    return { d2: ex * ex + ez * ez, t, lat };
  }
  function query(x, z, hint) {
    let best = -1, bd = 1e18, bt = 0, blat = 0;
    const test = k => { const r = projSeg(k, x, z); if (r.d2 < bd) { bd = r.d2; best = k; bt = r.t; blat = r.lat; } };
    if (hint >= 0) { for (let m = -30; m <= 30; m++) test((hint + m + N) % N); }
    if (hint < 0 || bd > 12 * 12) { for (const k of near(x, z, 48)) { test(k); test((k - 1 + N) % N); } }
    if (best < 0) { for (let k = 0; k < N; k += 2) test(k); }
    const b = (best + 1) % N; const hc = lerp(ys[best], ys[b], bt); const bk = lerp(bank[best], bank[b], bt);
    return { i: best, t: bt, s: (best + bt) * st, lat: blat, dist: Math.sqrt(bd), hc, bank: bk, tx: lerp(tx[best], tx[b], bt), tz: lerp(tz[best], tz[b], bt) };
  }
  function roadHeight(q) { // surface height across the profile
    const a = Math.abs(q.lat); let y = q.hc + q.bank * q.lat;
    if (a > ROAD.half) y -= Math.min(a - ROAD.half, ROAD.shoulder - ROAD.half) * 0.06;
    if (a > ROAD.shoulder) y -= (a - ROAD.shoulder) * 0.25;
    return y;
  }
  return { N, xs, zs, ys, tx, tz, bank, curv, length, query, roadHeight, near, step: st };
})();

function inPlaza(x, z) { return x > PLAZA.x0 && x < PLAZA.x1 && z > PLAZA.z0 && z < PLAZA.z1; }

// ---------- terrain height field (derived from the road so slopes meet the shoulders)
const TERRAIN = (() => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let k = 0; k < TRACK.N; k++) { x0 = Math.min(x0, TRACK.xs[k]); x1 = Math.max(x1, TRACK.xs[k]); z0 = Math.min(z0, TRACK.zs[k]); z1 = Math.max(z1, TRACK.zs[k]); }
  const M = 420, cell = 10; x0 = Math.floor((x0 - M) / cell) * cell; z0 = Math.floor((z0 - M) / cell) * cell; x1 = Math.ceil((x1 + M) / cell) * cell; z1 = Math.ceil((z1 + M) / cell) * cell;
  const nx = (x1 - x0) / cell + 1, nz = (z1 - z0) / cell + 1; const H = new Float32Array(nx * nz);
  const R = rng(7);
  const noise = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) * 5 + Math.sin(x * 0.053 + z * 0.041) * 2.2 + Math.sin(x * 0.11 - z * 0.13) * 0.8;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const sub = []; for (let k = 0; k < TRACK.N; k += 3) sub.push(k);
  const H0 = new Float32Array(nx * nz); // smooth base without the road flattening
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell; let sw = 0, sh = 0, dmin = 1e9, hmin = 0;
    for (const k of sub) { const dx = x - TRACK.xs[k], dz = z - TRACK.zs[k]; const d2 = dx * dx + dz * dz; const w = 1 / (d2 * d2 + 1); sw += w; sh += w * TRACK.ys[k]; if (d2 < dmin) { dmin = d2; hmin = TRACK.ys[k]; } }
    const d = Math.sqrt(dmin); let base = sh / sw;
    // valley to the south-west, ridges north-east
    const far = smoothstep(40, 260, d);
    const ridge = (z - cz) * 0.12 + (x - cx) * 0.05;
    base += far * (ridge * 0.6 + noise(x, z) * 1.6 - 18 * smoothstep(-100, -400, z - cz));
    base += smoothstep(10, 60, d) * noise(x, z) * 0.6;
    H0[j * nx + i] = base;
  }
  // flatten near the road using exact projection
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell; const q = TRACK.query(x, z, -1);
    let h = H0[j * nx + i];
    if (q.dist < 40) { const rh = TRACK.roadHeight({ ...q, lat: clamp(q.lat, -ROAD.shoulder, ROAD.shoulder) }) - 0.45; h = lerp(rh, h, smoothstep(ROAD.wall, 30, q.dist)); }
    if (inPlaza(x, z) || Math.hypot(x - PLAZA.x1, z) < 40) h = Math.min(h, lerp(-0.3, h, smoothstep(0, 30, Math.max(0, Math.max(PLAZA.x0 - x, x - PLAZA.x1, PLAZA.z0 - z, z - PLAZA.z1)))));
    H[j * nx + i] = h;
  }
  function at(x, z) {
    const fx = clamp((x - x0) / cell, 0, nx - 1.001), fz = clamp((z - z0) / cell, 0, nz - 1.001); const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = H[j * nx + i], b = H[j * nx + i + 1], c = H[(j + 1) * nx + i], d = H[(j + 1) * nx + i + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); // matches triangle split
  }
  return { x0, z0, x1, z1, nx, nz, cell, H, at };
})();

function surfaceAt(x, z, hint) {
  if (inPlaza(x, z)) return { y: PLAZA.h, mu: 1.0, q: null, kind: 'plaza' };
  const q = TRACK.query(x, z, hint);
  if (Math.abs(q.lat) < ROAD.wall + 1) {
    const a = Math.abs(q.lat);
    return { y: TRACK.roadHeight(q), mu: a < ROAD.half + 0.1 ? 1.0 : a < ROAD.shoulder ? 0.75 : 0.6, q, kind: a < ROAD.half + 0.1 ? 'asphalte' : 'accotement' };
  }
  return { y: TERRAIN.at(x, z), mu: 0.55, q, kind: 'herbe' };
}

// ---------- world meshes
function buildWorld(quality) {
  const R = rng(1234);
  const out = { opaque: [], decor: [] };
  const C = {
    asph: [0.16, 0.165, 0.17], asph2: [0.13, 0.135, 0.14], line: [0.86, 0.86, 0.82], yel: [0.85, 0.65, 0.12], shoulder: [0.32, 0.29, 0.24],
    grass: [0.2, 0.3, 0.12], grass2: [0.27, 0.33, 0.15], rock: [0.36, 0.34, 0.3], rail: [0.72, 0.74, 0.76], post: [0.3, 0.3, 0.32],
    refl: [1.0, 0.55, 0.1], white: [0.9, 0.9, 0.88], trunk: [0.25, 0.17, 0.1], leaf: [0.08, 0.2, 0.09], leaf2: [0.11, 0.25, 0.1], sign: [0.95, 0.72, 0.08],
  };
  // road ribbon
  const road = new MeshBuilder();
  const N = TRACK.N; const prof = [-ROAD.wall - 1.5, -ROAD.shoulder, -ROAD.half, ROAD.half, ROAD.shoulder, ROAD.wall + 1.5];
  const prev = [];
  for (let k = 0; k <= N; k++) {
    const i = k % N; const x = TRACK.xs[i], z = TRACK.zs[i]; const lx = TRACK.tz[i], lz = -TRACK.tx[i];
    const row = prof.map((o, n) => {
      const q = { hc: TRACK.ys[i], bank: TRACK.bank[i], lat: o }; let y = TRACK.roadHeight(q);
      if (n === 0 || n === 5) y = Math.min(y, TERRAIN.at(x + lx * o, z + lz * o) + 0.05);
      const col = n === 2 || n === 3 ? ((i >> 3) % 2 ? C.asph : C.asph2) : n === 1 || n === 4 ? C.shoulder : C.grass;
      return road.v(x + lx * o, y, z + lz * o, 0, 1, 0, col, 0, n === 2 || n === 3 ? 0.35 : 0.05);
    });
    if (k > 0) for (let n = 0; n < prof.length - 1; n++) road.quad(prev[n], prev[n + 1], row[n + 1], row[n]);
    prev.length = 0; prev.push(...row);
  }
  // lines (edge white, centre yellow dashed)
  const lines = new MeshBuilder();
  const strip = (off, w, col, dash) => {
    for (let k = 0; k < N; k++) {
      if (dash && (k % 6) >= 3) continue;
      const a = k, b = (k + 1) % N; const P = (i, o) => { const lx = TRACK.tz[i], lz = -TRACK.tx[i]; return [TRACK.xs[i] + lx * o, TRACK.roadHeight({ hc: TRACK.ys[i], bank: TRACK.bank[i], lat: o }) + 0.02, TRACK.zs[i] + lz * o]; };
      lines.fquad(P(a, off - w), P(a, off + w), P(b, off + w), P(b, off - w), col, 0, 0.4);
    }
  };
  strip(ROAD.laneLine, 0.075, C.line, false); strip(-ROAD.laneLine, 0.075, C.line, false); strip(0, 0.07, C.yel, true);
  // guard rails on the downhill side and outside of tight bends, delineators everywhere
  const rails = new MeshBuilder();
  for (let k = 0; k < N; k += 1) {
    const i = k, x = TRACK.xs[i], z = TRACK.zs[i]; const lx = TRACK.tz[i], lz = -TRACK.tx[i];
    if (Math.hypot(x, z + 0) < 45) continue;
    for (const side of [1, -1]) {
      const o = side * (ROAD.shoulder + 0.4); const px = x + lx * o, pz = z + lz * o; const ry = TRACK.roadHeight({ hc: TRACK.ys[i], bank: TRACK.bank[i], lat: o });
      const down = TERRAIN.at(x + lx * side * 14, z + lz * side * 14) < TRACK.ys[i] - 1.2; const outside = TRACK.curv[i] * side < -0.03;
      if (down || outside) {
        const b = (i + 1) % N; const lxb = TRACK.tz[b], lzb = -TRACK.tx[b]; const qx = TRACK.xs[b] + lxb * o, qz = TRACK.zs[b] + lzb * o;
        const qy = TRACK.roadHeight({ hc: TRACK.ys[b], bank: TRACK.bank[b], lat: o });
        rails.fquad([px, ry + 0.5, pz], [qx, qy + 0.5, qz], [qx, qy + 0.82, qz], [px, ry + 0.82, pz], C.rail, 0, 0.7);
        rails.fquad([qx, qy + 0.5, qz], [px, ry + 0.5, pz], [px, ry + 0.82, pz], [qx, qy + 0.82, qz], C.rail, 0, 0.7);
        if (k % 2 === 0) rails.box(px - 0.06, px + 0.06, ry - 0.3, ry + 0.8, pz - 0.06, pz + 0.06, C.post);
        if (k % 6 === 0) rails.obox([px - lx * side * 0.08, ry + 0.66, pz - lz * side * 0.08], [lx, 0, lz], [0, 1, 0], [TRACK.tx[i], 0, TRACK.tz[i]], 0.01, 0.05, 0.05, C.refl, 5, 0.5);
      } else if (k % 10 === 0) { // delineator post with reflector
        rails.box(px - 0.05, px + 0.05, ry, ry + 1.0, pz - 0.05, pz + 0.05, C.white);
        rails.box(px - 0.055, px + 0.055, ry + 0.82, ry + 0.95, pz - 0.055, pz + 0.055, C.refl, 5, 0.5);
      }
    }
  }
  // chevron signs + convex mirrors at hairpins
  const signs = new MeshBuilder();
  for (let k = 0; k < N; k += 4) {
    const c = TRACK.curv[k]; if (Math.abs(c) < 0.045) continue;
    const prevC = TRACK.curv[(k - 4 + N) % N]; if (Math.abs(prevC) >= 0.045 && k % 12) continue;
    const side = c > 0 ? -1 : 1; // outside of the bend
    const lx = TRACK.tz[k], lz = -TRACK.tx[k]; const o = side * (ROAD.shoulder + 1.1);
    const px = TRACK.xs[k] + lx * o, pz = TRACK.zs[k] + lz * o, py = TRACK.roadHeight({ hc: TRACK.ys[k], bank: TRACK.bank[k], lat: side * ROAD.shoulder });
    const f = [-TRACK.tx[k], 0, -TRACK.tz[k]]; const r = [f[2], 0, -f[0]];
    signs.box(px - 0.04, px + 0.04, py, py + 1.4, pz - 0.04, pz + 0.04, C.post);
    signs.obox([px, py + 1.65, pz], r, [0, 1, 0], f, 0.32, 0.32, 0.02, C.sign, 5, 0.4);
    const dir = c > 0 ? 1 : -1; const cx = [px + f[0] * 0.03, py + 1.65, pz + f[2] * 0.03];
    for (const s of [1, -1]) { // "<" chevron in the sign plane (r, up)
      const a = [dir * 0.12, 0], b = [-dir * 0.1, s * 0.2]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let ux = b[0] - a[0], uy = b[1] - a[1]; const ul = Math.hypot(ux, uy); ux /= ul; uy /= ul;
      const P = (h, v) => [cx[0] + r[0] * h, cx[1] + v, cx[2] + r[2] * h];
      signs.obox(P(m[0], m[1]), [r[0] * ux, uy, r[2] * ux], [-r[0] * uy, ux, -r[2] * uy], f, ul / 2, 0.05, 0.012, [0.05, 0.05, 0.05]);
    }
    if (k % 12 === 0) { // convex mirror
      const mx = px + f[0] * -0.6, mz = pz + f[2] * -0.6; signs.box(mx - 0.04, mx + 0.04, py, py + 2.3, mz - 0.04, mz + 0.04, [0.85, 0.35, 0.1]);
      signs.obox([mx, py + 2.6, mz], r, [0, 1, 0], f, 0.36, 0.36, 0.04, [0.85, 0.35, 0.1]);
      signs.obox([mx + f[0] * 0.05, py + 2.6, mz + f[2] * 0.05], r, [0, 1, 0], f, 0.3, 0.3, 0.02, [0.75, 0.8, 0.85], 0, 1);
    }
  }
  // terrain
  const ter = new MeshBuilder(); const T = TERRAIN;
  const nAt = (i, j) => { const h = (a, b) => T.H[clamp(b, 0, T.nz - 1) * T.nx + clamp(a, 0, T.nx - 1)]; const dx = h(i + 1, j) - h(i - 1, j), dz = h(i, j + 1) - h(i, j - 1); const l = Math.hypot(dx, 2 * T.cell, dz); return [-dx / l, 2 * T.cell / l, -dz / l]; };
  const tv = new Int32Array(T.nx * T.nz);
  for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) {
    const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell, y = T.H[j * T.nx + i]; const n = nAt(i, j);
    const steep = 1 - n[1]; const r = R();
    let col = steep > 0.28 ? C.rock : [lerp(C.grass[0], C.grass2[0], r), lerp(C.grass[1], C.grass2[1], r), lerp(C.grass[2], C.grass2[2], r)];
    if (y < -25) col = [0.3, 0.36, 0.17];
    tv[j * T.nx + i] = ter.v(x, y, z, n[0], n[1], n[2], col, 0, 0.02);
  }
  for (let j = 0; j < T.nz - 1; j++) for (let i = 0; i < T.nx - 1; i++) { const a = tv[j * T.nx + i], b = tv[j * T.nx + i + 1], c = tv[(j + 1) * T.nx + i], d = tv[(j + 1) * T.nx + i + 1]; ter.tri(a, c, b); ter.tri(d, b, c); }
  // trees
  const trees = new MeshBuilder(); const nTrees = quality === 0 ? 350 : quality === 1 ? 750 : 1300; let placed = 0, tries = 0;
  while (placed < nTrees && tries < nTrees * 20) {
    tries++; const k = Math.floor(R() * N); const side = R() < 0.5 ? -1 : 1; const off = side * (ROAD.wall + 3 + R() * R() * 120);
    const x = TRACK.xs[k] + TRACK.tz[k] * off + (R() - 0.5) * 8, z = TRACK.zs[k] - TRACK.tx[k] * off + (R() - 0.5) * 8;
    if (inPlaza(x, z) || Math.hypot(x - 20, z) < 35) continue; const q = TRACK.query(x, z, -1); if (q.dist < ROAD.wall + 2.5) continue;
    const y = TERRAIN.at(x, z); const s = 0.7 + R() * 0.8; const lc = R() < 0.5 ? C.leaf : C.leaf2;
    trees.box(x - 0.18 * s, x + 0.18 * s, y - 0.5, y + 2.2 * s, z - 0.18 * s, z + 0.18 * s, C.trunk);
    trees.cone(x, y + 1.6 * s, z, 2.3 * s, 5.5 * s, 6, lc, [lc[0] * 1.2, lc[1] * 1.25, lc[2] * 1.2]);
    trees.cone(x, y + 4.2 * s, z, 1.6 * s, 5.2 * s, 6, lc, [lc[0] * 1.3, lc[1] * 1.3, lc[2] * 1.3]);
    placed++;
  }
  // garage building (Thon Mayo workshop) + plaza
  const gar = new MeshBuilder(); const bx0 = 30, bx1 = 46, bz0 = -12, bz1 = 12; const blue = [0.1, 0.17, 0.32], yel = [0.95, 0.75, 0.1], conc = [0.42, 0.42, 0.41];
  gar.box(PLAZA.x0 + 4, PLAZA.x1, -0.3, 0.01, PLAZA.z0, PLAZA.z1, conc, 0, 0.2);
  for (let z = -8; z <= 8; z += 4) gar.box(24, 29.5, 0.012, 0.02, z - 0.06, z + 0.06, yel);
  gar.box(bx0, bx1, 0, 7, bz0, bz1, blue, 0, 0.3); // walls (door opening drawn as dark inset)
  gar.box(bx0 - 0.05, bx0 + 0.02, 0.05, 4.6, -5.2, 5.2, [0.05, 0.06, 0.08]);
  gar.box(bx0 - 0.08, bx0, 4.9, 5.4, bz0, bz1, yel, 0, 0.3);
  gar.box(bx0 - 0.4, bx1 + 0.4, 7, 7.4, bz0 - 0.4, bz1 + 0.4, [0.2, 0.22, 0.25]);
  gar.box(bx0 - 0.1, bx0, 5.8, 6.7, -4.5, 4.5, [0.92, 0.92, 0.9], 6, 0.2); // sign board, lit at night
  for (const z of [-7, 7]) { gar.box(26, 26.2, 0, 5.5, z - 0.1, z + 0.1, C.post); gar.box(25.6, 26.4, 5.4, 5.6, z - 0.3, z + 0.3, [1, 0.92, 0.7], 6); }
  // valley village (lights at night)
  const vil = new MeshBuilder(); let nh = 0;
  for (let t = 0; t < 400 && nh < 70; t++) {
    const x = T.x0 + R() * (T.x1 - T.x0), z = T.z0 + R() * (T.z1 - T.z0) * 0.45; const y = TERRAIN.at(x, z);
    if (y > -12 || TRACK.query(x, z, -1).dist < 60) continue; nh++;
    const w = 4 + R() * 5, d = 4 + R() * 5; vil.box(x, x + w, y, y + 3.5, z, z + d, [0.75, 0.72, 0.66]); vil.box(x - 0.3, x + w + 0.3, y + 3.5, y + 4.4, z - 0.3, z + d + 0.3, [0.25, 0.27, 0.32]);
    vil.box(x + w * 0.3, x + w * 0.5, y + 1.2, y + 2.2, z - 0.02, z, [1, 0.8, 0.45], 6);
  }
  // distant mountains ring
  const mtn = new MeshBuilder(); const mc = [(T.x0 + T.x1) / 2, (T.z0 + T.z1) / 2];
  for (let k = 0; k < 28; k++) {
    const a = k / 28 * TAU + R() * 0.1; const dist = 1700 + R() * 700; const x = mc[0] + Math.sin(a) * dist, z = mc[1] + Math.cos(a) * dist;
    const hgt = 260 + R() * 420; const rad = 600 + R() * 400; mtn.cone(x, -60, z, rad, hgt, 7, [0.22, 0.3, 0.25], [0.32, 0.36, 0.33]);
  }
  out.opaque.push(...chunked(ter, 120, 'terrain'), ...chunked(road, 60, 'road'), ...chunked(lines, 60, 'lines'), ...chunked(rails, 60, 'rails'), signs.build('signs'), ...chunked(trees, 80, 'trees'), gar.build('garage-ext'), vil.build('village'));
  out.far = [mtn.build('mountains')];
  out.layers = { terrain: o => o.name.startsWith('terrain'), road: o => o.name.startsWith('road') || o.name.startsWith('lines') };
  return out;
}

// sky dome + stars (emit code 3 = sky gradient, 4 = stars)
function buildSky() {
  const mb = new MeshBuilder(); const seg = 24, rings = 8; const R = 900;
  for (let r = 0; r <= rings; r++) { const el = -0.15 + r / rings * (Math.PI / 2 + 0.15); for (let s = 0; s <= seg; s++) { const a = s / seg * TAU; mb.v(Math.cos(el) * Math.sin(a) * R, Math.sin(el) * R, Math.cos(el) * Math.cos(a) * R, 0, 0, 0, [0, 0, 0], 3); } }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + 1, c = a + seg + 1, d = c + 1; mb.quad(a, c, d, b); }
  const st = rng(99);
  for (let k = 0; k < 260; k++) {
    const a = st() * TAU, el = 0.08 + st() * 1.3; const p = [Math.cos(el) * Math.sin(a) * R * 0.95, Math.sin(el) * R * 0.95, Math.cos(el) * Math.cos(a) * R * 0.95]; const s = 1.2 + st() * 2.2;
    const r1 = [Math.cos(a), 0, -Math.sin(a)]; const u = [0, 1, 0]; const b = 0.6 + st() * 0.4;
    mb.fquad([p[0] - r1[0] * s, p[1] - s, p[2] - r1[2] * s], [p[0] + r1[0] * s, p[1] - s, p[2] + r1[2] * s], [p[0] + r1[0] * s, p[1] + s, p[2] + r1[2] * s], [p[0] - r1[0] * s, p[1] + s, p[2] - r1[2] * s], [b, b, b * 1.05], 4);
  }
  return mb.build('sky');
}

// garage interior (atelier) around the origin
function buildGarageRoom() {
  const mb = new MeshBuilder(); const blue = [0.09, 0.15, 0.3], blue2 = [0.12, 0.2, 0.38], yel = [0.95, 0.74, 0.08], conc = [0.36, 0.36, 0.36], dark = [0.08, 0.09, 0.11];
  mb.box(-7, 7, -0.05, 0, -6, 9, conc, 0, 0.5);
  for (const s of [-1, 1]) mb.box(s * 2.4 - 0.06, s * 2.4 + 0.06, 0.001, 0.006, -3.5, 4, yel);
  mb.box(-7, 7, 0, 5, 8.9, 9, blue, 0, 0.2);   // back wall (behind the nose)
  mb.box(-7, 7, 1.25, 1.45, 8.85, 8.9, yel);
  mb.box(6.9, 7, 0, 5, -6, 9, blue2, 0, 0.2); mb.box(-7, -6.9, 0, 5, -6, 9, blue2, 0, 0.2);
  mb.box(6.85, 6.9, 1.25, 1.45, -6, 9, yel); mb.box(-6.9, -6.85, 1.25, 1.45, -6, 9, yel);
  mb.box(-7, 7, 5, 5.1, -6, 9, [0.15, 0.16, 0.18]);
  for (const z of [-2, 2.5, 7]) mb.box(-1.6, 1.6, 4.85, 4.95, z - 0.12, z + 0.12, [1, 0.97, 0.9], 6);
  // tool cabinets, tyre stacks, workbench
  for (let k = 0; k < 3; k++) { mb.box(-6.8, -6.1, 0, 1.1, 2 + k * 1.3, 3.2 + k * 1.3, [0.12, 0.24, 0.5], 0, 0.6); for (let d = 0; d < 4; d++) mb.box(-6.12, -6.08, 0.2 + d * 0.22, 0.3 + d * 0.22, 2.1 + k * 1.3, 3.1 + k * 1.3, [0.75, 0.76, 0.8], 0, 0.9); }
  for (let t = 0; t < 4; t++) { const y = t * 0.24; mb.cone(5.8, y, 6.5, 0.33, 0.001, 12, dark); mb.box(5.5, 6.1, y, y + 0.22, 6.2, 6.8, dark); }
  mb.box(4.2, 6.8, 0.9, 0.98, 1.2, 4.2, [0.45, 0.3, 0.18]); mb.box(4.3, 4.4, 0, 0.9, 1.3, 1.4, dark); mb.box(4.3, 4.4, 0, 0.9, 4.0, 4.1, dark);
  mb.box(6.85, 6.88, 1.6, 3.4, 1.0, 4.4, [0.2, 0.25, 0.34]);
  return mb.build('garage-room');
}
