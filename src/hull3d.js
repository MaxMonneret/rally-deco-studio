/* ===== hull3d.js : volume 3D sculpté depuis les silhouettes 2D =====
 * Principe : carrosserie = profil (côté) ∩ contour (dessus) × section (face), arêtes fondues,
 * passages de roues creusés. Le tout est un champ de distance f(x,y,z) (<0 = matière) maillé par « surface nets ».
 * Repère : x = 0 (avant) .. L (arrière), y = hauteur, z = -W/2 (gauche) .. W/2 (droite).
 */
'use strict';
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0); return Math.max(a, b) + h * h / (4 * k); };

/** silhouette de profil (polygone fermé, x avant->arrière, y vers le haut), sans les roues */
function sidePoly(v) {
  if (v.sil) return v.sil.side;
  const tp = v._tp || (v._tp = topPoly(v));
  return [...tp, [v.L, v.rearBot], [v.L - 140, v.clear], [140, v.clear], [0, v.frontBot]];
}
/** section : demi-largeur relative (0..1) selon la hauteur, table [[y, k]] */
function sectionTab(v) {
  if (v.sil) return v.sil.section;
  const tuck = v.tuck ?? 0.06, tum = v.tumble ?? 0.22, b = v.belt, o = [];
  for (let i = 0; i <= 6; i++) { const u = i / 6; o.push([v.clear + (b - v.clear) * u, 1 - tuck * (1 - u) * (1 - u)]); }
  for (let i = 1; i <= 6; i++) { const u = i / 6; o.push([b + (v.H - b) * u, 1 - tum * (0.8 * u + 0.2 * u * u)]); }
  return o;
}
function hullField(v) {
  if (v._hf) return v._hf;
  const { L, H, W } = v, poly = sidePoly(v);
  // --- distance signée au profil, précalculée sur une grille
  const q = Math.max(10, L / 400), pad = 160, nx = Math.ceil((L + 2 * pad) / q) + 1, ny = Math.ceil((H + 2 * pad) / q) + 1, D = new Float32Array(nx * ny), m = poly.length;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * q - pad, y = j * q - pad; let d2 = 1e18, inside = false;
    for (let a = 0, b = m - 1; a < m; b = a++) {
      const ax = poly[a][0], ay = poly[a][1], bx = poly[b][0], by = poly[b][1], ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey;
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0, dx = x - ax - ex * t, dy = y - ay - ey * t, dd = dx * dx + dy * dy; if (dd < d2) d2 = dd;
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    D[j * nx + i] = inside ? -Math.sqrt(d2) : Math.sqrt(d2);
  }
  const dSide = (x, y) => {
    let a = (x + pad) / q, b = (y + pad) / q; a = Math.max(0, Math.min(nx - 1.001, a)); b = Math.max(0, Math.min(ny - 1.001, b));
    const i = a | 0, j = b | 0, u = a - i, w = b - j, k = j * nx + i; return (D[k] * (1 - u) + D[k + 1] * u) * (1 - w) + (D[k + nx] * (1 - u) + D[k + nx + 1] * u) * w;
  };
  // --- demi-largeurs en tables lissées (pas de 10 mm)
  const lut = (tab, n, blur) => { let o = new Float32Array(n + 1); for (let i = 0; i <= n; i++) o[i] = interp(tab, i * 10); for (let p = 0; p < 2; p++) { const s = o.slice(); for (let i = blur; i <= n - blur; i++) { let t = 0; for (let k = -blur; k <= blur; k++) t += s[i + k]; o[i] = t / (2 * blur + 1); } } return o; };
  const at = (t, x) => { const a = Math.max(0, Math.min(t.length - 1.001, x / 10)), i = a | 0; return t[i] + (t[i + 1] - t[i]) * (a - i); };
  const P = lut(v.plan, Math.ceil(L / 10), 1), F = lut(sectionTab(v), Math.ceil(H / 10), 2);
  const box = v.id === 'truck', k = box ? 45 : Math.min(130, W * 0.075), K = v.shape || {};
  const bowF = box ? 0 : (K.bowF ?? (v.id === 'van' ? 0.09 : 0.115)) * W, bowR = box ? 0 : (K.bowR ?? 0.045) * W, crown = box ? 0 : (K.crown ?? 22);
  const hoodY = v.belt - 260, mid = (v.ws[1] + v.rg[0]) / 2;
  const arches = v.wheels.map(w => { const y = w.r + (w.ay || 10); return { x: w.x, y, r: Math.max(w.r * 1.05, Math.min(w.ar || w.r * 1.2, topY(v, w.x) - 70 - y)) }; });
  const depth = Math.min(330, W * 0.19), hwMax = Math.max(...v.plan.map(p => p[1]));
  const body = (x, y, z) => {
    const az = Math.abs(z), t = Math.min(1.1, az / hwMax), t2 = t * t;
    // vitrages et capot galbés : le profil recule sur les bords
    const up = sstep(hoodY, v.belt, y), roof = 1 - 0.7 * sstep(v.belt, H, y);
    const xs = x < mid ? Math.min(mid, x) - bowF * t2 * up * roof : x + bowR * t2 * sstep(v.belt - 60, v.belt + 120, y) * roof;
    const ds = dSide(xs, y + crown * t2 * up);
    const hw = at(P, x) * at(F, y) + flareAt(v, x, y), hx = (at(P, x + 15) * at(F, y) - at(P, x - 15) * at(F, y)) / 30, hy = (at(F, y + 15) - at(F, y - 15)) * at(P, x) / 30;
    return smax(ds, (az - hw) / Math.sqrt(1 + hx * hx + hy * hy), k);
  };
  const arch = (x, y, z) => { // <0 dans un passage de roue
    let d = 1e9; for (const a of arches) d = Math.min(d, Math.hypot(x - a.x, y - a.y) - a.r);
    return Math.max(d, hwMax + (v.flare || 0) * .2 - depth - Math.abs(z));
  };
  return (v._hf = { body, arch, f: (x, y, z) => smax(body(x, y, z), -arch(x, y, z), 10), arches, hwMax });
}
/** maillage « surface nets » du champ, normales = gradient ; aDark = 1 dans les passages de roues / dessous */
function hullMesh(v) {
  if (v._hm) return v._hm;
  const F = hullField(v), { L, H, W } = v, s = v.spec ? Math.max(16, L / 230) : Math.max(20, L / 190), x0 = -2 * s, y0 = 0;
  const nx = Math.ceil((L + 4 * s) / s) + 1, ny = Math.ceil((H + 2 * s) / s) + 1, nz = Math.ceil((W + 4 * s) / s) + 1, z0 = -(nz - 1) / 2 * s, g = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => (k * ny + j) * nx + i;
  const B = 4; // blocs loin de la surface : une seule évaluation (le champ y garde son signe)
  for (let k = 0; k < nz / 2; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = F.f(x0 + (i + 1.5) * s, y0 + (j + 1.5) * s, z0 + (k + 1.5) * s), far = Math.abs(c) > 9 * s;
    for (let r = k; r < Math.min(k + B, Math.ceil(nz / 2)); r++) for (let q = j; q < Math.min(j + B, ny); q++) for (let p = i; p < Math.min(i + B, nx); p++) g[id(p, q, r)] = far ? c : F.f(x0 + p * s, y0 + q * s, z0 + r * s);
  }
  for (let k = Math.ceil(nz / 2); k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[id(i, j, k)] = g[id(i, j, nz - 1 - k)]; // symétrie gauche / droite
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], mirV = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [g[id(i, j, k)], g[id(i + 1, j, k)], g[id(i, j + 1, k)], g[id(i + 1, j + 1, k)], g[id(i, j, k + 1)], g[id(i + 1, j, k + 1)], g[id(i, j + 1, k + 1)], g[id(i + 1, j + 1, k + 1)]];
    let n = 0, sx = 0, sy = 0, sz = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const t = c[a] / (c[a] - c[b]); n++; sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; }
    if (n) { vid[id(i, j, k)] = pos.length / 3; mirV.push(k > (nz - 2) / 2 ? vid[id(i, j, nz - 2 - k)] : -1); pos.push(x0 + (i + sx / n) * s, y0 + (j + sy / n) * s, z0 + (k + sz / n) * s); }
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = g[id(i, j, k)] < 0;
    if (a !== g[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !a);
    if (a !== g[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !a);
    if (a !== g[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !a);
  }
  // recalage sur la surface exacte + normales
  const n = pos.length / 3, nor = new Float32Array(n * 3), dark = new Float32Array(n), e = 6;
  const grad = (x, y, z) => { const a = F.f(x + e, y, z) - F.f(x - e, y, z), b = F.f(x, y + e, z) - F.f(x, y - e, z), c = F.f(x, y, z + e) - F.f(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
  const P3 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = mirV[i]; if (m >= 0) { P3.set([P3[m * 3], P3[m * 3 + 1], -P3[m * 3 + 2]], i * 3); nor.set([nor[m * 3], nor[m * 3 + 1], -nor[m * 3 + 2]], i * 3); dark[i] = dark[m]; continue; }
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gr = grad(x, y, z);
    for (let it = 0; it < 2; it++) { const d = Math.max(-s, Math.min(s, F.f(x, y, z))) * 0.9; x -= gr[0] * d; y -= gr[1] * d; z -= gr[2] * d; }
    gr = grad(x, y, z);
    P3.set([L / 2 - x, y, z], i * 3); nor.set([-gr[0], gr[1], gr[2]], i * 3);
    dark[i] = -F.arch(x, y, z) > F.body(x, y, z) - 2 || gr[1] < -0.75 ? 1 : 0;
  }
  // normales lissées : choix de la vue projetée et reflets sans dents de scie
  let sm = nor.slice();
  for (let it = 0; it < 16; it++) { const a = sm.slice(); for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const i = idx[t + q] * 3, j = idx[t + (q + 1) % 3] * 3; for (let c = 0; c < 3; c++) { a[i + c] += sm[j + c]; a[j + c] += sm[i + c]; } } for (let i = 0; i < n; i++) { const l = Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]) || 1; a[i * 3] /= l; a[i * 3 + 1] /= l; a[i * 3 + 2] /= l; } sm = a; }
  return (v._hm = { pos: P3, nor, sm, dark, idx });
}

