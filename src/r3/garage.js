// Workshop interior for the garage screen: Poly Haven floor / brick / metal textures, props (tool carts, tyres, pump,
// lamps, extinguisher, covered car), ceiling light strips, IBL from the autoshop HDRI. The car sits at the origin, nose +z.
import * as THREE from 'three';

export async function buildGarage3(A, opt) {
  const group = new THREE.Group(); group.name = 'garage';
  const [floor, brick, shutter, metal] = await Promise.all(['garage_floor', 'painted_brick', 'painted_metal_shutter', 'corrugated_iron'].map(id => A.pbr(id)));
  const X0 = -7.5, X1 = 7.5, Z0 = -15, Z1 = 9.5, H = 5.2;
  const rep = (t, x, y) => { for (const k of ['map', 'normal', 'arm']) { t[k] = t[k].clone(); t[k].repeat.set(x, y); t[k].needsUpdate = true; } return t; };
  // floor: epoxy-like concrete (lower roughness than outdoors for soft reflections)
  const fl = rep({ ...floor }, (X1 - X0) / 3, (Z1 - Z0) / 3);
  const floorMat = new THREE.MeshStandardMaterial({ map: fl.map, normalMap: fl.normal, roughnessMap: fl.arm, aoMap: fl.arm, color: 0x7a7a78, roughness: 0.62, metalness: 0, normalScale: new THREE.Vector2(0.6, 0.6) });
  const fg = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0); fg.rotateX(-Math.PI / 2); fg.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2); fg.setAttribute('uv1', fg.attributes.uv);
  const fm = new THREE.Mesh(fg, floorMat); fm.receiveShadow = true; group.add(fm);
  // yellow bay lines
  const yel = new THREE.MeshStandardMaterial({ color: 0xe2ad12, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 8), yel); l.rotation.x = -Math.PI / 2; l.position.set(s * 2.4, 0.002, 0.3); l.receiveShadow = true; group.add(l); }
  // walls: painted brick, navy lower band, yellow stripe
  const bw = rep({ ...brick }, 4, 1.6);
  const wallMat = new THREE.MeshStandardMaterial({ map: bw.map, normalMap: bw.normal, roughnessMap: bw.arm, color: 0xb3a490, roughness: 1, metalness: 0 });
  const navy = new THREE.MeshStandardMaterial({ map: bw.map, normalMap: bw.normal, color: 0x1d2f58, roughness: 0.75, metalness: 0 });
  const wall = (w, h, x, y, z, ry, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; group.add(m); return m; };
  const lowH = 1.35;
  for (const [w, x, z, ry] of [[X1 - X0, 0, Z1, Math.PI], [X1 - X0, 0, Z0, 0], [Z1 - Z0, X0, (Z0 + Z1) / 2, Math.PI / 2], [Z1 - Z0, X1, (Z0 + Z1) / 2, -Math.PI / 2]]) {
    wall(w, H - lowH, x, lowH + (H - lowH) / 2, z, ry, wallMat); wall(w, lowH, x, lowH / 2, z, ry, navy);
    const st = wall(w, 0.16, x, lowH + 0.08, z, ry, yel); st.position.addScaledVector(new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)), 0.004);
  }
  // roller shutter on the back wall (behind the nose)
  const sh = rep({ ...shutter }, 1, 4);
  const shM = new THREE.MeshStandardMaterial({ map: sh.map, normalMap: sh.normal, roughnessMap: sh.arm, metalnessMap: sh.arm, color: 0xc0c4c8, roughness: 1, metalness: 1 });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.1), shM); door.position.set(0, 2.05, Z1 - 0.03); door.rotation.y = Math.PI; door.receiveShadow = true; group.add(door);
  // ceiling (corrugated) + beams
  const cm = rep({ ...metal }, 6, 8);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), new THREE.MeshStandardMaterial({ map: cm.map, normalMap: cm.normal, color: 0x6c7078, roughness: 0.7, metalness: 0.6 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (Z0 + Z1) / 2); group.add(ceil);
  const beamM = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.6, metalness: 0.5 });
  for (let z = Z0 + 2; z < Z1; z += 4) { const b = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0, 0.3, 0.18), beamM); b.position.set(0, H - 0.15, z); b.castShadow = true; group.add(b); }
  // light strips (emissive) + matching area-ish lights
  const stripM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6ea, emissiveIntensity: 3.2 });
  const lightsList = [];
  for (const z of [-9, -4, 1, 5.5]) for (const x of [-2.6, 2.6]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 2.6), stripM); s.position.set(x, H - 0.5, z); group.add(s);
    const hous = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 2.7), beamM); hous.position.set(x, H - 0.45, z); group.add(hous);
    for (const c of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.45, 4), beamM); w.position.set(x, H - 0.22, z + c * 1.1); group.add(w); }
  }
  // key light with shadow over the car + fills
  const key = new THREE.SpotLight(0xfff3e6, 260, 18, 0.95, 0.65, 1.6); key.position.set(0.6, H - 0.6, 0.8); key.target.position.set(0, 0, 0.2);
  key.castShadow = true; key.shadow.mapSize.set(opt.quality > 0 ? 2048 : 1024, opt.quality > 0 ? 2048 : 1024); key.shadow.bias = -0.00025; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  key.shadow.camera.near = 1.5; key.shadow.camera.far = 9; group.add(key, key.target); lightsList.push(key);
  for (const [x, z, i] of [[-3.5, -5, 60], [3.5, -5, 60], [0, 6.5, 70]]) { const p = new THREE.PointLight(0xfff0e0, i, 14, 1.8); p.position.set(x, H - 0.7, z); group.add(p); lightsList.push(p); }

  // props (Poly Haven, CC0)
  const ids = ['toolcart', 'storagecart', 'tyre', 'pump', 'hanglamp', 'extinguisher', 'box', 'coveredcar', 'wetsign', 'walllamp'];
  const glbs = {}; for (const id of ids) glbs[id] = await A.glb(A.manifest.models[id]);
  const place = (id, x, y, z, yaw = 0, s = 1, rx = 0) => {
    const o = glbs[id].scene.clone(true); o.position.set(x, y, z); o.rotation.set(rx, yaw, 0, 'YXZ'); o.scale.setScalar(s);
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material.map) m.material.map.anisotropy = 4; } }); group.add(o); return o;
  };
  place('toolcart', -6.4, 0, 2.6, Math.PI / 2, 1.05); place('toolcart', -6.4, 0, 4.2, Math.PI / 2, 1.05);
  place('storagecart', -6.5, 0, 6.9, Math.PI / 2, 1);
  place('box', -6.35, 1.38, 6.6, 0.2, 1); place('box', -6.6, 1.38, 7.2, -0.3, 0.9); place('box', 6.4, 0, -7.5, 0.4, 1.2); place('box', 6.2, 0.4, -7.4, 0.9, 1.0);
  for (let t = 0; t < 4; t++) place('tyre', 6.3, 0.08 + t * 0.165, 6.5, t * 0.7, 1.05, Math.PI / 2);
  for (let t = 0; t < 3; t++) place('tyre', 6.35, 0.08 + t * 0.165, 5.6, t * 1.3, 1.05, Math.PI / 2);
  place('tyre', 6.9, 0.3, 4.6, Math.PI / 2 + 0.25, 1.05);
  place('pump', 5.2, 0, 1.1, -0.6, 1.1); place('extinguisher', 7.2, 0, -2.0, -Math.PI / 2, 1.05); place('wetsign', -3.6, 0, -2.6, 0.7, 1);
  for (const z of [-6, 3]) place('walllamp', X0 + 0.02, 2.6, z, Math.PI / 2, 1.2);
  for (const z of [-6, 3]) place('walllamp', X1 - 0.02, 2.6, z, -Math.PI / 2, 1.2);
  place('hanglamp', -4.6, H, -7.5, 0, 1); place('hanglamp', 4.6, H, -7.5, 0, 1);
  const cov = place('coveredcar', 0.4, 0, -10.8, 0.12, 1.0);
  // workbench (simple, wood top) under the right wall
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.75 }); const frame = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.5, metalness: 0.6 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 3.0), wood); top.position.set(7.0, 0.93, 1.9); top.castShadow = top.receiveShadow = true; group.add(top);
  for (const [dx, dz] of [[-0.3, -1.4], [0.3, -1.4], [-0.3, 1.4], [0.3, 1.4]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), frame); l.position.set(7.0 + dx, 0.45, 1.9 + dz); l.castShadow = true; group.add(l); }
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 3.0), new THREE.MeshStandardMaterial({ color: 0x3a4660, roughness: 0.8 })); board.position.set(X1 - 0.03, 2.0, 1.9); group.add(board);
  // tools on the pegboard (silhouettes)
  const toolM = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.9 });
  for (let k = 0; k < 9; k++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28 + (k % 3) * 0.08, 0.05), toolM); t.position.set(X1 - 0.07, 2.1 + (k % 2) * 0.35, 0.7 + k * 0.3); t.rotation.x = (k % 4 - 1.5) * 0.15; group.add(t); }
  return { group, lights: lightsList, covered: cov };
}
