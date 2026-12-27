/* ===== cars.js : voitures de rallye dessinées à la main (Clio 2 RS, Saxo VTS) + versions F2000 =====
 * Cotes hors-tout d'après fiches publiques ; formes redessinées (pas un relevé) : pour une découpe au mm, importer le plan réel.
 * Points en (x depuis l'avant, hauteur) pour le profil, (z depuis l'axe, hauteur) pour les faces.
 */
'use strict';
const RED = '#b3262b', LAMP = '#dfe3e6', DARK = '#2b2f34', PLATE = '#dfe3e6';
const roundPoly = (p, r) => { const o = G.offset(G.offset([p], -r), r); return o.length ? o[0].map(q => q.map(Math.round)) : p; };
/** influence d'une aile élargie : 1 autour de la roue, 0 au-delà */
const flareAt = (v, x, y) => { if (!v.flare) return 0; let k = 0; for (const w of v.wheels) { const d = Math.hypot(x - w.x, Math.max(0, y - w.r)), a = w.ar; const t = Math.max(0, Math.min(1, (a + 210 - d) / 150)); k = Math.max(k, t * t * (3 - 2 * t)); } return v.flare * k; };
/** contour d'une face d'après la section */
function faceBody(v, front) {
  const w = v.wheels[front ? 0 : 1], hw = v.W / 2 - (v.flare || 0), R = [], n = 60, y0 = Math.min(v.clear, ...v.sil.side.filter(p => front ? p[0] < w.x - w.ar : p[0] > w.x + w.ar).map(p => p[1]));
  for (let i = 0; i <= n; i++) { const y = y0 + (v.H - y0) * i / n; R.push([Math.max(interp(v.sil.section, y) * hw + flareAt(v, w.x, y), 5), v.H - y]); }
  return [[...R.map(p => [v.W / 2 + p[0], p[1]]), ...R.slice().reverse().map(p => [v.W / 2 - p[0], p[1]])].map(p => p.map(Math.round))];
}
/** vitres du dessus : celles de la 106, recalées sur les repères du véhicule */
function topGlass(v) {
  const m = VEHICLES.p106, X = [[0, 0], [m.ws[0], v.ws[0]], [m.ws[1], v.ws[1]], [m.door[1], v.door[1]], [m.rg[0], v.rg[0]], [m.rg[1], v.rg[1]], [m.L, v.L]], k = v.W / m.W;
  return m.sil.glass.top.map(r => r.map(p => [Math.round(p[0] * k), Math.round(interp(X, p[1]))]));
}
function makeCar(d) {
  const { L, H, W } = d, up = d.up, v = { name: d.name, L, H, W, smooth: 0, clear: d.clear, frontBot: d.low[d.low.length - 1][1], rearBot: d.low[0][1], top: up, plan: d.plan, belt: d.belt, hood: d.hood, ws: d.ws, rg: d.rg, door: d.door, glass: [], wheels: d.wheels.map(x => ({ x, r: d.r, ar: Math.round(d.r * 1.2), ay: 14 })) };
  const side = p => p.map(q => [q[0], H - q[1]]), mir = rs => rs.map(r => r.map(p => [L - p[0], p[1]])), face = p => [p.map(q => [W / 2 + q[0], H - q[1]]), p.map(q => [W / 2 - q[0], H - q[1]])], box = (z0, y0, z1, y1, r = 8) => G.roundRect(W / 2 + z0, H - y1, z1 - z0, y1 - y0, r).map(p => p.map(Math.round));
  const gl = d.glass.map(p => roundPoly(side(p), 22)), scr = (z0, y0, z1, y1) => [roundPoly([[W / 2 - z0, H - y0], [W / 2 - z0 + (z0 - z1) * .62, H - y0 - (y1 - y0) * .55], [W / 2 - z1, H - y1], [W / 2, H - y1 - 14], [W / 2 + z1, H - y1], [W / 2 + z0 - (z0 - z1) * .62, H - y0 - (y1 - y0) * .55], [W / 2 + z0, H - y0], [W / 2, H - y0 + 22]], 28)];
  v.sil = { side: [...up, ...d.low], section: d.section, glass: { left: gl, right: mir(gl), front: scr(...d.fs), rear: scr(...d.rs) }, body: {}, det: {} };
  v.sil.glass.top = topGlass(v); v.sil.body.front = faceBody(v, true); v.sil.body.rear = faceBody(v, false);
  const L1 = [{ c: LAMP, r: [roundPoly(side(d.lampS), 14)] }, { c: RED, r: [roundPoly(side(d.tailS), 12)] }];
  v.sil.det.left = L1; v.sil.det.right = L1.map(o => ({ c: o.c, r: mir(o.r) }));
  v.sil.det.front = [{ c: LAMP, r: [...face(d.lampF).map(p => roundPoly(p, 14)), box(-260, d.plateF, 260, d.plateF + 108)] }, { c: DARK, r: d.grille.flatMap(b => [box(...b)]) }];
  v.sil.det.rear = [{ c: RED, r: face(d.tailR).map(p => roundPoly(p, 14)) }, { c: PLATE, r: [box(-260, d.plateR, 260, d.plateR + 108)] }];
  // lignes de capot, hayon, boucliers
  const F = v.wheels[0], Bk = v.wheels[1], hl = [[95, H - up[4][1] + 120], [F.x - F.ar + 20, H - up[4][1] + 95]], rl = [[Bk.x + Bk.ar - 20, H - d.belt + 235], [L - 60, H - d.belt + 245]], sd = [hl, rl], z = W / 2, m2 = p => p.map(q => [W - q[0], q[1]]);
  const hood = [[z, 118], [z - z * .55, 150], [z - z * .80, 240], [z - z * .86, d.ws[0] + 130]], gate = [[z - z * .50, H - d.rs[3] - 40], [z - z * .72, H - d.rs[1] + 20], [z - z * .68, H - d.plateR - 20], [z - z * .62, H - d.plateR + 60], [z, H - d.plateR + 62]], bump = [[20, H - up[4][1] + 118], [z * .5, H - up[4][1] + 150], [z, H - up[4][1] + 155]];
  v.sil.lines = { left: sd, right: sd.map(l => l.map(p => [L - p[0], p[1]])), top: [hood, m2(hood)], front: [bump, m2(bump)], rear: [gate, m2(gate)] };
  v.sil.det.top = []; v.mirror = d.mirror; return v;
}
/** version F2000 / kit : ailes élargies, caisse abaissée, bouclier plongeant, ouïes de capot, becquet, jantes blanches */
function f2000(b, name, o = {}) {
  const fl = o.flare ?? 75, dr = o.drop ?? 35, v = JSON.parse(JSON.stringify(b, (k, x) => k[0] === '_' ? undefined : x)), dn = p => [p[0], p[1] - dr];
  Object.assign(v, { name, W: b.W + 2 * fl, H: b.H - dr, flare: fl, clear: b.clear - dr, belt: b.belt - dr, hood: b.hood - dr, frontBot: b.frontBot - dr, rearBot: b.rearBot - dr, wing: true, rim: 'white' }); if (v.mirror) v.mirror[1] -= dr;
  v.top = b.top.map(dn); v.wheels.forEach(w => { w.r = o.r || 302; w.ar = Math.round(w.r * 1.16); w.ay = 16; });
  const F = v.wheels[0].x - v.wheels[0].ar, Rr = v.wheels[1].x + v.wheels[1].ar; v.sil.side = b.sil.side.map(p => { const low = p[1] < b.clear + 130, q = dn(p); return low && p[0] < F ? [Math.round(p[0] * .75), Math.max(75, q[1] - 75)] : low && p[0] > Rr ? [p[0], Math.max(120, q[1] - 45)] : low ? [p[0], q[1] - 35] : q; }); v.clear -= 35;
  v.sil.section = b.sil.section.map(p => [p[0] - dr, p[1]]);
  const sh = rs => rs.map(r => r.map(p => [p[0] + fl, p[1]])); for (const k of ['top', 'front', 'rear']) { v.sil.glass[k] = sh(v.sil.glass[k]); (v.sil.det[k] || []).forEach(d => { d.r = sh(d.r); }); }
  if (v.sil.lines) for (const k of ['top', 'front', 'rear']) v.sil.lines[k] = sh(v.sil.lines[k]);
  v.sil.body.front = faceBody(v, true); v.sil.body.rear = faceBody(v, false);
  const y = v.ws[0] * .52, W2 = v.W / 2; (v.sil.det.top = v.sil.det.top || []).push({ c: DARK, r: [-1, 1].map(s => roundPoly([[W2 + s * 130, y], [W2 + s * 400, y + 45], [W2 + s * 390, y + 110], [W2 + s * 130, y + 70]], 12)) });
  return v;
}

