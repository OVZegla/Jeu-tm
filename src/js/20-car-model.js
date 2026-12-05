// ---------- NSX model (from Blender export) + parametric front fender kit
const MAT = {
  paint: { c: [0.62, 0.035, 0.035], g: 0.9 }, black: { c: [0.035, 0.035, 0.04], g: 0.2 }, glass: { c: [0.06, 0.075, 0.095], g: 1.0 },
  roof: { c: [0.025, 0.025, 0.03], g: 0.7 }, tail: { c: [0.55, 0.03, 0.03], g: 0.6, e: 1 }, amber: { c: [0.9, 0.48, 0.08], g: 0.6 },
  lamp: { c: [0.8, 0.82, 0.86], g: 0.9, e: 2 }, chrome: { c: [0.75, 0.75, 0.77], g: 1.0 }, tire: { c: [0.045, 0.045, 0.05], g: 0.05 },
  rim: { c: [0.68, 0.7, 0.72], g: 0.8 }, dark: { c: [0.09, 0.09, 0.1], g: 0.2 },
};
const PAINTS = [
  { id: 'rouge', name: 'Rouge', c: [0.62, 0.035, 0.035] }, { id: 'noir', name: 'Noir', c: [0.03, 0.03, 0.035] },
  { id: 'blanc', name: 'Blanc', c: [0.82, 0.83, 0.82] }, { id: 'jaune', name: 'Jaune', c: [0.85, 0.62, 0.05] },
  { id: 'bleu', name: 'Bleu nuit', c: [0.05, 0.1, 0.32] }, { id: 'argent', name: 'Argent', c: [0.55, 0.57, 0.6] },
];

function b64bytes(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u; }
function decodeNSX(data) {
  const parts = data.parts.map(p => {
    const pb = b64bytes(p.p), qb = b64bytes(p.q), ib = b64bytes(p.i);
    return { name: p.n, mat: p.m, o: p.o, pos: new Int16Array(pb.buffer), nrm: new Int8Array(qb.buffer), idx: new Uint16Array(ib.buffer) };
  });
  return { meta: data.meta, parts };
}

const CAR = (() => {
  const src = decodeNSX(NSX_DATA);
  const meta = src.meta;
  const geo = {
    wb: meta.WB, zf: meta.wheels.front.z, zr: meta.wheels.rear.z, rf: meta.wheels.front.r, rr: meta.wheels.rear.r,
    tf: meta.wheels.front.track, tr: meta.wheels.rear.track, wf: meta.wheels.front.w, wr: meta.wheels.rear.w,
    pop: meta.popupPivot, len: meta.L, wid: meta.W, hgt: meta.H,
  };
  function partToBuilder(parts, bake, paintMask) {
    const mb = new MeshBuilder();
    for (const p of parts) {
      const m = MAT[p.mat] || MAT.dark; const base = mb.count; const ox = bake ? p.o[0] : 0, oy = bake ? p.o[1] : 0, oz = bake ? p.o[2] : 0;
      for (let k = 0; k < p.pos.length; k += 3) {
        mb.v(p.pos[k] / 1000 + ox, p.pos[k + 1] / 1000 + oy, p.pos[k + 2] / 1000 + oz, p.nrm[k] / 127, p.nrm[k + 1] / 127, p.nrm[k + 2] / 127, m.c, m.e || 0, m.g);
        if (paintMask) paintMask.push(p.mat === 'paint' ? 1 : 0);
      }
      for (const ix of p.idx) mb.i.push(ix + base);
    }
    return mb;
  }
  const isStatic = n => !/^roue_|^phare_/.test(n);
  const bodyMask = [];
  const body = partToBuilder(src.parts.filter(p => isStatic(p.name)), true, bodyMask).build('nsx-body');
  body.paintMask = bodyMask;
  const pick = n => src.parts.filter(p => p.name === n);
  const popPartsL = pick('phare_G'), popPartsR = pick('phare_D');
  const popMaskL = [], popMaskR = [];
  const popupL = partToBuilder(popPartsL, false, popMaskL).build('nsx-pop-L'); popupL.paintMask = popMaskL; popupL.pivot = popPartsL[0].o;
  const popupR = partToBuilder(popPartsR, false, popMaskR).build('nsx-pop-R'); popupR.paintMask = popMaskR; popupR.pivot = popPartsR[0].o;
  const wheelF = partToBuilder(pick('roue_av_G'), false).build('nsx-wheel-f');
  const wheelR = partToBuilder(pick('roue_ar_G'), false).build('nsx-wheel-r');
  const tris = meta.triangles;
  return { meta, geo, body, popupL, popupR, wheelF, wheelR, tris, source: meta.source };
})();

