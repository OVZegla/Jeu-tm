// Custom materials: PBR terrain splat (world-space, slope rock), impostor trees, grass cards, sky dome.
import * as THREE from 'three';

// ---------------- terrain: grass / forest floor / rock, world-space mapping, anti-tiling
export function terrainMaterial(tx) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  m.userData.uniforms = {
    tGrass: { value: tx.grass.map }, tGrassN: { value: tx.grass.normal },
    tForest: { value: tx.forest.map }, tForestN: { value: tx.forest.normal },
    tRock: { value: tx.rock.map }, tRockN: { value: tx.rock.normal },
    tDirt: { value: tx.dirt.map },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aW;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying vec4 vW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);\nvW = aW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass, tGrassN, tForest, tForestN, tRock, tRockN, tDirt;
varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vW;
vec3 tsN(sampler2D t, vec2 uv) { return texture2D(t, uv).xyz * 2.0 - 1.0; }
float gRock; vec3 gNW; vec3 gBW;`)
      .replace('#include <map_fragment>', `
gNW = normalize(vWNrm);
gRock = smoothstep(0.30, 0.52, 1.0 - gNW.y);
vec2 uvG = vWPos.xz * 0.25; vec2 uvF = vWPos.xz * 0.3333; vec2 uvG2 = mat2(0.8, -0.6, 0.6, 0.8) * vWPos.xz * 0.071;
vec3 cG = mix(texture2D(tGrass, uvG).rgb, texture2D(tGrass, uvG2).rgb, 0.4) * vec3(0.95, 1.3, 0.75);
vec3 cF = mix(texture2D(tForest, uvF).rgb, texture2D(tForest, uvG2 * 1.3).rgb, 0.3) * vec3(0.5, 0.52, 0.4);
vec3 col = mix(cF, cG, vW.x);
col = mix(col, texture2D(tDirt, vWPos.xz * 0.5).rgb, vW.z);
gBW = pow(abs(gNW), vec3(4.0)); gBW /= (gBW.x + gBW.y + gBW.z);
if (gRock > 0.01) {
  vec3 cR = texture2D(tRock, vWPos.zy * 0.16).rgb * gBW.x + texture2D(tRock, vWPos.xz * 0.16).rgb * gBW.y + texture2D(tRock, vWPos.xy * 0.16).rgb * gBW.z;
  col = mix(col, cR, gRock);
}
diffuseColor.rgb *= col * vW.y;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.93, 0.97, vW.x), 0.82, gRock);')
      .replace('#include <normal_fragment_maps>', `
{
  vec3 nG = tsN(tGrassN, uvG); vec3 nF = tsN(tForestN, uvF);
  vec3 t = mix(nF, nG, vW.x);
  vec3 nWorld = normalize(vec3(gNW.x + t.x * 0.9, gNW.y, gNW.z + t.y * 0.9));
  if (gRock > 0.01) {
    vec3 tx = tsN(tRockN, vWPos.zy * 0.16), ty = tsN(tRockN, vWPos.xz * 0.16), tz = tsN(tRockN, vWPos.xy * 0.16);
    vec3 nr = normalize(gBW.x * vec3(gNW.x, gNW.y + tx.y, gNW.z + tx.x) + gBW.y * vec3(gNW.x + ty.x, gNW.y, gNW.z + ty.y) + gBW.z * vec3(gNW.x + tz.x, gNW.y + tz.y, gNW.z));
    nWorld = normalize(mix(nWorld, nr, gRock));
  }
  normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);
}`);
  };
  m.customProgramCacheKey = () => 'terrain-splat-v1';
  return m;
}

// ---------------- impostor trees (8 azimuth frames x 3 variants), Y-locked billboards facing the camera
const IMPOSTOR_UV = (cols, rows) => `
#include <uv_vertex>
vec3 ip = iPos; float isc = iData.x; int ivar = int(iData.z + 0.5);
vec3 fr = ivar == 0 ? uFrame0 : ivar == 1 ? uFrame1 : uFrame2;
vec3 toC = cameraPosition - ip; toC.y = 0.0; float lc = max(length(toC), 1e-4); vec3 fw = toC / lc;
vec3 rt = vec3(fw.z, 0.0, -fw.x);
float az = atan(fw.x, fw.z) - iData.y;
float fi = mod(floor(az / (6.2831853 / ${cols}.0) + 0.5), ${cols}.0);
vec2 fuv = vec2((fi + uv.x) / ${cols}.0, (${rows - 1}.0 - float(ivar) + uv.y) / ${rows}.0);
#ifdef USE_MAP
vMapUv = fuv;
#endif
#ifdef USE_NORMALMAP
vNormalMapUv = fuv;
#endif
vec3 impPos = ip + rt * (position.x * fr.x * isc) + vec3(0.0, (position.y * fr.y - fr.z) * isc, 0.0);
`;
export function impostorMaterials(albedo, normal, frames) {
  const u = { uFrame0: { value: new THREE.Vector3(...frames[0]) }, uFrame1: { value: new THREE.Vector3(...frames[1]) }, uFrame2: { value: new THREE.Vector3(...frames[2]) } };
  const decl = '#include <common>\nattribute vec3 iPos;\nattribute vec4 iData;\nuniform vec3 uFrame0, uFrame1, uFrame2;\nvarying float vTint;';
  const mat = new THREE.MeshStandardMaterial({ map: albedo, normalMap: normal, alphaTest: 0.42, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  mat.alphaToCoverage = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', decl)
      .replace('#include <uv_vertex>', IMPOSTOR_UV(8, 3) + 'vTint = iData.w;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = fw;')
      .replace('#include <begin_vertex>', 'vec3 transformed = impPos;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTint;');
  };
  mat.customProgramCacheKey = () => 'impostor-v1';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: albedo, alphaTest: 0.5 });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', decl)
      .replace('#include <uv_vertex>', IMPOSTOR_UV(8, 3))
      .replace('#include <begin_vertex>', 'vec3 transformed = impPos;');
  };
  depth.customProgramCacheKey = () => 'impostor-depth-v1';
  return { mat, depth };
}
export function impostorGeometry(list) { // list of [x, y, z, scale, yaw, variant, tint]
  const base = new THREE.PlaneGeometry(1, 1); base.translate(0, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
  g.attributes.normal = base.attributes.normal;
  const P = new Float32Array(list.length * 3), D = new Float32Array(list.length * 4);
  let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
  list.forEach((t, k) => {
    P.set([t[0], t[1], t[2]], k * 3); D.set([t[3], t[4], t[5], t[6]], k * 4);
    minX = Math.min(minX, t[0]); maxX = Math.max(maxX, t[0]); minY = Math.min(minY, t[1]); maxY = Math.max(maxY, t[1] + 25); minZ = Math.min(minZ, t[2]); maxZ = Math.max(maxZ, t[2]);
  });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); g.setAttribute('iData', new THREE.InstancedBufferAttribute(D, 4));
  g.instanceCount = list.length;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(minX - 12, minY - 2, minZ - 12), new THREE.Vector3(maxX + 12, maxY, maxZ + 12));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

