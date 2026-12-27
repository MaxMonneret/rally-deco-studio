/* ===== styles.js : application d'une déco complète (composition + numéros, équipage, partenaires lisibles) ===== */
'use strict';
const STYLES = LIVERIES;
/** évide 'base' à l'endroit de 'top' (réserve) quand 'top' est dans un calque situé SOUS 'base' */
function punch(base, top) {
  const w = G.diff(wRings(base), wRings(top));
  base.rings = G.xf(w, [1, 0, 0, 1, -base.x, -base.y]); base.sx = base.sy = 1; base.rot = 0; base.fx = false; base._wk = null; base.lb = G.bbox(base.rings) || base.lb;
}
const lum = c => { const f = i => { const v = parseInt(c.substr(i, 2), 16) / 255; return v <= .04 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(1) + .7152 * f(3) + .0722 * f(5); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const inRings = (rs, x, y) => { let c = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** couleur visible en un point de la planche (calque le plus haut), carrosserie sinon */
function colorAt(objs, x, y) { for (let i = S.layers.length - 1; i >= 0; i--) for (const o of objs) if (o.layer === S.layers[i].id && inRings(cRings(o), x, y)) return S.layers[i].color; return S.paint; }

function applyStyle(key, opt = {}) {
  const st = STYLES[key], v = V(), R = REG(), { L, H, W } = v, P = PALETTES[opt.pal] || PALETTES.std;
  const pal = st.pal.map((p, i) => P[1] && P[1][i] ? [COLOR_NAME[P[1][i]] || 'Couleur ' + (i + 1), P[1][i]] : p);
  if (P[2]) { S.paint = P[2]; S.autoPaint = P[2]; } else if (S.autoPaint && S.paint === S.autoPaint) { S.paint = '#ffffff'; S.autoPaint = null; }
  if (opt.clear !== false) { S.objs = []; S.layers = []; }
  const lay = p => { const l = S.layers.find(q => q.color.toLowerCase() === p[1].toLowerCase()); return (l || addLayer(p[0], p[1])); };
  const ids = pal.map(p => lay(p).id), all = () => S.layers, out = [];
  // une teinte claire et une teinte sombre sont toujours disponibles pour les textes
  if (!pal.some(p => lum(p[1]) > .6)) ids.push(lay(['Blanc', '#ffffff']).id); if (!pal.some(p => lum(p[1]) < .12)) ids.push(lay(['Noir', '#111111']).id);
  const mine = all().filter(l => ids.includes(l.id)), light = mine.reduce((a, b) => lum(b.color) > lum(a.color) ? b : a), dark = mine.reduce((a, b) => lum(b.color) < lum(a.color) ? b : a);
  const idx = id => S.layers.findIndex(l => l.id === id);
  /** pose un texte / panneau : évide les couleurs situées au-dessus de lui */
  const seat = o => { const b = G.bbox(wRings(o)); if (!b) return; for (const q of out) if (idx(q.layer) > idx(o.layer)) { const c = G.bbox(wRings(q)); if (c && c.x0 < b.x1 && c.x1 > b.x0 && c.y0 < b.y1 && c.y1 > b.y0) punch(q, o); } out.push(o); };
  /** meilleure couleur de texte pour une zone, d'après ce qu'il y a dessous */
  const legible = (x0, y, x1) => { const under = []; for (let i = 0; i <= 8; i++) under.push(colorAt(out, x0 + (x1 - x0) * i / 8, y)); return mine.map(l => [Math.min(...under.map(u => contrast(l.color, u))), l]).sort((a, b) => b[0] - a[0])[0]; };
  const push = (view, rings, tier, name) => { if (rings.length) out.push(cobj(name, rings, ids[tier], { clip: 'noglass', gid: 'dk' + view + tier })); };
  const seed = (opt.seed || 1), mk = sd => Object.assign(unwrap(v, R, sd ? (view, r, t, n) => { if (view === sd) push(view, r, t, n); } : push), { v, L, H, W, F: v.wheels[0].x, B: v.wheels[1].x, sill: v.clear, belt: v.belt, D0: v.door[0], D1: v.door[1], D2: v.door[2], ws0: v.ws[0], ws1: v.ws[1], rg0: v.rg[0], rg1: v.rg[1], name: opt.company, sub: opt.sub,
    sideText(x, y, str, font, size, track, skew, tier, maxW) { for (const s of ['left', 'right']) { const t = textObj(str, font, size, track, skew, 'center', ids[tier], { x: s === 'left' ? R[s].x + x : R[s].x + L - x, y: R[s].y + y }); if (!t) continue; const b = G.bbox(t.rings); if (maxW && b.w > maxW) t.sx = t.sy = maxW / b.w; const w = (b.w * t.sx) / 2, best = legible(t.x - w, t.y, t.x + w); t.layer = best[1].id; t.clip = 'noglass'; seat(t); } } });
  if (opt.asym) { // côté droit : variante différente (graine décalée)
    st.fn(Object.assign(mk(), {}), rng(seed * 97 + 5)); for (let i = out.length - 1; i >= 0; i--) if (out[i].gid && out[i].gid.startsWith('dkright')) out.splice(i, 1); const c2 = mk('right'), D = c2.D1; c2.D1 = D + 170; c2.D0 += 90; st.fn(c2, rng(seed * 97 + 61));
  } else { const c = mk(); if (seed > 1) { const q = rng(seed * 31); c.D0 += q.range(-140, 160); c.D1 += q.range(-220, 220); c.sill += q.range(-20, 50); } st.fn(c, rng(seed * 97 + 5)); }

  // ---- numéros, équipage, partenaires ----
  const num = String(opt.num || '12'), crew = opt.crew || 'PILOTE / COPILOTE', w0 = Object.assign({ ar: v.wheels[0].r * 1.2 }, v.wheels[0]), onW = v.door[1] < w0.x + w0.ar + 350, zb = onW ? w0.r + w0.ar + 40 : v.clear, dgl = viewGeom(v, 'left').glass.map(q => G.bbox([q])).filter(b => b.x0 < v.door[1] && b.x1 > v.door[0]), zt = onW && dgl.length ? H - Math.max(...dgl.map(b => b.y1)) - 20 : v.belt, dd = Math.min(440, Math.max(220, zt - zb) * (onW ? .86 : .66)), rcx = onW ? (v.door[0] + v.door[1]) / 2 : (Math.max(v.door[0], w0.x + w0.ar + 60) + v.door[1]) / 2, rcy = H - (zt + zb) / 2 - (onW ? 0 : 12);
  for (const sd of ['left', 'right']) {
    const r = R[sd], X = q => sd === 'left' ? r.x + q : r.x + L - q, x = X(rcx), y = r.y + rcy;
    const disc = cobj(st.panel ? 'Panneau de porte' : 'Rond de porte', [st.panel ? G.roundRect(x - dd * .62, y - dd * .5, dd * 1.24, dd, dd * .06) : G.circle(x, y, dd / 2, 80)], light.id, { clip: 'noglass', gid: 'rd' + sd }); seat(disc);
    const t = textObj(num, 'Anton', dd * (st.panel ? .66 : .5), 0, 0, 'center', dark.id, { x, y }); if (t) { const b = G.bbox(t.rings), mx = dd * (st.panel ? 1.08 : .78); if (b.w > mx) t.sx = t.sy = mx / b.w; t.gid = disc.gid; t.name = 'N° ' + num; seat(t); }
    const gl = viewGeom(v, sd).glass.map(q => G.bbox([q])).filter(b => b.w > L * .1 && (sd === 'left' ? b.cx : L - b.cx) > v.door[1] - 60).sort((a, b) => b.w - a.w)[0];
    if (gl) { const n = textObj(crew, 'RussoOne', Math.max(38, H * .034), 3, 8, 'center', light.id, { x: r.x + gl.cx, y: r.y + gl.y1 - 78 }); if (n) { const b = G.bbox(n.rings); n.sx = n.sy = Math.min(1.25, gl.w * .74 / b.w); n.name = 'Équipage'; out.push(n); } }
    const x0 = v.wheels[0].x + v.wheels[0].r + 110, x1 = v.wheels[1].x - v.wheels[1].r - 110, sp = textObj(opt.sponsor || 'PARTENAIRE 1   ·   PARTENAIRE 2   ·   PARTENAIRE 3', 'BebasNeue', Math.max(42, (v.belt - v.clear) * .085), 4, 0, 'center', dark.id, { x: X((x0 + x1) / 2), y: r.y + H - v.clear - 88 });
    if (sp) { const b = G.bbox(sp.rings); if (b.w > x1 - x0) sp.sx = sp.sy = (x1 - x0) / b.w; const q = b.w * sp.sx / 2, best = legible(sp.x - q, sp.y, sp.x + q); sp.layer = best[1].id; sp.name = 'Partenaires bas de caisse'; sp.clip = 'noglass';
      if (best[0] < 2.6) { const hh = b.h * sp.sy / 2 + 16, k = 14, plate = cobj('Bandeau partenaires', [[[sp.x - q - 30, sp.y + hh], [sp.x - q - 30 + k, sp.y - hh], [sp.x + q + 30, sp.y - hh], [sp.x + q + 30 - k, sp.y + hh]]], light.id, { clip: 'noglass', gid: 'pt' + sd }); seat(plate); sp.layer = dark.id; sp.gid = 'pt' + sd; } seat(sp); }
  }
  if (v.rg[0] - v.ws[1] > 300 && !st.noRoof) { // n° de toit : liseré de contraste, lisible sur n'importe quel fond
    const r = R.top, y = r.y + v.ws[1] + (v.rg[0] - v.ws[1]) * .42, x = r.x + W / 2, t = textObj(num, 'Anton', Math.min(W * .30, (v.rg[0] - v.ws[1]) * .36), 0, 0, 'center', dark.id, { x, y });
    if (t) { t.rot = -90; const best = legible(x, y - 150, x), c = lum(best[1].color) > .35 ? light : dark, inv = c === light ? dark : light; t.layer = c.id; t.name = 'N° toit'; t.gid = 'nt'; const halo = cobj('Liseré n° toit', G.offset(wRings(t), 20), inv.id, { gid: 'nt' }); seat(halo); seat(t); }
  }
  if (v.ws[1] - v.ws[0] > 200) { // bandeau pare-soleil : suit le haut du pare-brise
    const r = R.top, gl = viewGeom(v, 'top').glass.filter(q => { const b = G.bbox([q]); return b.w > W * .4 && b.cy < L * .6; }), strip = G.inter(gl, [G.rect(0, v.ws[1] - 190, W, 260)]);
    if (strip.length) { const bar = cobj('Bandeau pare-soleil', G.xf(strip, [1, 0, 0, 1, r.x, r.y]), ids[0], { gid: 'bn' }), b = G.bbox(wRings(bar)); out.push(bar); const c = contrast(light.color, pal[0][1]) > contrast(dark.color, pal[0][1]) ? light : dark, t = textObj(crew, 'RussoOne', 74, 4, 0, 'center', c.id, { x: r.x + W / 2, y: b.y0 + 72 }); if (t) { const q = G.bbox(t.rings); t.sx = t.sy = Math.min(1, b.w * .72 / q.w); t.rot = 180; t.gid = 'bn'; t.name = 'Bandeau équipage'; seat(t); } }
  }
  S.objs.push(...out.filter(o => o.rings.length)); S.sel = new Set();
}

/* ---------- vignettes des styles (sur le véhicule en cours) ---------- */
const _prev = {};
function stylePreview(key, pal) {
  const k = S.veh + (S.veh === 'plan' ? VEHICLES.plan.name : '') + '|' + pal + '|' + key; if (_prev[k]) return _prev[k];
  const keep = { objs: S.objs, layers: S.layers, sel: S.sel, paint: S.paint, autoPaint: S.autoPaint }, c = document.createElement('canvas'), r = REG().left, w = 440, kx = w / (r.w + 60); c.width = w; c.height = Math.round((r.h + 50) * kx); const x = c.getContext('2d');
  try { S.objs = []; S.layers = []; S.paint = '#ffffff'; applyStyle(key, { num: '12', pal }); x.scale(kx, kx); x.translate(30, 25); drawBase(x, 'left', { lw: 8 }); drawOver(x, 'left', .82); x.save(); x.translate(-r.x, -r.y); x.beginPath(); x.rect(r.x, r.y, r.w, r.h); x.clip(); drawObjs(x); x.restore(); } finally { Object.assign(S, keep); }
  return (_prev[k] = c.toDataURL('image/png'));
}
