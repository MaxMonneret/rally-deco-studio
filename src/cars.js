/* ===== cars.js : Clio 2 RS et Saxo VTS relevées point par point sur des photos de profil + versions F2000 =====
 * Cotes hors-tout d'après fiches publiques, contours lus sur photo (quelques centimètres d'écart possibles) : pour une découpe au mm, importer le plan réel.
 * Points en (x depuis l'avant, hauteur) pour le profil, (z depuis l'axe, hauteur) pour les faces.
 */
'use strict';
const RED = '#8f1319', LAMP = '#dfe3e6', DARK = '#2b2f34', PLATE = '#dfe3e6';
/** simplification Douglas-Peucker d'un contour fermé (gomme les marches d'escalier d'un tracé extrait d'image) */
const simp = (r, e) => {
  const f = p => { if (p.length < 3) return p; const a = p[0], b = p[p.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let m = 0, k = 0; for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l; if (d > m) { m = d; k = i; } } return m > e ? [...f(p.slice(0, k + 1)).slice(0, -1), ...f(p.slice(k))] : [a, b]; };
  let k = 0; r.forEach((p, i) => { if (Math.hypot(p[0] - r[0][0], p[1] - r[0][1]) > Math.hypot(r[k][0] - r[0][0], r[k][1] - r[0][1])) k = i; }); return [...f(r.slice(0, k + 1)).slice(0, -1), ...f([...r.slice(k), r[0]]).slice(0, -1)];
};
const roundPoly = (p, r) => { const o = G.offset(G.offset([p], -r), r); return o.length ? o[0].map(q => q.map(Math.round)) : p; };
/** influence d'une aile élargie : 1 autour de la roue, 0 au-delà */
const flareAt = (v, x, y) => { if (!v.flare) return 0; let k = 0; for (const w of v.wheels) { const d = Math.hypot(x - w.x, Math.max(0, y - w.r)), a = w.ar; const t = Math.max(0, Math.min(1, (a + 135 - d) / 100)); k = Math.max(k, t * t * (3 - 2 * t)); } return v.flare * k; };
/** contour d'une face d'après la section */
function faceBody(v, front) {
  const w = v.wheels[front ? 0 : 1], hw = v.W / 2 - (v.flare || 0), R = [], n = 60, y0 = Math.min(v.clear, ...v.sil.side.filter(p => front ? p[0] < w.x - w.ar : p[0] > w.x + w.ar).map(p => p[1]));
  for (let i = 0; i <= n; i++) { const y = y0 + (v.H - y0) * i / n; R.push([Math.max(interp(v.sil.section, y) * hw + flareAt(v, w.x, y), 5), v.H - y]); }
  return [[...R.map(p => [v.W / 2 + p[0], p[1]]), ...R.slice().reverse().map(p => [v.W / 2 - p[0], p[1]])].map(p => p.map(Math.round))];
}
/** vitres du dessus : celles de la 106, recalées sur les repères du véhicule */
function topGlass(v) {
  const m = VEHICLES.p106, X = [[0, 0], [m.ws[0], v.ws[0]], [m.ws[1], v.ws[1]], [m.door[1], v.door[1]], [m.rg[0], v.rg[0]], [m.rg[1], v.rg[1]], [m.L, v.L]], f = v.flare || 0, k = (v.W - 2 * f) / m.W;
  return m._gt.map(r => r.map(p => [Math.round(p[0] * k + f), Math.round(interp(X, p[1]))]));
}
/** véhicule relevé sur photo de profil : d.cv convertit les pixels (x, y) de la photo en mm (x depuis l'avant, hauteur) */
function makeCar(d) {
  const { L, H, W } = d, mm = rs => rs.map(d.cv), up = mm(d.up), low = mm(d.low);
  const v = { name: d.name, L, H, W, smooth: 0, clear: d.clear, frontBot: low[low.length - 1][1], rearBot: low[0][1], top: up, plan: d.plan, belt: d.belt, hood: d.hood, ws: d.ws, rg: d.rg, door: d.door, glass: [], spokes: d.spokes, lip: true, mirror: d.mirror, wheels: d.wheels.map(x => ({ x, r: d.r, ar: d.ar, ay: 10 })), shape: d.shape };
  v.sil = { side: [...up, ...low], section: d.section, own: true, glass: {}, body: {}, det: {}, lines: {} };
  v.spec = JSON.parse(JSON.stringify({ glass: d.glass.map(mm), fs: d.fs, rs: d.rs, front: d.front, rear: d.rear, side: d.side.map(o => ({ c: o.c, kit: o.kit, p: o.p.map(mm) })), lines: d.lines.map(mm), fl: d.fl, rl: d.rl, cap: d.cap }));
  v.fin = finishCar; return v;
}
/** calcule les 5 vues (vitres, optiques, joints) ; les optiques du dessus sont projetées depuis la face sur le volume 3D */
function finishCar(v) {
  const { L, H, W, spec: s } = v, dr = v.dr || 0, kit = !!v.flare, sd = p => p.map(q => [Math.round(q[0]), Math.round(H - q[1] + dr)]), mir = rs => rs.map(r => r.map(p => [L - p[0], p[1]]));
  const both = (p, m) => { const a = p.map(q => [W / 2 + q[0], H - q[1] + dr]); return m === 0 ? [a] : [a, p.map(q => [W / 2 - q[0], H - q[1] + dr])]; }, R = (p, r = 10) => roundPoly(p, r), S = v.sil;
  const gl = s.glass.map(p => R(sd(p), 24)); S.glass = { left: gl, right: mir(gl) };
  for (const [k, g] of [['front', s.fs], ['rear', s.rs]]) S.glass[k] = [R([...g.map(q => [W / 2 + q[0], H - q[1] + dr]), ...g.slice().reverse().map(q => [W / 2 - q[0], H - q[1] + dr])], 26)];
  S.glass.top = topGlass(v); S.body.front = faceBody(v, true); S.body.rear = faceBody(v, false); S.det.top = [];
  const ok = o => !(kit && o.kit === 0) && !(!kit && o.kit === 1);
  for (const k of ['front', 'rear']) S.det[k] = s[k].filter(ok).map(o => {
    const rs = o.o ? [G.circle(W / 2 + o.o[0], H - o.o[1] + dr, o.o[2], 32), G.circle(W / 2 - o.o[0], H - o.o[1] + dr, o.o[2], 32)] : both(o.p, o.m).map(p => R(p, o.rd));
    const src = o.o ? G.circle(o.o[0], o.o[1], o.o[2], 24) : o.p;
    if (o.top) { const t = LV.dense(src, 40).map(q => [Math.min(s.cap, surfX(v, q[1] - dr, q[0], true)), q[0]]); S.det.top.push({ c: o.c, n: o.n, r: G.union([ccw(t.map(q => [W / 2 + q[1], q[0]])), ccw(t.map(q => [W / 2 - q[1], q[0]]))]) }); }
    return { c: o.c, n: o.n, r: rs };
  });
  const L1 = s.side.filter(ok).map(o => ({ c: o.c, r: o.p.map(p => R(sd(p), 10)) })); S.det.left = L1; S.det.right = L1.map(o => ({ c: o.c, r: mir(o.r) }));
  const sl = s.lines.map(sd); S.lines = { left: sl, right: mir(sl), front: s.fl.flatMap(p => both(p)), rear: s.rl.flatMap(p => both(p)) };
  const z = W / 2 - (v.flare || 0), x0 = v.ws[0], hood = [[0, 1], [z * .55, 1.1], [z * .80, 2.4], [z * .87, x0 / 95]].map(q => [q[0], q[1] * 105]); S.lines.top = [hood.map(q => [W / 2 + q[0], q[1]]), hood.map(q => [W / 2 - q[0], q[1]])];
  if (kit) S.det.top.push(kitVents(v));
}
const kitVents = v => { const y = v.ws[0] * .56, c = v.W / 2; return { c: DARK, r: [-1, 1].map(s => roundPoly([[c + s * 130, y], [c + s * 390, y + 45], [c + s * 380, y + 105], [c + s * 130, y + 65]], 12)) }; };
/** version F2000 / kit : ailes élargies, caisse abaissée, bouclier plongeant, ouïes de capot, becquet, jantes blanches */
function f2000(b, name, o = {}) {
  const fl = o.flare ?? 62, dr = o.drop ?? 30, v = JSON.parse(JSON.stringify(b, (k, x) => k[0] === '_' ? undefined : x)), dn = p => [p[0], p[1] - dr];
  Object.assign(v, { name, W: b.W + 2 * fl, H: b.H - dr, flare: fl, dr, clear: b.clear - dr, belt: b.belt - dr, hood: b.hood - dr, frontBot: b.frontBot - dr, rearBot: b.rearBot - dr, wing: true, lip: false, rim: 'white', spokes: 16 }); if (v.mirror) v.mirror[1] -= dr;
  v.top = b.top.map(dn); v.wheels.forEach(w => { w.r = o.r || 305; w.ar = Math.round(w.r * 1.13); w.ay = 14; });
  const F = v.wheels[0].x - v.wheels[0].ar; v.sil.side = b.sil.side.map(p => { const q = dn(p); return p[1] < b.clear + 120 && p[0] < F ? [Math.round(p[0] * .8), Math.max(95, q[1] - 45)] : q; });
  v.sil.section = b.sil.section.map(p => [p[0] - dr, p[1]]);
  if (b.fin) { v.fin = b.fin; return v; }
  const sh = rs => rs.map(r => r.map(p => [p[0] + fl, p[1]])); for (const k of ['top', 'front', 'rear']) { v.sil.glass[k] = sh(v.sil.glass[k]); (v.sil.det[k] || []).forEach(d => { d.r = sh(d.r); }); }
  v.sil.body.front = faceBody(v, true); v.sil.body.rear = faceBody(v, false); (v.sil.det.top = v.sil.det.top || []).push(kitVents(v)); return v;
}
/** px -> mm : les porte-à-faux, plus loin de l'objectif, sont rétablis à leur vraie longueur */
const photoScale = (xf, dir, k, wb, of, or, ofm, orm, gy, ky) => p => {
  let d = (p[0] - xf) * dir * k; if (d < 0) d *= 1 + (of / ofm - 1) * Math.min(1, -d / ofm); else if (d > wb) { const e = d - wb; d = wb + e * (1 + (or / orm - 1) * Math.min(1, e / orm)); }
  return [Math.max(0, Math.min(of + wb + or, Math.round(of + d))), Math.round((gy(p[0]) - p[1]) * ky)];
};
const MESH = '#3d434a', CHROME = '#f3f6f8', BLACK = '#1b1d20', AMBER = '#ef8a26';
const ribs = (z0, z1, y0, y1, st) => { const o = []; for (let z = z0; z < z1; z += st) o.push([[z, y0], [z + 6, y0], [z + 6, y1], [z, y1]]); return o.map(p => ({ c: MESH, n: 1, rd: 0, p })); };

