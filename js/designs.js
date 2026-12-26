/* Ready-made hulls and gun mounts. Everything here uses the same blocks a player has. */
(function (G) {
'use strict';
const IW = G.IW, { T, wedgeRot, inGrid } = IW;
class Kit {
  constructor() { this.m = new Map(); }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  get(x, y, z) { return this.m.get(this.key(x, y, z)); }
  set(x, y, z, t, r = 0, o) { if (!inGrid(x, y, z)) return; const k = T[t]; const b = { t: k.id, x, y, z, r, c: 0, ...o }; if (k.id === 20) { b.cal = b.cal || 120; b.ch = b.ch || 1; b.sh = b.sh || 0; } this.m.set(this.key(x, y, z), b); }
  del(x, y, z) { this.m.delete(this.key(x, y, z)); }
  fill(x0, x1, y0, y1, z0, z1, t, r, o) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, t, r, o); }
  design(name) { return { name, blocks: [...this.m.values()] }; }
}
function hull(k, o) { // a closed, bulkheaded ship hull
  const { L, W, D, mat, belt, deck = mat, bulk = 9 } = o, z0 = -Math.floor(L / 2);
  const half = (y, i) => { const rake = Math.round((D - 1 - y) * .9), n = L - 1 - rake; if (i > n || i < 0) return -1; if (y < 2 && i < 2 - y) return -1; const t = i / n; let w = W; if (t > .66) w = W * (1 - Math.pow((t - .66) / .34, 2)); if (i < L * .12) w = Math.min(w, W * (.66 + .34 * i / (L * .12))); if (y === 0) w -= Math.max(1, W * .22); else if (y === 1 && W > 3) w -= W * .08; return w < 0 ? (t > .9 ? 0 : -1) : Math.round(w); };
  const inn = (x, y, i) => y >= 0 && y < D && Math.abs(x) <= half(y, i);
  for (let i = 0; i < L; i++) for (let y = 0; y < D; y++) for (let x = -W - 1; x <= W + 1; x++) {
    const z = z0 + i; if (inn(x, y, i)) {
      const shell = !inn(x + 1, y, i) || !inn(x - 1, y, i) || !inn(x, y - 1, i) || y === D - 1 || !inn(x, y, i + 1) || !inn(x, y, i - 1) || !inn(x, y + 1, i); const side = !inn(x + 1, y, i) || !inn(x - 1, y, i), t = i / L;
      if (shell) k.set(x, y, z, side && belt && t > .16 && t < .74 && y >= D - 4 && y < D - 1 ? belt : y === D - 1 ? deck : mat); else if (i % bulk === 0) k.set(x, y, z, mat);
    } else { const s = Math.sign(x), W2 = (t) => T[t].id + 4; if (s && inn(x - s, y, i) && inn(x, y, i - 1)) k.set(x, y, z, W2(mat), wedgeRot(s > 0 ? 3 : 1, 2)); else if (s && inn(x - s, y, i) && inn(x, y, i + 1)) k.set(x, y, z, W2(mat), wedgeRot(s > 0 ? 3 : 1, 0)); else if (s && inn(x - s, y, i) && inn(x, y + 1, i)) k.set(x, y, z, W2(mat), wedgeRot(s > 0 ? 3 : 1, 4)); else if (inn(x, y + 1, i) && inn(x, y, i - 1)) k.set(x, y, z, W2(mat), wedgeRot(2, 4)); }
  }
  return { z0, z1: z0 + L - 1, deck: D - 1, half };
}
/* Turrets. (x, y, z) is the ring; the gunhouse sits on the layer above. dir 0 faces the bow, 2 the stern. */
function turret(k, x, y, z, o) {
  const f = o.dir === 2 ? -1 : 1, r = o.dir === 2 ? 2 : 0, cfg = { cal: o.cal, ch: o.ch || 1, sh: o.sh || 0 }, P = (dx, dy, dz, t, rr = 0, q) => k.set(x + dx * f, y + dy, z + dz * f, t, rr, q), W = (dx, dy, dz, a, b) => P(dx, dy, dz, T[o.mat].id + 4, wedgeRot(f > 0 || a > 3 ? a : (a + 2) % 4, f > 0 || b > 3 ? b : (b + 2) % 4));
  const gun = (dx, dz) => { P(dx, 1, dz, 'breech', r, cfg); for (let i = 1; i <= o.len; i++) P(dx, 1, dz + i, i === o.len && o.brake ? 'brake' : 'barrel', r); };
  k.set(x, y, z, o.size === 1 ? 'ringS' : o.size === 2 ? 'ringM' : 'ringL'); const M = o.mat;
  if (o.size === 1) { gun(0, 0); P(-1, 1, 0, 'loader'); P(1, 1, 0, 'ammo'); P(0, 1, -1, 'recoil'); P(-1, 1, -1, 'vent'); P(1, 1, -1, 'fcs'); W(-1, 1, 1, 2, 5); W(1, 1, 1, 2, 5); P(-1, 2, 0, M); P(1, 2, 0, M); P(0, 2, 0, 'gcomp'); P(0, 2, -1, 'vent'); }
  else {
    const R = o.size, xs = o.guns === 1 ? [0] : o.guns === 2 ? [-1, 1] : [-2, 0, 2];
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const e = Math.abs(a) === R || Math.abs(b) === R, c = Math.abs(a) === R && Math.abs(b) === R; if (c) { W(a, 1, b, a > 0 ? 3 : 1, b > 0 ? 2 : 0); continue; } if (e) P(a, 1, b, M); if (e) { if (b === R) W(a, 2, b, 2, 5); else if (b === -R) W(a, 2, b, 0, 5); else W(a, 2, b, a > 0 ? 3 : 1, 5); } else P(a, 2, b, M); }
    const zb = R - 2 + (R === 2 ? 0 : 0), seq = R === 2 ? ['loader', 'recoil', 'loader', 'ammo', 'loader', 'ammo'] : ['recoil', 'loader', 'loader', 'loader', 'recoil', 'loader', 'ammo', 'loader', 'ammo', 'loader', 'loader', 'ammo', 'loader', 'ammo', 'loader']; let q = 0;
    for (let b = R - 1; b > -R; b--) for (let a = -R + 1; a < R; a++) { if (b > zb) { if (!xs.includes(a)) P(a, 1, b, M); continue; } if (b === zb && xs.includes(a)) continue; P(a, 1, b, seq[q++ % seq.length]); }
    for (const a of xs) gun(a, zb); P(0, 2, 0, 'vent'); P(-1, 2, 0, 'vent'); P(1, 2, 0, 'vent'); P(0, 2, -1, 'fcs'); P(1, 2, -1, 'gcomp'); if (R === 3) for (const a of [-2, 2]) { P(a, 2, 0, 'vent'); P(a, 2, -1, 'vent'); }
  }
  // hoist below the ring, inside the hull
  if (o.hoist) for (let i = 1; i <= o.hoist; i++) { k.set(x, y - i, z, 'ammo'); if (o.size > 1) { k.set(x + 1, y - i, z, 'ammo'); k.set(x - 1, y - i, z, 'loader'); } }
}
/* An engine lying along the keel: crankcases in a row, cylinders left, right and on top, injectors and radiators in the corners, turbochargers above */
function engine(k, x, y, z, L, turbo) { const C = 3 * L, tu = turbo ? Math.min(L, Math.ceil(C / 4)) : 0, need = C * (1 + .5 * Math.min(1, tu * 4 / C)); let inj = Math.ceil(C / 4), rad = Math.ceil(need / 4 - 1e-9);
  for (let i = 0; i < L; i++) { k.set(x, y, z + i, 'crank'); for (const [a, b] of [[-1, 0], [1, 0], [0, 1]]) k.set(x + a, y + b, z + i, 'cyl'); if (i < tu) k.set(x, y + 2, z + i, 'turbo'); }
  for (let i = 0; i < L; i++) for (const a of [-1, 1]) if (rad > 0 && (rad >= inj || inj <= 0)) { k.set(x + a, y + 1, z + i, 'rad'); rad--; } else if (inj > 0) { k.set(x + a, y + 1, z + i, 'inj'); inj--; } }
