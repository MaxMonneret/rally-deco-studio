/* ===== view3d.js : aperçu 3D (three.js) ===== */
'use strict';
const T3 = { opts: { wheel: 'alu', lamps: false, wing: false }, ready: false, dirty: true, tex: {}, cvs: {}, group: null, timer: 0 };

function init3D() {
  if (T3.ready) return; T3.ready = true;
  const el = $('#c3d');
  const r = T3.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, preserveDrawingBuffer: true });
  r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const sc = T3.scene = new THREE.Scene(); sc.background = new THREE.Color(0x1b1f26);
  sc.fog = new THREE.Fog(0x1b1f26, 14000, 40000);
  const cam = T3.camera = new THREE.PerspectiveCamera(32, 1, 200, 200000);
  const oc = T3.controls = new THREE.OrbitControls(cam, el); oc.enableDamping = true; oc.dampingFactor = 0.08; oc.maxPolarAngle = Math.PI * 0.495; oc.minDistance = 1200; oc.maxDistance = 90000;
  // éclairage
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8d929b, 0.86));
  const sun = T3.sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(-5000, 9000, 6000); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sh = sun.shadow.camera; sh.left = -7000; sh.right = 7000; sh.top = 7000; sh.bottom = -7000; sh.near = 100; sh.far = 30000; sun.shadow.bias = -0.0004;
  sc.add(sun);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.2); fill.position.set(6000, 3000, -5000); sc.add(fill);
  // environnement (reflets studio)
  try {
    const es = new THREE.Scene(); const g = new THREE.SphereGeometry(50, 32, 16); const col = []; const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50; const t = (y + 1) / 2; const c = new THREE.Color().lerpColors(new THREE.Color(0x0c0d10), new THREE.Color(0x3c444f), Math.pow(t, 1.4)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = (x, y, z, w, h, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    lamp(-30, 30, 20, 30, 10, 4); lamp(30, 25, -20, 20, 8, 3); lamp(0, 45, 0, 25, 25, 1.4);
    const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(es, 0.02).texture;
  } catch (e) { console.warn('env', e); }
  // décor : fond de studio dégradé, sol sans quadrillage, ombre de contact
  const bg = document.createElement('canvas'); bg.width = 4; bg.height = 512; const bx = bg.getContext('2d'), bd = bx.createLinearGradient(0, 0, 0, 512); [[0, '#3a414b'], [.45, '#6d7682'], [.62, '#8b949f'], [1, '#737c87']].forEach(q => bd.addColorStop(q[0], q[1])); bx.fillStyle = bd; bx.fillRect(0, 0, 4, 512);
  sc.background = new THREE.CanvasTexture(bg); sc.background.encoding = THREE.sRGBEncoding; sc.fog = null;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.ShadowMaterial({ opacity: 0.26 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground);
  const cs = document.createElement('canvas'); cs.width = 256; cs.height = 128; const cx = cs.getContext('2d'); cx.filter = 'blur(11px)'; cx.fillStyle = 'rgba(8,10,13,.95)'; cx.fillRect(34, 26, 188, 76);
  T3.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cs), transparent: true, depthWrite: false })); T3.contact.rotation.x = -Math.PI / 2; T3.contact.position.y = 2; sc.add(T3.contact);
  new ResizeObserver(() => resize3D()).observe(el.parentElement);
  resize3D(); loop3D();
  build3D(); camPreset('34av');
}
function resize3D() {
  if (!T3.renderer) return; const el = $('#c3d'), p = el.parentElement; const w = p.clientWidth, h = p.clientHeight; if (!w || !h) return;
  T3.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); T3.renderer.setSize(w, h, false); T3.camera.aspect = w / h; T3.camera.updateProjectionMatrix();
}
function loop3D() {
  requestAnimationFrame(loop3D);
  if (S.mode === '2d' || !T3.ready) return;
  if (T3.dirty) { updateTextures(); T3.dirty = false; }
  T3.controls.update(); fogFit(); T3.renderer.render(T3.scene, T3.camera);
}
/** le brouillard du décor reste toujours derrière le véhicule, quelle que soit la distance */
function fogFit() { if (!T3.scene.fog) return; const d = T3.camera.position.distanceTo(T3.controls.target) + V().L; T3.scene.fog.near = d * 1.3; T3.scene.fog.far = d * 4; }
function schedule3D(fast) {
  T3.dirty = false; clearTimeout(T3.timer);
  T3.timer = setTimeout(() => { T3.dirty = true; }, fast ? 90 : 30);
  if (S.mode === '2d') T3.pending = true;
}