// ---------------- grass cards: two crossed quads, 4 frames atlas, wind sway, distance shrink
export function grassMaterial(albedo, timeU) {
  const mat = new THREE.MeshStandardMaterial({ map: albedo, alphaTest: 0.45, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  mat.alphaToCoverage = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iPos;\nattribute vec4 iData;\nuniform float uTime;\nvarying float vTint;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
vMapUv = vec2((iData.z + uv.x) * 0.25, uv.y);
#endif
vTint = iData.w;
float gc = cos(iData.y), gs = sin(iData.y);
float gd = distance(cameraPosition.xz, iPos.xz); float gk = 1.0 - smoothstep(42.0, 58.0, gd);
vec3 gp = position * iData.x * gk;
gp = vec3(gc * gp.x + gs * gp.z, gp.y, -gs * gp.x + gc * gp.z);
gp.xz += position.y * iData.x * 0.08 * vec2(sin(uTime * 1.7 + iPos.x * 0.35), cos(uTime * 1.3 + iPos.z * 0.31));`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', 'vec3 transformed = iPos + gp;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTint;');
  };
  mat.customProgramCacheKey = () => 'grass-v1';
  return mat;
}
export function grassGeometry(list) { // [x,y,z, scale, yaw, frame, tint]
  const q = (rot) => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); g.rotateY(rot); return g; };
  const a = q(0), b = q(Math.PI / 2);
  const pos = new Float32Array([...a.attributes.position.array, ...b.attributes.position.array]);
  const uv = new Float32Array([...a.attributes.uv.array, ...b.attributes.uv.array]);
  const idx = [...a.index.array, ...Array.from(b.index.array, i => i + 4)];
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const P = new Float32Array(list.length * 3), D = new Float32Array(list.length * 4);
  const box = new THREE.Box3();
  list.forEach((t, k) => { P.set([t[0], t[1], t[2]], k * 3); D.set([t[3], t[4], t[5], t[6]], k * 4); box.expandByPoint(new THREE.Vector3(t[0], t[1], t[2])); });
  box.expandByScalar(2);
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); g.setAttribute('iData', new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = list.length;
  g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

// ---------------- sky dome (upper hemisphere equirect, day/night blend)
export function skyDome(dayTex, nightTex, belowDeg) {
  const seg = 96, rings = 32, R = 2200; const eMin = -belowDeg * Math.PI / 180, eMax = Math.PI / 2;
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings; const e = eMin + (eMax - eMin) * t;
    for (let s = 0; s <= seg; s++) { const a = -Math.PI + 2 * Math.PI * s / seg; pos.push(Math.cos(e) * Math.cos(a) * R, Math.sin(e) * R, Math.cos(e) * Math.sin(a) * R); uv.push(s / seg, t); }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  // skirt below the horizon (fog-coloured) so the bottom never shows a hole
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tDay: { value: dayTex }, tNight: { value: nightTex }, uMix: { value: 0 }, uDayGain: { value: 1 }, uNightGain: { value: 0.55 }, uHaze: { value: new THREE.Color(0.75, 0.8, 0.86) } },
    vertexShader: 'varying vec2 vUv; varying float vY; void main(){ vUv = uv; vY = normalize(position).y; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D tDay, tNight; uniform float uMix, uDayGain, uNightGain; uniform vec3 uHaze; varying vec2 vUv; varying float vY;
      void main(){ vec3 d = texture2D(tDay, vUv).rgb * uDayGain; vec3 n = texture2D(tNight, vUv).rgb * uNightGain; vec3 c = mix(d, n, uMix);
      float h = 1.0 - smoothstep(-0.02, 0.10, vY); c = mix(c, uHaze, h * 0.85);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      }`,
    depthWrite: false, side: THREE.BackSide, fog: false, toneMapped: false,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}
