// Embedded asset pack: <script id="tmt-assets" type="application/json">{ "path": "base64", ... }</script>
// Everything is decoded in the page (blob URLs / ArrayBuffers): no network request at launch.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', glb: 'model/gltf-binary', hdr: 'application/octet-stream', json: 'application/json' };

export class AssetPack {
  constructor(el) {
    if (!el) throw new Error('pack de ressources absent');
    this.src = JSON.parse(el.textContent); this.urls = new Map(); this.manifest = JSON.parse(new TextDecoder().decode(this.bytes('manifest.json')));
    this.anisotropy = 4;
  }
  has(p) { return p in this.src; }
  bytes(p) {
    const b = this.src[p]; if (b === undefined) throw new Error('ressource manquante : ' + p);
    const bin = atob(b); const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
    return u;
  }
  url(p) {
    let u = this.urls.get(p); if (u) return u;
    const ext = p.split('.').pop().toLowerCase(); u = URL.createObjectURL(new Blob([this.bytes(p)], { type: MIME[ext] || 'application/octet-stream' }));
    this.urls.set(p, u); return u;
  }
  async texture(p, { srgb = true, repeat = true, flipY = true } = {}) {
    const t = await new THREE.TextureLoader().loadAsync(this.url(p));
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flipY;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = this.anisotropy; t.needsUpdate = true; return t;
  }
  pbr(id) { // { map, normal, arm } from the textures section of the manifest (cached: one GPU upload per image)
    this.pbrCache = this.pbrCache || new Map(); let p = this.pbrCache.get(id); if (!p) this.pbrCache.set(id, p = this._pbr(id)); return p;
  }
  async _pbr(id) {
    const m = this.manifest.textures[id]; if (!m) throw new Error('texture inconnue ' + id);
    const [map, normal, arm] = await Promise.all([this.texture(m.diff), this.texture(m.nor_gl, { srgb: false }), this.texture(m.arm, { srgb: false })]);
    return { map, normal, arm };
  }
  hdr(p) {
    const u = this.bytes(p); const tex = new RGBELoader().setDataType(THREE.HalfFloatType).parse(u.buffer);
    const t = new THREE.DataTexture(tex.data, tex.width, tex.height, THREE.RGBAFormat, tex.type);
    t.colorSpace = THREE.LinearSRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.flipY = true;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
  }
  async glb(p) {
    const u = this.bytes(p); return new GLTFLoader().parseAsync(u.buffer, '');
  }
  release(p) { delete this.src[p]; }
}