/* ----- textures : une par vue 2D, projetées sur le volume ----- */
const MSKU = { left: 'mL', right: 'mR', top: 'mT', front: 'mF', rear: 'mB' };
/** masque de brillance d'une vue : rouge = vitre, vert = optique */
function glossMask(vk) {
  const v = V(), r = REG()[vk], g = viewGeom(v, vk), k = Math.min(.4, 1800 / Math.max(r.w, r.h)), c = document.createElement('canvas'); c.width = Math.round(r.w * k); c.height = Math.round(r.h * k);
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, 0, 0);
  for (const d of g.det || []) if (['#dfe3e6', '#f3f6f8', '#8f1319', '#ef8a26', '#8d979f'].includes(d.c)) { fillRings(x, d.r); x.fillStyle = '#0f0'; x.fill('nonzero'); }
  fillRings(x, g.glass); x.fillStyle = '#f00'; x.fill('nonzero'); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const TEXU = { left: 'tL', right: 'tR', top: 'tT', front: 'tF', rear: 'tB' };
/** dessine le plan dans la vue, rogné à la carrosserie puis étalé au-delà du bord (évite les liserés blancs) */
function bleedView(ctx, vk, c, k) {
  const r = REG()[vk], g = viewGeom(V(), vk), mk = (w, h) => { const a = document.createElement('canvas'); a.width = Math.max(1, w); a.height = Math.max(1, h); return a; };
  const a = mk(c.width, c.height), x = a.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0);
  fillRings(x, G.offset(G.union(g.body), -14)); x.fill('nonzero'); x.globalCompositeOperation = 'source-in';
  const pic = mk(c.width, c.height), y = pic.getContext('2d'); y.setTransform(k, 0, 0, k, -r.x * k, -r.y * k); for (const b of S.bgs) if (b.vis && b.img && b.img.complete) y.drawImage(b.img, b.x, b.y, b.w, b.h);
  x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(pic, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); let lv = [a], q = a; while (Math.min(q.width, q.height) > 6) { const n = mk(q.width >> 1, q.height >> 1); n.getContext('2d').drawImage(q, 0, 0, n.width, n.height); lv.push(n); q = n; }
  for (const n of lv.reverse()) for (let i = 0; i < (n === a ? 1 : 4); i++) ctx.drawImage(n, 0, 0, c.width, c.height);
  ctx.restore();
}
function updateTextures() {
  if (T3.paintMat) T3.paintMat.color.set(S.paint).convertSRGBToLinear().multiplyScalar(.72);
  if (!T3.ready || !T3.bodyMat) return; const v = V(), R = REG();
  const hasBg = S.showBg && S.bgs.some(b => b.vis && b.img && b.img.complete);
  for (const vk of VIEWS) {
    const r = R[vk], k = Math.min(0.8, 3600 / Math.max(r.w, r.h)), W = Math.round(r.w * k), Hh = Math.round(r.h * k);
    let c = T3.cvs[vk], t = T3.tex[vk];
    if (!c || c.width !== W || c.height !== Hh) {
      if (t) t.dispose(); c = T3.cvs[vk] = document.createElement('canvas'); c.width = W; c.height = Hh;
      t = T3.tex[vk] = new THREE.CanvasTexture(c); t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter;
    }
    const ctx = c.getContext('2d'); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.fillStyle = S.paint; ctx.fillRect(0, 0, r.w, r.h);
    if (hasBg) { bleedView(ctx, vk, c, k); tintPlan(ctx, r.w, r.h); fillRings(ctx, viewGeom(v, vk).glass); ctx.fillStyle = 'rgba(24,31,39,.86)'; ctx.fill('nonzero'); } // le plan 2D habille la 3D
    else drawOver(ctx, vk, 1, true);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, r.w, r.h); ctx.clip(); ctx.translate(-r.x, -r.y); drawObjs(ctx); ctx.restore();
    if (!T3.msk[vk]) T3.bodyMat.userData.U[MSKU[vk]].value = T3.msk[vk] = glossMask(vk);
    t.needsUpdate = true; T3.bodyMat.userData.U[TEXU[vk]].value = t;
  }
}

