// Realistic world for the three.js renderer: textured road, splatted terrain, forest impostors, verges, rails, signs,
// utility poles, Poly Haven rocks / ferns / stumps, garage building and plaza. Built from the game's TRACK / TERRAIN data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { terrainMaterial, impostorMaterials, impostorGeometry, grassMaterial, grassGeometry } from './materials.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vnoise(x, z) { // cheap smooth value noise (CPU) for masks
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j; const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
const fbm = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 7, z * 2.1 - 3) * 0.3 + vnoise(x * 4.3 - 11, z * 4.3 + 5) * 0.15;

function ribbonGeometry(rows, cols, P, UV, C) { // P: (r,c)->[x,y,z]
  const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), col = C ? new Float32Array(rows * cols * 3) : null; const idx = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c; const p = P(r, c); pos.set(p, k * 3); uv.set(UV(r, c), k * 2); if (col) col.set(C(r, c), k * 3);
    if (r > 0 && c > 0) { const a = (r - 1) * cols + c - 1, b = a + 1, d = k - 1; idx.push(a, d, b, b, d, k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); upFacing(g); return g;
}
function upFacing(g) { // make sure the surface faces up (flip winding otherwise)
  const n = g.attributes.normal; let s = 0; for (let k = 0; k < Math.min(n.count, 400); k++) s += n.getY(k);
  if (s < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
}
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
}

