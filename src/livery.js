/* ===== livery.js : décos composées sur la carrosserie « dépliée » =====
 * Coordonnées dépliées (u, s) : u = distance depuis l'avant, s = hauteur sur le flanc puis, au-delà de l'arête
 * de caisse, distance vers l'axe du capot / toit. Une diagonale tracée ici passe donc du flanc au capot et au toit sans rupture.
 * Couleurs : 0 = principale, 1 = secondaire, 2 = claire. Aplats uniquement.
 */
'use strict';
const PALETTES = {
  std: ['Couleurs du style', null],
  rnb: ['Rouge / noir / blanc', ['#d71920', '#111111', '#ffffff']], bjb: ['Bleu roi / jaune / blanc', ['#1b4fa3', '#ffd400', '#ffffff']], onb: ['Orange / anthracite / blanc', ['#f47b20', '#2b2f34', '#ffffff']],
  lnb: ['Lime / noir / blanc', ['#a5d600', '#111111', '#ffffff']], bcb: ['Bleu nuit / turquoise / blanc', ['#10264f', '#00b7c3', '#ffffff']], jnb: ['Jaune / noir / blanc', ['#ffd400', '#111111', '#ffffff']],
  brb: ['Bleu roi / rouge / blanc', ['#1b4fa3', '#d71920', '#ffffff']], vob: ['Violet / orange / blanc', ['#5b2a86', '#f47b20', '#ffffff']], voj: ['Vert forêt / jaune / blanc', ['#1f6b3a', '#ffd400', '#ffffff']],
  nuit: ['Caisse bleu nuit : lime / turquoise / blanc', ['#a5d600', '#00b7c3', '#ffffff'], '#10264f'], noire: ['Caisse noire : rouge / gris / blanc', ['#d71920', '#8a9099', '#ffffff'], '#17181a'], jaune: ['Caisse jaune : noir / rouge / blanc', ['#111111', '#d71920', '#ffffff'], '#ffd400']
};
const COLOR_NAME = { '#d71920': 'Rouge', '#111111': 'Noir', '#ffffff': 'Blanc', '#1b4fa3': 'Bleu roi', '#ffd400': 'Jaune', '#f47b20': 'Orange', '#2b2f34': 'Anthracite', '#a5d600': 'Vert lime', '#10264f': 'Bleu nuit', '#00b7c3': 'Turquoise', '#5b2a86': 'Violet', '#1f6b3a': 'Vert forêt', '#8a9099': 'Gris' };

/* ---------- briques de dessin ---------- */
const LV = {
  /** bande oblique : passe par (u, 0), largeur w, avance de k mm par mm de hauteur */
  slash: (u, w, k, S = 5600) => [[u, -200], [u + w, -200], [u + w + (S + 200) * k, S], [u + (S + 200) * k, S]].map(p => [p[0] - 200 * k, p[1]]),
  bez(p0, p1, p2, p3, n = 36) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, a = 1 - t; o.push([a * a * a * p0[0] + 3 * a * a * t * p1[0] + 3 * a * t * t * p2[0] + t * t * t * p3[0], a * a * a * p0[1] + 3 * a * a * t * p1[1] + 3 * a * t * t * p2[1] + t * t * t * p3[1]]); } return o; },
  /** lame : épaisseur w(t) autour d'une courbe */
  blade: (pts, w, pw = 1) => ribbon(pts, t => Math.max(2, w * Math.pow(Math.min(1, t * 1.02), pw))),
  claw: (pts, w) => ribbon(pts, t => Math.max(2, w * Math.pow(Math.sin(Math.PI * Math.min(1, .03 + t * .97)), .8) * (.35 + .65 * t) * 1.5)),
  /** bande d'épaisseur constante à angles vifs */
  band(pts, w) {
    const N = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = (q, r) => { const x = r[0] - q[0], y = r[1] - q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, d1 = i ? d(a, p) : d(p, b), d2 = i < pts.length - 1 ? d(p, b) : d1, n1 = [-d1[1], d1[0]], m = [n1[0] - d2[1], n1[1] + d2[0]], q = (m[0] * n1[0] + m[1] * n1[1]) || 1; return [m[0] / q, m[1] / q]; });
    return [...pts.map((p, i) => [p[0] + N[i][0] * w / 2, p[1] + N[i][1] * w / 2]), ...pts.map((p, i) => [p[0] - N[i][0] * w / 2, p[1] - N[i][1] * w / 2]).reverse()];
  },
  shift: (pts, d) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; o.push([pts[i][0] - y / l * d, pts[i][1] + x / l * d]); } return o; },
  dense(r, st = 45) { const o = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], n = Math.min(120, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / st))); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; },
  slim: rs => rs.map(r => { const s = G.dp(r.concat([r[0]]), .8); s.pop(); return s; }).filter(r => r.length > 2)
};
const ccw = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? r.slice().reverse() : r; };