(() => {
  const PL = y => [[-260, y], [260, y], [260, y + 110], [-260, y + 110]];
  // 106 S16 : silhouette et vitres du plan, optiques / boucliers / joints repris sur photos de face et de profil
  const p = VEHICLES.p106, hy = r => simp(r, 7).map(q => [q[0], p.H - q[1]]); p.name = 'Peugeot 106 S16';
  Object.assign(p, { lip: true, mirror: [1390, 925], fin: finishCar }); p.sil.own = true; p.sil.lines = {}; p._gt = p.sil.glass.top.map(r => roundPoly(simp(r, 9), 14)); // à lire avant que finishCar ne remplace les vitres
  p.spec = JSON.parse(JSON.stringify({ cap: 275, glass: p.sil.glass.left.filter(r => Math.min(...r.map(q => q[0])) > 1200).map(hy),
    fs: [[0, 963], [217, 963], [672, 951], [628, 1105], [561, 1232], [507, 1308], [449, 1326], [0, 1340]], rs: [[0, 929], [198, 929], [616, 951], [569, 1120], [511, 1233], [470, 1262], [217, 1280], [0, 1283]],
    lines: [[[1365, 905], [1285, 862], [1262, 600], [1272, 345], [1312, 300], [2275, 300], [2306, 345], [2312, 600], [2306, 905], [2300, 1290]], [[2205, 755], [2212, 798], [2292, 798], [2292, 752], [2205, 755]], [[285, 752], [600, 838], [985, 912]], [[1070, 272], [2760, 272]], [[2400, 915], [3080, 930]], [[3470, 610], [3470, 668]]],
    side: [{ c: LAMP, p: [[[89, 628], [100, 665], [138, 700], [196, 726], [266, 738], [268, 700], [256, 652], [236, 630]]] }, { c: RED, p: [[[3462, 792], [3605, 802], [3636, 770], [3641, 668], [3455, 668]]] }, { c: AMBER, p: [[[1085, 622], [1150, 622], [1150, 652], [1085, 652]]] },
      { c: BLACK, kit: 0, p: [[[4, 600], [326, 600], [334, 500], [12, 500]], [[1058, 575], [2776, 575], [2768, 512], [1066, 512]], [[3500, 600], [3672, 600], [3672, 500], [3496, 500]]] }],
    front: [{ c: BLACK, kit: 0, m: 0, rd: 6, p: [[-785, 500], [-785, 600], [785, 600], [785, 500]] },
      { c: LAMP, top: 1, rd: 12, p: [[368, 652], [374, 672], [425, 708], [505, 738], [600, 752], [726, 756], [745, 735], [745, 655], [720, 648], [400, 646]] }, { c: '#8d979f', n: 1, top: 1, o: [560, 696, 44] }, { c: CHROME, n: 1, top: 1, o: [560, 696, 35] }, { c: AMBER, n: 1, top: 1, rd: 6, p: [[682, 658], [678, 744], [724, 746], [734, 730], [734, 662]] },
      { c: BLACK, m: 0, top: 1, rd: 8, p: [[-350, 640], [-345, 676], [345, 676], [350, 640]] }, { c: LAMP, m: 0, top: 1, rd: 14, p: [[-46, 628], [-60, 706], [60, 706], [46, 628]] }, { c: BLACK, n: 1, m: 0, rd: 8, p: [[-30, 640], [-40, 694], [40, 694], [30, 640]] },
      { c: BLACK, m: 0, rd: 18, p: [[-420, 330], [-462, 452], [462, 452], [420, 330]] }, ...ribs(-420, 420, 340, 444, 60).map(o => ({ ...o, m: 0 })), { c: BLACK, n: 1, o: [592, 395, 58] }, { c: CHROME, n: 1, o: [592, 395, 45] }, { c: PLATE, m: 0, rd: 6, p: PL(488) }],
    rear: [{ c: BLACK, kit: 0, m: 0, rd: 6, p: [[-780, 500], [-780, 600], [780, 600], [780, 500]] }, { c: RED, rd: 14, p: [[750, 806], [558, 796], [481, 743], [461, 668], [750, 668]] }, { c: '#7d1519', n: 1, rd: 3, p: [[468, 712], [470, 719], [750, 719], [750, 712]] }, { c: '#e9dfe0', n: 1, rd: 6, p: [[500, 678], [506, 706], [590, 706], [590, 678]] }, { c: BLACK, m: 0, rd: 10, p: [[-560, 240], [-575, 300], [575, 300], [560, 240]] }, { c: PLATE, m: 0, rd: 6, p: PL(478) }],
    fl: [[[0, 612], [350, 612], [368, 646]]], rl: [[[0, 612], [445, 614], [461, 668]], [[481, 748], [585, 812], [640, 945]], [[0, 330], [600, 330]]] }));
  const saxo = makeCar({
    name: 'Citroën Saxo VTS', L: 3737, H: 1360, W: 1600, clear: 173, belt: 845, hood: 850, r: 288, ar: 335, spokes: 6, cap: 330, wheels: [767, 3152], ws: [1161, 1790], rg: [3226, 3580], door: [1171, 2349, 3000], mirror: [1320, 885],
    cv: photoScale(996, -1, 3.31, 2385, 767, 585, 655, 501, () => 758, 3.33),
    up: [[1194, 627], [1191, 618], [1177, 609], [1172, 597], [1158, 570], [1140, 553], [1106, 541], [1060, 530], [991, 515], [917, 501], [877, 497], [854, 477], [813, 440], [760, 402], [718, 374], [690, 360], [640, 352], [560, 350], [480, 350], [420, 354], [360, 361], [310, 372], [281, 390], [233, 430], [181, 467], [161, 481], [150, 498], [144, 518], [141, 535], [141, 577], [127, 581], [124, 591]],
    low: [[126, 610], [133, 638], [147, 667], [158, 675], [184, 685], [375, 706], [880, 706], [1090, 700], [1150, 697], [1181, 692], [1187, 667], [1192, 641]],
    plan: [[0, 330], [14, 480], [45, 590], [110, 670], [220, 728], [400, 768], [700, 795], [1000, 800], [2800, 800], [3250, 788], [3480, 765], [3620, 730], [3690, 665], [3722, 560], [3737, 420]],
    section: [[173, .95], [300, .985], [420, 1], [640, .998], [800, .975], [850, .95], [900, .925], [1050, .855], [1200, .775], [1265, .735], [1310, .665], [1340, .54], [1360, .12]],
    glass: [[[547, 382], [684, 385], [704, 391], [760, 432], [815, 473], [851, 507], [850, 517], [813, 515], [541, 503]], [[518, 382], [395, 384], [361, 390], [338, 404], [307, 441], [291, 475], [297, 490], [321, 496], [378, 499], [515, 503]]],
    fs: [[0, 850], [400, 862], [645, 895], [600, 1040], [540, 1190], [486, 1290], [250, 1308], [0, 1312]], rs: [[0, 912], [420, 918], [590, 940], [552, 1090], [488, 1240], [250, 1258], [0, 1262]],
    lines: [[[871, 508], [876, 524], [874, 604], [867, 672], [853, 686], [535, 677], [524, 658], [517, 604], [518, 504]], [[375, 680], [535, 681]], [[853, 689], [896, 690]], [[241, 497], [250, 495], [258, 499], [260, 506], [257, 513], [250, 515], [242, 512], [240, 505], [241, 497]], [[535, 521], [535, 550], [508, 551], [507, 521], [535, 521]], [[333, 378], [233, 456], [196, 500], [186, 530]], [[1111, 606], [1094, 612]], [[917, 597], [359, 579], [378, 603], [903, 618]]],
    side: [{ c: LAMP, p: [[[1122, 551], [1140, 554], [1157, 566], [1171, 596], [1150, 592], [1130, 575]]] }, { c: RED, p: [[[144, 530], [193, 533], [194, 572], [181, 580], [143, 578]]] }, { c: '#e9dfe0', p: [[[146, 532], [170, 533], [168, 548], [146, 548]]] }, { c: BLACK, kit: 0, p: [[[126, 581], [193, 577], [178, 593], [158, 609], [126, 610]], [[1111, 606], [1177, 610], [1192, 620], [1193, 638], [1140, 638]], [[359, 579], [917, 597], [903, 618], [378, 603]]] }],
    front: [
      { c: BLACK, kit: 0, m: 0, rd: 4, p: [[-780, 402], [-780, 490], [780, 490], [780, 402]] },
      { c: LAMP, top: 1, rd: 20, p: [[392, 572], [400, 612], [470, 655], [600, 678], [715, 672], [765, 632], [752, 566], [640, 545], [480, 550]] }, { c: '#8d979f', n: 1, top: 1, o: [500, 604, 42] }, { c: CHROME, n: 1, top: 1, o: [500, 604, 33] }, { c: '#8d979f', n: 1, top: 1, o: [610, 612, 46] }, { c: CHROME, n: 1, top: 1, o: [610, 612, 36] }, { c: AMBER, n: 1, top: 1, rd: 8, p: [[690, 575], [690, 650], [745, 632], [735, 580]] },
      { c: BLACK, m: 0, top: 1, rd: 16, p: [[-270, 598], [-240, 640], [240, 640], [270, 598], [180, 578], [-180, 578]] }, { c: CHROME, n: 1, m: 0, rd: 0, p: [[-262, 606], [-262, 611], [262, 611], [262, 606]] },
      { c: BLACK, m: 0, rd: 16, p: [[-375, 262], [-402, 372], [402, 372], [375, 262]] }, { c: BLACK, rd: 16, p: [[492, 272], [486, 356], [672, 356], [655, 280]] }, { c: CHROME, n: 1, rd: 12, p: [[512, 288], [508, 340], [645, 340], [634, 294]] }, ...ribs(-375, 375, 270, 364, 42).map(o => ({ ...o, m: 0 })), { c: PLATE, m: 0, rd: 6, p: PL(392) }],
    rear: [{ c: BLACK, kit: 0, m: 0, rd: 4, p: [[-775, 500], [-780, 592], [780, 592], [775, 500]] }, { c: RED, rd: 14, p: [[498, 604], [488, 660], [512, 752], [700, 764], [768, 735], [778, 604]] }, { c: '#e9dfe0', n: 1, rd: 8, p: [[640, 700], [640, 748], [745, 736], [758, 700]] }, { c: '#7d1519', n: 1, rd: 4, p: [[505, 648], [507, 654], [772, 654], [773, 648]] }, { c: PLATE, m: 0, rd: 6, p: PL(640) }],
    fl: [[[0, 560], [370, 552], [392, 572]], [[392, 612], [470, 660], [600, 684]], [[0, 520], [780, 520]]], rl: [[[0, 626], [480, 620], [500, 760], [640, 930], [560, 1250], [300, 1290], [0, 1294]], [[0, 770], [300, 770], [320, 630]], [[0, 330], [600, 330]]]
  });
  const clio = makeCar({
    name: 'Renault Clio 2 RS', L: 3812, H: 1410, W: 1640, clear: 192, belt: 890, hood: 905, r: 298, ar: 352, spokes: 12, cap: 385, wheels: [705, 3178], ws: [1113, 1765], rg: [3345, 3570], door: [1100, 2340, 3030], mirror: [1355, 975],
    cv: photoScale(265.7, 1, 3.181, 2473, 705, 634, 622, 560, x => 736 - (x - 265) * .0103, 3.23),
    up: [[70, 596], [72, 578], [80, 566], [91, 544], [103, 523], [123, 503], [166, 482], [231, 464], [300, 451], [354, 442], [394, 430], [465, 376], [507, 347], [564, 317], [604, 306], [650, 300], [701, 297], [793, 294.5], [855, 295], [916, 301], [1001, 307], [1036, 311], [1081, 320], [1101, 329], [1121, 354], [1141, 386], [1156, 420], [1165, 437], [1179, 452], [1192, 480], [1196, 526], [1216, 536], [1219, 549]],
    low: [[1219, 589], [1209, 611], [1197, 637], [1147, 645], [938, 660], [855, 666], [450, 674], [380, 676], [160, 672], [83, 671], [77, 640], [71, 617]],
    plan: [[0, 260], [14, 430], [42, 560], [95, 660], [190, 738], [340, 785], [600, 812], [950, 820], [2850, 820], [3250, 812], [3500, 790], [3640, 752], [3730, 690], [3785, 580], [3812, 420]],
    section: [[192, .945], [320, .985], [440, 1], [680, .999], [840, .985], [900, .955], [950, .925], [1070, .862], [1210, .785], [1310, .715], [1360, .64], [1392, .50], [1410, .12]],
    glass: [[[417, 466], [437, 440], [450, 419], [501, 383], [553, 349], [599, 329], [644, 322], [753, 322], [765, 331], [761, 377], [750, 437], [730, 449], [507, 464]], [[800, 317], [933, 326], [1007, 332], [1030, 337], [1036, 349], [1034, 414], [1024, 429], [944, 437], [830, 446], [790, 447]]],
    fs: [[0, 945], [420, 955], [662, 985], [624, 1100], [566, 1240], [512, 1335], [280, 1360], [0, 1366]], rs: [[0, 936], [420, 938], [606, 952], [562, 1100], [496, 1315], [300, 1338], [0, 1342]],
    lines: [[[394, 434], [380, 469], [379, 560], [382, 612], [403, 634], [700, 632], [735, 627], [753, 611], [762, 580], [770, 554], [781, 503], [790, 446]], [[694, 500], [702, 491], [742, 490], [750, 500], [740, 511], [702, 511], [694, 500]], [[450, 577], [765, 567]], [[785, 566], [907, 556]], [[1101, 332], [1138, 386], [1152, 430], [1139, 443]], [[1153, 528], [1130, 527]], [[166, 484], [150, 530], [136, 552], [118, 600]], [[346, 511], [366, 511], [366, 519], [346, 519], [346, 511]], [[414, 662], [900, 645]]],
    side: [{ c: LAMP, p: [[[82, 566], [94, 540], [114, 509], [140, 492], [166, 485], [163, 503], [146, 537], [134, 546], [103, 549]]] }, { c: AMBER, p: [[[140, 497], [161, 489], [158, 502], [143, 526], [133, 532]]] }, { c: RED, p: [[[1139, 443], [1163, 439], [1180, 455], [1193, 484], [1195, 526], [1153, 527], [1150, 480]]] }, { c: BLACK, p: [[[87, 611], [120, 611], [109, 646], [94, 646]]] }],
    front: [
      { c: LAMP, top: 1, rd: 18, p: [[418, 596], [430, 650], [492, 732], [572, 805], [660, 834], [735, 800], [775, 720], [790, 625], [775, 588], [600, 580]] }, { c: '#8d979f', n: 1, top: 1, o: [508, 650, 46] }, { c: CHROME, n: 1, top: 1, o: [508, 650, 36] }, { c: '#8d979f', n: 1, top: 1, o: [622, 690, 64] }, { c: CHROME, n: 1, top: 1, o: [622, 690, 52] }, { c: AMBER, n: 1, top: 1, rd: 10, p: [[630, 772], [655, 818], [722, 790], [756, 725], [712, 735]] },
      { c: BLACK, top: 1, rd: 12, p: [[88, 588], [104, 694], [420, 690], [416, 640], [402, 588]] }, ...ribs(112, 402, 594, 684, 26),
      { c: BLACK, n: 1, m: 0, rd: 0, p: [[-560, 560], [-560, 572], [560, 572], [560, 560]] }, { c: BLACK, m: 0, rd: 18, p: [[-440, 268], [-478, 390], [478, 390], [440, 268]] }, ...ribs(-440, 440, 276, 382, 30).map(o => ({ ...o, m: 0 })), { c: BLACK, rd: 22, p: [[512, 288], [500, 392], [688, 410], [712, 382], [690, 300]] }, { c: CHROME, n: 1, o: [594, 350, 40] }, { c: PLATE, m: 0, rd: 6, p: PL(392) }],
    rear: [{ c: RED, rd: 14, p: [[562, 652], [606, 730], [648, 826], [662, 930], [700, 958], [738, 922], [768, 850], [780, 770], [786, 654]] }, { c: '#efe6e6', n: 1, o: [690, 800, 34] }, { c: BLACK, m: 0, rd: 10, p: [[-620, 424], [-630, 456], [630, 456], [620, 424]] }, { c: PLATE, m: 0, rd: 6, p: PL(690) }],
    fl: [[[0, 576], [418, 576]], [[0, 725], [425, 712], [492, 750], [572, 818]], [[0, 230], [700, 240]]], rl: [[[562, 652], [470, 634], [0, 630]], [[652, 950], [662, 935]], [[0, 660], [310, 662], [326, 690], [326, 800], [300, 818], [0, 818]], [[0, 500], [800, 505]], [[534, 1330], [300, 1356], [0, 1362]]]
  });
  const old = Object.assign({}, VEHICLES); for (const k in VEHICLES) delete VEHICLES[k];
  Object.assign(VEHICLES, { p106: old.p106 }); // topGlass s'appuie dessus
  Object.assign(VEHICLES, { p106f: f2000(p, 'Peugeot 106 F2000 (kit large)'), saxo, saxof: f2000(saxo, 'Citroën Saxo F2000 (kit large)'), clio, cliof: f2000(clio, 'Renault Clio 2 RS F2000 (kit large)', { r: 312 }) });
  for (const k in old) if (k !== 'p106') VEHICLES[k] = old[k];
})();
