// NSX NA1 for the three.js renderer, with physical materials: clear-coated paint, reflective glass, chrome, rubber,
// emissive lamps; spot lights for the pop-up headlamps.
// Model: "Honda NSX 1990" by Lexyc16 (Sketchfab, CC BY 4.0), converted by blender/nsx_sketchfab.py (TMC1 binary, gzip).
// Fallback: the game's own Blender mesh (same data as the WebGL / Canvas renderers).
import * as THREE from 'three';

const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

export function decodeCar(data) { // same compact format as the game's NSX_DATA (int16 mm positions, int8 normals, uint16 indices)
  const b = (str) => { const bin = atob(str); const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u; };
  return { meta: data.meta, parts: data.parts.map(p => ({ name: p.n, mat: p.m, o: p.o, pos: new Int16Array(b(p.p).buffer), nrm: new Int8Array(b(p.q).buffer), idx: new Uint16Array(b(p.i).buffer) })) };
}

export async function decodeCarBin(u8) { // TMC1: see blender/nsx_sketchfab.py
  const buf = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const head = new Uint8Array(buf, 0, 4); if (String.fromCharCode(...head) !== 'TMC1') throw new Error('format voiture inconnu');
  const jl = new DataView(buf).getUint32(4, true); const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))); const base = 8 + jl;
  const parts = j.parts.map(p => {
    let o = base + p.off; const pos = new Int16Array(buf, o, p.v * 3); o += p.v * 6; const nrm = new Int8Array(buf, o, p.v * 4); o += p.v * 4;
    let uv = null; if (p.uv) { uv = new Uint16Array(buf, o, p.v * 2); o += p.v * 4; }
    return { name: p.n, mat: p.m, o: p.o, pos, nrm, uv, idx: new Uint16Array(buf, o, p.i) };
  });
  return { format: 'tmc1', meta: j.meta, parts };
}

function tmcGroup(parts, mats) { // positions in mm relative to the part origin (the origin is applied by the caller)
  const g = new THREE.Group();
  for (const p of parts) {
    const n = p.pos.length / 3; const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      pos[k * 3] = p.pos[k * 3] / 1000; pos[k * 3 + 1] = p.pos[k * 3 + 1] / 1000; pos[k * 3 + 2] = p.pos[k * 3 + 2] / 1000;
      nrm[k * 3] = p.nrm[k * 4] / 127; nrm[k * 3 + 1] = p.nrm[k * 4 + 1] / 127; nrm[k * 3 + 2] = p.nrm[k * 4 + 2] / 127;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    if (p.uv) { const uv = new Float32Array(n * 2); for (let k = 0; k < n * 2; k++) uv[k] = p.uv[k] / 65535; geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(p.idx), 1)); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mats[p.mat] || mats.dark); m.castShadow = true; m.receiveShadow = true; m.name = 'car-' + p.mat; g.add(m);
  }
  return g;
}

export function carMaterials() {
  const m = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x9e0909, roughness: 0.3, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.035, envMapIntensity: 1.0 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.55, metalness: 0.0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.02, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.0, specularIntensity: 1, envMapIntensity: 1.6 }),
    roof: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.25, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
    tail: new THREE.MeshPhysicalMaterial({ color: 0x5a0303, roughness: 0.12, clearcoat: 1, emissive: 0xff0400, emissiveIntensity: 0 }),
    amber: new THREE.MeshPhysicalMaterial({ color: 0xc66a0a, roughness: 0.15, clearcoat: 1, emissive: 0xff8a10, emissiveIntensity: 0 }),
    lamp: new THREE.MeshPhysicalMaterial({ color: 0xd8dde4, roughness: 0.05, metalness: 0.3, clearcoat: 1, emissive: 0xfff4e2, emissiveIntensity: 0 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8e8ea, roughness: 0.12, metalness: 1.0 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.26, metalness: 0.95, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.0, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false, envMapIntensity: 1.4 }),
    rimface: new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.3, metalness: 0.95, side: THREE.DoubleSide }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0xb8b8bc, roughness: 0.32, metalness: 1.0, side: THREE.DoubleSide }),
    plate: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 }),
  };
  for (const [k, v] of Object.entries(m)) v.name = 'car-' + k;
  return m;
}

