// "Réaliste" renderer (three.js, WebGL2): PBR materials with Poly Haven CC0 textures, image-based lighting from HDRIs,
// sun / moon shadows following the car, fog, ACES tone mapping. Same game state as the WebGL1 and Canvas 2D renderers.
import * as THREE from 'three';
import { AssetPack } from './assets.js';
import { skyDome } from './materials.js';
import { buildWorld3 } from './world.js';
import { buildGarage3 } from './garage.js';
import { Car3, decodeCar, decodeCarBin } from './car.js';

const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const dirFromPeak = (u, elDeg) => { const a = (u - 0.5) * 2 * Math.PI, e = elDeg * Math.PI / 180; return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).normalize(); };

export class R3 {
  constructor(host, ctx) {
    this.kind = 'three'; this.ctx = ctx; this.ready = false; this.stats = { tris: 0, calls: 0 };
    const canvas = document.createElement('canvas'); canvas.className = 'view'; canvas.id = 'gl3'; host.parentNode.insertBefore(canvas, host); this.canvas = canvas;
    const q = ctx.quality; this.q = q;
    let r;
    try { r = new THREE.WebGLRenderer({ canvas, antialias: q > 0, powerPreference: 'high-performance', alpha: false, stencil: false }); }
    catch (e) { canvas.remove(); throw new Error('WebGL2 indisponible'); }
    if (!r.capabilities.isWebGL2) { r.dispose(); canvas.remove(); throw new Error('WebGL2 indisponible'); }
    this.r = r; r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, 2600);
    this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
  }
  destroy() { try { this.r.dispose(); this.r.forceContextLoss(); } catch (e) { } this.canvas.remove(); }
  resize(w, h) { this.w = w; this.h = h; this.r.setSize(w, h, false); }

  async init(progress = () => { }) {
    const ctx = this.ctx, q = this.q; const step = async (msg, f) => { progress(msg); await new Promise(r => setTimeout(r, 0)); return f(); };
    const A = await step('Décodage des ressources Poly Haven…', () => new AssetPack(document.getElementById('tmt-assets')));
    this.A = A; A.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
    const pm = new THREE.PMREMGenerator(this.r);
    const env = await step('Éclairage HDRI…', () => {
      const out = {}; for (const k of ['day', 'night', 'garage']) { const t = A.hdr(A.manifest.hdr[k].file); out[k] = pm.fromEquirectangular(t).texture; t.dispose(); }
      return out;
    });
    pm.dispose(); this.env = env;
    // ---- outdoor scene
    const S = this.scene = new THREE.Scene();
    const [skyD, skyN] = await step('Ciel…', () => Promise.all([A.texture(A.manifest.sky.day.file, { repeat: false }), A.texture(A.manifest.sky.night.file, { repeat: false })]));
    for (const t of [skyD, skyN]) { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    this.sky = skyDome(skyD, skyN, A.manifest.sky.day.below_deg ?? 5.625); S.add(this.sky);
    S.environment = env.day; S.fog = new THREE.FogExp2(0xbfcad6, 0.0009);
    const pk = A.manifest.hdr;
    this.sunDir = dirFromPeak(pk.day.peak.u, pk.day.peak.elev_deg); this.moonDir = dirFromPeak(pk.night.peak.u, pk.night.peak.elev_deg);
    const sun = this.sun = new THREE.DirectionalLight(0xfff1de, 3.0); sun.castShadow = true;
    const sm = [1024, 2048, 2048][q]; sun.shadow.mapSize.set(sm, sm); this.shExt = [22, 30, 38][q];
    const sc = sun.shadow.camera; sc.left = -this.shExt; sc.right = this.shExt; sc.top = this.shExt; sc.bottom = -this.shExt; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.5; S.add(sun, sun.target);
    const W = this.world = await step('Construction de la vallée (route, forêt, rochers)…', () => buildWorld3(ctx, A, { quality: q }));
    S.add(W.group);
    this.lamps = W.lights.lamps.map(p => { const l = new THREE.PointLight(0xffc98a, 0, 26, 1.7); l.position.copy(p); S.add(l); return l; });
    // smoke particles
    this.smoke = this.makeSmoke(); S.add(this.smoke);
    // ---- garage scene
    const GS = this.gscene = new THREE.Scene(); GS.environment = env.garage; GS.environmentIntensity = 0.55; GS.background = new THREE.Color(0x111318);
    this.garage = await step('Atelier…', () => buildGarage3(A, { quality: q })); GS.add(this.garage.group);
    // ---- car
    let nsx = ctx.nsx, tex = {}; // game mesh, replaced by the downloaded model (Lexyc16, CC BY 4.0) when the pack has it
    const C = A.manifest.car;
    if (C && C.mesh && typeof DecompressionStream === 'function') try {
      nsx = await decodeCarBin(A.bytes(C.mesh));
      const t = (p, srgb = true) => A.texture(p, { srgb, repeat: false, flipY: false });
      [tex.tail, tex.tire, tex.tireN, tex.plate] = await Promise.all([t(C.tail), t(C.tire), t(C.tireN, false), t(C.plate)]);
    } catch (e) { console.warn('NSX téléchargée illisible', e); nsx = ctx.nsx; tex = {}; }
    this.carTris = nsx.meta.triangles; this.carSource = nsx.meta.source || null;
    this.car = new Car3(nsx, ctx.geo, tex); S.add(this.car.group);
    // compile shaders up front (no hitch when driving out)
    await step('Compilation des matériaux…', async () => {
      this.cam.position.set(30, 3, 0); this.cam.lookAt(0, 0, 0);
      try { if (this.r.compileAsync) { await this.r.compileAsync(S, this.cam); GS.add(this.car.group); await this.r.compileAsync(GS, this.cam); } else { this.r.compile(S, this.cam); } } catch (e) { console.warn(e); }
    });
    for (const k of Object.keys(A.src)) if (!k.endsWith('.json')) A.release(k); // drop the base64 strings once decoded
    this.ready = true; progress('');
    return W.stats;
  }

  makeSmoke() {
    const n = 160; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 }, uCol: { value: new THREE.Color(0.8, 0.8, 0.82) } },
      vertexShader: 'attribute vec2 aS; varying float vA; uniform float uScale; void main(){ vA = aS.y; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aS.x * uScale / max(0.5, -mv.z); }',
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float a = smoothstep(0.5, 0.05, r); a *= 0.75 + 0.25 * sin(d.x * 17.0 + d.y * 11.0); gl_FragColor = vec4(uCol, a * vA); }',
      transparent: true, depthWrite: false, fog: false,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; return p;
  }
  updateSmoke(parts, on, night) {
    const g = this.smoke.geometry; const P = g.attributes.position.array, S = g.attributes.aS.array; let n = 0;
    if (on) for (const p of parts) { if (n >= 160) break; const a = p.life / p.max; P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; S[n * 2] = p.size * (1.6 - a) * 2.2; S[n * 2 + 1] = Math.min(0.42, a * 0.55); n++; }
    g.setDrawRange(0, n); g.attributes.position.needsUpdate = true; g.attributes.aS.needsUpdate = true;
    this.smoke.material.uniforms.uScale.value = this.h / (2 * Math.tan(this.cam.fov * Math.PI / 360));
    const l = THREE.MathUtils.lerp(0.82, 0.16, night); this.smoke.material.uniforms.uCol.value.setRGB(l, l, l * 1.03, THREE.SRGBColorSpace);
  }

  syncCamera(c) {
    const cam = this.cam; cam.fov = c.fov * 180 / Math.PI; cam.aspect = c.aspect; cam.near = c.near; cam.far = Math.max(c.far, 6000);
    cam.position.set(c.eye[0], c.eye[1], c.eye[2]); cam.up.set(0, 1, 0); cam.lookAt(c.target[0], c.target[1], c.target[2]); cam.updateMatrixWorld();
    cam.updateProjectionMatrix(); if (c.shiftX) { cam.projectionMatrix.elements[8] = c.shiftX; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
  }

  // st: { mode, cam, night, car: {...}, paint: {rgb, id}, particles, smoke, lightsGarage }
  render(st) {
    if (!this.ready || this.lost) return;
    const night = st.night, garage = st.mode === 'garage';
    this.syncCamera(st.cam);
    if (this.paintSig !== st.paint.id + st.paint.rgb.join()) { this.paintSig = st.paint.id + st.paint.rgb.join(); this.car.setPaint(st.paint.rgb, st.paint.id); }
    this.car.update({ ...st.car, garage, night });
    const scene = garage ? this.gscene : this.scene;
    if (this.car.group.parent !== scene) scene.add(this.car.group);
    if (!garage) {
      // day / night
      const S = this.scene; const t = night;
      S.environment = t < 0.5 ? this.env.day : this.env.night; S.environmentIntensity = t < 0.5 ? 1 - 1.5 * t : 0.25 + (t - 0.5) * 1.1;
      this.sky.material.uniforms.uMix.value = t; this.sky.position.copy(this.cam.position);
      const fogC = lin(0.66, 0.73, 0.82).lerp(lin(0.012, 0.018, 0.035), t); S.fog.color.copy(fogC); S.fog.density = THREE.MathUtils.lerp(0.0006, 0.0016, t);
      this.sky.material.uniforms.uHaze.value.copy(fogC);
      const L = this.sun; const dir = this.sunDir.clone().lerp(this.moonDir, t).normalize();
      L.color.setRGB(1, 0.94, 0.86).lerp(new THREE.Color(0.55, 0.65, 0.95), t); L.intensity = THREE.MathUtils.lerp(3.1, 0.12, Math.min(1, t * 1.2));
      // shadow box follows the car, snapped to shadow texels (no shimmering)
      const cp = new THREE.Vector3().setFromMatrixPosition(this.car.root.matrix);
      const fwd = new THREE.Vector3(this.cam.position.x - cp.x, 0, this.cam.position.z - cp.z).normalize().multiplyScalar(-this.shExt * 0.35); cp.add(fwd);
      const up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const ax = new THREE.Vector3().crossVectors(up, dir).normalize(), ay = new THREE.Vector3().crossVectors(dir, ax);
      const tex = 2 * this.shExt / L.shadow.mapSize.x; const a = Math.round(cp.dot(ax) / tex) * tex, b = Math.round(cp.dot(ay) / tex) * tex, c = cp.dot(dir);
      const tg = ax.multiplyScalar(a).add(ay.multiplyScalar(b)).addScaledVector(dir, c);
      L.target.position.copy(tg); L.position.copy(tg).addScaledVector(dir, 120); L.target.updateMatrixWorld();
      for (const n of this.world.nightMats) n.mat.emissiveIntensity = THREE.MathUtils.lerp(n.day || 0, n.base, t);
      for (const l of this.lamps) l.intensity = t * 60;
      this.world.timeU.value = st.time;
      const cpos = this.cam.position; for (const o of this.world.lod) o.obj.visible = o.c.distanceTo(cpos) - o.r < o.far;
      this.updateSmoke(st.particles, st.smoke, t);
      this.r.toneMappingExposure = THREE.MathUtils.lerp(1.0, 1.35, t);
    } else {
      this.r.toneMappingExposure = 1.0;
    }
    this.r.render(scene, this.cam);
    const inf = this.r.info.render; this.stats.tris = inf.triangles; this.stats.calls = inf.calls;
  }
}

export function supported() {
  try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); const ok = !!gl; if (gl) { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } return ok; } catch (e) { return false; }
}