const pipes = (k, L) => { for (let i = 1; i < L.length; i++) { const [a, b, c] = L[i - 1], [x, y, z] = L[i]; k.fill(Math.min(a, x), Math.max(a, x), Math.min(b, y), Math.max(b, y), Math.min(c, z), Math.max(c, z), 'pipe'); } }; // exhaust from corner to corner
const KITS = {
  light: { name: 'Single light mount', o: { size: 1, cal: 40, len: 3, sh: 2, mat: 'alloy', ch: 1 } },
  medium: { name: 'Twin 120 mm turret', o: { size: 2, guns: 2, cal: 120, len: 6, sh: 1, mat: 'steel', brake: true } },
  heavy: { name: 'Triple 300 mm turret', o: { size: 3, guns: 3, cal: 300, len: 12, sh: 1, mat: 'armor', brake: false } },
  eSmall: { name: 'Small engine, 4 MW', eng: [2, false, 1] },
  eBig: { name: 'Large engine, 8 MW', eng: [4, false, 1] },
  eTurbo: { name: 'Turbo engine, 12 MW', eng: [4, true, 2] }
};
function kitBlocks(key, dir) { const k = new Kit(), e = KITS[key].eng; if (e) { engine(k, 0, 0, -(e[0] >> 1), e[0], e[1]); for (let i = 0; i < e[2]; i++) { const y = e[1] ? 3 : 2, z = i * 2 - (e[0] >> 1); k.set(0, y, z, 'pipe'); if (e[0] > 2) k.set(0, y + 1, z, 'funnel'); } return [...k.m.values()]; } const o = KITS[key].o; turret(k, 0, 5, 0, { ...o, dir }); return [...k.m.values()].map(b => ({ ...b, y: b.y - 5 })); }
function machinery(k, h, z, rows, w, props, o = {}) { let y = 1; for (let i = 0; i < rows; i++) for (let x = -w; x <= w; x++) k.set(x, y, z + i, (i + x + 40) % 5 === 0 ? 'fuel' : 'engine'); for (const x of props) { const s = h.z0; k.set(x, 1, s, T[o.mat || 'steel'].id); k.set(x, 0, s + 1, 'steel'); k.set(x, 0, s, 'prop'); } }