/** prépare les fonctions de dépliage pour le véhicule courant */
function unwrap(v, R, push) {
  const { L, H, W } = v, sec = sectionTab(v), box = v.id === 'truck', yS = x => topY(v, Math.max(0, Math.min(L, x))), hp = x => halfWidth(v, Math.max(0, Math.min(L, x)));
  const zE = x => box ? hp(x) : Math.max(120, interp(sec, yS(x) - 45) * hp(x)), uF = Math.min(110, L * .03), uR = Math.min(v.rg[1], L * .965);
  const uni = polys => G.union(polys.map(r => ccw(r)));
  const half2 = (rs, f) => uni([...rs.map(r => r.map(p => f(p, 1))), ...rs.map(r => r.map(p => f(p, -1)))]);
  const add = (view, rs, tier, name) => { rs = LV.slim(rs).filter(r => Math.abs(G.area([r])) > 350); if (rs.length) push(view, G.xf(rs, [1, 0, 0, 1, R[view].x, R[view].y]), tier, name); };
  // zone « dessus » exprimée en (u,s)
  const xs = []; for (let x = 0; x <= L; x += 45) xs.push(x); xs.push(L);
  const topReg = [[...xs.map(x => [x, yS(x) - (hp(x) - zE(x)) - 90]), ...xs.slice().reverse().map(x => [x, yS(x) + zE(x) + 1])]];
  const pts = polys => polys.map(r => LV.dense(ccw(r)));
  const c = {
    yS, zE,
    /** formes dépliées. o.end : 'flow' (le capot descend sur la face), 'wrap' (le flanc tourne sur la face), 'none' */
    w(polys, tier, o = {}) {
      const P = uni(polys), nm = o.name || 'Déco';
      if (o.side !== false) { const body = G.inter(P, [G.rect(-5, 0, L + 10, H + 20)]); for (const sd of ['left', 'right']) { if (o.only && o.only !== sd) continue; add(sd, body.map(r => ccw(r.map(p => [sd === 'left' ? p[0] : L - p[0], H - p[1]]))), tier, nm); } }
      if (o.top !== false) add('top', half2(G.inter(pts(P), topReg), (p, k) => [W / 2 + k * Math.max(0, zE(p[0]) - (p[1] - yS(p[0]))), p[0]]), tier, nm);
      const e = o.end || 'flow'; if (e === 'none') return;
      const ends = [['front', uF, -1], ['rear', uR, 1]];
      for (const [vw, u0, dir] of ends) {
        if (o.ends && !o.ends.includes(vw)) continue; const y0 = yS(u0);
        if (e === 'wrap') { const reg = dir < 0 ? G.rect(-W / 2, 0, W / 2 + 1, H) : G.rect(L - 1, 0, W / 2 + 1, H); add(vw, half2(G.inter(P, [reg]), (p, k) => [W / 2 + k * (W / 2 - Math.abs(dir < 0 ? p[0] : p[0] - L)), H - p[1]]), tier, nm); }
        else { const z0 = W / 2, reg = dir < 0 ? G.rect(-H, y0 - 60, H + u0 + 60, z0 + 60) : G.rect(u0 - 60, y0 - 60, H + 60, z0 + 60); add(vw, half2(G.inter(P, [reg]), (p, k) => [W / 2 + k * Math.max(0, z0 - (p[1] - y0)), H - (y0 - Math.abs(p[0] - u0) * Math.sign((p[0] - u0) * dir || 1))]), tier, nm); }
      }
    },
    /** formes (u, z) sur capot / toit / hayon, z = 0 sur l'axe ; non symétrisées */
    t(polys, tier, o = {}) {
      if (v.ws[0] < 350 && o.ends && !o.ends.includes('rear')) return; const P = uni(polys), nm = o.name || 'Déco dessus'; add('top', G.inter(P, [G.rect(0, -W / 2, L, W)]).map(r => ccw(r.map(p => [W / 2 + p[1], p[0]]))), tier, nm); if (o.end === 'none') return;
      for (const [vw, u0, dir] of [['front', uF, -1], ['rear', uR, 1]]) { if (o.ends && !o.ends.includes(vw)) continue; const y0 = yS(u0), reg = dir < 0 ? G.rect(-H, -W / 2, H + u0 + 30, W) : G.rect(u0 - 30, -W / 2, H, W); add(vw, G.inter(P, [reg]).map(r => ccw(r.map(p => [W / 2 + (vw === 'front' ? -p[1] : p[1]), H - (y0 - (p[0] - u0) * dir)]))), tier, nm); }
    },
    /** formes propres à une face : (z, hauteur), symétrisées */
    e(view, polys, tier, name) { add(view, half2(uni(polys), (p, k) => [W / 2 + k * p[0], H - p[1]]), tier, name || 'Déco face'); }
  };
  return c;
}