/* ----- voiture ----- */
function surfX(v, y, z, front) { const F = hullField(v); for (let d = 0; d < v.L / 2; d += 4) { const x = front ? d : v.L - d; if (F.f(x, y, z) < 0) return x; } return front ? 0 : v.L; }
function surfY(v, x, z) { const F = hullField(v); for (let y = v.H + 20; y > 0; y -= 4) if (F.f(x, y, z) < 0) return y; return 0; }
function surfZ(v, x, y) { const F = hullField(v); for (let z = v.W / 2 + 20; z > 0; z -= 4) if (F.body(x, y, z) < 0) return z; return v.W / 2; }
function wheelGroup(r, w) {
  const col = V().rim && T3.opts.wheel === 'alu' ? V().rim : T3.opts.wheel;
  const g = new THREE.Group(), std = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide, envMapIntensity: 1.1 });
  const rim = std({ alu: 0x4a4e54, gold: 0x7a4f06, black: 0x07080a, white: 0x85878a }[col] || 0x4a4e54, 0.35, col === 'white' ? 0 : 0.35), dk = std(0x060607, 0.8, 0.1);
  const lathe = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 56), mat); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m); return m; };
  const kit = (V().spokes || 5) > 8, R = r * (kit ? .74 : .68), h = w / 2, b = Math.min(28, w * 0.16);
  lathe([[R, -h], [r - b, -h], [r - b * .3, -h + b * .3], [r, -h + b], [r, h - b], [r - b * .3, h - b * .3], [r - b, h], [R + 6, h + 3], [R, h - 4]], new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.05 })); // pneu
  lathe([[R + 4, h + 1], [R - 12, h + 1], [R - 18, h - 16], [R - 24, -h * .3], [R * .2, -h * .3]], rim); // jante creuse
  lathe([[R * .62, -h * .28 + 4], [0, -h * .28 + 4]], dk);
  lathe([[R * .7, -h * .28 + 10], [R * .7, -h * .28 + 22], [R * .3, -h * .28 + 22]], std(0x26282b, .4, .5)); // disque de frein
  const n = V().spokes || 5, q = kit ? .55 * 11 / n : 1, sp = new THREE.Shape(); sp.moveTo(r * .1, -r * .085 * q); sp.lineTo(R - 12, -r * .058 * q); sp.lineTo(R - 12, r * .058 * q); sp.lineTo(r * .1, r * .085 * q); sp.closePath();
  const sg = new THREE.ExtrudeGeometry(sp, { depth: 18, bevelEnabled: true, bevelSize: 4, bevelThickness: 4, bevelSegments: 2 });
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(sg, rim); m.rotation.z = i / n * Math.PI * 2 + Math.PI / 2; m.position.z = h - 34; g.add(m); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * .16, r * .19, 26, 28), rim); hub.rotation.x = Math.PI / 2; hub.position.z = h - 20; g.add(hub);
  return g;
}
function build3D() {
  if (!T3.ready) return;
  const v = V(), { L, W, H } = v, X3 = x => L / 2 - x;
  if (T3.group) { T3.scene.remove(T3.group); T3.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  for (const k in T3.tex) T3.tex[k].dispose(); T3.tex = {}; T3.cvs = {}; for (const k in T3.msk || {}) T3.msk[k].dispose(); T3.msk = {};
  const g = T3.group = new THREE.Group(); T3.scene.add(g); T3.contact.scale.set(L * 1.32, W * 1.55, 1); T3.bodyMat = projectedMaterial(v);
  T3.dirty = true; T3.fitDist = Math.max(L, H * 1.7) * 1.12;
  if (MODEL.tris && addModelMeshes(g, v)) return;
  const h = hullMesh(v), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(h.pos.slice(), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(h.nor, 3)); geo.setAttribute('aDark', new THREE.BufferAttribute(h.dark, 1)); geo.setAttribute('aSm', new THREE.BufferAttribute(h.sm, 3)); const ed = new Float32Array(h.dark.length); for (let i = 0; i < ed.length; i++) ed[i] = h.pos[i * 3 + 1] - topY(v, Math.max(0, Math.min(v.L, v.L / 2 - h.pos[i * 3]))) + 70; geo.setAttribute('aEdge', new THREE.BufferAttribute(ed, 1)); geo.setIndex(h.idx);
  const body = new THREE.Mesh(geo, T3.bodyMat); body.castShadow = true; body.receiveShadow = true; g.add(body);
  const tw = v.id === 'truck' ? 280 : Math.min(290, W * 0.118) + (v.flare || 0) * .5;
  for (const w of v.wheels) for (const sd of [-1, 1]) {
    const wg = wheelGroup(w.r, tw), z = surfZ(v, w.x, w.r * 2.3) - tw / 2 - 14; if (sd < 0) wg.rotation.y = Math.PI; wg.position.set(X3(w.x), w.r, sd * z); g.add(wg);
  }
  const black = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.6, envMapIntensity: 0.3 });
  T3.paintMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(S.paint).convertSRGBToLinear(), roughness: 0.4, envMapIntensity: 0.15, side: THREE.DoubleSide });
  if (v.id !== 'truck') { // rétroviseurs
    const mx = v.mirror ? v.mirror[0] : v.ws[0] + (v.ws[1] - v.ws[0]) * 0.55, my = v.mirror ? v.mirror[1] : v.belt + 75, mz = surfZ(v, mx, my), r = W * 0.055;
    for (const sd of [-1, 1]) {
      const sg = new THREE.SphereGeometry(1, 36, 26), q = sg.attributes.position, sq = (t, e) => Math.sign(t) * Math.pow(Math.abs(t), e);
      for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = sq(q.getY(i), .62), z = sq(q.getZ(i), .62); q.setXYZ(i, x < 0 ? x * .25 : x, y * (1 - .16 * (z * sd + 1) / 2), z); } sg.computeVertexNormals();
      const own = v.sil && v.sil.own, hx = r * .85, hy = r * .68, hz = r * 1.12, z = sd * (mz + hz + 26), m = new THREE.Mesh(sg, own ? T3.paintMat : black); m.scale.set(hx, hy, hz); m.position.set(X3(mx), my + 14, z); m.rotation.y = sd * .12; m.castShadow = true;
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(hz * 1.55, hy * 1.4), new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: .08, metalness: .6 })); gl.rotation.y = -Math.PI / 2; gl.position.set(X3(mx) - hx * .27, my + 12, z);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(70, 34, 90), black); arm.position.set(X3(mx) + 6, my - hy * .5, sd * (mz + 8)); g.add(m, gl, arm);
    }
  }
  if (v.spec) { // essuie-glaces, antenne, sortie d'échappement
    const tube = (pts, rr) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, rr, 6), black); m.castShadow = true; g.add(m); };
    const wp = (x, z) => new THREE.Vector3(X3(x), surfY(v, x, z) + 9, z), x0 = v.ws[0], D = v.ws[1] - x0;
    for (const z0 of [-.30, .06]) tube([0, .25, .5, .75, 1].map(t => wp(x0 + D * (.05 + .13 * t), W * (z0 + .33 * t))), 6);
    const ax = v.ws[1] + 90, ay = surfY(v, ax, 0); tube([new THREE.Vector3(X3(ax), ay - 5, 0), new THREE.Vector3(X3(ax + 130), ay + 130, 0), new THREE.Vector3(X3(ax + 270), ay + 270, 0)], 4);
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 150, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x8d9197, roughness: .3, metalness: .5, side: THREE.DoubleSide })); ex.rotation.z = Math.PI / 2; ex.position.set(X3(v.L - 60), Math.max(150, v.rearBot - 62), -W * .24); g.add(ex);
  }
  if (T3.opts.lamps) { // rampe de 4 phares
    const lens = new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff2c0, emissiveIntensity: 0.55, roughness: 0.15 }), r = Math.min(92, W * 0.055), y = (v.lampY || v.hood) + r * 0.35;
    for (let i = 0; i < 4; i++) { const z = (i - 1.5) * r * 2.35, x = surfX(v, y - r, z, true), a = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .6, 95, 32), black), b = new THREE.Mesh(new THREE.SphereGeometry(r * .9, 28, 12, 0, 6.2832, 0, 1.1), lens);
      a.rotation.z = -Math.PI / 2; a.position.set(X3(x) + 30, y, z); b.rotation.z = -Math.PI / 2; b.scale.y = .35; b.position.set(X3(x) + 62, y, z); a.castShadow = true; g.add(a, b); }
  }
  if ((T3.opts.wing || v.wing || v.lip) && v.id !== 'truck') { // becquet de toit
    const big = T3.opts.wing || v.wing, wk = big ? 1 : .5;
    const xw = v.rg[0] + 10, yw = surfY(v, xw, 0), ww = surfZ(v, xw, yw - 90) * 1.8, sh = new THREE.Shape(); sh.moveTo(70, -6); sh.quadraticCurveTo(-80, 40, -250, 46); sh.lineTo(-256, 20); sh.quadraticCurveTo(-110, -14, -40, -60); sh.closePath();
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: ww, bevelEnabled: false }), big ? black : T3.paintMat); m.scale.set(wk, wk, 1); m.position.set(X3(xw), yw, -ww / 2); m.material.side = THREE.DoubleSide; m.castShadow = true; g.add(m);
    if (big) for (const e of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(215, 78, 9), black); q.position.set(X3(xw) - 150, yw + 18, e * ww / 2); q.castShadow = true; g.add(q); } // dérives
  }
}