(() => {
  // feux arrière de la 106 (absents de l'extraction)
  const p = VEHICLES.p106, t = [[43, 562], [235, 572], [312, 625], [332, 700], [43, 700]], s = [[3465, 578], [3605, 566], [3638, 600], [3641, 700], [3465, 700]];
  p.sil.det.rear.push({ c: RED, r: [t, t.map(q => [p.W - q[0], q[1]])] }); p.sil.det.left.push({ c: RED, r: [s] }); p.sil.det.right.push({ c: RED, r: [s.map(q => [p.L - q[0], q[1]])] }); p.name = 'Peugeot 106 S16';

  const saxo = makeCar({
    name: 'Citroën Saxo VTS', L: 3737, H: 1367, W: 1600, clear: 235, belt: 865, hood: 850, r: 287, wheels: [767, 3152], ws: [985, 1660], rg: [3160, 3570], door: [1190, 2270, 2960], mirror: [1400, 965],
    up: [[0, 505], [8, 590], [38, 655], [110, 715], [300, 785], [560, 848], [850, 895], [985, 915], [1180, 1035], [1400, 1172], [1590, 1285], [1690, 1330], [1850, 1354], [2200, 1367], [2550, 1363], [2900, 1338], [3120, 1302], [3210, 1268], [3330, 1150], [3460, 1015], [3550, 920], [3605, 878], [3650, 805], [3668, 700], [3672, 645], [3718, 622], [3737, 560]],
    low: [[3737, 430], [3700, 310], [3560, 270], [2760, 235], [1180, 235], [330, 212], [130, 222], [58, 250], [14, 330], [0, 410]],
    plan: [[0, 250], [15, 420], [45, 545], [95, 640], [170, 710], [300, 760], [560, 790], [900, 800], [2700, 800], [3200, 785], [3480, 755], [3600, 710], [3670, 640], [3715, 530], [3737, 380]],
    section: [[235, .955], [320, .985], [420, 1], [640, .997], [860, .962], [930, .935], [1080, .855], [1220, .77], [1300, .70], [1335, .63], [1352, .5], [1367, .1]],
    glass: [[[1345, 912], [1480, 1040], [1700, 1215], [1790, 1262], [1900, 1282], [2205, 1294], [2228, 922]], [[2322, 925], [2300, 1292], [2720, 1278], [2900, 1240], [3035, 1140], [3100, 1035], [3085, 985], [2990, 945]]],
    fs: [650, 925, 500, 1300], rs: [610, 935, 495, 1262],
    lampS: [[30, 628], [48, 690], [175, 742], [270, 752], [235, 668], [130, 625]], tailS: [[3560, 690], [3556, 890], [3600, 868], [3646, 795], [3664, 690]],
    lampF: [[330, 642], [370, 694], [540, 735], [690, 742], [748, 700], [735, 640], [620, 618], [430, 618]], tailR: [[545, 700], [560, 868], [700, 878], [735, 800], [758, 690]],
    grille: [[-300, 636, 300, 676, 14], [-520, 292, 520, 410, 26], [-705, 330, -585, 400, 24], [585, 330, 705, 400, 24]], plateF: 468, plateR: 560
  });
  const clio = makeCar({
    name: 'Renault Clio 2 RS', L: 3812, H: 1417, W: 1660, clear: 228, belt: 920, hood: 905, r: 298, wheels: [742, 3215], ws: [955, 1650], rg: [3225, 3590], door: [1180, 2255, 3010], mirror: [1385, 1020],
    up: [[0, 490], [6, 580], [35, 655], [95, 718], [240, 798], [470, 878], [720, 935], [955, 978], [1150, 1088], [1350, 1208], [1530, 1306], [1660, 1360], [1800, 1391], [2050, 1411], [2300, 1417], [2600, 1409], [2900, 1384], [3130, 1347], [3250, 1312], [3350, 1220], [3460, 1096], [3550, 995], [3612, 945], [3690, 902], [3738, 838], [3756, 740], [3760, 655], [3798, 628], [3812, 560]],
    low: [[3812, 415], [3772, 290], [3640, 252], [2830, 228], [1150, 228], [350, 200], [120, 206], [48, 240], [10, 330], [0, 400]],
    plan: [[0, 230], [14, 410], [45, 550], [100, 660], [190, 738], [340, 790], [600, 820], [950, 830], [2750, 830], [3250, 815], [3520, 785], [3660, 735], [3740, 655], [3790, 530], [3812, 370]],
    section: [[228, .95], [320, .985], [440, 1], [680, .997], [900, .966], [980, .94], [1120, .868], [1260, .785], [1345, .70], [1385, .62], [1404, .48], [1417, .1]],
    glass: [[[1330, 962], [1490, 1100], [1690, 1250], [1790, 1306], [1900, 1330], [2190, 1344], [2212, 972]], [[2305, 975], [2285, 1343], [2740, 1328], [2940, 1286], [3080, 1185], [3150, 1085], [3135, 1032], [3020, 990]]],
    fs: [680, 985, 520, 1348], rs: [625, 990, 505, 1312],
    lampS: [[34, 640], [62, 700], [230, 795], [335, 822], [300, 730], [150, 640]], tailS: [[3570, 770], [3590, 975], [3645, 935], [3692, 890], [3734, 832], [3748, 752]],
    lampF: [[300, 640], [335, 695], [510, 772], [690, 815], [772, 790], [772, 705], [690, 648], [480, 615]], tailR: [[610, 770], [628, 900], [690, 985], [745, 960], [785, 860], [792, 755]],
    grille: [[-255, 640, -62, 688, 18], [62, 640, 255, 688, 18], [-450, 285, 450, 425, 40], [-735, 300, -560, 400, 26], [560, 300, 735, 400, 26]], plateF: 480, plateR: 560
  });
  const old = Object.assign({}, VEHICLES); for (const k in VEHICLES) delete VEHICLES[k];
  Object.assign(VEHICLES, { p106: old.p106 }); // topGlass s'appuie dessus
  Object.assign(VEHICLES, { p106f: f2000(p, 'Peugeot 106 F2000 (kit large)'), saxo, saxof: f2000(saxo, 'Citroën Saxo F2000 (kit large)'), clio, cliof: f2000(clio, 'Renault Clio 2 RS F2000 (kit large)', { r: 312 }) });
  for (const k in old) if (k !== 'p106') VEHICLES[k] = old[k];
})();
