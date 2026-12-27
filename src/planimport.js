/* ===== planimport.js : plan 2D multi-vues (.ai / .pdf / .svg / image) -> gabarit + 3D =====
 * 1. rendu du plan ; 2. détection et identification des vues ; 3. extraction silhouettes / roues / vitres ;
 * 4. création du véhicule « plan » (planche 1:1, fond aligné, volume 3D sculpté). Tout reste sur l'ordinateur.
 */
'use strict';
const PLAN_LIB = { p: null };
function pdfLib() { // pdf.js est embarqué sous forme de texte, chargé seulement à la première utilisation
  return PLAN_LIB.p || (PLAN_LIB.p = Promise.resolve().then(() => {
    for (const id of ['pdfjs-main', 'pdfjs-worker']) { const s = document.createElement('script'); s.textContent = document.getElementById(id).textContent; document.head.append(s); }
    if (!window.pdfjsLib) throw new Error('lecteur PDF indisponible'); return window.pdfjsLib;
  }));
}
async function renderPlan(file) { // -> { canvas, pageMm, text }
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return [c, x]; };
  if (/\.(ai|pdf)$/i.test(file.name)) {
    const lib = await pdfLib(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, pg = await doc.getPage(1);
    const v1 = pg.getViewport({ scale: 1 }), k = 3600 / Math.max(v1.width, v1.height), vp = pg.getViewport({ scale: k }), [canvas, ctx] = mk(vp.width, vp.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    const text = (await pg.getTextContent()).items.map(i => i.str).join(' '); doc.destroy();
    return { canvas, pageMm: v1.width * (pg.userUnit || 1) * 25.4 / 72, text };
  }
  const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image illisible')); i.src = src; });
  const w = img.naturalWidth || 1600, hh = img.naturalHeight || 1200, k = /\.svg$/i.test(file.name) ? 3600 / Math.max(w, hh) : Math.min(1, 4200 / Math.max(w, hh)), [canvas, ctx] = mk(w * k, hh * k);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height); return { canvas, pageMm: 0, text: '' };
}

/* ---------- outils sur masques binaires ---------- */
const MK = {
  /** minimum (érosion) ou maximum (dilatation) sur un carré de rayon r */
  morph(m, w, h, r, dil) {
    if (r < 1) return m.slice(); const need = 2 * r + 1, t = new Uint8Array(w * h), o = new Uint8Array(w * h);
    const pass = (src, dst, n, len, st, step) => { for (let a = 0; a < n; a++) { const b = a * st; let c = 0; for (let i = 0; i < Math.min(r, len); i++) c += src[b + i * step]; for (let i = 0; i < len; i++) { if (i + r < len) c += src[b + (i + r) * step]; if (i - r - 1 >= 0) c -= src[b + (i - r - 1) * step]; dst[b + i * step] = dil ? (c > 0 ? 1 : 0) : (c === need ? 1 : 0); } } };
    pass(m, t, h, w, w, 1); pass(t, o, w, h, 1, w); return o;
  },
  open(m, w, h, r) { return MK.morph(MK.morph(m, w, h, r, false), w, h, r, true); },
  close(m, w, h, r) { return MK.morph(MK.morph(m, w, h, r, true), w, h, r, false); },
  /** étiquetage 4-connexe -> { lab, list:[{id,n,x0,y0,x1,y1}] } */
  label(m, w, h) {
    const lab = new Int32Array(w * h), st = new Int32Array(w * h), list = [];
    for (let s = 0; s < w * h; s++) {
      if (!m[s] || lab[s]) continue; const c = { id: list.length + 1, n: 0, x0: w, y0: h, x1: 0, y1: 0, sy: 0, sx: 0 }; list.push(c); let p = 0; st[p++] = s; lab[s] = c.id;
      while (p) { const q = st[--p], x = q % w, y = (q / w) | 0; c.n++; c.sx += x; c.sy += y; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x > 0 && m[q - 1] && !lab[q - 1]) { lab[q - 1] = c.id; st[p++] = q - 1; } if (x < w - 1 && m[q + 1] && !lab[q + 1]) { lab[q + 1] = c.id; st[p++] = q + 1; }
        if (y > 0 && m[q - w] && !lab[q - w]) { lab[q - w] = c.id; st[p++] = q - w; } if (y < h - 1 && m[q + w] && !lab[q + w]) { lab[q + w] = c.id; st[p++] = q + w; } }
    }
    return { lab, list };
  },
  /** tout ce qui n'est pas relié au bord = plein */
  fill(ink, w, h) {
    const inv = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) inv[i] = ink[i] ? 0 : 1;
    const { lab, list } = MK.label(inv, w, h), ext = new Uint8Array(list.length + 1); for (const c of list) if (c.x0 === 0 || c.y0 === 0 || c.x1 === w - 1 || c.y1 === h - 1) ext[c.id] = 1;
    const o = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) o[i] = ink[i] || !ext[lab[i]] ? 1 : 0; return o;
  },
  rings(m, w, h, eps) { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const v = m[i] ? 0 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } return traceImage(d, w, h, { simplify: eps, smooth: false }); },
  median(a, r) { const n = a.length; return a.map((_, i) => { const q = Math.min(r, i, n - 1 - i), s = a.slice(i - q, i + q + 1).sort((x, y) => x - y); return s[s.length >> 1]; }); }
};