/* ---------- les styles ---------- */
const NOIR = ['Noir', '#111111'], BLANC = ['Blanc', '#ffffff'], ROUGE = ['Rouge', '#d71920'], BLEU = ['Bleu roi', '#1b4fa3'], JAUNE = ['Jaune', '#ffd400'], ORANGE = ['Orange', '#f47b20'], LIME = ['Vert lime', '#a5d600'], TURQ = ['Turquoise', '#00b7c3'], NUIT = ['Bleu nuit', '#10264f'], ANTH = ['Anthracite', '#2b2f34'];
const LIVERIES = {
  diagonale: {
    name: 'Diagonale WRC', blurb: 'Nez en grand aplat, faisceau de diagonales qui passe par-dessus le toit, arrière sombre.', pal: [ROUGE, NOIR, BLANC], light: 2, dark: 1, panel: true,
    fn(c) {
      const k = .5, a = c.D0 + (c.D1 - c.D0) * .16, U = 5600;
      c.w([[[-1500, -200], [a, -200], [a + (U + 200) * k, U], [-1500, U]]], 0);
      c.w([LV.slash(a + 300, 95, k), LV.slash(a + 470, 45, k)], 0);
      const b = c.D1 + 60; c.w([[[b, -200], [c.L + 2600, -200], [c.L + 2600, U], [b + (U + 200) * k, U]]], 1);
      c.w([LV.slash(b + 190, 60, k), LV.slash(b + 310, 28, k)], 2); c.w([LV.slash(b + 520, 120, k)], 0);
    }
  },
  lames: {
    name: 'Lames', blurb: 'Longues lames effilées qui naissent au phare et s\'ouvrent sur l\'aile arrière. Tendu et rapide.', pal: [ROUGE, NOIR, BLANC], light: 2, dark: 1,
    fn(c) {
      const { L, F, sill, belt } = c, m = belt - sill, e = L + 260;
      const mid = LV.bez([F - 420, sill + m * .74], [c.D0 + 300, sill + m * .62], [c.D1 + 100, sill + m * .18], [e, belt + 110], 60);
      c.w([LV.blade(mid, m * .95, 1.25)], 0, { end: 'wrap', ends: ['rear'] });
      c.w([LV.blade(LV.shift(mid, -m * .30).slice(8), m * .30, 1.5)], 1, { end: 'wrap', ends: ['rear'] });
      c.w([LV.blade(LV.shift(mid, m * .40).slice(16), m * .11, 1.2)], 1, { end: 'wrap', ends: ['rear'] });
      c.w([LV.blade(LV.shift(mid, m * .04).slice(20), m * .10, 1.3)], 2, { end: 'wrap', ends: ['rear'] });
      const h = c.ws0 + 120, z = c.W / 2; for (const s of [1, -1]) {
        c.t([LV.blade(LV.bez([h, s * z * .10], [h * .7, s * z * .14], [h * .35, s * z * .30], [-500, s * z * .62]), z * .52, 1.1)], 0, { ends: ['front'] });
        c.t([LV.blade(LV.bez([h, s * z * .40], [h * .7, s * z * .44], [h * .35, s * z * .56], [-300, s * z * .98]), z * .16, 1.1)], 1, { end: 'none' });
        c.t([LV.blade(LV.bez([c.ws1 - 60, s * z * .10], [c.ws1 + 500, s * z * .13], [c.rg0 - 400, s * z * .2], [c.rg0 + 120, s * z * .34]), z * .42, 1.1)], 0, { end: 'none' });
      }
    }
  },
  chevrons: {
    name: 'Chevrons', blurb: 'Grands chevrons pointés vers l\'avant, dégressifs, qui se referment en V sur le capot et le toit.', pal: [BLEU, JAUNE, BLANC], light: 2, dark: 0, panel: true,
    fn(c) {
      const s0 = c.sill + (c.belt - c.sill) * .52, k = .85, V = (u, w) => { const f = 2600; return [[u, s0], [u + f * k, s0 + f], [u + w + f * k, s0 + f], [u + w, s0], [u + w + 900 * k, s0 - 900], [u + 900 * k, s0 - 900]]; };
      let u = -c.L * .30; const seq = [[620, 0, 60], [110, 1, 60], [430, 0, 55]]; for (const [w, t, g] of seq) { c.w([V(u, w)], t, { top: false, end: 'none' }); u += w + g; }
      const z = c.W / 2, CV = (a, w) => [[a, 0], [a + z * .75, z], [a + w + z * .75, z], [a + w, 0], [a + w + z * .75, -z], [a + z * .75, -z]]; u = -900; for (const [w, t, g] of [[800, 0, 45], [70, 1, 45], [150, 0, 60], [70, 0, 0]]) { c.t([CV(u, w)], t, { ends: ['front'] }); u += w + g; }
      u = c.D1 - 40; for (const [w, t, g] of [[70, 0, 80], [120, 0, 80], [190, 0, 60], [90, 1, 60], [2600, 0, 0]]) { c.w([V(u, w)], t); u += w + g; }
    }
  },
  fracture: {
    name: 'Fracture', blurb: 'Maillage d\'éclats triangulaires, serré à l\'arrière et qui se disperse vers le nez. Joints nets de 14 mm.', pal: [ORANGE, ANTH, BLANC], light: 2, dark: 1,
    fn(c, rnd) {
      const cs = Math.max(250, c.L * .078), nx = Math.ceil((c.L + 1500) / cs) + 1, ny = Math.ceil(2300 / cs) + 1, P = [];
      for (let j = 0; j <= ny; j++) { P[j] = []; for (let i = 0; i <= nx; i++) P[j][i] = [-750 + (i + (j & 1) * .5) * cs + (rnd() - .5) * cs * .62, -80 + j * cs * .82 + (rnd() - .5) * cs * .5]; }
      const T = [[], [], []]; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const t of (j & 1) ? [[P[j][i], P[j][i + 1], P[j + 1][i + 1]], [P[j][i], P[j + 1][i + 1], P[j + 1][i]]] : [[P[j][i], P[j][i + 1], P[j + 1][i]], [P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]]]) {
        const u = (t[0][0] + t[1][0] + t[2][0]) / 3, s = (t[0][1] + t[1][1] + t[2][1]) / 3, d = (u - (s - 500) * .45) / c.L, q = rnd(); let tier = -1, g = 7;
        if (d > .62) tier = q < .62 ? 0 : 1; else if (d > .40) { tier = q < .50 ? 0 : q < .80 ? 1 : -1; g = 9; } else if (d > .20) { tier = q < .22 ? 0 : q < .34 ? 1 : -1; g = 26; } else if (u < 380) tier = q < .5 ? 0 : q < .72 ? 1 : -1;
        if (tier < 0) continue; T[tier].push(...G.offset([ccw(t)], -g, 'miter'));
      }
      c.w(T[0], 0); c.w(T[1], 1);
    }
  },
  vitesse: {
    name: 'Vitesse', blurb: 'Rangées de traits biseautés : plein à l\'arrière, traits détachés vers l\'avant. Très lisible en mouvement.', pal: [TURQ, NUIT, BLANC], light: 2, dark: 1,
    fn(c, rnd) {
      const rh = 78, g = 16, k = .75, off = [0, 260, 90, 420, 180, 330, 40, 500, 230, 380], A = [], B = [];
      const par = (u0, u1, s) => [[u0, s], [u1, s], [u1 + rh * k, s + rh], [u0 + rh * k, s + rh]];
      for (let r = 0, s = c.sill - 160; s < 2300; r++, s += rh + g) {
        const o = off[(r * 3 + 1) % 10] * c.L / 3700, u0 = c.D1 - 260 + o + (s - 500) * .42, T = r % 4 === 1 ? B : A; T.push(par(u0, c.L + 2500, s)); const l1 = 300 - o * .25, l2 = 130; T.push(par(u0 - 50 - l1, u0 - 50, s)); if (r % 2) (r % 4 === 1 ? A : B).push(par(u0 - 100 - l1 - l2, u0 - 100 - l1, s));
        if (s > c.yS(400) - 80) { const f = 520 - o * .7; T.push(par(-1500, f, s)); T.push(par(f + 50, f + 50 + 170, s)); }
      }
      c.w(A, 0, { end: 'wrap' }); c.w(B, 1, { end: 'wrap' });
    }
  },
  heritage: {
    name: 'Héritage', blurb: 'Trois bandes accolées qui filent au bas de caisse et remontent sur le montant arrière. Intemporel.', pal: [BLEU, ROUGE, ['Bleu ciel', '#56a8dc'], BLANC], light: 3, dark: 0,
    fn(c) {
      const w = Math.max(70, (c.belt - c.sill) * .125), y0 = c.sill + w * 1.9, up = c.belt - w * 1.1, k0 = c.D1 + 40, pl = d => [[-1200, y0 + d], [k0 - d * .42, y0 + d], [k0 + (up - y0) * 1.0 - d * .42, up + d], [c.L + 1500, up + d]];
      [0, 1, 2].forEach(i => c.w([LV.band(pl((1 - i) * (w + 7)), w)], i, { end: 'wrap' }));
      const z = c.W / 2, a = z * .17; [0, 1, 2].forEach(i => c.t([1].map(() => G.rect(-1500, -z * .62 + i * (a + 7), c.L + 3000, a)), i));
    }
  },
  duo: {
    name: 'Deux tons', blurb: 'Partie basse colorée dont la ligne plonge du capot puis enveloppe tout l\'arrière. Double filet.', pal: [BLEU, JAUNE, BLANC], light: 2, dark: 0,
    fn(c) {
      const m = c.belt - c.sill, ln = [[-1300, c.sill + m * .62], ...LV.bez([0, c.sill + m * .62], [c.D0 + 200, c.sill + m * .70], [c.D1 - 300, c.sill + m * .12], [c.D1 + 350, c.sill + m * .62], 40), ...LV.bez([c.D1 + 350, c.sill + m * .62], [c.D1 + 680, c.sill + m * .95], [c.D2 - 200, c.H * .9], [c.D2 + 150, 2700], 40).slice(1)];
      c.w([[...ln, [c.L + 2600, 2700], [c.L + 2600, -300], [-1300, -300]]], 0, { end: 'wrap' });
      c.w([ribbon(LV.shift(ln, 52), () => 46)], 1, { end: 'wrap' }); c.w([ribbon(LV.shift(ln, 104), () => 20)], 0, { end: 'wrap' });
      const z = c.W / 2; for (const s of [1, -1]) { c.t([[[-600, s * z * .12], [-600, s * z * .42], [c.ws0 + 200, s * z * .30], [c.ws0 + 200, s * z * .12]]], 0, { ends: ['front'] }); c.t([[[-600, s * z * .47], [-600, s * z * .53], [c.ws0 + 200, s * z * .38], [c.ws0 + 200, s * z * .34]]], 1, { ends: ['front'] }); }
    }
  },
  griffes: {
    name: 'Griffes', blurb: 'Quatre griffures franches sur l\'aile arrière, trois en travers du capot. Effet maximal, peu de vinyle.', pal: [LIME, NOIR, BLANC], light: 2, dark: 1,
    fn(c) {
      const m = c.belt - c.sill, cl = (i, w, d = 0) => LV.claw(LV.bez([c.D0 + 60 + i * 330 + d, c.sill - 40 + d * .4], [c.D1 - 140 + i * 320 + d, c.sill + m * .22], [c.D1 + 300 + i * 310 + d, c.belt - 60], [c.L - 900 + i * 300 + d, c.H + 330], 46), w);
      c.w([0, 1, 2, 3].map(i => cl(i, 92 - i * 5, 40)), 1, { end: 'none' }); c.w([0, 1, 2, 3].map(i => cl(i, 98 - i * 5)), 0, { end: 'none' });
      const z = c.W / 2, h = c.ws0; for (const [t, d] of [[1, 34], [0, 0]]) c.t([0, 1, 2].map(i => LV.claw(LV.bez([-330 + i * 40 + d, z * (.62 - i * .42)], [h * .25 + d, z * (.42 - i * .42)], [h * .6 + d, z * (.22 - i * .42)], [h + 160 + d, z * (.08 - i * .40)], 40), 125 - i * 12)), t, { ends: ['front'] });
      c.e('rear', [G.rect(0, c.sill + 40, c.W / 2, 90)], 0); c.e('rear', [G.rect(0, c.sill + 142, c.W / 2, 26)], 1);
    }
  },
  damier: {
    name: 'Drapeau', blurb: 'Damier d\'arrivée ondulé qui grossit vers l\'arrière, bordé de deux rubans. Damier repris sur le toit.', pal: [ROUGE, NOIR, BLANC], light: 2, dark: 1,
    fn(c) {
      const m = c.belt - c.sill, u0 = c.D0 - 60, n = 15, rows = 5, len = c.L + 420 - u0, X = i => u0 + len * Math.pow(i / n, 1.45), y = u => c.sill + m * (.36 + .16 * Math.sin((u - u0) / c.L * 6.2)), hh = u => m * (.10 + .20 * Math.pow(Math.max(0, (u - u0) / len), .8)) * 2, A = [];
      const pt = (i, r) => { const u = X(i); return [u + (r / rows - .5) * hh(u) * .5, y(u) + (r / rows - .5) * hh(u)]; };
      for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) if ((i + r) % 2 === 0) { const q = []; for (let t = 0; t <= 4; t++) q.push(pt(i + t / 4, r)); for (let t = 4; t >= 0; t--) q.push(pt(i + t / 4, r + 1)); A.push(q); }
      c.w(A, 1, { end: 'wrap' }); const ed = (r, d) => { const q = []; for (let i = 0; i <= n * 4; i++) { const p = pt(i / 4, r); q.push([p[0], p[1] + d]); } return [[u0 - 620, y(u0) + d * .2], ...q]; };
      c.w([ribbon(ed(rows, 42), t => 10 + 56 * t), ribbon(ed(0, -42), t => 10 + 56 * t)], 0, { end: 'wrap' });
      const z = c.zE((c.ws1 + c.rg0) / 2), q = z * 2 / 8, R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) R.push(G.rect(c.rg0 - 40 - (i + 1) * q, -z + j * q, q, q)); c.t(R, 1, { end: 'none' }); c.t([G.rect(c.rg0 - 75 - 3 * q - 40, -z, 40, z * 2)], 0, { end: 'none' });
      for (const s of [1, -1]) c.t([[[-600, s * 60], [-600, s * 250], [c.ws0 + 200, s * 170], [c.ws0 + 200, s * 60]]], 0, { ends: ['front'] });
    }
  },
  rayons: {
    name: 'Rayons', blurb: 'Rayons qui partent du nez et s\'élargissent sur toute la voiture, toit compris. Rétro et explosif.', pal: [JAUNE, ROUGE, BLANC], light: 2, dark: 1, panel: true,
    fn(c) {
      const o = [-420, c.sill + (c.belt - c.sill) * .42], ray = (a, b, r0 = 0, r1 = 9000) => { const p = (g, r) => [o[0] + Math.cos(g * Math.PI / 180) * r, o[1] + Math.sin(g * Math.PI / 180) * r]; return [p(a, r0), p(a, r1), p(b, r1), p(b, r0)]; };
      c.w([ray(-11, -6.4), ray(-3.2, 1.2), ray(4.6, 9.4), ray(13.2, 18.5), ray(23, 29), ray(34.5, 42), ray(49, 58), ray(67, 79)], 0); c.w([ray(-5.8, -4.0), ray(1.8, 3.4), ray(10.2, 12), ray(19.5, 21.6), ray(30.2, 32.8), ray(43.6, 47)], 1);
    }
  },
  sommets: {
    name: 'Sommets', blurb: 'Deux lignes de crêtes superposées, neiges blanches. Pour les rallyes de montagne.', pal: [BLEU, NUIT, BLANC], light: 2, dark: 1,
    fn(c, rnd) {
      const m = c.belt - c.sill, ridge = (n, b, h, ph) => { const o = []; for (let i = 0; i <= n; i++) { const u = -900 + (c.L + 1800) * i / n + (rnd() - .5) * 90, pk = i % 2 ? 1 : 0; o.push([u, c.sill + m * (b + pk * h * (.55 + .45 * Math.sin(i * 1.7 + ph) ** 2) + rnd() * .04)]); } return o; }, fill = r => [...r, [c.L + 1000, -300], [-1000, -300]];
      const back = ridge(17, .42, .52, .4), front = ridge(21, .16, .34, 2); c.w([fill(back)], 0, { end: 'wrap' }); c.w([fill(front)], 1, { end: 'wrap' });
      const snow = []; back.forEach((p, i) => { if (i % 2 === 0 || !back[i + 1] || !back[i - 1]) return; const a = back[i - 1], b = back[i + 1], L1 = t => [p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t], R1 = t => [p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t], l = L1(.36), r = R1(.42), w = r[0] - l[0], y = Math.min(l[1], r[1]); snow.push([p, r, [r[0] - w * .2, y + 26], [r[0] - w * .38, y - 22], [r[0] - w * .58, y + 34], [r[0] - w * .78, y - 6], l]); }); c.w(snow, 2, { end: 'wrap', name: 'Neige' });
      const z = c.W / 2, hr = (n, b, h) => { const o = []; for (let i = 0; i <= n; i++) o.push([b + (i % 2 ? h * (.7 + .3 * rnd()) : 0), -z + 2 * z * i / n]); return [...o, [-900, z], [-900, -z]]; }; c.t([hr(10, c.ws0 * .18, c.ws0 * .34)], 0, { ends: [] }); c.t([hr(12, c.ws0 * .05, c.ws0 * .22)], 1, { ends: [] });
    }
  },
  nezqueue: {
    name: 'Nez & queue', blurb: 'Avant et arrière en couleur, portières claires pour le numéro, filets francs. Esprit Super 1600.', pal: [JAUNE, NOIR, BLANC], light: 2, dark: 1, panel: true,
    fn(c) {
      const S = (u, d) => [...LV.bez([u - 60 + d, -250], [u + 260 + d, 250], [u - 150 + d, 620], [u + 330 + d, 1150], 40), [u + 900 + d, 2600]], a = c.D0 + 90, b = c.D1 + 330;
      c.w([[...S(a, 0), [-1600, 2600], [-1600, -250]]], 0); c.w([ribbon(S(a, 58), () => 62)], 1); c.w([ribbon(S(a, 128), () => 22)], 0);
      c.w([[...S(b, 0), [c.L + 2600, 2600], [c.L + 2600, -250]]], 0); c.w([ribbon(S(b, -58), () => 62)], 1); c.w([ribbon(S(b, -128), () => 22)], 0); c.w([ribbon(S(b, 330), () => 120), ribbon(S(b, 450), () => 40)], 1);
    }
  },
  sobre: {
    name: 'Sobre Groupe N', blurb: 'Une ligne de caisse tendue, un accent sur le montant et le nez. Rapide à poser, économique.', pal: [ROUGE, NOIR, BLANC], light: 2, dark: 1,
    fn(c) {
      const m = c.belt - c.sill, y = c.sill + m * .17, w = m * .20, k = c.D1 + 200; c.w([LV.band([[-1200, y], [k, y], [k + 330, y + 330], [c.L + 1200, y + 330]], w)], 0, { end: 'wrap' }); c.w([LV.band([[-1200, y + w * .80], [k - w * .33, y + w * .80], [k + 330 - w * .33, y + 330 + w * .80], [c.L + 1200, y + 330 + w * .80]], w * .28)], 1, { end: 'wrap' });
      const z = c.W / 2; c.t([[[-500, z * .20], [-500, z * .62], [c.ws0 + 200, z * .40], [c.ws0 + 200, z * .20]]], 0, { ends: ['front'] }); c.t([[[-500, z * .69], [-500, z * .77], [c.ws0 + 200, z * .53], [c.ws0 + 200, z * .47]]], 1, { ends: ['front'] });
    }
  },
  camion: {
    name: 'Pro / camion', blurb: 'Grande vague et lettrage de société : utilitaires, camions, assistance.', pal: [BLEU, ORANGE, BLANC], light: 2, dark: 0,
    fn(c) {
      const big = c.v.id === 'truck' || c.v.id === 'van', x0 = big ? c.D2 : c.D0, ref = big ? c.H * .5 : c.belt, m = ref - c.sill;
      const ln = [[-900, c.sill + m * .25], ...LV.bez([0, c.sill + m * .25], [c.L * .35, c.sill + m * .05], [c.L * .55, c.sill + m * .95], [c.L * .78, c.sill + m * .62], 40), ...LV.bez([c.L * .78, c.sill + m * .62], [c.L * .88, c.sill + m * .48], [c.L * .95, c.sill + m * .7], [c.L + 900, c.sill + m * 1.3], 30).slice(1)], u = m * .1;
      c.w([[...ln, [c.L + 900, -300], [-900, -300]]], 0, { end: 'wrap' }); c.w([ribbon(LV.shift(ln, u * .9), () => u)], 1, { end: 'wrap' }); c.w([ribbon(LV.shift(ln, u * 1.9), () => u * .4)], 0, { end: 'wrap' });
      if (big) { const xc = x0 + (c.L - x0) / 2; c.sideText(xc, c.H * .30, c.name || 'VOTRE SOCIÉTÉ', 'Anton', c.H * .11, 6, 8, 0, (c.L - x0) * .84); c.sideText(xc, c.H * .40, c.sub || 'TRANSPORT · LOGISTIQUE', 'RussoOne', c.H * .036, 10, 8, 1, (c.L - x0) * .7); }
    }
  }
};