/* ----- caméras ----- */
function camPreset(p) {
  if (!T3.ready) return; const c = T3.camera, o = T3.controls, v = V(), cy = v.H * 0.47;
  let D = { '34av': [0.72, 0.34, -0.8], '34ar': [-0.72, 0.34, 0.8], gauche: [0, 0.07, -1], droite: [0, 0.07, 1], face: [1, 0.09, 0.001], arriere: [-1, 0.09, 0.001], dessus: [0.001, 1, 0] }[p] || [0.72, 0.34, -0.8];
  // distance pour que les 8 coins du véhicule tiennent dans l'image
  const l = Math.hypot(...D); D = D.map(q => q / l); const f = new THREE.Vector3(...D), r = new THREE.Vector3(0, 1, 0).cross(f).normalize(), u = f.clone().cross(r), tv = Math.tan(c.fov * Math.PI / 360), th = tv * (c.aspect || 1.5); let d = 0;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const q = new THREE.Vector3(x * v.L / 2, y * v.H / 2, z * v.W * 0.56); d = Math.max(d, q.dot(f) + Math.max(Math.abs(q.dot(r)) / th, Math.abs(q.dot(u)) / tv)); }
  d *= 1.07; c.position.set(D[0] * d, cy + D[1] * d, D[2] * d); o.target.set(0, cy, 0); o.update();
}
function shot3D(w, h, preset) {
  const r = T3.renderer, el = $('#c3d'); const ow = el.width, oh = el.height;
  T3.camera.aspect = w / h; if (preset) camPreset(preset);
  if (T3.dirty) { updateTextures(); T3.dirty = false; }
  r.setPixelRatio(1); r.setSize(w, h, false); T3.camera.aspect = w / h; T3.camera.updateProjectionMatrix(); T3.controls.update();
  fogFit(); r.render(T3.scene, T3.camera); const url = el.toDataURL('image/jpeg', 0.92);
  resize3D(); return url;
}
