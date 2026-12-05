// ---------- WebGL renderer (WebGL1 for the widest iPhone support)
// draw item: { mesh, model (M4), alpha? }
// light: { sunDir, sunCol, skyCol, groundCol, fogCol, fogDen, zenith, horizon, stars, hl:[pos, dir, on], tail, head, night, lampGlow }
const VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; attribute vec2 aM;
uniform mat4 uVP; uniform mat4 uM;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec2 vM; varying vec3 vDir;
void main(){ vec4 w = uM*vec4(aP,1.0); vW=w.xyz; vN=mat3(uM)*aN; vC=aC; vM=aM; vDir=aP; gl_Position=uVP*w; }`;
const FS = `
precision highp float;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec2 vM; varying vec3 vDir;
uniform vec3 uSunDir, uSunCol, uSky, uGround, uFog, uCam, uZenith, uHorizon;
uniform float uFogDen, uStars, uTail, uHead, uNight, uLamp;
uniform vec3 uHLP0, uHLP1, uHLD; uniform float uHLOn;
vec3 spot(vec3 P, vec3 N, vec3 L0){ vec3 d=P-L0; float dist=length(d); d/=dist; float cone=smoothstep(0.80,0.94,dot(d,uHLD)); float wide=smoothstep(0.35,0.9,dot(d,uHLD))*0.18; float att=1.0/(1.0+dist*dist*0.0016); float nd=max(dot(N,-d),0.0)*0.85+0.15; return vec3(1.0,0.95,0.82)*(cone+wide)*att*nd*2.6; }
void main(){
  float e=vM.x;
  if(e>2.5 && e<3.5){ float h=clamp(normalize(vDir).y,0.0,1.0); vec3 c=mix(uHorizon,uZenith,pow(h,0.55)); gl_FragColor=vec4(c,1.0); return; }
  if(e>3.5 && e<4.5){ gl_FragColor=vec4(mix(uZenith, vC, uStars),1.0); return; }
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 V=normalize(uCam-vW);
  float ndl=max(dot(N,uSunDir),0.0);
  vec3 amb=mix(uGround,uSky,N.y*0.5+0.5);
  vec3 col=vC*(amb+uSunCol*ndl);
  float gl=vM.y; vec3 H=normalize(uSunDir+V); float sp=pow(max(dot(N,H),0.0),20.0+60.0*gl)*gl;
  col+=uSunCol*sp*0.6;
  float fres=pow(1.0-max(dot(N,V),0.0),4.0)*gl; col+=mix(uGround,uSky,0.7)*fres*0.6;
  if(uHLOn>0.5){ vec3 hl=spot(vW,N,uHLP0)+spot(vW,N,uHLP1); col+=vC*hl + hl*gl*0.15; }
  if(e>0.5 && e<1.5) col+=vec3(1.0,0.08,0.05)*uTail;
  if(e>1.5 && e<2.5) col+=vec3(1.0,0.97,0.9)*uHead;
  if(e>4.5 && e<5.5){ vec3 d=normalize(vW-uHLP0); float fac=uHLOn*smoothstep(0.75,0.95,dot(d,uHLD))/(1.0+length(vW-uHLP0)*0.02); col+=vec3(1.0,0.6,0.15)*(fac*3.0+uNight*0.08); }
  if(e>5.5 && e<6.5) col+=vC*uLamp;
  float dist=length(vW-uCam); float f=1.0-exp(-pow(dist*uFogDen,1.5));
  col=mix(col,uFog,clamp(f,0.0,1.0));
  gl_FragColor=vec4(col,1.0);
}`;
const PVS = `attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; varying vec4 vC; void main(){ vC=aC; gl_Position=uVP*vec4(aP,1.0); }`;
const PFS = `precision mediump float; varying vec4 vC; void main(){ gl_FragColor=vC; }`;

class GLRenderer {
  constructor(canvas) {
    this.kind = 'webgl';
    const opts = { antialias: true, alpha: false, depth: true, powerPreference: 'default', preserveDrawingBuffer: false };
    const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('WebGL indisponible');
    this.gl = gl; this.canvas = canvas;
    this.uint32 = !!gl.getExtension('OES_element_index_uint');
    this.prog = this.program(VS, FS); this.pprog = this.program(PVS, PFS);
    const P = this.prog; this.loc = {};
    for (const n of ['aP', 'aN', 'aC', 'aM']) this.loc[n] = gl.getAttribLocation(P, n);
    for (const n of ['uVP', 'uM', 'uSunDir', 'uSunCol', 'uSky', 'uGround', 'uFog', 'uCam', 'uZenith', 'uHorizon', 'uFogDen', 'uStars', 'uTail', 'uHead', 'uNight', 'uLamp', 'uHLP0', 'uHLP1', 'uHLD', 'uHLOn']) this.loc[n] = gl.getUniformLocation(P, n);
    this.ploc = { aP: gl.getAttribLocation(this.pprog, 'aP'), aC: gl.getAttribLocation(this.pprog, 'aC'), uVP: gl.getUniformLocation(this.pprog, 'uVP') };
    this.pbuf = gl.createBuffer(); this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { location.reload(); });
    this.stats = { tris: 0, calls: 0 };
  }
  program(vs, fs) {
    const gl = this.gl; const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p;
  }
  upload(mesh) {
    const gl = this.gl;
    if (!mesh.gl) mesh.gl = { p: gl.createBuffer(), n: gl.createBuffer(), c: gl.createBuffer(), m: gl.createBuffer(), i: gl.createBuffer() };
    const B = mesh.gl;
    if (mesh.idx instanceof Uint32Array && !this.uint32) throw new Error('index 32 bits non supporté');
    gl.bindBuffer(gl.ARRAY_BUFFER, B.p); gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.n); gl.bufferData(gl.ARRAY_BUFFER, mesh.nrm, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.c); gl.bufferData(gl.ARRAY_BUFFER, mesh.col, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.m); gl.bufferData(gl.ARRAY_BUFFER, mesh.mat, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    mesh.dirty = false;
  }
  resize(w, h) { this.canvas.width = w; this.canvas.height = h; }
  render(cam, light, items, alphaQuads) {
    const gl = this.gl; if (this.lost) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(light.horizon[0], light.horizon[1], light.horizon[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.useProgram(this.prog); const L = this.loc;
    gl.uniformMatrix4fv(L.uVP, false, cam.vp);
    gl.uniform3fv(L.uSunDir, light.sunDir); gl.uniform3fv(L.uSunCol, light.sunCol); gl.uniform3fv(L.uSky, light.sky); gl.uniform3fv(L.uGround, light.ground);
    gl.uniform3fv(L.uFog, light.fog); gl.uniform3fv(L.uCam, cam.eye); gl.uniform3fv(L.uZenith, light.zenith); gl.uniform3fv(L.uHorizon, light.horizon);
    gl.uniform1f(L.uFogDen, light.fogDen); gl.uniform1f(L.uStars, light.stars); gl.uniform1f(L.uTail, light.tail); gl.uniform1f(L.uHead, light.head); gl.uniform1f(L.uNight, light.night); gl.uniform1f(L.uLamp, light.lamp);
    gl.uniform3fv(L.uHLP0, light.hl0); gl.uniform3fv(L.uHLP1, light.hl1); gl.uniform3fv(L.uHLD, light.hld); gl.uniform1f(L.uHLOn, light.hlOn);
    for (const a of ['aP', 'aN', 'aC', 'aM']) gl.enableVertexAttribArray(L[a]);
    let tris = 0, calls = 0;
    for (const it of items) {
      const m = it.mesh; if (m.dirty) this.upload(m);
      if (!it.always && !cam.visible(m, it.model)) continue;
      const B = m.gl;
      gl.uniformMatrix4fv(L.uM, false, it.model || IDENT);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.p); gl.vertexAttribPointer(L.aP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.n); gl.vertexAttribPointer(L.aN, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.c); gl.vertexAttribPointer(L.aC, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.m); gl.vertexAttribPointer(L.aM, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.i);
      if (it.noDepth) gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, m.idx.length, m.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      if (it.noDepth) gl.depthMask(true);
      tris += m.idx.length / 3; calls++;
    }
    for (const a of ['aP', 'aN', 'aC', 'aM']) gl.disableVertexAttribArray(L[a]);
    // alpha pass (blob shadow, smoke) — quads built on the CPU: [x,y,z, r,g,b,a] * 6 per quad
    if (alphaQuads && alphaQuads.n) {
      gl.useProgram(this.pprog); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniformMatrix4fv(this.ploc.uVP, false, cam.vp);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf); gl.bufferData(gl.ARRAY_BUFFER, alphaQuads.data.subarray(0, alphaQuads.n * 42), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.ploc.aP); gl.enableVertexAttribArray(this.ploc.aC);
      gl.vertexAttribPointer(this.ploc.aP, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(this.ploc.aC, 4, gl.FLOAT, false, 28, 12);
      gl.drawArrays(gl.TRIANGLES, 0, alphaQuads.n * 6);
      gl.disableVertexAttribArray(this.ploc.aP); gl.disableVertexAttribArray(this.ploc.aC);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    this.stats.tris = tris; this.stats.calls = calls;
  }
}
const IDENT = M4.ident();

// ---------- camera
class Camera {
  constructor() { this.eye = [0, 2, -5]; this.target = [0, 0.8, 0]; this.fov = 60 * DEG; this.near = 0.25; this.far = 2600; this.aspect = 16 / 9; }
  update() {
    this.view = M4.lookAt(this.eye, this.target, [0, 1, 0]);
    this.proj = M4.persp(this.fov, this.aspect, this.near, this.far);
    this.vp = M4.mul(this.proj, this.view);
    const f = [this.target[0] - this.eye[0], this.target[1] - this.eye[1], this.target[2] - this.eye[2]]; const l = Math.hypot(...f); this.fwd = f.map(v => v / l);
    this.cosHalf = Math.cos(Math.atan(Math.tan(this.fov / 2) * Math.hypot(1, this.aspect)) + 0.1);
  }
  visible(mesh, model) {
    let c = mesh.center; if (model) c = M4.xform(model, c[0], c[1], c[2]);
    const dx = c[0] - this.eye[0], dy = c[1] - this.eye[1], dz = c[2] - this.eye[2]; const d = Math.hypot(dx, dy, dz);
    if (d - mesh.radius > this.far) return false;
    if (d < mesh.radius) return true;
    const cosA = (dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2]) / d; const sinR = Math.min(1, mesh.radius / d);
    return cosA > Math.cos(Math.acos(clamp(this.cosHalf, -1, 1)) + Math.asin(sinR));
  }
  project(p) { // -> [sx, sy (0..1), depth] or null
    const m = this.vp; const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.01) return null; return [(x / w + 1) / 2, (1 - y / w) / 2, w];
  }
  ray(sx, sy) { // screen (0..1) -> world ray
    const inv = M4.invert(this.vp); const nx = sx * 2 - 1, ny = 1 - sy * 2;
    const un = (z) => { const v = [inv[0] * nx + inv[4] * ny + inv[8] * z + inv[12], inv[1] * nx + inv[5] * ny + inv[9] * z + inv[13], inv[2] * nx + inv[6] * ny + inv[10] * z + inv[14], inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15]]; return [v[0] / v[3], v[1] / v[3], v[2] / v[3]]; };
    const a = un(-1), b = un(1); const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...d); return { o: a, d: d.map(v => v / l) };
  }
}