export async function buildWorld3(ctx, A, opt) {
  const { TRACK, ROAD, PLAZA, TERRAIN, inPlaza } = ctx; const N = TRACK.N; const q = opt.quality;
  const R = ctx.rng(4242); const group = new THREE.Group(); group.name = 'world';
  const nightMats = []; // { mat, base (emissive intensity at night) }
  const lights = { lamps: [] };
  // forest_ground_04 = grey stony dirt (shoulders, worn verge), forest_leaves_04 = needle litter under the firs
  const [asph, gravel, grass, forest, rock, dirt, stone, conc, corr, shutter, brick] = await Promise.all(
    ['asphalt_02', 'forest_ground_04', 'sparse_grass', 'forest_leaves_04', 'rock_face_03', 'forest_ground_04', 'japanese_stone_wall', 'garage_floor', 'corrugated_iron', 'painted_metal_shutter', 'painted_brick'].map(id => A.pbr(id)));
  const RH = (i, lat) => TRACK.roadHeight({ hc: TRACK.ys[i], bank: TRACK.bank[i], lat });
  const LP = (i, lat, dy = 0) => { const lx = TRACK.tz[i], lz = -TRACK.tx[i]; return [TRACK.xs[i] + lx * lat, RH(i, lat) + dy, TRACK.zs[i] + lz * lat]; };
  const ring = (r) => r % N; // rows 0..N inclusive (closing seam)

  // ---------- road: asphalt + gravel shoulders + verges (terrain material)
  const roadMat = new THREE.MeshStandardMaterial({ map: asph.map, normalMap: asph.normal, roughnessMap: asph.arm, aoMap: asph.arm, metalnessMap: asph.arm, vertexColors: true, roughness: 1, metalness: 1, normalScale: new THREE.Vector2(0.9, 0.9) });
  const latA = [-ROAD.half - 0.12, -1.8, -0.9, 0, 0.9, 1.8, ROAD.half + 0.12];
  const roadG = ribbonGeometry(N + 1, latA.length, (r, c) => LP(ring(r), latA[c], 0.003), (r, c) => [latA[c] / 3.6, r * TRACK.step / 3.6],
    (r, c) => { const a = Math.abs(latA[c]); const track = Math.exp(-((a - 1.75) ** 2) / 0.25) * 0.16; const patch = 0.92 + fbm(r * 0.05, c * 0.3) * 0.16; const v = (1 - track) * patch; return [v, v, v * 1.01]; });
  roadG.setAttribute('uv1', roadG.attributes.uv);
  const road = new THREE.Mesh(roadG, roadMat); road.receiveShadow = true; road.name = 'road'; group.add(road);
  const gravMat = new THREE.MeshStandardMaterial({ map: gravel.map, normalMap: gravel.normal, roughnessMap: gravel.arm, color: 0xb4b2ae, roughness: 1, metalness: 0 });
  for (const s of [1, -1]) {
    const L = [ROAD.half + 0.12, (ROAD.half + ROAD.shoulder) / 2, ROAD.shoulder + 0.1].map(v => v * s);
    const g = ribbonGeometry(N + 1, 3, (r, c) => LP(ring(r), L[c], 0.002), (r, c) => [L[c] / 2, r * TRACK.step / 2]);
    const m = new THREE.Mesh(g, gravMat); m.receiveShadow = true; group.add(m);
  }
  const terMat = terrainMaterial({ grass, forest, rock, dirt });
  // verge from the shoulder edge to the terrain (same splat material = seamless)
  for (const s of [1, -1]) {
    const L = [ROAD.shoulder + 0.1, ROAD.shoulder + 1.0, ROAD.wall, ROAD.wall + 1.5].map(v => v * s);
    const g = ribbonGeometry(N + 1, 4, (r, c) => {
      const i = ring(r); const p = LP(i, L[c]); if (c === 3) p[1] = Math.min(p[1], TERRAIN.at(p[0], p[2]) + 0.05); return p;
    }, (r, c) => [0, 0]);
    const aw = new Float32Array((N + 1) * 4 * 4);
    for (let r = 0; r <= N; r++) for (let c = 0; c < 4; c++) { const k = (r * 4 + c) * 4; aw.set([0.85, 0.9 + vnoise(r * 0.1, c) * 0.15, c === 0 ? 0.55 : c === 1 ? 0.25 : 0.05, 0], k); }
    g.setAttribute('aW', new THREE.BufferAttribute(aw, 4));
    const m = new THREE.Mesh(g, terMat); m.receiveShadow = true; group.add(m);
  }
  // painted lines (white edges, yellow centre dashes), they reuse the asphalt normal map for grain
  const lineMat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0, normalMap: asph.normal, normalScale: new THREE.Vector2(0.6, 0.6), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const strip = (off, w, dash) => {
    const geos = []; let run = [];
    const flush = () => { if (run.length > 1) { const rows = run.slice(); geos.push(ribbonGeometry(rows.length, 2, (r, c) => LP(rows[r], off + (c ? w : -w), 0.012), (r, c) => [(off + (c ? w : -w)) / 3.6, rows[r] * TRACK.step / 3.6])); } run = []; };
    for (let k = 0; k <= N; k++) { const on = !dash || (k % 6) < 3; if (on) run.push(k % N); else { if (run.length) run.push(k % N); flush(); } }
    flush(); return mergeGeometries(geos);
  };
  const lw = new THREE.Mesh(mergeGeometries([strip(ROAD.laneLine, 0.075, false), strip(-ROAD.laneLine, 0.075, false)]), lineMat(0xe6e6e0)); lw.receiveShadow = true; group.add(lw);
  const ly = new THREE.Mesh(strip(0, 0.07, true), lineMat(0xd8a21c)); ly.receiveShadow = true; group.add(ly);

  // ---------- terrain: the game's own 10 m grid (same triangle split as TERRAIN.at = exact heights), in 160 m chunks
  const T = TERRAIN; const step = T.cell; const nx = Math.round((T.x1 - T.x0) / step) + 1, nz = Math.round((T.z1 - T.z0) / step) + 1;
  const forestMask = (x, z) => smooth(0.38, 0.62, fbm(x / 160, z / 160));
  let terrainTris = 0;
  {
    const P = new Float32Array(nx * nz * 3), NR = new Float32Array(nx * nz * 3), AW = new Float32Array(nx * nz * 4);
    const hAt = (i, j) => T.at(T.x0 + Math.min(nx - 1, Math.max(0, i)) * step, T.z0 + Math.min(nz - 1, Math.max(0, j)) * step);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = T.x0 + i * step, z = T.z0 + j * step, k = j * nx + i; P.set([x, hAt(i, j), z], k * 3);
      const nxv = hAt(i - 1, j) - hAt(i + 1, j), nzv = hAt(i, j - 1) - hAt(i, j + 1), l = Math.hypot(nxv, 2 * step, nzv); NR.set([nxv / l, 2 * step / l, nzv / l], k * 3);
      const d = TRACK.query(x, z, -1).dist;
      const gW = Math.max(1 - forestMask(x, z), 1 - smooth(10, 26, d));
      AW.set([gW, 0.86 + fbm(x / 45, z / 45) * 0.28, smooth(9, 6.5, d) * 0.3, 0], k * 4);
    }
    const C = 16;
    for (let cj = 0; cj < nz - 1; cj += C) for (let ci = 0; ci < nx - 1; ci += C) {
      const w = Math.min(C, nx - 1 - ci) + 1, h = Math.min(C, nz - 1 - cj) + 1;
      const pos = new Float32Array(w * h * 3), nrm = new Float32Array(w * h * 3), aw = new Float32Array(w * h * 4); const idx = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const src = (cj + j) * nx + ci + i, k = j * w + i; pos.set(P.subarray(src * 3, src * 3 + 3), k * 3); nrm.set(NR.subarray(src * 3, src * 3 + 3), k * 3); aw.set(AW.subarray(src * 4, src * 4 + 4), k * 4);
        if (i > 0 && j > 0) { const a = (j - 1) * w + i - 1, b = a + 1, c = k - 1; idx.push(a, c, b, b, c, k); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('aW', new THREE.BufferAttribute(aw, 4));
      g.setIndex(idx); g.computeBoundingSphere(); terrainTris += idx.length / 3;
      const m = new THREE.Mesh(g, terMat); m.receiveShadow = true; m.name = 'terrain'; group.add(m);
    }
  }
  const slopeAt = (x, z) => { const e = 2; const dx = T.at(x + e, z) - T.at(x - e, z), dz = T.at(x, z + e) - T.at(x, z - e); return Math.hypot(dx, dz) / (2 * e); };

  // ---------- far mountains (displaced cones, same splat material, mostly forest / rock)
  {
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2; const geos = [];
    // broad forested ridges (two rings), elongated and noisy: reads as Japanese mountain ranges through the haze
    for (let k = 0; k < 34; k++) {
      const ring2 = k >= 20; const a = (ring2 ? (k - 20) / 14 : k / 20) * Math.PI * 2 + R() * 0.2; const dist = ring2 ? 2900 + R() * 400 : 1750 + R() * 450;
      const mx = cx + Math.sin(a) * dist, mz = cz + Math.cos(a) * dist;
      const hgt = (ring2 ? 320 : 140) + R() * (ring2 ? 380 : 220), rad = 700 + R() * 500, el = 1.4 + R() * 0.9, rot = a + Math.PI / 2 + (R() - 0.5) * 0.6;
      const seg = 48, rings = 16; const pos = [], aw = [], idx = []; const ph = R() * 10;
      for (let r = 0; r <= rings; r++) for (let s = 0; s <= seg; s++) {
        const t = r / rings, th = s / seg * Math.PI * 2; const nn = fbm(Math.cos(th) * 1.6 + ph, Math.sin(th) * 1.6 + t * 2.5);
        const rr = rad * t * (0.8 + nn * 0.4); const lx = Math.cos(th) * rr * el, lz = Math.sin(th) * rr;
        const h = hgt * Math.pow(1 - t * t, 1.5) * (0.75 + nn * 0.5) - 60 + fbm(lx / 90 + ph, lz / 90) * 40 * (1 - t);
        pos.push(mx + lx * Math.cos(rot) - lz * Math.sin(rot), h, mz + lx * Math.sin(rot) + lz * Math.cos(rot));
        const v = 0.75 + fbm(lx / 140 + ph, lz / 140) * 0.5; aw.push(0.075 * v, 0.115 * v, 0.06 * v, h / hgt); // linear rgb, w = relative height
        if (r > 0 && s > 0) { const A0 = (r - 1) * (seg + 1) + s - 1, B = A0 + 1, C = r * (seg + 1) + s - 1, D = C + 1; idx.push(A0, C, B, B, C, D); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals(); upFacing(g);
      // colour: dark conifer canopy, grey rock on steep / high parts
      const col = new Float32Array(aw.length / 4 * 3); const nrm = g.attributes.normal;
      for (let k = 0; k < col.length / 3; k++) { const steep = smooth(0.25, 0.55, 1 - nrm.getY(k)) * 0.8 + smooth(0.75, 1.0, aw[k * 4 + 3]) * 0.4; const r = Math.min(1, steep);
        col[k * 3] = aw[k * 4] * (1 - r) + 0.16 * r; col[k * 3 + 1] = aw[k * 4 + 1] * (1 - r) + 0.155 * r; col[k * 3 + 2] = aw[k * 4 + 2] * (1 - r) + 0.14 * r; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); geos.push(g);
    }
    const mtnMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, normalMap: forest.normal, normalScale: new THREE.Vector2(0.4, 0.4) });
    const m = new THREE.Mesh(mergeGeometries(geos), mtnMat); m.name = 'mountains'; group.add(m);
    // far ground filling the gap to the horizon
    const fg = new THREE.RingGeometry(Math.hypot(T.x1 - T.x0, T.z1 - T.z0) * 0.48, 2600, 64, 4); fg.rotateX(-Math.PI / 2); fg.translate(cx, -38, cz);
    fg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fg.attributes.position.count * 3).map((_, i) => [0.07, 0.105, 0.055][i % 3]), 3));
    const fm = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); fm.name = 'farground'; group.add(fm);
  }

  // ---------- forest: impostor trees (Poly Haven fir_sapling_medium baked 8 views x 3 variants)
  const fir = A.manifest.impostors.fir;
  const [firA, firN] = await Promise.all([A.texture(fir.albedo, { repeat: false }), A.texture(fir.normal, { srgb: false, repeat: false })]);
  firA.generateMipmaps = true; firA.minFilter = THREE.LinearMipmapLinearFilter;
  const frames = ['a', 'b', 'c'].map(v => [fir.frames[v].width, fir.frames[v].height, fir.frames[v].base]);
  const imp = impostorMaterials(firA, firN, frames);
  const nTrees = [4500, 8000, 12000][q]; const trees = [];
  let tries = 0;
  while (trees.length < nTrees && tries < nTrees * 30) {
    tries++;
    let x, z;
    if (R() < 0.7) { const k = Math.floor(R() * N); const side = R() < 0.5 ? -1 : 1; const off = side * (ROAD.wall + 3 + Math.pow(R(), 1.9) * 200); x = TRACK.xs[k] + TRACK.tz[k] * off + (R() - 0.5) * 10; z = TRACK.zs[k] - TRACK.tx[k] * off + (R() - 0.5) * 10; }
    else { x = T.x0 + R() * (T.x1 - T.x0); z = T.z0 + R() * (T.z1 - T.z0); }
    if (x < T.x0 + 5 || x > T.x1 - 5 || z < T.z0 + 5 || z > T.z1 - 5) continue;
    if (inPlaza(x, z) || Math.hypot(x - 38, z) < 30) continue;
    const fm = forestMask(x, z); if (R() > 0.12 + fm * 0.88) continue;
    const d = TRACK.query(x, z, -1).dist; if (d < ROAD.wall + 2.8) continue;
    if (slopeAt(x, z) > 0.9) continue;
    const v = Math.floor(R() * 3); const s = (1.25 + R() * 0.85) * (d < 25 ? 0.9 : 1);
    trees.push([x, T.at(x, z) - 0.15, z, s, R() * Math.PI * 2, v, 0.78 + R() * 0.32]);
  }
  // spatial chunks for frustum culling
  const CH = 220; const chunks = new Map();
  for (const t of trees) { const key = Math.floor(t[0] / CH) + ',' + Math.floor(t[2] / CH); let a = chunks.get(key); if (!a) chunks.set(key, a = []); a.push(t); }
  for (const list of chunks.values()) {
    const m = new THREE.Mesh(impostorGeometry(list), imp.mat); m.customDepthMaterial = imp.depth; m.castShadow = true; m.receiveShadow = true; m.name = 'trees'; group.add(m);
  }

  // ---------- grass clumps along the verges
  const gr = A.manifest.impostors.grass; const grassTex = await A.texture(gr.albedo, { repeat: false });
  const timeU = { value: 0 }; const gMat = grassMaterial(grassTex, timeU); const gl = [];
  const perSample = [2, 4, 6][q];
  for (let k = 0; k < N; k++) for (const side of [1, -1]) for (let n = 0; n < perSample; n++) {
    const lat = side * (ROAD.shoulder + 0.25 + Math.pow(R(), 1.3) * 9); const p = LP(k, lat); p[0] += (R() - 0.5) * 2; p[2] += (R() - 0.5) * 2;
    const qd = TRACK.query(p[0], p[2], k); if (qd.dist < ROAD.shoulder + 0.15) continue;
    const y = Math.abs(qd.lat) < ROAD.wall + 1.5 ? TRACK.roadHeight(qd) : T.at(p[0], p[2]);
    gl.push([p[0], y - 0.03, p[2], 1.7 + R() * 1.4, R() * 6.283, Math.floor(R() * 4), 0.8 + R() * 0.35]);
  }
  for (let n = 0; n < [300, 600, 900][q]; n++) { // plaza edges
    const a = R() * Math.PI * 2; const x = 13 + Math.cos(a) * (26 + R() * 8), z = Math.sin(a) * (24 + R() * 8); if (inPlaza(x, z)) continue;
    if (TRACK.query(x, z, -1).dist < ROAD.shoulder + 0.3) continue; gl.push([x, T.at(x, z) - 0.03, z, 1.6 + R() * 1.3, R() * 6.283, Math.floor(R() * 4), 0.8 + R() * 0.3]);
  }
  const grassChunks = new Map();
  for (const t of gl) { const key = Math.floor(t[0] / 120) + ',' + Math.floor(t[2] / 120); let a = grassChunks.get(key); if (!a) grassChunks.set(key, a = []); a.push(t); }
  for (const list of grassChunks.values()) { const m = new THREE.Mesh(grassGeometry(list), gMat); m.receiveShadow = true; m.name = 'grass'; group.add(m); }

  // ---------- Poly Haven props as instanced meshes
  const glbs = {};
  for (const id of ['rocks_a', 'rocks_b', 'fern', 'stump', 'deadtrunk', 'shrub', 'pole', 'barrier', 'streetlamp', 'tyre', 'wetsign', 'box']) glbs[id] = await A.glb(A.manifest.models[id]);
  const meshesOf = (gltf) => { const out = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
  // instanced props are split in 200 m chunks (frustum culling works per chunk) and hidden beyond `far` metres
  const lod = [];
  const instanced = (src, mats, list, { cast = true, recv = true, far = 0 } = {}) => { // list of Matrix4
    if (!list.length) return null; const g = src.geometry.clone(); g.applyMatrix4(src.matrixWorld);
    const byChunk = new Map(); const v = new THREE.Vector3();
    for (const M of list) { v.setFromMatrixPosition(M); const key = Math.floor(v.x / 200) + ',' + Math.floor(v.z / 200); let a = byChunk.get(key); if (!a) byChunk.set(key, a = []); a.push(M); }
    for (const sub of byChunk.values()) {
      const m = new THREE.InstancedMesh(g, mats || src.material, sub.length); sub.forEach((M, k) => m.setMatrixAt(k, M));
      m.castShadow = cast; m.receiveShadow = recv; m.computeBoundingSphere(); group.add(m);
      if (far) lod.push({ obj: m, c: m.boundingSphere.center.clone(), r: m.boundingSphere.radius, far });
    }
    return true;
  };
  const M4 = (x, y, z, yaw, s, sy = s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, sy, s));
  const tune = (mat) => { if (mat.map) mat.map.anisotropy = 4; return mat; };
  // rocks on the slopes near the road and in the forest
  const rockMeshes = [...meshesOf(glbs.rocks_a), ...meshesOf(glbs.rocks_b)]; const rockLists = rockMeshes.map(() => []);
  for (let n = 0; n < [120, 220, 320][q]; n++) {
    const k = Math.floor(R() * N); const side = R() < 0.5 ? -1 : 1; const lat = side * (ROAD.wall + 2 + Math.pow(R(), 1.5) * 40);
    const x = TRACK.xs[k] + TRACK.tz[k] * lat, z = TRACK.zs[k] - TRACK.tx[k] * lat; if (inPlaza(x, z) || TRACK.query(x, z, -1).dist < ROAD.wall + 1.5) continue;
    const r = Math.floor(R() * rockMeshes.length); const s = 0.35 + R() * R() * 1.4; rockLists[r].push(M4(x, T.at(x, z) - 0.25 * s, z, R() * 6.28, s, s * (0.7 + R() * 0.4)));
  }
  rockMeshes.forEach((rm, i) => instanced(rm, tune(rm.material), rockLists[i], { cast: q > 0, far: 420 }));
  // ferns, shrubs, stumps, dead trunks on the forest floor near the road
  const scatter = (gltf, n, s0, s1, minLat, maxLat, sink = 0) => {
    const ms = meshesOf(gltf); const lists = ms.map(() => []);
    for (let c = 0; c < n; c++) {
      const k = Math.floor(R() * N); const side = R() < 0.5 ? -1 : 1; const lat = side * (minLat + R() * (maxLat - minLat));
      const x = TRACK.xs[k] + TRACK.tz[k] * lat + (R() - 0.5) * 3, z = TRACK.zs[k] - TRACK.tx[k] * lat + (R() - 0.5) * 3;
      if (inPlaza(x, z) || TRACK.query(x, z, -1).dist < ROAD.wall + 0.8) continue;
      const i = Math.floor(R() * ms.length); const s = s0 + R() * (s1 - s0); lists[i].push(M4(x, T.at(x, z) - sink * s, z, R() * 6.28, s));
    }
    ms.forEach((m, i) => { const mat = tune(m.material); if (mat.transparent || mat.alphaTest > 0) { mat.transparent = false; mat.alphaTest = 0.5; mat.alphaToCoverage = true; mat.emissiveMap = mat.map; mat.emissive = new THREE.Color(0.35, 0.42, 0.25); mat.emissiveIntensity = 0.35; nightMats.push({ mat, base: 0.02, day: 0.35 }); } instanced(m, mat, lists[i], { cast, far }); });
  };
  let cast = q > 1, far = 160;
  scatter(glbs.fern, [200, 380, 600][q], 0.9, 1.6, ROAD.wall + 0.8, ROAD.wall + 14);
  scatter(glbs.shrub, [120, 220, 340][q], 1.2, 2.2, ROAD.wall + 0.5, ROAD.wall + 10);
  cast = q > 0; far = 300;
  scatter(glbs.stump, [25, 45, 60][q], 0.7, 1.1, ROAD.wall + 3, ROAD.wall + 30, 0.05);
  scatter(glbs.deadtrunk, [20, 35, 50][q], 1.0, 1.6, ROAD.wall + 3, ROAD.wall + 30, 0.05);

  // ---------- guard rails (white W-beam, Japanese style) + posts + reflectors; delineators elsewhere
  const railMat = new THREE.MeshStandardMaterial({ color: 0xdfe1e2, roughness: 0.42, metalness: 0.35 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xc9cccf, roughness: 0.5, metalness: 0.5 });
  const reflMat = new THREE.MeshStandardMaterial({ color: 0xff8a1c, emissive: 0xff7a10, emissiveIntensity: 0, roughness: 0.3 }); nightMats.push({ mat: reflMat, base: 1.6 });
  const prof = [[0, 0.52], [0.035, 0.55], [0.035, 0.6], [0.0, 0.66], [0.0, 0.70], [0.035, 0.76], [0.035, 0.81], [0, 0.84]]; // (offset toward the road, height)
  const railGeos = [], posts = [], refl = [], delin = [];
  const railAt = new Uint8Array(N * 2);
  for (let k = 0; k < N; k++) for (const [si, side] of [[0, 1], [1, -1]]) {
    const i = k, x = TRACK.xs[i], z = TRACK.zs[i]; const lx = TRACK.tz[i], lz = -TRACK.tx[i];
    if (Math.hypot(x, z) < 45) continue;
    const down = T.at(x + lx * side * 14, z + lz * side * 14) < TRACK.ys[i] - 1.2; const outside = TRACK.curv[i] * side < -0.03;
    if (down || outside) railAt[k * 2 + si] = 1;
  }
  for (const [si, side] of [[0, 1], [1, -1]]) {
    let k = 0;
    while (k < N) {
      if (!railAt[k * 2 + si]) { k++; continue; }
      const run = []; while (k < N && railAt[k * 2 + si]) run.push(k++);
      if (run.length < 3) continue;
      const o = side * (ROAD.shoulder + 0.45);
      const g = ribbonGeometry(run.length, prof.length, (r, c) => { const i = run[r]; const p = LP(i, o - side * prof[c][0]); p[1] = RH(i, o) + prof[c][1]; return p; }, (r, c) => [r * 0.5, c / 7]);
      g.computeVertexNormals(); railGeos.push(g);
      // back side
      const g2 = ribbonGeometry(run.length, 2, (r, c) => { const i = run[r]; const p = LP(i, o + side * 0.05); p[1] = RH(i, o) + (c ? 0.84 : 0.52); return p; }, (r, c) => [r, c]);
      railGeos.push(g2);
      for (const i of run) {
        if (i % 2 === 0) posts.push(M4(...LP(i, o + side * 0.12, -0.35), 0, 1));
        if (i % 6 === 0) { const p = LP(i, o - side * 0.04, 0.68); refl.push(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(TRACK.tx[i], TRACK.tz[i])), new THREE.Vector3(1, 1, 1))); }
      }
    }
  }
  for (let k = 0; k < N; k += 10) for (const [si, side] of [[0, 1], [1, -1]]) {
    if (railAt[k * 2 + si] || Math.hypot(TRACK.xs[k], TRACK.zs[k]) < 45) continue; delin.push(M4(...LP(k, side * (ROAD.shoulder + 0.4)), 0, 1));
  }
  if (railGeos.length) { const m = new THREE.Mesh(mergeGeometries(railGeos.map(g => { g.deleteAttribute('uv'); return g; })), railMat); m.material.side = THREE.DoubleSide; m.castShadow = true; m.receiveShadow = true; group.add(m); }
  { const pg = new THREE.CylinderGeometry(0.055, 0.055, 1.25, 8); pg.translate(0, 0.62, 0); instanced(new THREE.Mesh(pg), postMat, posts); }
  { const rg = new THREE.BoxGeometry(0.11, 0.07, 0.012); instanced(new THREE.Mesh(rg), reflMat, refl, { cast: false }); }
  {
    const dg = new THREE.CylinderGeometry(0.04, 0.045, 1.05, 8); dg.translate(0, 0.52, 0); instanced(new THREE.Mesh(dg), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }), delin);
    const cap = new THREE.CylinderGeometry(0.047, 0.047, 0.12, 8); cap.translate(0, 0.9, 0); instanced(new THREE.Mesh(cap), reflMat, delin, { cast: false });
  }

  // ---------- chevron signs + convex mirrors at hairpins
  const chevTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#f2c21a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 34; c.lineJoin = 'miter';
    c.beginPath(); c.moveTo(170, 40); c.lineTo(80, 128); c.lineTo(170, 216); c.stroke(); c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
  });
  const chevMat = new THREE.MeshStandardMaterial({ map: chevTex, roughness: 0.45, metalness: 0, emissive: 0xffffff, emissiveMap: chevTex, emissiveIntensity: 0 }); nightMats.push({ mat: chevMat, base: 0.22 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.45, metalness: 0.7 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe0581c, roughness: 0.5, metalness: 0.1 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 1.0 });
  const signGroup = new THREE.Group(); group.add(signGroup);
  for (let k = 0; k < N; k += 4) {
    const c = TRACK.curv[k]; if (Math.abs(c) < 0.045) continue;
    const prevC = TRACK.curv[(k - 4 + N) % N]; if (Math.abs(prevC) >= 0.045 && k % 12) continue;
    const side = c > 0 ? -1 : 1; const p = LP(k, side * (ROAD.shoulder + 1.1)); p[1] = RH(k, side * ROAD.shoulder);
    const yaw = Math.atan2(-TRACK.tx[k], -TRACK.tz[k]); // facing the oncoming driver
    const g = new THREE.Group(); g.position.set(...p); g.rotation.y = yaw; signGroup.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.55, 8), poleMat); pole.position.y = 0.78; pole.castShadow = true; g.add(pole);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), chevMat); plate.position.set(0, 1.72, 0.04); plate.castShadow = true;
    if (c < 0) plate.scale.x = -1; g.add(plate);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.02), poleMat); back.position.set(0, 1.72, 0.02); g.add(back);
    if (k % 12 === 0) {
      const mg = new THREE.Group(); mg.position.set(0.9, 0, -0.4); g.add(mg);
      const mp = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 8), orange); mp.position.y = 1.25; mp.castShadow = true; mg.add(mp);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.045, 8, 32), orange); rim.position.set(0, 2.75, 0.06); mg.add(rim);
      const mir = new THREE.Mesh(new THREE.SphereGeometry(1.0, 32, 16, 0, Math.PI * 2, 0, 0.42), mirrorMat); mir.rotation.x = Math.PI / 2; mir.scale.set(0.4 / Math.sin(0.42), 0.12, 0.4 / Math.sin(0.42)); mir.position.set(0, 2.75, -0.02); mg.add(mir);
      const mb = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), orange); mb.position.set(0, 2.75, -0.03); mb.rotation.y = Math.PI; mg.add(mb);
    }
  }

  // ---------- utility poles + sagging wires along the road (outside of the left side)
  {
    const pm = meshesOf(glbs.pole); const pl = pm.map(() => []); const tops = [];
    let acc = 0;
    for (let k = 0; k < N; k++) {
      acc += TRACK.step; if (acc < 38) continue; acc = 0;
      const lat = ROAD.wall + 2.2; const x = TRACK.xs[k] + TRACK.tz[k] * lat, z = TRACK.zs[k] - TRACK.tx[k] * lat;
      if (inPlaza(x, z) || TRACK.query(x, z, k).dist < ROAD.wall + 1) { tops.push(null); continue; }
      const y = T.at(x, z) - 0.2; const yaw = Math.atan2(TRACK.tx[k], TRACK.tz[k]) + Math.PI / 2; const s = 1.65;
      const M = M4(x, y, z, yaw, s); pm.forEach((m, i) => pl[i].push(M)); tops.push([x, y + 5.7 * s, z, yaw]);
    }
    pm.forEach((m, i) => instanced(m, tune(m.material), pl[i], { far: 700 }));
    const pts = [];
    for (let i = 0; i < tops.length; i++) {
      const a = tops[i], b = tops[(i + 1) % tops.length]; if (!a || !b) continue; if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 90) continue;
      for (const off of [-0.5, 0, 0.5]) {
        const ax = a[0] + Math.cos(a[3]) * off, az = a[2] - Math.sin(a[3]) * off, bx = b[0] + Math.cos(b[3]) * off, bz = b[2] - Math.sin(b[3]) * off;
        for (let s = 0; s < 10; s++) {
          const t0 = s / 10, t1 = (s + 1) / 10; const sag = (t) => -Math.sin(Math.PI * t) * 1.1;
          pts.push(ax + (bx - ax) * t0, a[1] + (b[1] - a[1]) * t0 + sag(t0), az + (bz - az) * t0, ax + (bx - ax) * t1, a[1] + (b[1] - a[1]) * t1 + sag(t1), az + (bz - az) * t1);
        }
      }
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 })); wires.name = 'wires'; group.add(wires);
  }

  // ---------- plaza + Thon Mayo workshop building
  {
    const pw = PLAZA.x1 - PLAZA.x0 - 4, pd = PLAZA.z1 - PLAZA.z0;
    // forecourt: same asphalt as the road (own repeat), slightly darker / smoother
    const pa = { map: asph.map.clone(), normal: asph.normal.clone(), arm: asph.arm.clone() }; for (const t of Object.values(pa)) { t.repeat.set(pw / 4.5, pd / 4.5); t.needsUpdate = true; }
    const concMat = new THREE.MeshStandardMaterial({ map: pa.map, normalMap: pa.normal, roughnessMap: pa.arm, color: 0x9c9c9c, roughness: 1, metalness: 0 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.3, pd), concMat); slab.position.set(PLAZA.x0 + 4 + pw / 2, -0.149, 0); slab.receiveShadow = true; group.add(slab);
    const yel = new THREE.MeshStandardMaterial({ color: 0xe8b818, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let z = -8; z <= 8; z += 4) { const l = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 0.12), yel); l.rotation.x = -Math.PI / 2; l.position.set(26.75, 0.004, z); l.receiveShadow = true; group.add(l); }
    // building
    const bx0 = 30, bx1 = 46, bz0 = -12, bz1 = 12, H = 7;
    const navy = new THREE.MeshStandardMaterial({ map: corr.map, normalMap: corr.normal, roughnessMap: corr.arm, metalnessMap: corr.arm, color: 0x2a3f6e, roughness: 1, metalness: 1 });
    for (const t of [corr.map, corr.normal, corr.arm]) t.repeat.set(4, 2);
    const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), navy); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; group.add(m); return m; };
    // front wall with door opening (x = bx0, facing -x)
    const dz = 5.2, dh = 4.6;
    wall(bz1 - dz, H, bx0, H / 2, (bz1 + dz) / 2, -Math.PI / 2); wall(-dz - bz0, H, bx0, H / 2, (bz0 - dz) / 2, -Math.PI / 2);
    wall(2 * dz, H - dh, bx0, dh + (H - dh) / 2, 0, -Math.PI / 2);
    wall(bz1 - bz0, H, bx1, H / 2, 0, Math.PI / 2); wall(bx1 - bx0, H, (bx0 + bx1) / 2, H / 2, bz1, Math.PI); wall(bx1 - bx0, H, (bx0 + bx1) / 2, H / 2, bz0, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(bx1 - bx0 + 0.8, 0.3, bz1 - bz0 + 0.8), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.7, metalness: 0.4 }));
    roof.position.set((bx0 + bx1) / 2, H + 0.15, 0); roof.castShadow = roof.receiveShadow = true; group.add(roof);
    // open roller shutter (rolled at the top) + dim interior
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2 * dz, 16), new THREE.MeshStandardMaterial({ map: shutter.map, normalMap: shutter.normal, color: 0xb8bcc2, roughness: 0.5, metalness: 0.6 }));
    sh.rotation.x = Math.PI / 2; sh.position.set(bx0 - 0.3, dh + 0.3, 0); sh.castShadow = true; group.add(sh);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(bx1 - bx0 - 0.4, H - 0.3, bz1 - bz0 - 0.4), new THREE.MeshStandardMaterial({ map: brick.map, normalMap: brick.normal, color: 0x555a66, roughness: 0.9, side: THREE.BackSide }));
    inner.position.set((bx0 + bx1) / 2, (H - 0.3) / 2, 0); inner.receiveShadow = true; group.add(inner);
    for (const zz of [-4, 0, 4]) { const lp = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.06, 0.25), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 2.2 })); lp.position.set(36, H - 0.4, zz); group.add(lp); }
    const yband = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, bz1 - bz0), new THREE.MeshStandardMaterial({ color: 0xf2bb16, roughness: 0.5 })); yband.position.set(bx0 - 0.04, 5.15, 0); group.add(yband);
    // sign board (lit at night)
    const signTex = canvasTex(1024, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#16264a'); g.addColorStop(1, '#0d1833'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#f5c400'; c.fillRect(0, h - 26, w, 26); c.font = '900 italic 120px Helvetica, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffffff'; c.fillText('THON MAYO', w / 2 - 120, h / 2 - 12); c.fillStyle = '#f5c400'; c.font = '900 italic 70px Helvetica, Arial, sans-serif'; c.fillText('ATELIER', w / 2 + 330, h / 2 - 6);
    });
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.05, roughness: 0.35 }); nightMats.push({ mat: signMat, base: 1.1, day: 0.05 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), signMat); sign.position.set(bx0 - 0.12, 5.95, 0); sign.rotation.y = -Math.PI / 2; group.add(sign);
    // street lamps on the plaza
    const lampMs = meshesOf(glbs.streetlamp);
    for (const z of [-9, 9]) {
      const M = M4(25.5, 0, z, z > 0 ? Math.PI : 0, 1.35);
      lampMs.forEach(m => { const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); const mm = new THREE.Mesh(g, m.material); mm.applyMatrix4(M); mm.castShadow = true; group.add(mm); if (/bulb|glass/i.test(m.material.name)) { m.material.emissive = new THREE.Color(1, 0.85, 0.6); nightMats.push({ mat: m.material, base: 6 }); } });
      lights.lamps.push(new THREE.Vector3(25.5, 3.87 * 1.35 - 0.25, z));
    }
    // props near the door
    const place = (gltf, x, y, z, yaw, s = 1, lie = false) => { const M = M4(x, y, z, yaw, s); if (lie) M.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)); for (const m of meshesOf(gltf)) { const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); const mm = new THREE.Mesh(g, m.material); mm.applyMatrix4(M); mm.castShadow = mm.receiveShadow = true; group.add(mm); } };
    for (let t = 0; t < 4; t++) place(glbs.tyre, 29.2, 0.08 + t * 0.165, -8.0, t * 0.7, 1, true); // tyre stacks (lying)
    for (let t = 0; t < 3; t++) place(glbs.tyre, 28.8, 0.08 + t * 0.165, -9.3, t * 1.1, 1, true);
    place(glbs.barrier, 28.8, 0, 10.5, Math.PI / 2, 1); place(glbs.barrier, 27.2, 0, 10.6, Math.PI / 2 + 0.05, 1);
    place(glbs.wetsign, 29.0, 0, 6.2, 2.2, 1); place(glbs.box, 29.3, 0, -10.6, 0.3, 1.1); place(glbs.box, 29.3, 0.45, -10.5, 0.9, 0.9);
  }

  // ---------- valley village (simple, lit windows at night)
  {
    const wallM = new THREE.MeshStandardMaterial({ map: brick.map, color: 0xd8d2c4, roughness: 0.9 }); const roofM = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.6, metalness: 0.3 });
    const winM = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc070, emissiveIntensity: 0 }); nightMats.push({ mat: winM, base: 3 });
    const bs = [], rs = [], ws = []; let nh = 0;
    for (let t = 0; t < 500 && nh < 70; t++) {
      const x = T.x0 + R() * (T.x1 - T.x0), z = T.z0 + R() * (T.z1 - T.z0) * 0.45; const y = T.at(x, z);
      if (y > -12 || TRACK.query(x, z, -1).dist < 60) continue; nh++;
      const w = 4 + R() * 5, d = 4 + R() * 5, yaw = R() * 0.5;
      bs.push(M4(x, y + 1.75, z, yaw, 1).multiply(new THREE.Matrix4().makeScale(w, 3.5, d)));
      rs.push(M4(x, y + 3.9, z, yaw, 1).multiply(new THREE.Matrix4().makeScale(w + 0.6, 0.8, d + 0.6)));
      ws.push(M4(x, y + 1.7, z, yaw, 1).multiply(new THREE.Matrix4().makeTranslation(0, 0, -d / 2 - 0.02)).multiply(new THREE.Matrix4().makeScale(1.2, 0.9, 0.05)));
    }
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); instanced(box, wallM, bs, { cast: false }); instanced(box, roofM, rs, { cast: false }); instanced(box, winM, ws, { cast: false, recv: false });
  }

  return { group, nightMats, lights, timeU, lod, stats: { trees: trees.length, grass: gl.length, terrainTris } };
}