/* ---------- matériau : projette les 5 vues 2D sur n'importe quelle surface selon son orientation ---------- */
const BLANK_TEX = (col = '#fff') => { const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 2, 2); return new THREE.CanvasTexture(c); };
function projectedMaterial(v) {
  const U = { tL: { value: null }, tR: { value: null }, tT: { value: null }, tF: { value: null }, tB: { value: null }, uDim: { value: new THREE.Vector3(v.L, v.H, v.W) }, uTop: { value: v.id === 'truck' ? 0.8 : 0.62 }, uBack: { value: v.spec ? 0.86 : 0.62 }, uA0: { value: new THREE.Vector3() }, uA1: { value: new THREE.Vector3() } };
  if (!MODEL.tris) hullField(v).arches.slice(0, 2).forEach((a, i) => U['uA' + i].value.set(v.L / 2 - a.x, a.y, a.r + 5)); // passages de roues : bord net calculé par pixel
  for (const k of ['tL', 'tR', 'tT', 'tF', 'tB']) U[k].value = BLANK_TEX(), U['m' + k[1]] = { value: BLANK_TEX('#000') };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, reflectivity: 0.1, clearcoat: 0, envMapIntensity: 0.12, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDark; attribute float aEdge; attribute vec3 aSm; varying float vEdge; varying float vDark; varying vec3 vP; varying vec3 vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN0 = dot(aSm, aSm) > 0.1 ? aSm : normal; vDark = aDark; vEdge = aEdge;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tL,tR,tT,tF,tB,mL,mR,mT,mF,mB; uniform float uBack; vec4 pMask; uniform vec3 uDim; uniform float uTop; uniform vec3 uA0,uA1; float gDark; varying float vEdge; varying float vDark; varying vec3 vP; varying vec3 vN0; vec4 projCol;
vec4 projSample(){ vec3 n = normalize(vN0), a = abs(n); float x = 0.5 - vP.x/uDim.x, y = vP.y/uDim.y, z = vP.z/uDim.z;
  vec2 qT = vec2(z+0.5, 1.0-x), qF = vec2(0.5-z, y), qB = vec2(z+0.5, y), qL = vec2(x, y), qR = vec2(1.0-x, y);
  vec4 cT = texture2D(tT, qT), cF = texture2D(tF, qF), cB = texture2D(tB, qB), cL = texture2D(tL, qL), cR = texture2D(tR, qR);
  vec4 kT = texture2D(mT, qT), kF = texture2D(mF, qF), kB = texture2D(mB, qB), kL = texture2D(mL, qL), kR = texture2D(mR, qR);
  vec4 kE = n.x > 0.0 ? kF : kB, kS = n.z < 0.0 ? kL : kR; // une vitre garde le contour dessiné sur le plan
  if (uBack > 0.8) { if (n.x < 0.0 && x > 0.5 && kB.r > 0.5 && a.x > a.z * 0.5 && n.y < 0.9) { pMask = kB; return cB; }
    if (kS.r > 0.5 && a.z > a.x * 0.5 && n.y < 0.8) { pMask = kS; return n.z < 0.0 ? cL : cR; }
    if (n.x > 0.0 && kT.r > 0.5 && x < 0.55 && n.y > 0.42 && a.z < 0.62) { pMask = kT; return cT; } }
  if (n.y > (n.x < 0.0 && a.x > a.z && x > 0.5 ? max(uTop, uBack) : uTop) && vEdge >= 0.0) { pMask = kT; return cT; } // sous l'arête de caisse (épaules, montants) : vue de côté
  if (a.x > a.z) { pMask = n.x > 0.0 ? kF : kB; return n.x > 0.0 ? cF : cB; }
  pMask = n.z < 0.0 ? kL : kR; return n.z < 0.0 ? cL : cR; }
/* studio virtuel vu dans les reflets : sol sombre, ciel clair, deux boîtes à lumière au plafond */
vec3 studio(vec3 r){ vec3 c = mix(vec3(0.10,0.115,0.135), vec3(0.06,0.075,0.10), smoothstep(0.0, 0.7, r.y));
  if (r.y > 0.08) { vec2 p = r.xz / r.y; c += 0.75 * smoothstep(0.50, 0.22, abs(abs(p.y) - 1.05)) * smoothstep(3.0, 2.0, abs(p.x)); }
  return mix(vec3(0.035,0.038,0.043), c, smoothstep(-0.03, 0.05, r.y)); }`)
      .replace('#include <tonemapping_fragment>', `{ vec3 nn = normalize(vN0), vv = normalize(cameraPosition - vP); if (dot(nn, vv) < 0.0) nn = -nn;
  float fr = pow(1.0 - max(dot(nn, vv), 0.0), 5.0), gl = pMask.r, lp = pMask.g; vec3 st = studio(reflect(-vv, nn));
  float k = mix(mix(0.05 + 0.35 * fr, 0.12 + 0.6 * fr, gl), 0.15 + 0.5 * fr, lp) * (1.0 - gDark);
  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 - k * 0.8) + st * k; }
#include <tonemapping_fragment>`)
      .replace('#include <map_fragment>', 'projCol = sRGBToLinear(projSample()); gDark = uA0.z > 0.0 ? max(max(smoothstep(uA0.z+1.5, uA0.z-1.5, distance(vP.xy,uA0.xy)), smoothstep(uA1.z+1.5, uA1.z-1.5, distance(vP.xy,uA1.xy))), smoothstep(-0.55, -0.8, normalize(vN0).y)) : vDark; diffuseColor.rgb = mix(projCol.rgb, vec3(0.012), gDark);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, gDark);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - gDark;');
  };
  m.userData.U = U; return m;
}
