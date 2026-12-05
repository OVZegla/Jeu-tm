// ---------- atelier (garage) UI: carrosserie editor, moteur (dyno), châssis, peinture
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

const Garage = {
  tab: 'carrosserie', view: '34', orbit: { yaw: 50 * DEG, pitch: 12 * DEG, dist: 6.4 }, drag: null, undo: [], redo: [], lights: false,
  open() {
    this.undo = []; this.redo = [];
    this.setView(this.tab === 'carrosserie' ? 'profilG' : '34', true);
    this.render();
  },
  draft() { return G.save.fender.draft; },
  views: { profilG: { yaw: 90, pitch: 4, dist: 3.9, label: 'Profil G' }, '34': { yaw: 48, pitch: 12, dist: 6.4, label: '3/4' }, face: { yaw: 0, pitch: 8, dist: 6.0, label: 'Face' }, profilD: { yaw: -90, pitch: 4, dist: 3.9, label: 'Profil D' }, arriere: { yaw: 160, pitch: 14, dist: 6.4, label: 'Arrière' } },
  setView(v, instant) {
    this.view = v; const p = this.views[v]; this.orbitTarget = { yaw: p.yaw * DEG, pitch: p.pitch * DEG, dist: p.dist };
    if (instant) Object.assign(this.orbit, this.orbitTarget);
    const zoomOnFender = this.tab === 'carrosserie' && (v === 'profilG' || v === 'profilD');
    this.focus = zoomOnFender ? [0, 0.42, 1.15] : [0, 0.55, 0.1];
    $('views').innerHTML = Object.entries(this.views).map(([k, o]) => `<button class="btn small${k === v ? ' primary' : ''}" data-view="${k}" type="button">${o.label}</button>`).join('');
  },
  camera(cam, dt) {
    const o = this.orbit, t = this.orbitTarget || o; const k = Math.min(1, dt * 6);
    if (!this.dragOrbit) { o.yaw += wrapAngle(t.yaw - o.yaw) * k; o.pitch += (t.pitch - o.pitch) * k; o.dist += (t.dist - o.dist) * k; }
    const f = this.focus || [0, 0.55, 0];
    cam.target = f.slice(); cam.eye = [f[0] + Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist, f[1] + Math.sin(o.pitch) * o.dist, f[2] + Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist];
    cam.fov = 42 * DEG; const panel = $('gpanel').getBoundingClientRect(); cam.shiftX = clamp(panel.width / window.innerWidth, 0, 0.5) * 0.9;
  },
  // ----- panels
  render() {
    for (const b of document.querySelectorAll('#gtabs .tab')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const f = { carrosserie: this.pCarrosserie, moteur: this.pMoteur, chassis: this.pChassis, peinture: this.pPeinture }[this.tab];
    f.call(this); this.updateHandles(true);
  },
  pCarrosserie() {
    const d = this.draft(); const v = G.fenderCheck; const mounted = !!G.save.fender.mounted;
    $('gtitle').innerHTML = `<svg width="34" height="22" viewBox="0 0 34 22" fill="none" stroke="#f5c400" stroke-width="3" stroke-linecap="round"><path d="M3 20C5 8 12 3 20 3c7 0 10 5 11 9"/></svg>Aile avant`;
    $('gsub').textContent = 'Fabrication · fais glisser les points jaunes sur la voiture (vue Profil), règle la forme, puis monte la pièce.';
    const pct = x => fmt(x, 2);
    $('gbody').innerHTML = `
      <div class="row"><label for="f-w">Largeur</label><output>+${fmt(d.width * 1000)} mm</output><input id="f-w" type="range" min="0" max="0.09" step="0.001" value="${d.width}"></div>
      <div class="row"><label for="f-b">Galbe</label><output>${pct(d.bulge)}</output><input id="f-b" type="range" min="0" max="1" step="0.01" value="${d.bulge}"></div>
      <div class="row"><label for="f-h">Hauteur du passage</label><output>${d.height >= 0 ? '+' : ''}${fmt(d.height * 1000)} mm</output><input id="f-h" type="range" min="-0.04" max="0.04" step="0.001" value="${d.height}"></div>
      <div class="row"><label for="f-l">Lèvre</label><output>${fmt(d.lip * 1000)} mm</output><input id="f-l" type="range" min="0" max="0.03" step="0.001" value="${d.lip}"></div>
      <div class="row"><label>Miroir gauche / droite</label><button class="tog${d.mirror ? ' on' : ''}" id="f-m" type="button" aria-pressed="${d.mirror}" aria-label="Miroir"></button></div>
      <div class="status ${v.ok ? (v.summary.length ? '' : 'ok') : 'bad'}">${v.ok ? (v.summary.length ? 'Pièce montable, à surveiller :' : 'Pièce valide : aucun contact pneu au braquage ni au débattement.') : 'Montage bloqué :'}
        ${v.summary.length ? '<ul>' + v.summary.map(s => `<li>${esc(s)}</li>`).join('') + '</ul>' : ''}</div>
      <div class="acts">
        <button class="btn small" id="f-undo" type="button" ${this.undo.length ? '' : 'disabled'}>Annuler</button>
        <button class="btn small" id="f-redo" type="button" ${this.redo.length ? '' : 'disabled'}>Rétablir</button>
        <button class="btn small" id="f-reset" type="button">Forme d’origine</button>
      </div>
      <div class="acts">
        <button class="btn small" id="f-save" type="button">Enregistrer le brouillon</button>
        ${mounted ? '<button class="btn small" id="f-unmount" type="button">Démonter</button>' : ''}
        <button class="btn primary" id="f-mount" type="button" ${v.ok ? '' : 'disabled'}>${mounted ? 'Remonter' : 'Monter'} ›</button>
      </div>
      <p class="note">État : ${mounted ? 'une aile fabriquée est montée' : 'ailes d’origine montées'} · format v${FENDER_FORMAT} · le brouillon se reconstruit à la réouverture.</p>`;
    const bindR = (id, key) => { const el = $(id); el.addEventListener('pointerdown', () => this.pushUndo()); el.addEventListener('keydown', () => this.pushUndo()); el.addEventListener('input', () => { d[key] = +el.value; this.changed(false); el.previousElementSibling.textContent = key === 'width' ? `+${fmt(d.width * 1000)} mm` : key === 'height' ? `${d.height >= 0 ? '+' : ''}${fmt(d.height * 1000)} mm` : key === 'lip' ? `${fmt(d.lip * 1000)} mm` : pct(d.bulge); }); el.addEventListener('change', () => this.changed(true)); };
    bindR('f-w', 'width'); bindR('f-b', 'bulge'); bindR('f-h', 'height'); bindR('f-l', 'lip');
    $('f-m').onclick = () => { this.pushUndo(); d.mirror = !d.mirror; if (d.mirror) d.pointsR = d.pointsL.map(p => p.slice()); this.changed(true); };
    $('f-undo').onclick = () => { if (!this.undo.length) return; this.redo.push(cloneFender(d)); G.save.fender.draft = this.undo.pop(); this.changed(true); };
    $('f-redo').onclick = () => { if (!this.redo.length) return; this.undo.push(cloneFender(d)); G.save.fender.draft = this.redo.pop(); this.changed(true); };
    $('f-reset').onclick = () => { this.pushUndo(); const n = defaultFender(); n.width = d.width; n.bulge = d.bulge; n.lip = d.lip; G.save.fender.draft = n; this.changed(true); };
    $('f-save').onclick = () => { G.persist(); toast(G.storageOK ? 'Brouillon enregistré sur l’appareil' : 'Brouillon gardé pour cette session (stockage indisponible)'); };
    $('f-mount').onclick = () => { if (!G.fenderCheck.ok) return; G.save.fender.mounted = cloneFender(d); G.persist(); G.rebuildFenders(); toast('Aile montée : elle roulera avec toi'); this.render(); };
    const um = $('f-unmount'); if (um) um.onclick = () => { G.save.fender.mounted = null; G.persist(); G.rebuildFenders(); toast('Ailes d’origine remontées'); this.render(); };
  },
  pushUndo() { this.undo.push(cloneFender(this.draft())); if (this.undo.length > 60) this.undo.shift(); this.redo = []; },
  changed(rerender) { G.rebuildFenders(); if (rerender) { G.persist(true); this.render(); } else this.refreshStatus(); },
  refreshStatus() {
    const v = G.fenderCheck; const el = document.querySelector('#gbody .status'); if (!el) return;
    el.className = 'status ' + (v.ok ? (v.summary.length ? '' : 'ok') : 'bad');
    el.innerHTML = (v.ok ? (v.summary.length ? 'Pièce montable, à surveiller :' : 'Pièce valide : aucun contact pneu au braquage ni au débattement.') : 'Montage bloqué :') + (v.summary.length ? '<ul>' + v.summary.map(s => `<li>${esc(s)}</li>`).join('') + '</ul>' : '');
    const mb = $('f-mount'); if (mb) mb.disabled = !v.ok;
  },
  pMoteur() {
    const s = G.save.setup; const cfg = G.cfg; const base = computeConfig({});
    $('gtitle').innerHTML = `<svg width="24" height="22" viewBox="0 0 24 22" fill="#f5c400"><rect x="2" y="12" width="4" height="8"/><rect x="9" y="7" width="4" height="13"/><rect x="16" y="2" width="4" height="18"/></svg>Banc moteur`;
    $('gsub').textContent = 'V6 C30A 3,0 L · chaque pièce recalcule la courbe depuis la base d’origine.';
    const pk = c => { const d = dynoCurve(c, true); let bp = d[0], bt = d[0]; for (const p of d) { if (p.ps > bp.ps) bp = p; if (p.tq > bt.tq) bt = p; } return { bp, bt }; };
    const a = pk(base), b = pk(cfg);
    const partRow = id => { const p = PARTS[id]; const on = s.parts.includes(id); const pb = on ? [] : partProblems(id, s.parts); return `<div class="part"><b>${esc(p.name)}</b><button class="btn small${on ? '' : ' primary'}" data-part="${id}" type="button" ${pb.length && !on ? 'disabled' : ''}>${on ? 'Retirer' : 'Monter'}</button><small>${esc(p.desc)} · ${esc(p.est)} (estimé)</small>${pb.map(m => `<em>${esc(m)}</em>`).join('')}</div>`; };
    const tests = G.tests || [];
    $('gbody').innerHTML = `
      <div class="legend"><span><i style="background:#f5c400"></i>Prépa</span><span><i style="background:#3d86ff"></i>Origine</span><span>trait plein : ch · pointillé : N·m</span></div>
      <canvas id="dyno"></canvas>
      <div class="kv"><span class="h"></span><span class="h">Origine</span><span class="h">Prépa</span>
        <span>Puissance max</span><span>${fmt(a.bp.ps)} ch</span><span>${fmt(b.bp.ps)} ch</span>
        <span>à</span><span>${fmt(a.bp.rpm)} tr/min</span><span>${fmt(b.bp.rpm)} tr/min</span>
        <span>Couple max</span><span>${fmt(a.bt.tq)} N·m</span><span>${fmt(b.bt.tq)} N·m</span>
        <span>Rupteur</span><span>${fmt(base.redline)}</span><span>${fmt(cfg.redline)}</span></div>
      ${['admission', 'echappement', 'ecu', 'turbo'].map(partRow).join('')}
      <p class="note">Origine : 280 ch à 7 300 tr/min et 294 N·m à 5 400 tr/min (fiche Honda 1990). Le reste de la courbe et les gains des pièces sont des valeurs de jeu estimées. Puissance = couple × vitesse angulaire.</p>
      ${tests.length ? `<div class="kv"><span class="h">Derniers essais</span><span class="h">0-100</span><span class="h">Tour</span>${tests.slice(-4).reverse().map(t => `<span>${esc(t.label)}</span><span>${t.t100 ? fmt(t.t100, 2) + ' s' : '—'}</span><span>${t.lap ? fmt(t.lap, 1) + ' s' : '—'}</span>`).join('')}</div>` : '<p class="note">Fais un 0-100 km/h ou un tour complet : les temps s’affichent ici pour comparer les réglages.</p>'}`;
    for (const btn of document.querySelectorAll('[data-part]')) btn.onclick = () => {
      const id = btn.dataset.part; const i = s.parts.indexOf(id);
      if (i >= 0) { s.parts.splice(i, 1); for (const o of [...s.parts]) if (partProblems(o, s.parts.filter(x => x !== o)).length) s.parts.splice(s.parts.indexOf(o), 1); }
      else if (!partProblems(id, s.parts).length) s.parts.push(id);
      G.applySetup(); this.render();
    };
    requestAnimationFrame(() => this.drawDyno(base, cfg));
  },
  drawDyno(base, cfg) {
    const cv = $('dyno'); if (!cv) return; const dpr = Math.min(2, window.devicePixelRatio || 1); const W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    const x = cv.getContext('2d'); x.scale(dpr, dpr); x.clearRect(0, 0, W, H);
    const A = dynoCurve(base, false), B = dynoCurve(cfg, true); const maxP = Math.max(...B.map(p => p.ps), ...A.map(p => p.ps), 320); const maxT = Math.max(...B.map(p => p.tq), 320);
    const L = 34, R = 34, T = 8, Bm = 22; const X = r => L + (r - 1500) / (8500 - 1500) * (W - L - R), Y = v => T + (1 - v / maxP) * (H - T - Bm), YT = v => T + (1 - v / (maxT * 1.15)) * (H - T - Bm);
    x.strokeStyle = 'rgba(255,255,255,.1)'; x.fillStyle = '#9fb0c8'; x.font = '11px -apple-system,sans-serif'; x.lineWidth = 1;
    for (let r = 2000; r <= 8000; r += 2000) { x.beginPath(); x.moveTo(X(r), T); x.lineTo(X(r), H - Bm); x.stroke(); x.fillText(fmt(r), X(r) - 14, H - 6); }
    for (let p = 0; p <= maxP; p += 100) { x.beginPath(); x.moveTo(L, Y(p)); x.lineTo(W - R, Y(p)); x.stroke(); x.fillText(p, 4, Y(p) + 4); }
    x.fillText('ch', 6, T + 8); x.fillText('tr/min', W - R - 10, H - 6 - 12);
    const line = (d, f, col, dash) => { x.setLineDash(dash || []); x.strokeStyle = col; x.lineWidth = 2.5; x.beginPath(); d.forEach((p, i) => i ? x.lineTo(X(p.rpm), f(p)) : x.moveTo(X(p.rpm), f(p))); x.stroke(); x.setLineDash([]); };
    line(A, p => YT(p.tq), 'rgba(61,134,255,.7)', [4, 4]); line(B, p => YT(p.tq), 'rgba(245,196,0,.7)', [4, 4]);
    line(A, p => Y(p.ps), '#3d86ff'); line(B, p => Y(p.ps), '#f5c400');
  },
  pChassis() {
    const s = G.save.setup; const cfg = G.cfg;
    $('gtitle').innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f5c400" stroke-width="2.4" stroke-linecap="round"><path d="M5 20 19 6M8 13l3 3M10 11l3 3M12 9l3 3"/></svg>Châssis`;
    $('gsub').textContent = 'Pneus, pont et autobloquant : à essayer sur le même virage pour sentir la différence.';
    const vmax = rpm => rpm * TAU / 60 / (cfg.gears[4] * cfg.final) * cfg.rR * 3.6;
    const v1 = rpm => rpm * TAU / 60 / (cfg.gears[0] * cfg.final) * cfg.rR * 3.6;
    $('gbody').innerHTML = `
      <div class="row"><label>Pneus</label><span></span></div>
      <div class="seg" id="c-ty">${Object.entries(TYRES).map(([k, t]) => `<button type="button" data-ty="${k}" class="${cfg.tyres === k ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>
      <p class="note">${esc(TYRES[cfg.tyres].desc)} · adhérence av ${fmt(cfg.muF, 2)} / ar ${fmt(cfg.muR, 2)} (valeurs de jeu)</p>
      <div class="row"><label for="c-fd">Rapport de pont</label><output>${fmt(cfg.final, 3)}</output><input id="c-fd" type="range" min="3.6" max="4.6" step="0.01" value="${cfg.final}"></div>
      <p class="note">1re jusqu’à ${fmt(v1(cfg.redline))} km/h · 5e à ${fmt(cfg.redline)} tr/min : ${fmt(vmax(cfg.redline))} km/h (origine 4,062)</p>
      <div class="row"><label for="c-lsd">Blocage LSD</label><output>${fmt(cfg.lsdLock * 100)} %</output><input id="c-lsd" type="range" min="0" max="1" step="0.05" value="${cfg.lsdLock}"></div>
      <p class="note">0 % = différentiel ouvert (la roue intérieure patine) · 100 % = pont soudé (la dérive se tient, la voiture sous-vire à l’entrée).</p>
      <div class="row"><label>ABS (aide)</label><button class="tog${cfg.abs ? ' on' : ''}" id="c-abs" type="button" aria-pressed="${cfg.abs}" aria-label="ABS"></button></div>
      <div class="row"><label>Antipatinage (aide)</label><button class="tog${cfg.tcs ? ' on' : ''}" id="c-tcs" type="button" aria-pressed="${cfg.tcs}" aria-label="Antipatinage"></button></div>
      <p class="note">Coupe une partie des gaz quand l’arrière patine fort. Désactive-le pour tenir une dérive au gaz.</p>
      <div class="row"><label>Direction progressive (aide)</label><button class="tog${cfg.steerAid ? ' on' : ''}" id="c-sa" type="button" aria-pressed="${cfg.steerAid}" aria-label="Direction progressive"></button></div>
      <p class="note">Aides affichées et désactivables (voyant TCS sur le compteur). Aucune correction de lacet cachée : la glisse vient des forces des pneus. La direction progressive réduit l’angle de braquage avec la vitesse, sauf en contre-braquage.</p>`;
    for (const b of document.querySelectorAll('[data-ty]')) b.onclick = () => { s.tyres = b.dataset.ty; G.applySetup(); this.render(); };
    const fd = $('c-fd'); fd.oninput = () => { s.final = +fd.value; fd.previousElementSibling.textContent = fmt(+fd.value, 3); }; fd.onchange = () => { G.applySetup(); this.render(); };
    const ls = $('c-lsd'); ls.oninput = () => { s.lsd = +ls.value; ls.previousElementSibling.textContent = fmt(+ls.value * 100) + ' %'; }; ls.onchange = () => { G.applySetup(); this.render(); };
    $('c-abs').onclick = () => { s.abs = !cfg.abs; G.applySetup(); this.render(); };
    $('c-sa').onclick = () => { s.steerAid = !cfg.steerAid; G.applySetup(); this.render(); };
    $('c-tcs').onclick = () => { s.tcs = !cfg.tcs; G.applySetup(); this.render(); };
  },
  pPeinture() {
    $('gtitle').innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f5c400" stroke-width="2.4" stroke-linejoin="round"><path d="M14 3l7 7-4 4-7-7zM10 7l-4 4 3 3M9 14l-5 7"/></svg>Peinture`;
    $('gsub').textContent = 'Teinte de caisse (pavillon noir conservé). Calques de livrée : version suivante.';
    const hex = c => '#' + c.map(v => Math.round(clamp(v * 1.25, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
    $('gbody').innerHTML = `<div class="sw">${PAINTS.map(p => `<button type="button" data-paint="${p.id}" class="${G.save.paint === p.id ? 'on' : ''}" style="background:${hex(p.c)}">${esc(p.name)}</button>`).join('')}</div>
      <p class="note">L’aile fabriquée prend la teinte de la caisse.</p>`;
    for (const b of document.querySelectorAll('[data-paint]')) b.onclick = () => { G.save.paint = b.dataset.paint; G.applyPaint(); G.persist(); this.render(); };
  },
  // ----- 3D handles on the fender
  updateHandles(force) {
    const layer = $('handles'); const show = this.tab === 'carrosserie';
    if (!show) { if (layer.childElementCount) layer.innerHTML = ''; return; }
    const d = this.draft(); const cam = G.cam; if (!cam.vp) return;
    const sides = this.view === 'profilD' ? [-1] : this.view === 'profilG' ? [1] : d.mirror ? [1] : [1, -1];
    const want = sides.length * d.pointsL.length;
    if (force || layer.childElementCount !== want) {
      layer.innerHTML = ''; for (const sd of sides) d.pointsL.forEach((_, i) => { const h = document.createElement('div'); h.className = 'hd'; h.dataset.i = i; h.dataset.side = sd; h.setAttribute('role', 'slider'); h.setAttribute('aria-label', `Point ${i + 1} ${sd > 0 ? 'gauche' : 'droite'}`); layer.appendChild(h); });
    }
    const W = window.innerWidth, H = window.innerHeight; const bad = G.fenderCheck.bad;
    for (const h of layer.children) {
      const sd = +h.dataset.side, i = +h.dataset.i; const p = fenderHandles(d, sd)[i]; const pr = cam.project(p);
      // hide handles on the far side of the car
      const toCam = (cam.eye[0] - p[0]) * sd; const vis = pr && toCam > 0.2;
      h.style.display = vis ? '' : 'none'; if (!vis) continue;
      h.style.left = (pr[0] * W) + 'px'; h.style.top = (pr[1] * H) + 'px';
      h.classList.toggle('bad', bad.has((sd > 0 ? 'L' : 'R') + i));
    }
  },
  handleDown(e, h) {
    e.preventDefault(); e.stopPropagation(); this.pushUndo();
    this.drag = { id: e.pointerId, i: +h.dataset.i, side: +h.dataset.side, el: h }; h.classList.add('act');
    try { h.setPointerCapture(e.pointerId); } catch (_) { }
  },
  handleMove(e) {
    const dg = this.drag; if (!dg || e.pointerId !== dg.id) return; e.preventDefault();
    const d = this.draft(); const cam = G.cam; const ray = cam.ray(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
    const zc = CAR.geo.zf, yc = CAR.geo.rf; const cur = (dg.side > 0 ? d.pointsL : d.pointsR)[dg.i];
    const planeX = dg.side * (bodyHalfWidth(zc + cur[0]) + d.width * 0.85 + 0.01);
    if (Math.abs(ray.d[0]) < 0.12) { if (!this.warnedPlane) { toast('Passe en vue Profil pour déplacer les points'); this.warnedPlane = true; } return; }
    const t = (planeX - ray.o[0]) / ray.d[0]; if (t <= 0) return;
    let dz = ray.o[2] + ray.d[2] * t - zc, dy = ray.o[1] + ray.d[1] * t - yc - d.height;
    const r = Math.hypot(dz, dy); const rMax = CAR.geo.rf + 0.34; if (r > rMax) { dz *= rMax / r; dy *= rMax / r; } dy = Math.max(dy, -0.12);
    const np = [+dz.toFixed(4), +dy.toFixed(4)];
    if (dg.side > 0 || d.mirror) d.pointsL[dg.i] = np; if (dg.side < 0 || d.mirror) d.pointsR[dg.i] = np.slice();
    G.rebuildFenders(); this.refreshStatus();
  },
  handleUp(e) { const dg = this.drag; if (!dg || e.pointerId !== dg.id) return; dg.el.classList.remove('act'); this.drag = null; G.persist(true); this.render(); },
};

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400); }

function tornPath(seed, jag) { // irregular bottom/right edge, "papier déchiré"
  const R = rng(seed); const pts = ['0% 0%', '100% 0%']; let y = 100 - jag;
  for (let k = 0; k <= 14; k++) { const yy = 100 - R() * jag; pts.push(`${100 - k * (100 / 14)}% ${yy.toFixed(1)}%`); }
  return `polygon(${pts.join(',')})`;
}