/* ---------- détection des vues ---------- */
/** faces dont le contour dessiné n'est pas fermé (plan au trait) : on prend l'enveloppe convexe du dessin, sans rétros ni antenne */
function hullOpenViews(ink, op, w, h) {
  const ol = MK.label(op, w, h).list, big = Math.max(0, ...ol.map(c => c.n)), gr = MK.label(MK.morph(ink, w, h, Math.round(w / 75), true), w, h), sm = MK.label(ink, w, h);
  for (const g of gr.list) {
    const gw = g.x1 - g.x0, gh = g.y1 - g.y0, lon = Math.max(gw, gh) / Math.min(gw, gh); if (lon > 1.9 || gw * gh < big * .4) continue;
    if (ol.some(c => c.n > big * .5 && c.x0 >= g.x0 && c.x1 <= g.x1 && c.y0 >= g.y0 && c.y1 <= g.y1 && Math.max(c.x1 - c.x0, c.y1 - c.y0) / Math.min(c.x1 - c.x0, c.y1 - c.y0) > 1.62)) continue; // vue déjà fermée (côté / dessus) + cote ou texte voisin
    const filled = Math.max(0, ...ol.filter(c => c.x0 >= g.x0 && c.x1 <= g.x1 && c.y0 >= g.y0 && c.y1 <= g.y1).map(c => c.n)); if (filled > gw * gh * .5) continue;
    const rows = [], pts = [], skip = new Set(); for (const c of sm.list) { const cx = (c.x0 + c.x1) / 2; if (cx < g.x0 || cx > g.x1 || c.y0 < g.y0 || c.y1 > g.y1) { skip.add(c.id); continue; } const cw = c.x1 - c.x0, off = Math.abs(cx - (g.x0 + g.x1) / 2) / gw; if ((cw < gw * .16 && off > .4) || (cw < gw * .05 && c.y1 - c.y0 > gh * .06)) skip.add(c.id); }
    for (let j = g.y0; j <= g.y1; j++) { let a = -1, b = -1, n = 0; for (let i = g.x0; i <= g.x1; i++) { const k = j * w + i; if (ink[k] && !skip.has(sm.lab[k])) { if (a < 0) a = i; b = i; n++; } } if (a >= 0 && b - a > gw * .12) rows.push([a, b, j]); }
    const mr = Math.round(gh * .11), A = MK.median(rows.map(r => r[0]), mr), B = MK.median(rows.map(r => r[1]), mr); rows.forEach((r, i) => pts.push([A[i], r[2]], [B[i], r[2]])); // la médiane efface les rétroviseurs
    if (pts.length < 20) continue; pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const half = l => { const o = []; for (const p of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; }, H = [...half(pts), ...half(pts.slice().reverse())];
    for (let j = g.y0; j <= g.y1; j++) { const xs = []; for (let i = 0, k = H.length - 1; i < H.length; k = i++) { const a = H[i], b = H[k]; if ((a[1] > j) !== (b[1] > j)) xs.push(a[0] + (b[0] - a[0]) * (j - a[1]) / (b[1] - a[1])); } if (xs.length > 1) { const a = Math.ceil(Math.min(...xs)), b = Math.floor(Math.max(...xs)); for (let i = a; i <= b; i++) op[j * w + i] = 1; } }
  }
}
function detectViews(canvas) {
  const kk = Math.min(1, 2000 / Math.max(canvas.width, canvas.height)), w = Math.round(canvas.width * kk), h = Math.round(canvas.height * kk);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, ink = new Uint8Array(w * h);
  const bg = [0, 1, 2].map(q => { const a = []; for (let i = 0; i < w; i += 7) a.push(d[i * 4 + q], d[((h - 1) * w + i) * 4 + q]); a.sort((p, r) => p - r); return a[a.length >> 1]; }); // couleur du papier
  for (let i = 0; i < w * h; i++) ink[i] = Math.max(Math.abs(d[i * 4] - bg[0]), Math.abs(d[i * 4 + 1] - bg[1]), Math.abs(d[i * 4 + 2] - bg[2])) > 12 ? 1 : 0;
  for (let i = 0; i < w; i++) ink[i] = ink[(h - 1) * w + i] = 0; for (let j = 0; j < h; j++) ink[j * w] = ink[j * w + w - 1] = 0;
  const solid = MK.fill(MK.close(ink, w, h, 1), w, h), op = MK.open(solid, w, h, Math.max(3, Math.round(w / 280)));
  hullOpenViews(ink, op, w, h);
  const { lab, list } = MK.label(op, w, h);
  const big = Math.max(0, ...list.map(q => q.n)), out = [];
  for (const q of list.filter(q => q.n > big * 0.17).sort((a, b) => b.n - a.n).slice(0, 8)) {
    const p = 40, X = q.x0 - p, Y = q.y0 - p, W = q.x1 - q.x0 + 1 + 2 * p, H = q.y1 - q.y0 + 1 + 2 * p, m = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = X + i, b = Y + j; if (a >= 0 && b >= 0 && a < w && b < h && lab[b * w + a] === q.id) m[j * W + i] = 1; }
    const im = document.createElement('canvas'); im.width = Math.round(W / kk); im.height = Math.round(H / kk); const ix = im.getContext('2d'); ix.fillStyle = `rgb(${bg})`; ix.fillRect(0, 0, im.width, im.height); ix.drawImage(canvas, -X / kk, -Y / kk);
    out.push({ im, m, w: W, h: H, bw: q.x1 - q.x0 + 1, bh: q.y1 - q.y0 + 1, rot: 0, role: '' });
  }
  classify(out); return out;
}
function rotView(q, turns) { // quarts de tour horaires (image + masque)
  turns = ((turns % 4) + 4) % 4; if (!turns) return q; let { im, m, w, h } = q;
  for (let t = 0; t < turns; t++) {
    const c = document.createElement('canvas'); c.width = im.height; c.height = im.width; const x = c.getContext('2d'); x.translate(im.height, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0); im = c;
    const n = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) n[i * h + (h - 1 - j)] = m[j * w + i]; m = n;[w, h] = [h, w];
  }
  return Object.assign({}, q, { im, m, w, h, bw: turns % 2 ? q.bh : q.bw, bh: turns % 2 ? q.bw : q.bh });
}
const extent = (q) => { let x0 = q.w, x1 = 0, y0 = q.h, y1 = 0; for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) if (q.m[j * q.w + i]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; } return { x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
function symV(q) { const e = extent(q); let a = 0, b = 0; for (let j = e.y0; j <= e.y1; j++) for (let i = 0; i < e.w >> 1; i++) { const l = q.m[j * q.w + e.x0 + i], r = q.m[j * q.w + e.x1 - i]; if (l || r) { b++; if (l !== r) a++; } } return a / (b || 1); } // 0 = symétrique gauche/droite
const colTop = (q, e, t) => { const i = Math.round(e.x0 + t * (e.w - 1)); for (let j = e.y0; j <= e.y1; j++) if (q.m[j * q.w + i]) return e.y1 - j; return 0; };
const colBot = (q, e, t) => { const i = Math.round(e.x0 + t * (e.w - 1)); for (let j = e.y1; j >= e.y0; j--) if (q.m[j * q.w + i]) return e.y1 - j; return 0; };
function darkness(q) { // part de noir dans la bande calandre / feux
  const e = extent(q), c = document.createElement('canvas'); c.width = q.w; c.height = q.h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(q.im, 0, 0, q.w, q.h); const d = x.getImageData(0, 0, q.w, q.h).data; let n = 0, t = 0;
  for (let j = Math.round(e.y0 + e.h * .42); j < e.y0 + e.h * .74; j++) for (let i = Math.round(e.x0 + e.w * .22); i < e.x0 + e.w * .78; i++) { t++; if (d[(j * q.w + i) * 4] + d[(j * q.w + i) * 4 + 1] + d[(j * q.w + i) * 4 + 2] < 300) n++; } return n / (t || 1);
}
function classify(vs) {
  const ends = [], tops = [];
  for (const q of vs) {
    const lon = Math.max(q.bw, q.bh) / Math.min(q.bw, q.bh); q.role = 'none';
    if (lon < 1.62) { ends.push(q); continue; }
    if (q.bh > q.bw) { tops.push(q); continue; }
    const s = symV(rotView(q, 1)), e = extent(q), wheels = colBot(q, e, .5) > e.h * .06; // roues : dégagement sous le bas de caisse
    if (!wheels && s < 0.08) tops.push(q); else { const a = (colTop(q, e, .06) + colTop(q, e, .14)) / 2, b = (colTop(q, e, .94) + colTop(q, e, .86)) / 2; q.role = a <= b ? 'left' : 'right'; }
  }
  tops.slice(0, 1).forEach(q => { q.role = 'top'; q.rot = q.bh > q.bw ? 0 : 1; q.rot += topFlipped(rotView(q, q.rot)) ? 2 : 0; });
  ends.sort((a, b) => b.bw * b.bh - a.bw * a.bh); const two = ends.slice(0, 2).sort((a, b) => darkness(b) - darkness(a)); if (two[0]) two[0].role = 'front'; if (two[1]) two[1].role = 'rear';
  for (const r of ['left', 'right']) { const l = vs.filter(q => q.role === r); if (l.length > 1) { const o = r === 'left' ? 'right' : 'left'; l.slice(1).forEach(q => { q.role = vs.some(p => p.role === o) ? 'none' : o; }); } }
}
function topFlipped(q) { // les rétroviseurs dépassent dans la moitié avant
  const e = extent(q), W = []; for (let j = e.y0; j <= e.y1; j++) { let a = -1, b = 0; for (let i = e.x0; i <= e.x1; i++) if (q.m[j * q.w + i]) { if (a < 0) a = i; b = i; } W.push(b - a); }
  const med = MK.median(W, Math.round(W.length * .1)); let best = 0, at = 0; W.forEach((v, i) => { if (i > W.length * .1 && i < W.length * .9 && v - med[i] > best) { best = v - med[i]; at = i; } });
  return best > e.w * .02 && at > W.length / 2;
}

/* ---------- extraction du gabarit ---------- */
function paintClasses(q) { // couleurs du dessin à la résolution du masque
  const c = document.createElement('canvas'); c.width = q.w; c.height = q.h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(q.im, 0, 0, q.w, q.h); return x.getImageData(0, 0, q.w, q.h).data;
}
function findGlass(q, view, wheels) { // -> anneaux en pixels du masque
  const d = paintClasses(q), e = extent(q), n = q.w * q.h, body = e.w * e.h, side = view === 'left' || view === 'right', top = view === 'top';
  const test = [(r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) < 14 && r > 182 && r < 226, (r, g, b) => r + g + b < 330, (r, g, b) => r + g + b > 735];
  for (let k = 0; k < test.length; k++) {
    if (k === 2 && top) break; const m = new Uint8Array(n); for (let i = 0; i < n; i++) if (q.m[i] && test[k](d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) m[i] = 1;
    const o = MK.open(m, q.w, q.h, k === 2 ? 1 : 2), { lab, list } = MK.label(o, q.w, q.h);
    const ok = list.filter(c => {
      const cy = (e.y1 - c.sy / c.n) / e.h, cx = (c.sx / c.n - e.x0) / e.w, bw = (c.x1 - c.x0) / e.w, bh = (c.y1 - c.y0) / e.h; if (c.n < body * (side || top ? .004 : .03) || c.n > body * (side || top ? .32 : .5)) return false;
      if (top) return c.n > body * .008 && cy > .03 && cy < .97 && (bw > .4 || bh > .1);
      if (side) return cy > .56 && !(wheels || []).some(w => Math.hypot(c.sx / c.n - w.px, c.sy / c.n - w.py) < w.pr * 1.1);
      return cy > .55 && bw > .4 && Math.abs(cx - .5) < .12;
    });
    if (!ok.length || ok.reduce((a, c) => a + c.n, 0) < body * (top ? .1 : side ? (k ? .05 : .015) : .08)) continue;
    const g = new Uint8Array(n), ids = new Set(ok.map(c => c.id)); for (let i = 0; i < n; i++) if (ids.has(lab[i])) g[i] = 1;
    return MK.rings(MK.close(MK.fill(g, q.w, q.h), q.w, q.h, 2), q.w, q.h, 1.1).filter(r => Math.abs(G.area([r])) > body * .003);
  }
  return [];
}
function findWheels(q) { // cordes du pneu près du sol -> centre + rayon
  const e = extent(q), runs = y => { const o = []; let s = -1; for (let i = e.x0; i <= e.x1 + 1; i++) { const v = i <= e.x1 && q.m[y * q.w + i]; if (v && s < 0) s = i; if (!v && s >= 0) { if (i - s > e.w * .02) o.push([s, i]); s = -1; } } return o; };
  const est = [[], []];
  for (let t = .025; t <= .085; t += .01) { const hh = Math.round(e.h * t), r = runs(e.y1 - hh); if (r.length < 2) continue; const a = r[0], b = r[r.length - 1];[a, b].forEach((c, k) => { const L = c[1] - c[0], H = hh + .5; est[k].push([(c[0] + c[1]) / 2, (L * L / 4 + H * H) / (2 * H)]); }); }
  const md = a => a.slice().sort((x, y) => x - y)[a.length >> 1]; if (est[0].length < 3) return null;
  return est.map(l => { const pr = Math.min(md(l.map(v => v[1])), e.h * .3); return { px: md(l.map(v => v[0])), py: e.y1 - pr, pr }; });
}
/** vues orientées { left?, right?, top?, front?, rear? } + longueur réelle -> définition de véhicule + fond aligné */
function buildPlanVehicle(views, L, name) {
  const V0 = {}; for (const k in views) if (views[k]) V0[k] = rotView(views[k], views[k].rot || 0);
  const sd = V0.left || V0.right; if (!sd) throw new Error('il faut au moins une vue de côté'); const sdk = V0.left ? 'left' : 'right';
  const e = extent(sd), s = L / e.w, H = Math.round(e.h * s), r1 = v => Math.round(v), fx = px => sdk === 'left' ? (px - e.x0) * s : L - (px - e.x0) * s, fy = py => (e.y1 + 1 - py) * s;
  let wh = findWheels(sd); const wheelsPx = wh; let wheels = wh ? wh.map(w => ({ x: r1(fx(w.px)), r: r1(w.pr * s) })) : [{ x: r1(L * .185), r: r1(H * .21) }, { x: r1(L * .83), r: r1(H * .21) }]; wheels.sort((a, b) => a.x - b.x);
  const rad = r1((wheels[0].r + wheels[1].r) / 2); wheels.forEach(w => { w.r = rad; w.ar = r1(rad * 1.23); w.ay = 14; });
  // profil : dessus et dessous par colonne, roues retirées
  const up = [], lo = []; for (let i = e.x0; i <= e.x1; i++) { let a = -1, b = 0; for (let j = e.y0; j <= e.y1; j++) if (sd.m[j * sd.w + i]) { if (a < 0) a = j; b = j; } if (a < 0) continue; up.push([fx(i + .5), fy(a)]); lo.push([fx(i + .5), fy(b + 1)]); }
  if (sdk === 'right') { up.reverse(); lo.reverse(); }
  const inW = x => wheels.some(w => Math.abs(x - w.x) < w.r * 1.3), sill = MK.median(lo.filter(p => p[0] > wheels[0].x + wheels[0].r * 1.4 && p[0] < wheels[1].x - wheels[1].r * 1.4).map(p => p[1]), 0).sort((a, b) => a - b), clear = r1(sill.length ? sill[sill.length >> 1] : H * .14);
  const lo2 = lo.filter(p => !inW(p[0])).map(p => [p[0], Math.max(p[1], clear * .7)]);
  const topL = G.dp(up, 4).map(p => p.map(r1)), botL = G.dp(lo2, 5).map(p => p.map(r1)); topL[0][0] = botL[0][0] = 0; topL[topL.length - 1][0] = botL[botL.length - 1][0] = L;
  const sideP = [...topL, ...botL.slice().reverse()].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  // plan (dessus) et section (face)
  const half = (q, byRow) => { const E = extent(q), o = [], cs = []; for (let j = E.y0; j <= E.y1; j++) { let a = -1, b = 0; for (let i = E.x0; i <= E.x1; i++) if (q.m[j * q.w + i]) { if (a < 0) a = i; b = i + 1; } o.push(a < 0 ? 0 : (b - a) / 2); cs.push((a + b) / 2); } const c = cs.slice().sort((p, r) => p - r)[cs.length >> 1]; return { E, o: MK.median(o, Math.round(o.length * byRow)), c }; };
  let W = 0, plan, sect, tp = null, fr = null; const out = {}, sil = { side: sideP, glass: {}, body: {} };
  if (V0.top) { tp = half(V0.top, .09); const k = L / tp.o.length; W = r1(2 * Math.max(...tp.o) * k); tp.k = k; plan = G.dp(tp.o.map((v, i) => [(i + .5) * k, v * k]), 3).map(p => p.map(r1)); plan[0][0] = 0; plan[plan.length - 1][0] = L; }
  const fq = V0.front || V0.rear, prep = q => { const f = half(q, .13); f.kz = H / f.o.length; f.hw = Math.max(...f.o.slice(0, Math.round(f.o.length * .82))); return f; };
  if (fq) { fr = prep(fq); if (!W) W = r1(2 * fr.hw * fr.kz); const n = fr.o.length, y0 = clear + 50; sect = []; for (let i = n - 1; i >= 0; i--) { const y = (n - i - .5) * fr.kz; if (y < y0) continue; sect.push([y, Math.min(1, fr.o[i] / fr.hw)]); } sect = G.dp(sect.map(p => [p[0], p[1] * 1000]), 5).map(p => [r1(p[0]), Math.round(p[1]) / 1000]); }
  if (!W) W = r1(L * .43); if (!plan) { const t = VEHICLES.hatch; plan = t.plan.map(p => [r1(p[0] / t.L * L), r1(p[1] / t.plan[3][1] * W / 2)]); }
  const v = { name, L: r1(L), H, W, smooth: 0, clear, frontBot: botL[0][1], rearBot: botL[botL.length - 1][1], top: topL, plan, wheels, sil };
  sil.section = sect || sectionTab(Object.assign({ belt: H * .6 }, v, { sil: null }));
  // transformation pixel masque -> mm de chaque vue
  const T = {}; for (const k of ['left', 'right']) if (V0[k]) { const E = extent(V0[k]); T[k] = [L / E.w, H / E.h, -E.x0 * L / E.w, -E.y0 * H / E.h]; }
  if (tp) T.top = [tp.k, tp.k, W / 2 - tp.c * tp.k, -tp.E.y0 * tp.k];
  for (const k of ['front', 'rear']) if (V0[k]) { const f = prep(V0[k]), a = W / 2 / f.hw; T[k] = [a, f.kz, W / 2 - f.c * a, -f.E.y0 * f.kz]; }
  // vitres et contour de chaque vue
  const map = (rs, t) => rs.map(r => r.map(p => [r1(p[0] * t[0] + t[2]), r1(p[1] * t[1] + t[3])]));
  for (const k in T) { const wpx = k === sdk ? wheelsPx : findWheels(V0[k]) || []; sil.glass[k] = map(findGlass(V0[k], k, wpx), T[k]); }
  const mir = rs => rs.map(r => r.map(p => [L - p[0], p[1]])); if (!T.right) sil.glass.right = mir(sil.glass.left); if (!T.left) sil.glass.left = mir(sil.glass.right);
  for (const k of ['front', 'rear']) if (T[k]) { const f = prep(V0[k]), pts = [], R2 = []; f.o.forEach((o, i) => { const y = i * f.kz, hw = Math.min(1, o / f.hw) * W / 2; if (H - y > clear) { pts.push([W / 2 + hw, y]); R2.push([W / 2 - hw, y]); } }); sil.body[k] = [G.dp(pts, 3).concat(G.dp(R2.reverse(), 3)).map(p => p.map(r1))]; }
  // repères utiles aux styles
  const gl = (sil.glass.left || []).map(r => Object.assign({ a: Math.abs(G.area([r])) }, G.bbox([r]))).filter(b => b.w > L * .08).sort((a, b) => b.a - a.a).slice(0, 2).sort((a, b) => a.x0 - b.x0), yb = gl.length ? Math.max(...gl.map(b => b.y1)) : 0;
  v.belt = r1(gl.length ? H - yb - 15 : H * .62); const c0 = r1(wheels[0].x + rad * 1.4);
  v.door = gl.length > 1 ? [Math.max(c0, r1(gl[0].x0 - L * .03)), r1((gl[0].x1 + gl[1].x0) / 2), r1(Math.min(gl[gl.length - 1].x1, wheels[1].x - rad * .5))] : [c0, r1(c0 + L * .27), r1(wheels[1].x - rad * .5)];
  const tg = (sil.glass.top || []).map(r => G.bbox([r])).filter(b => b.w > W * .45).sort((a, b) => a.y0 - b.y0);
  v.ws = tg[0] && tg[0].y0 < L * .6 ? [r1(tg[0].y0), r1(tg[0].y1)] : [r1(L * .27), r1(L * .43)]; const last = tg[tg.length - 1]; v.rg = last && last.y0 > L * .6 ? [r1(last.y0), r1(last.y1)] : [r1(L * .93), r1(L * .94)];
  v.hood = r1(interp(topL, v.ws[0] * .45)); v.glass = []; if (sd !== V0.left && !V0.left) sil.mirrored = 'left';
  return { v, T, V0 };
}
/** planche : chaque vue du plan est posée à l'échelle 1 dans sa case */
function planSheet({ v, T, V0 }) {
  const R = sheetLayout(v), ppm = Math.min(.42, 4000 / R.total.w), c = document.createElement('canvas'); c.width = Math.round(R.total.w * ppm); c.height = Math.round(R.total.h * ppm); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  for (const k of VIEWS) {
    let src = k, flip = false; if (!T[k]) { if (k === 'left' && T.right) { src = 'right'; flip = true; } else if (k === 'right' && T.left) { src = 'left'; flip = true; } else { x.setTransform(ppm, 0, 0, ppm, R[k].x * ppm, R[k].y * ppm); fillRings(x, viewGeom(v, k).body); x.fillStyle = S.paint; x.fill('nonzero'); drawOver(x, k, 1); x.setTransform(1, 0, 0, 1, 0, 0); continue; } }
    const q = V0[src], t = T[src], m = k === 'left' || k === 'right' ? 0 : GAP / 2 - 5, r = R[k];
    x.save(); x.setTransform(ppm, 0, 0, ppm, r.x * ppm, r.y * ppm); x.beginPath(); x.rect(-m, 0, r.w + 2 * m, r.h); x.clip(); if (flip) { x.translate(r.w, 0); x.scale(-1, 1); }
    x.drawImage(q.im, t[2], t[3], q.w * t[0], q.h * t[1]); x.restore();
  }
  return { src: c.toDataURL('image/jpeg', .9), w: R.total.w, h: R.total.h };
}
function usePlanVehicle(res) {
  const sh = planSheet(res); VEHICLES.plan = res.v; vehOption(); S.veh = 'plan'; $('#vehSel').value = 'plan'; _layK = null; for (const k in _clipCache) delete _clipCache[k];
  const img = new Image(); return new Promise(ok => { img.onload = () => { S.objs = []; S.sel = new Set(); S.bgs = [{ id: nid(), name: res.v.name, src: sh.src, img, x: 0, y: 0, w: sh.w, h: sh.h, op: 1, vis: true, plan: true }]; S.showBg = true; $('#showBg').checked = true; commit(); build3D(); fitView(); ok(); }; img.src = sh.src; });
}
function vehOption() { const s = $('#vehSel'); let o = s.querySelector('option[value=plan]'); if (VEHICLES.plan) { if (!o) { o = h('option', { value: 'plan' }, ''); s.prepend(o); } o.textContent = '★ ' + VEHICLES.plan.name; } else if (o) o.remove(); }

/* ---------- fenêtre d'import ---------- */
const ROLES = [['left', 'Côté gauche (avant ←)'], ['right', 'Côté droit (avant →)'], ['top', 'Dessus'], ['front', 'Face avant'], ['rear', 'Face arrière'], ['none', '— ignorer —']];
async function importPlan(file) {
  toast('Lecture du plan…', 20000); let pl, vs; await new Promise(r => setTimeout(r, 30));
  try { pl = await renderPlan(file); vs = detectViews(pl.canvas); } catch (er) { toast('Plan illisible : ' + er.message + (/\.ai$/i.test(file.name) ? ' (enregistrez le .ai avec « Créer un fichier compatible PDF »)' : ''), 8000); return; }
  toast('Plan lu : ' + vs.length + ' vue(s) détectée(s)', 1500);
  const side = vs.find(q => q.role === 'left' || q.role === 'right'), mt = (pl.text.match(/\b([2-9]\d{3}|1[0-2]\d{3})\s*mm/) || [])[1], est = side && pl.pageMm ? Math.round(side.bw * (pl.canvas.width / Math.min(pl.canvas.width, 2000)) / pl.canvas.width * pl.pageMm * 20) : 0;
  const len = h('input', { type: 'number', min: 1500, max: 20000, value: mt || (est > 2500 && est < 9000 ? est : ''), placeholder: 'ex. 3678', style: 'width:110px' }), nm = h('input', { value: file.name.replace(/\.[^.]+$/, '').slice(0, 40), style: 'width:210px' });
  const cards = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin:10px 0' });
  const paint = () => { cards.innerHTML = ''; vs.forEach(q => { const im = rotView(q, q.rot).im, c = document.createElement('canvas'), k = Math.min(180 / im.width, 110 / im.height); c.width = im.width * k; c.height = im.height * k; c.style.cssText = `position:static;width:${c.width}px;height:${c.height}px`; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    cards.append(h('div', { class: 'bgrow', style: 'margin:0;text-align:center' }, h('div', { style: 'background:#fff;border-radius:6px;height:116px;display:grid;place-items:center' }, c),
      h('select', { style: 'width:100%;margin:6px 0', onchange: ev => { q.role = ev.target.value; }, html: ROLES.map(r => `<option value="${r[0]}" ${r[0] === q.role ? 'selected' : ''}>${r[1]}</option>`).join('') }), h('button', { onclick: () => { q.rot = (q.rot + 1) % 4; paint(); } }, '⟳ Tourner'))); }); };
  const dlg = h('div', { id: 'planDlg', style: 'position:fixed;inset:0;background:rgba(0,0,0,.6);display:grid;place-items:center;z-index:60' }, h('div', { style: 'background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px;width:min(860px,94vw);max-height:90vh;overflow:auto' },
    h('div', { class: 'ptitle' }, 'Créer la 3D depuis le plan'), h('p', { class: 'hint' }, 'Vérifiez le rôle de chaque vue. La vue de dessus doit avoir l\'avant en HAUT (bouton Tourner). Une vue manquante est complétée automatiquement.'),
    cards, h('div', { style: 'display:flex;gap:14px;flex-wrap:wrap;align-items:end' }, h('label', { class: 'f' }, mt ? 'Longueur lue sur le plan (mm)' : 'Longueur réelle, à vérifier (mm)', len), h('label', { class: 'f' }, 'Nom', nm),
      h('button', { class: 'primary', id: 'planGo', onclick: async () => {
        const L = parseFloat(len.value); if (!(L >= 1500 && L <= 20000)) { toast('Indiquez la longueur réelle en mm (ex. 3678)'); len.focus(); return; } const g = {}; for (const q of vs) if (q.role !== 'none') { if (g[q.role]) { toast('Deux vues ont le même rôle : corrigez ou ignorez-en une'); return; } g[q.role] = q; }
        if (!g.left && !g.right) { toast('Il faut au moins une vue de côté'); return; } if (S.objs.length && !confirm('La déco actuelle sera retirée (le gabarit change). Continuer ?')) return;
        try { await usePlanVehicle(buildPlanVehicle(g, L, nm.value || 'Mon véhicule')); dlg.remove(); setMode('3d'); camPreset('34av'); toast('3D créée depuis votre plan. Ajoutez une déco : elle se plaque dessus.'); } catch (er) { console.error(er); toast('Échec : ' + er.message, 7000); }
      } }, 'Créer la 3D'), h('button', { onclick: () => dlg.remove() }, 'Annuler'))));
  paint(); document.body.append(dlg);
}