const LIB = {
  'Mosquito patrol boat': () => { const k = new Kit(), h = hull(k, { L: 17, W: 3, D: 4, mat: 'alloy', bulk: 6 }), d = 3, s = h.z0;
    engine(k, 0, 1, s + 2, 2); k.set(0, 1, s + 4, 'fuel'); k.set(0, 1, s + 5, 'fuel'); k.set(1, 1, s + 4, 'pump'); k.set(-1, 0, s + 1, 'prop'); k.set(1, 0, s + 1, 'prop'); k.set(0, 0, s + 1, 'rudder');
    turret(k, 0, d, s + 9, KITS.light.o); k.fill(-1, 1, d + 1, d + 1, s + 4, s + 5, 'cabin'); k.fill(-1, 1, d + 1, d + 1, s + 5, s + 5, 'steel'); k.set(0, d + 2, s + 5, 'bridge'); pipes(k, [[0, 3, s + 3], [0, 4, s + 3]]); k.set(0, 5, s + 3, 'funnel'); k.set(0, d + 3, s + 5, 'look'); k.set(0, d + 4, s + 5, 'mast'); k.set(0, d + 1, s + 5, 'central'); k.set(0, 1, s + 7, 'magaz'); return k.design('Mosquito patrol boat'); },
  'Harrier corvette': () => { const k = new Kit(), h = hull(k, { L: 27, W: 3, D: 5, mat: 'steel', deck: 'alloy', bulk: 8 }), d = 4, s = h.z0;
    engine(k, 0, 1, s + 9, 4); k.set(0, 1, s + 13, 'fuel'); k.set(0, 1, s + 15, 'fuel'); k.set(1, 1, s + 13, 'pump'); k.set(-1, 1, s + 13, 'pump'); for (const x of [-1, 1]) k.set(x, 0, s + 1, 'prop'); k.set(0, 0, s + 1, 'rudder');
    turret(k, 0, d, s + 18, { size: 1, cal: 76, len: 4, sh: 1, mat: 'steel', brake: true, hoist: 1 }); turret(k, 0, d, s + 4, { size: 1, cal: 76, len: 4, sh: 2, mat: 'steel', brake: true, hoist: 1, dir: 2 });
    k.fill(-1, 1, d + 1, d + 1, s + 9, s + 14, 'cabin'); k.fill(-1, 1, d + 2, d + 2, s + 12, s + 14, 'cabin'); k.fill(0, 0, d + 1, d + 1, s + 12, s + 14, 'steel'); k.set(0, d + 1, s + 13, 'bridge'); k.set(0, d + 2, s + 14, 'bridge'); k.set(0, d + 2, s + 10, 'funnel'); k.set(0, d + 2, s + 9, 'funnel'); pipes(k, [[0, 3, s + 10], [0, 5, s + 10]]); k.set(0, d + 3, s + 12, 'mast'); k.set(0, d + 4, s + 12, 'mast'); k.set(0, d + 5, s + 12, 'radar'); k.set(0, d + 3, s + 14, 'look'); k.set(0, d + 1, s + 12, 'central'); k.set(0, 1, s + 14, 'magaz'); return k.design('Harrier corvette'); },
  'Longbow destroyer': () => { const k = new Kit(), h = hull(k, { L: 45, W: 5, D: 6, mat: 'steel', deck: 'steel', bulk: 9 }), d = 5, s = h.z0;
    for (const x of [-2, 2]) engine(k, x, 1, s + 19, 3); for (let i = 19; i < 22; i++) k.set(0, 1, s + i, 'fuel'); k.set(-2, 1, s + 23, 'pump'); k.set(2, 1, s + 23, 'pump'); k.set(-2, 1, s + 14, 'pump'); k.set(2, 1, s + 14, 'pump'); for (const x of [-2, -1, 1, 2]) k.set(x, 0, s + 1, 'prop'); k.set(0, 0, s + 1, 'rudder'); k.set(0, 0, s, 'rudder');
    const o = KITS.medium.o; turret(k, 0, d, s + 32, { ...o, hoist: 2 }); turret(k, 0, d, s + 11, { ...o, dir: 2, hoist: 2 }); for (const x of [-3, 3]) turret(k, x, d, s + 22, { ...KITS.light.o });
    k.fill(-1, 1, d + 1, d + 1, s + 16, s + 27, 'cabin'); k.fill(-1, 1, d + 2, d + 2, s + 23, s + 27, 'cabin'); k.fill(-1, 1, d + 1, d + 1, s + 25, s + 27, 'steel'); k.set(0, d + 1, s + 26, 'bridge'); k.set(0, d + 2, s + 26, 'bridge'); k.set(0, d + 3, s + 25, 'cabin'); k.set(0, d + 3, s + 26, 'fcs'); for (const i of [17, 18, 20, 21]) { k.set(0, d + 2, s + i, 'funnel'); } pipes(k, [[-2, 3, s + 20], [2, 3, s + 20]]); for (const i of [18, 20]) pipes(k, [[0, 3, s + 20], [0, 3, s + i], [0, 6, s + i]]); k.set(0, d + 4, s + 25, 'mast'); k.set(0, d + 5, s + 25, 'mast'); k.set(0, d + 6, s + 25, 'radar'); k.set(0, d + 3, s + 27, 'look'); k.set(0, d + 4, s + 26, 'ir'); k.set(0, d + 1, s + 25, 'central'); k.set(0, d + 1, s + 24, 'bank'); k.set(0, 1, s + 24, 'magaz'); k.set(0, 1, s + 17, 'magaz'); return k.design('Longbow destroyer'); },
  'Anvil cruiser': () => { const k = new Kit(), h = hull(k, { L: 61, W: 6, D: 8, mat: 'steel', belt: 'armor', deck: 'steel', bulk: 8 }), d = 7, s = h.z0;
    for (const x of [-2, 2]) engine(k, x, 1, s + 25, 7, true); for (let i = 25; i < 32; i++) { k.set(0, 1, s + i, 'fuel'); if (i < 30) k.set(0, 2, s + i, 'fuel'); } for (const i of [12, 20, 34, 42]) { k.set(-2, 1, s + i, 'pump'); k.set(2, 1, s + i, 'pump'); } for (const x of [-4, -3, -2, 2, 3, 4]) k.set(x, 0, s + 1, 'prop'); for (const x of [-1, 0, 1]) k.set(x, 0, s + 1, 'rudder');
    const o = { size: 3, guns: 3, cal: 180, len: 9, sh: 1, mat: 'steel', hoist: 3 }; turret(k, 0, d, s + 44, o); turret(k, 0, d, s + 13, { ...o, dir: 2 }); for (const x of [-4, 4]) { turret(k, x, d, s + 22, { size: 1, cal: 60, len: 4, sh: 2, mat: 'alloy', dir: 2 }); turret(k, x, d, s + 34, { size: 1, cal: 60, len: 4, sh: 2, mat: 'alloy' }); }
    k.fill(-2, 2, d + 1, d + 1, s + 19, s + 37, 'cabin'); k.fill(-1, 1, d + 2, d + 3, s + 32, s + 36, 'cabin'); k.set(0, d + 1, s + 34, 'bridge'); k.set(0, d + 4, s + 35, 'bridge'); k.set(0, d + 4, s + 34, 'fcs'); for (const i of [23, 24, 25, 26, 28, 29]) for (let y = 0; y < 2; y++) k.set(0, d + 2 + y, s + i, 'funnel'); for (const i of [25, 28]) { pipes(k, [[-2, 4, s + i], [2, 4, s + i]]); pipes(k, [[0, 4, s + i], [0, 8, s + i]]); } k.set(0, d + 4, s + 33, 'mast'); k.set(0, d + 5, s + 33, 'mast'); k.set(0, d + 6, s + 33, 'mast'); k.set(0, d + 7, s + 33, 'radar'); k.set(0, d + 5, s + 34, 'track'); k.set(0, d + 5, s + 35, 'look'); k.set(0, 0, s + 40, 'sonar'); k.set(0, d + 2, s + 34, 'central'); for (const [x, z] of [[1, 34], [-1, 34], [0, 35]]) k.set(x, d + 2, s + z, 'bank'); for (const i of [21, 35]) for (const x of [-1, 1]) k.set(x, 1, s + i, 'magaz'); return k.design('Anvil cruiser'); },
  'Colossus battleship': () => { const k = new Kit(), h = hull(k, { L: 85, W: 9, D: 11, mat: 'steel', belt: 'armor', deck: 'steel', bulk: 9 }), d = 10, s = h.z0;
    for (const x of [-4, 0, 4]) engine(k, x, 1, s + 37, 7, true); for (let i = 37; i < 44; i++) for (const x of [-2, 2]) { k.set(x, 1, s + i, 'fuel'); if (i < 40) k.set(x, 2, s + i, 'fuel'); } for (const i of [13, 20, 30, 47, 56, 65]) for (const x of [-3, 0, 3]) k.set(x, 1, s + i, 'pump'); for (const x of [-6, -5, -4, -3, -2, 2, 3, 4, 5, 6]) k.set(x, 0, s + 1, 'prop'); for (const x of [-1, 0, 1]) { k.set(x, 0, s + 1, 'rudder'); k.set(x, 0, s, 'rudder'); }
    const o = { ...KITS.heavy.o, hoist: 4 }; turret(k, 0, d, s + 64, o); k.fill(-3, 3, d + 1, d + 3, s + 53, s + 55, 'steel'); turret(k, 0, d + 3, s + 54, { ...o, hoist: 6 }); turret(k, 0, d, s + 16, { ...o, dir: 2 }); for (const x of [-6, 6]) for (const i of [27, 35, 41, 49]) turret(k, x, d, s + i, { size: 1, cal: 100, len: 5, sh: 2, mat: 'steel', brake: true, dir: i < 36 ? 2 : 0 });
    k.fill(-3, 3, d + 1, d + 2, s + 23, s + 49, 'cabin'); k.fill(-2, 2, d + 3, d + 5, s + 42, s + 48, 'cabin'); k.fill(-1, 1, d + 6, d + 7, s + 43, s + 47, 'cabin'); k.fill(-1, 1, d + 2, d + 4, s + 44, s + 46, 'armor'); k.set(0, d + 3, s + 45, 'bridge'); k.set(0, d + 7, s + 47, 'bridge'); k.set(0, d + 8, s + 46, 'fcs'); k.set(0, d + 8, s + 45, 'fcs'); for (const i of [27, 28, 33, 34]) for (const x of [-1, 0, 1]) for (let y = 0; y < 3; y++) if (x === 0 || y < 2) k.set(x, d + 3 + y, s + i, 'funnel'); pipes(k, [[-4, 4, s + 38], [4, 4, s + 38]]); for (const i of [28, 34]) pipes(k, [[0, 4, s + 38], [0, 4, s + i], [0, d + 2, s + i]]); for (let y = 8; y < 12; y++) k.set(0, d + y, s + 43, 'mast'); k.set(0, d + 12, s + 43, 'radar'); k.set(0, d + 9, s + 46, 'track'); k.set(0, d + 9, s + 45, 'track'); for (const x of [-1, 1]) { k.set(x, d + 8, s + 47, 'ir'); k.set(x, d + 8, s + 43, 'look'); } k.set(0, 0, s + 60, 'sonar'); k.set(0, d + 2, s + 45, 'central'); for (const [x, z] of [[1, 45], [-1, 45], [0, 44], [0, 46], [1, 44], [-1, 44]]) k.set(x, d + 2, s + z, 'bank'); for (const i of [31, 33, 48, 50]) for (const x of [-2, 2]) k.set(x, 1, s + i, 'magaz'); return k.design('Colossus battleship'); },
  'Kestrel gunboat': () => { const k = new Kit(), h = hull(k, { L: 21, W: 3, D: 4, mat: 'alloy', bulk: 7 }), d = 3, s = h.z0;
    engine(k, 0, 1, s + 2, 2); k.set(0, 1, s + 4, 'fuel'); k.set(0, 1, s + 5, 'fuel'); k.set(1, 1, s + 5, 'pump'); k.set(-1, 0, s + 1, 'prop'); k.set(1, 0, s + 1, 'prop'); k.set(0, 0, s + 1, 'rudder'); k.set(0, 1, s + 9, 'magaz');
    turret(k, 0, d, s + 13, { ...KITS.light.o, cal: 57, len: 4 }); turret(k, 0, d, s + 4, { ...KITS.light.o, dir: 2 }); k.fill(-1, 1, d + 1, d + 1, s + 7, s + 9, 'cabin'); k.set(0, d + 1, s + 8, 'steel'); k.set(0, d + 2, s + 9, 'bridge'); pipes(k, [[0, 2, s + 4], [0, 2, s + 7], [0, 4, s + 7]]); k.set(0, d + 2, s + 7, 'funnel'); k.set(0, d + 2, s + 8, 'funnel'); k.set(0, d + 3, s + 9, 'look'); k.set(0, d + 1, s + 9, 'central'); return k.design('Kestrel gunboat'); },
  'Badger monitor': () => { const k = new Kit(), h = hull(k, { L: 27, W: 5, D: 4, mat: 'steel', deck: 'steel', bulk: 9 }), d = 3, s = h.z0;
    engine(k, 0, 1, s + 4, 2); k.set(0, 1, s + 6, 'fuel'); k.set(0, 1, s + 7, 'fuel'); k.set(2, 1, s + 6, 'pump'); k.set(-2, 1, s + 6, 'pump'); for (const x of [-1, 1]) k.set(x, 0, s + 1, 'prop'); k.set(0, 0, s + 1, 'rudder'); k.set(0, 1, s + 11, 'magaz');
    turret(k, 0, d, s + 17, { size: 2, guns: 1, cal: 150, len: 6, sh: 2, mat: 'steel', brake: true }); k.fill(-1, 1, d + 1, d + 1, s + 5, s + 9, 'cabin'); k.fill(-1, 1, d + 2, d + 2, s + 8, s + 9, 'steel'); k.set(0, d + 2, s + 8, 'bridge'); k.set(0, d + 2, s + 6, 'funnel'); k.set(0, d + 2, s + 5, 'funnel'); pipes(k, [[0, 3, s + 5], [0, 4, s + 5]]); k.set(0, d + 3, s + 8, 'fcs'); k.set(0, d + 3, s + 9, 'look'); k.set(0, d + 1, s + 8, 'central'); return k.design('Badger monitor'); },
};
const cache = {}; IW.stock = name => cache[name] || (cache[name] = LIB[name]()); IW.STOCK = Object.keys(LIB); IW.KITS = KITS; IW.kitBlocks = kitBlocks; IW.Kit = Kit;
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