function partsGroup(parts, mats, bake) { // one mesh per material, positions in mm int16 + part origin when baked
  const byMat = new Map();
  for (const p of parts) { let a = byMat.get(p.mat); if (!a) byMat.set(p.mat, a = []); a.push(p); }
  const g = new THREE.Group();
  for (const [mat, list] of byMat) {
    let nv = 0, ni = 0; for (const p of list) { nv += p.pos.length / 3; ni += p.idx.length; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new Uint32Array(ni); let v = 0, i = 0;
    for (const p of list) {
      const ox = bake ? p.o[0] : 0, oy = bake ? p.o[1] : 0, oz = bake ? p.o[2] : 0;
      for (let k = 0; k < p.pos.length; k += 3) {
        pos[(v + k / 3) * 3] = p.pos[k] / 1000 + ox; pos[(v + k / 3) * 3 + 1] = p.pos[k + 1] / 1000 + oy; pos[(v + k / 3) * 3 + 2] = p.pos[k + 2] / 1000 + oz;
        nrm[(v + k / 3) * 3] = p.nrm[k] / 127; nrm[(v + k / 3) * 3 + 1] = p.nrm[k + 1] / 127; nrm[(v + k / 3) * 3 + 2] = p.nrm[k + 2] / 127;
      }
      for (let k = 0; k < p.idx.length; k++) idx[i + k] = p.idx[k] + v;
      v += p.pos.length / 3; i += p.idx.length;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mats[mat] || mats.dark); m.castShadow = true; m.receiveShadow = true; m.name = 'car-' + mat; g.add(m);
  }
  return g;
}

export class Car3 {
  constructor(nsx, geo, tex = {}) {
    this.mats = carMaterials(); const M = this.mats;
    this.root = new THREE.Group(); this.root.name = 'car'; this.root.matrixAutoUpdate = false;
    const fixed = (o) => { o.matrixAutoUpdate = false; return o; };
    let headPos = [[0.6, 0.74, 1.95], [-0.6, 0.74, 1.95]], tailPos = [0.6, -0.6, 0.3, -0.3].map(x => [x, 0.77, -2.33]);
    if (nsx.format === 'tmc1') { // downloaded model: own pop-up hinge, one wheel template scaled to the game's tyre radii
      const me = this.meta = nsx.meta; const by = n => nsx.parts.filter(p => p.name === n);
      if (tex.tire) { M.tire = new THREE.MeshStandardMaterial({ map: tex.tire, normalMap: tex.tireN || null, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }); M.tire.name = 'car-tire'; }
      if (tex.tail) { M.tail.map = tex.tail; M.tail.color.set(0xffffff); M.tail.emissiveMap = tex.tail; M.tail.emissive.set(0xff2a1a); M.tail.roughness = 0.2; }
      if (tex.plate) M.plate.map = tex.plate;
      this.body = tmcGroup(by('body'), M); this.root.add(this.body);
      this.popHinge = new THREE.Vector3(...me.popHinge); this.popAngle = me.popAngle;
      this.popL = fixed(tmcGroup(by('popL'), M)); this.popR = fixed(tmcGroup(by('popR'), M));
      const wt = tmcGroup(by('wheel'), M); const wf = wt.clone(), wr = wt.clone();
      wf.scale.setScalar(geo.rf / me.wheelR); wr.scale.setScalar(geo.rr / me.wheelR);
      const wrap = (w) => { const g = new THREE.Group(); w.updateMatrix(); g.add(w); return fixed(g); };
      this.wheels = [wrap(wf), wrap(wf.clone()), wrap(wr), wrap(wr.clone())];
      // lamp positions: head lamps at their open position (rotated about the hinge), tail lamps from the lens bounds
      const open = new THREE.Vector3(me.head.x, me.head.y, me.head.z).sub(this.popHinge).applyAxisAngle(new THREE.Vector3(1, 0, 0), this.popAngle).add(this.popHinge);
      headPos = [[open.x, open.y, open.z + 0.03], [-open.x, open.y, open.z + 0.03]];
      tailPos = [me.tail.x, -me.tail.x, me.tail.x * 0.5, -me.tail.x * 0.5].map(x => [x, me.tail.y, me.tail.z - 0.02]);
      this._m = new THREE.Matrix4(); this._r = new THREE.Matrix4();
    } else {
      const isStatic = n => !/^roue_|^phare_/.test(n);
      const pick = n => nsx.parts.filter(p => p.name === n);
      this.body = partsGroup(nsx.parts.filter(p => isStatic(p.name)), M, true); this.root.add(this.body);
      // pop-ups and wheels are placed with the game's own matrices (world space), so they live at the scene root
      this.popL = fixed(partsGroup(pick('phare_G'), M, false)); this.popR = fixed(partsGroup(pick('phare_D'), M, false));
      const wf = partsGroup(pick('roue_av_G'), M, false), wr = partsGroup(pick('roue_ar_G'), M, false);
      this.wheels = [wf, wf.clone(), wr, wr.clone()].map(fixed);
    }
    this.group = new THREE.Group(); this.group.name = 'car-all';
    this.group.add(this.root, this.popL, this.popR, ...this.wheels);
    // brake discs + calipers behind the spokes (read through the rim)
    const discG = new THREE.CylinderGeometry(1, 1, 0.025, 28); discG.rotateZ(Math.PI / 2);
    const discM = new THREE.MeshStandardMaterial({ color: 0x6b6b6e, roughness: 0.45, metalness: 0.9 });
    const calM = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.4 });
    this.discs = [];
    [[geo.tf / 2, geo.rf, geo.zf, 1], [-geo.tf / 2, geo.rf, geo.zf, -1], [geo.tr / 2, geo.rr, geo.zr, 1], [-geo.tr / 2, geo.rr, geo.zr, -1]].forEach(([x, r, z, s], k) => {
      const d = new THREE.Mesh(discG, discM); d.scale.set(1, r * 0.78, r * 0.78); d.position.set(x - s * 0.07, r, z); this.root.add(d);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.09), calM); c.position.set(x - s * 0.085, r + r * 0.45, z - 0.06 * Math.sign(z)); this.root.add(c);
    });
    // contact shadow (soft ambient occlusion blob under the body)
    const aoTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; })();
    this.ao = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 5.0), new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.62, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -4 }));
    this.ao.rotation.x = -Math.PI / 2; this.ao.position.y = 0.02; this.ao.renderOrder = 2; this.root.add(this.ao);
    // headlamp spots (pop-up), attached to the body; beam aims slightly down the road
    this.spots = headPos.map(p => {
      const s = new THREE.SpotLight(0xfff1dc, 0, 120, 0.38, 0.5, 1.5); s.position.set(...p); s.target.position.set(p[0] * 0.6, 0.0, 22); this.root.add(s, s.target); return s;
    });
    // lamp glows (additive sprites, read as bloom at night)
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)'); g.addColorStop(0.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const glow = (col, size, pos) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: true })); sp.scale.set(size, size, 1); sp.position.set(...pos); sp.renderOrder = 6; this.root.add(sp); return sp; };
    this.headGlow = headPos.map(p => glow(0xfff2dd, 1.1, [p[0], p[1], p[2] + 0.03]));
    this.tailGlow = tailPos.map(p => glow(0xff1206, 0.55, p));
    this.tailLight = new THREE.PointLight(0xff2010, 0, 6, 2); this.tailLight.position.set(0, tailPos[0][1], tailPos[0][2] - 0.12); this.root.add(this.tailLight);
    this.fenders = new WeakMap(); this.fenderObjs = [];
    this.fenderMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, side: THREE.DoubleSide });
  }
  setPaint(rgb, id) {
    const p = this.mats.paint; p.color.copy(srgb(rgb));
    const metal = id === 'argent' ? 0.75 : id === 'bleu' ? 0.35 : id === 'noir' ? 0.0 : 0.0; p.metalness = metal; p.roughness = metal > 0.5 ? 0.38 : 0.3;
  }
  fenderMesh(fm) { // game MeshBuilder mesh -> three mesh (cached per object)
    let o = this.fenders.get(fm); if (o) return o;
    const n = fm.pos.length / 3; const col = new Float32Array(n * 3); const c = new THREE.Color();
    for (let k = 0; k < n; k++) { c.setRGB(fm.col[k * 3], fm.col[k * 3 + 1], fm.col[k * 3 + 2], THREE.SRGBColorSpace); col.set([c.r, c.g, c.b], k * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(fm.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(fm.nrm, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ix = Uint32Array.from(fm.idx); for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } // game winding is clockwise
    g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere();
    o = new THREE.Mesh(g, this.fenderMat); o.castShadow = o.receiveShadow = true; this.fenders.set(fm, o); return o;
  }
  // st: { M, pop: [ML, MR], popup (0..1), wheels: [M x4], fender: {L, R} | null, brake, tail (0..1), head (0..1), garage }
  update(st) {
    this.root.matrix.fromArray(st.M); this.root.matrixWorldNeedsUpdate = true;
    if (this.popHinge) { // M * T(hinge) * Rx(angle * popup)
      const h = this.popHinge; this._r.makeRotationX(this.popAngle * (st.popup || 0)); this._r.setPosition(h);
      this._m.fromArray(st.M).multiply(this._r); this.popL.matrix.copy(this._m); this.popR.matrix.copy(this._m);
    } else { this.popL.matrix.fromArray(st.pop[0]); this.popR.matrix.fromArray(st.pop[1]); }
    st.wheels.forEach((w, k) => this.wheels[k].matrix.fromArray(w));
    for (const o of [this.popL, this.popR, ...this.wheels]) o.matrixWorldNeedsUpdate = true;
    // fenders
    const want = st.fender ? [this.fenderMesh(st.fender.L), this.fenderMesh(st.fender.R)] : [];
    for (const o of this.fenderObjs) if (!want.includes(o)) this.root.remove(o);
    for (const o of want) if (o.parent !== this.root) this.root.add(o);
    this.fenderObjs = want;
    const M = this.mats; M.lamp.emissiveIntensity = st.head * 6; M.tail.emissiveIntensity = st.tail * 3; M.amber.emissiveIntensity = st.head * 0.4;
    for (const s of this.spots) s.intensity = st.head * (st.garage ? 6 : 900);
    this.tailLight.intensity = st.tail * (st.brake ? 1.2 : 0.4);
    const nightK = st.garage ? 0.5 : 0.25 + 0.75 * (st.night || 0);
    for (const g of this.headGlow) g.material.opacity = st.head * nightK;
    for (const g of this.tailGlow) g.material.opacity = Math.min(1, st.tail * 0.9) * nightK;
    this.ao.visible = true; this.ao.material.opacity = st.garage ? 0.7 : 0.55;
  }
}