function repaint(mesh, rgb) {
  if (!mesh.paintMask) return;
  for (let v = 0; v < mesh.paintMask.length; v++) if (mesh.paintMask[v]) { mesh.col[v * 3] = rgb[0]; mesh.col[v * 3 + 1] = rgb[1]; mesh.col[v * 3 + 2] = rgb[2]; }
  mesh.dirty = true;
}

// ---------- body half width at a given z (from the Blender loft stations, max width line)
const BODY_W = [[2.165, .58], [2.13, .74], [2.05, .83], [1.90, .875], [1.65, .897], [1.265, .905], [-2.05, .885], [-2.2, .845], [-2.265, .78]];
function bodyHalfWidth(z) {
  if (z >= BODY_W[0][0]) return BODY_W[0][1];
  for (let k = 0; k < BODY_W.length - 1; k++) { const a = BODY_W[k], b = BODY_W[k + 1]; if (z <= a[0] && z >= b[0]) return lerp(b[1], a[1], (z - b[0]) / (a[0] - b[0])); }
  return BODY_W[BODY_W.length - 1][1];
}

// ---------- parametric front fender (aile avant) — data format v1
// points: arch profile (side plane), in metres relative to the wheel centre: [dz (forward), dy (up)]
const FENDER_FORMAT = 1;
function defaultFender() {
  const R = CAR.geo.rf + 0.06; const ang = [168, 128, 90, 52, 12];
  const pts = ang.map(a => [+(Math.cos(a * DEG) * R).toFixed(3), +(Math.sin(a * DEG) * R).toFixed(3)]);
  return { v: FENDER_FORMAT, part: 'aile_avant', chassis: 'nsx_na1', anchor: 'roue_av', mirror: true, width: 0.038, bulge: 0.25, height: 0, lip: 0.012, pointsL: pts, pointsR: pts.map(p => p.slice()), paint: 'carrosserie' };
}
function cloneFender(f) { return JSON.parse(JSON.stringify(f)); }
function catmull(pts, n) {
  const out = []; const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let s = 1; s < P.length - 2; s++) {
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t; const p0 = P[s - 1], p1 = P[s], p2 = P[s + 1], p3 = P[s + 2];
      out.push([0, 1].map(j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}
// validation: tyre envelope (bump + steering lock) and attach zone
function validateFender(f, tyre) {
  const issues = []; const bad = new Set();
  const rT = CAR.geo.rf + 0.03 + 0.01; // tyre radius + bump travel + clearance
  const outerAtLock = tyre.outerX;      // tyre outer face at full lock (computed by chassis config)
  for (const side of ['L', 'R']) {
    const pts = side === 'L' ? f.pointsL : f.pointsR;
    for (let k = 1; k < pts.length; k++) if (Math.atan2(pts[k][1], pts[k][0]) >= Math.atan2(pts[k - 1][1], pts[k - 1][0]) - 0.05) { issues.push({ t: 'ordre', side, k, msg: 'Points croisés : la découpe se replie sur elle-même' }); bad.add(side + k); }
    const curve = catmull(pts.map(p => [p[0], p[1] + f.height]), 6);
    curve.forEach((q, j) => {
      const r = Math.hypot(q[0], q[1]);
      if (r < rT && q[1] > -0.05) { issues.push({ t: 'pneu', side, j, msg: 'Interférence pneu (débattement + braquage)' }); bad.add(side + 'c' + j); }
      if (r > CAR.geo.rf + 0.30 || q[1] + CAR.geo.rf > 0.72) { issues.push({ t: 'zone', side, j, msg: 'Raccord hors zone (capot / bas de caisse)' }); bad.add(side + 'c' + j); }
    });
    if (f.width + bodyHalfWidth(CAR.geo.zf) + f.lip * 0.3 < outerAtLock - 0.005) issues.push({ t: 'couvre', side, msg: 'Pneu non couvert au braquage : élargir l’aile', warn: true });
  }
  const blocking = issues.filter(i => !i.warn);
  const uniq = [...new Set(issues.map(i => i.msg))];
  return { ok: blocking.length === 0, issues, bad, summary: uniq };
}
// geometry: returns MeshBuilder in car-local coords for one side (side=+1 left, -1 right)
function buildFenderMesh(f, side, paint, badSet) {
  const mb = new MeshBuilder(); const zc = CAR.geo.zf, yc = CAR.geo.rf;
  const pts = (side > 0 ? f.pointsL : f.pointsR).map(p => [p[0], p[1] + f.height]);
  // extend the arch down to the sill at both ends
  const first = pts[0], last = pts[pts.length - 1];
  const ext = [[first[0] - 0.02, Math.max(-yc + 0.20, first[1] - 0.10)], ...pts, [last[0] + 0.02, Math.max(-yc + 0.20, last[1] - 0.10)]];
  const curve = catmull(ext, 6);
  const N = curve.length; const W = f.width, B = clamp(f.bulge, 0, 1), LIP = f.lip;
  const rings = [0, 0.2, 0.42, 0.66, 0.85, 1.0];
  const footprint = 0.07 + W * 1.6;
  const grid = [];
  for (let j = 0; j < N; j++) {
    const q = curve[j]; const r = Math.hypot(q[0], q[1]) || 1; const dz = q[0] / r, dy = q[1] / r;
    const row = [];
    const z0 = zc + q[0], y0 = yc + q[1];
    const xb = bodyHalfWidth(z0 + dz * footprint) - 0.004;
    const xa = bodyHalfWidth(z0);
    for (const u of rings) {
      const g = Math.pow(u, 1 / (1 + 3 * B)) * (1 - 0.15 * (1 - u));
      const x = lerp(xb, xa, u) + W * g;
      const offMax = dy > 0.05 ? Math.max(0.012, (0.665 - y0) / dy) : footprint;
      const off = Math.min(footprint, offMax) * (1 - u);
      row.push([x, y0 + dy * off, z0 + dz * off]);
    }
    // lip (flange) + inner return
    row.push([xa + W + LIP * 0.5, y0 - dy * LIP * 0.6, z0 - dz * LIP * 0.6]);
    row.push([xa + W - 0.02, y0 - dy * (LIP * 0.8 + 0.01), z0 - dz * (LIP * 0.8 + 0.01)]);
    row.push([xa - 0.12, y0 - dy * 0.03, z0 - dz * 0.03]);
    grid.push(row);
  }
  const M = grid[0].length; const ids = [];
  for (let j = 0; j < N; j++) {
    const row = [];
    const isBad = badSet && (badSet.has((side > 0 ? 'L' : 'R') + 'c' + Math.max(0, j - 6)));
    for (let k = 0; k < M; k++) {
      const p = grid[j][k];
      const pa = grid[Math.max(0, j - 1)][k], pb = grid[Math.min(N - 1, j + 1)][k], pc = grid[j][Math.max(0, k - 1)], pd = grid[j][Math.min(M - 1, k + 1)];
      const t = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], s = [pd[0] - pc[0], pd[1] - pc[1], pd[2] - pc[2]];
      let nx = t[1] * s[2] - t[2] * s[1], ny = t[2] * s[0] - t[0] * s[2], nz = t[0] * s[1] - t[1] * s[0]; const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l; if (nx < 0 && k < M - 1) { nx = -nx; ny = -ny; nz = -nz; }
      const inner = k >= M - 2; const col = isBad ? [0.95, 0.1, 0.08] : inner ? MAT.black.c : paint;
      row.push(mb.v(p[0] * side, p[1], p[2], nx * side, ny, nz, col, 0, inner ? 0.2 : 0.9));
    }
    ids.push(row);
  }
  for (let j = 0; j < N - 1; j++) for (let k = 0; k < M - 1; k++) {
    const a = ids[j][k], b = ids[j + 1][k], c = ids[j + 1][k + 1], d = ids[j][k + 1];
    if (side > 0) mb.quad(a, d, c, b); else mb.quad(a, b, c, d);
  }
  return mb;
}
function fenderHandles(f, side) { // world-ish car-local positions of handles
  const zc = CAR.geo.zf, yc = CAR.geo.rf; const pts = side > 0 ? f.pointsL : f.pointsR;
  return pts.map(p => [side * (bodyHalfWidth(zc + p[0]) + f.width * 0.85 + 0.01), yc + p[1] + f.height, zc + p[0]]);
}
