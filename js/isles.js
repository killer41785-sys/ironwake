/* The region of the campaign: islands, and what happens when a hull, a shell or a missile meets one. No graphics in here. North is +z, west is +x.
   A Region answers h(x, z): how high the ground lies there, under water below 0. The same seed gives the same region on every computer. */
(function (G) {
'use strict';
const IW = G.IW, { clamp, at, DIRS } = IW, GRAV = 9.81;
const SIZE = 6000;    // half the side of the region, in metres
const DEEP = -45;     // the open sea floor
const SHELF = .16;    // how fast it gets deeper from a coast
const PIER = { len: 190, w: 9, top: 2.6, reach: 230 }; // a port's pier in metres, and how far from its head you are in port
const TAU = Math.PI * 2, ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/* what lies where. x and z may be moved a little by the seed. port = which way its pier points, in radians from north towards west */
const PLACES = [
  { n: 'Home', kind: 'home', x: 0, z: -4300, r: 430, top: 62, port: 0 },
  { n: 'Trader\'s Rest', kind: 'trade', x: 4100, z: -900, r: 380, top: 48, port: -Math.PI / 2 },
  { n: 'Black Skerry', kind: 'pirate', x: -2300, z: 4100, r: 500, top: 95, port: Math.PI },
  { n: 'Gull Rock', kind: 'rock', x: -3700, z: -1500, r: 240, top: 38 },
  { n: 'The Anvil', kind: 'post', x: 500, z: 400, r: 300, top: 70, port: Math.PI / 2 },
  { n: 'Long Sand', kind: 'post', x: 3300, z: 3000, r: 330, top: 14, port: Math.PI },
  { n: 'Fort Resolute', kind: 'fort', x: -4900, z: 4300, r: 420, top: 88, port: Math.PI * .75 }]; // new places go at the end: the seed moves the others the same way as before
const WRECKS = ['Coal carrier', 'Old gunboat', 'Lost freighter', 'Sunken ferry', 'Wrecked trawler', 'Iron barge', 'Broken tanker', 'Burnt-out corvette'];
class Region {
  constructor(seed) { this.seed = seed | 0 || 1; const r = rng(this.seed), near = (v, d) => Math.round(v + (r() - .5) * d);
    this.isles = PLACES.map((p, i) => ({ ...p, i, x: p.kind === 'home' ? p.x : near(p.x, 700), z: p.kind === 'home' ? p.z : near(p.z, 700), w: [[2, .13 + r() * .1, r() * TAU], [3, .06 + r() * .08, r() * TAU], [5, .03 + r() * .04, r() * TAU]], b: r() * 9 }));
    for (const o of this.isles) { o.far = o.r * 1.4 + -DEEP / SHELF + 10; if (o.port === undefined) continue; const d = [Math.sin(o.port), Math.cos(o.port)], c = this.coast(o, o.port); o.dir = d; o.root = [o.x + d[0] * (c - 18), o.z + d[1] * (c - 18)]; o.head = [o.root[0] + d[0] * PIER.len, o.root[1] + d[1] * PIER.len]; }
    this.ports = this.isles.filter(o => o.head); this.home = this.ports[0]; this.top = Math.max(...this.isles.map(o => o.top)) + 12; }
  coast(o, a) { let k = 1; for (const [n, f, p] of o.w) k += f * Math.sin(n * a + p); return o.r * k; } // from its middle to the water, in one direction
  one(o, x, z) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), c = this.coast(o, Math.atan2(dx, dz)), e = c - d; if (e < 0) return Math.max(DEEP, e * SHELF); // under water
    let h = Math.min(e * .07, 3); const u = clamp((e - 30) / (c * .75), 0, 1); h += ss(u) * o.top * (.75 + .25 * Math.sin(x * .017 + o.b) * Math.sin(z * .019 + o.b * 2)) + ss(e / 60) * (1.6 * Math.sin(x * .05 + o.b) * Math.sin(z * .043) + 1.2);
    if (o.head) { const q = [x - o.root[0], z - o.root[1]], l = Math.hypot(q[0] + o.dir[0] * 45, q[1] + o.dir[1] * 45); h += (Math.min(h, 3.2) - h) * ss((130 - l) / 60); } /* level ground behind the pier */ return h; }
  h(x, z) { let h = DEEP; for (const o of this.isles) { const dx = x - o.x, dz = z - o.z; if (dx > o.far || dx < -o.far || dz > o.far || dz < -o.far) continue; const v = this.one(o, x, z); if (v > h) h = v; if (o.head && h < PIER.top) { const a = x - o.root[0], b = z - o.root[1], l = a * o.dir[0] + b * o.dir[1]; if (l > 0 && l < PIER.len && Math.abs(a * o.dir[1] - b * o.dir[0]) < PIER.w) h = PIER.top; } } return h; }
  near(x, z, r) { return this.isles.some(o => Math.hypot(x - o.x, z - o.z) < o.far + r); }
  normal(x, z, d = 2) { const a = this.h(x - d, z) - this.h(x + d, z), b = this.h(x, z - d) - this.h(x, z + d), l = 1 / Math.hypot(a, 2 * d, b); return [a * l, 2 * d * l, b * l]; }
  hit(p, e) { // where a line from p to e runs into an island, 0 to 1; 2 = it does not
    if (p[1] > this.top && e[1] > this.top) return 2; const mx = (p[0] + e[0]) / 2, mz = (p[2] + e[2]) / 2, half = Math.hypot(e[0] - p[0], e[2] - p[2]) / 2; if (!this.near(mx, mz, half)) return 2;
    const L = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), n = Math.min(400, Math.max(1, Math.ceil(L / 6))), under = t => p[1] + (e[1] - p[1]) * t < this.h(p[0] + (e[0] - p[0]) * t, p[2] + (e[2] - p[2]) * t); if (under(0)) return 0;
    for (let i = 1; i <= n; i++) if (under(i / n)) { let a = (i - 1) / n, b = i / n; for (let k = 0; k < 10; k++) { const m = (a + b) / 2; under(m) ? b = m : a = m; } return a; } return 2; }
  portAt(x, z) { return this.ports.find(o => Math.hypot(x - o.head[0], z - o.head[1]) < PIER.reach) || null; }
  berth(o, r, side = 1) { const d = o.dir, a = PIER.w + r * .4 + 14, l = PIER.len - 20 + r * .3; return { x: o.root[0] + d[0] * l + d[1] * a * side, z: o.root[1] + d[1] * l - d[0] * a * side, heading: o.port }; } // alongside the pier, bow to the open sea
  open(r, x, z, d0, d1, deep = -22) { // a spot in deep water, between d0 and d1 metres from a place
    for (let i = 0; i < 60; i++) { const a = r() * TAU, d = d0 + r() * (d1 - d0), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (Math.abs(X) < SIZE - 300 && Math.abs(Z) < SIZE - 300 && this.h(X, Z) <= deep && !this.portAt(X, Z)) return [Math.round(X), Math.round(Z)]; } return null; }
  wrecks() { // eight of them, the farther from home the richer
    const r = rng(this.seed * 31 + 7), L = [], H = this.home; for (let i = 0; i < WRECKS.length; i++) { let p = null; for (let k = 0; k < 30 && !p; k++) { const d = 1300 + i * 900, q = this.open(r, H.head[0], H.head[1], d - 350, d + 350); if (q && L.every(o => Math.hypot(o.x - q[0], o.z - q[1]) > 700)) p = q; } if (!p) continue; const v = 1500 + i * 900 + r() * 500, m = .15 + r() * .2, c = .08 + r() * .15; L.push({ n: WRECKS[i], x: p[0], z: p[1], a: Math.round(r() * 628) / 100, c: [Math.round(v * (1 - m - c)), Math.round(v * m), Math.round(v * c)] }); } return L; }
}
/* ---------- a hull on the ground ---------- */
function feet(s) { // up to 36 blocks low on the hull: what touches first
  if (s.feetAt === s.b && s.feetN === s.nAlive) return s.feet; s.feetAt = s.b; s.feetN = s.nAlive; const low = new Map(); for (const b of s.b) { if (!b.alive || b.grp >= 0) continue; const k = b.x * 1000 + b.z, o = low.get(k); if (!o || b.y < o.y) low.set(k, b); } let L = [...low.values()].filter(b => { const e = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(d => low.has((b.x + d[0]) * 1000 + b.z + d[1])).length; return e < 4 || (b.x + b.z) % 5 === 0; }); L.sort((a, b) => a.z - b.z || a.x - b.x); const n = L.length, o = []; for (let i = 0; i < 36 && i < n; i++) o.push(L[Math.floor(i * n / Math.min(36, n))]); return s.feet = o; }
function aground(s, dt, add) {
  const R = s.world.isles, box = s.box; if (!R || !R.near(s.pos[0], s.pos[2], s.radius)) { s.aground = 0; return; } let n = 0, hard = 0; const L = feet(s), M = s.mass, k = M * GRAV * 4 / Math.max(6, L.length); if (!L.length) return; let c = null, worst = 0;
  for (const b of L) { const p = s.toWorld(b.x, b.y - .5, b.z), g = R.h(p[0], p[2]); if (p[1] >= g) continue; n++; const N = R.normal(p[0], p[2]), v = s.velAt(p), into = -(v[0] * N[0] + v[1] * N[1] + v[2] * N[2]), pen = Math.min(1.5, g - p[1]), F = k * pen + Math.max(0, into) * M / L.length / .5; add(p, [N[0] * F, N[1] * F, N[2] * F]);
    const t = [v[0] + N[0] * into, v[1] + N[1] * into, v[2] + N[2] * into], q = Math.hypot(...t), f = q > .02 ? Math.min(.55 * F, M / L.length * q / .3) / q : 0; add(p, [-t[0] * f, -t[1] * f, -t[2] * f]); hard = Math.max(hard, into); if (into > worst) { worst = into; c = b; } }
  s.aground = n / L.length; if (!n) s.stuck = 0; else if (!s.stuck && s.aground > .03 && Math.hypot(s.vel[0], s.vel[2]) > 1) { s.stuck = 1; if (hard <= 2.5) s.world.events.push({ k: 'ground', ship: s, v: hard }); } if (hard > 2.5 && c && s.world.time > (s.bump || 0)) { s.bump = s.world.time + .4; const q = Math.min(260, hard * hard * 7); for (let i = 0; i < s.b.length; i++) { const b = s.b[i]; if (b.alive && Math.abs(b.x - c.x) < 3 && Math.abs(b.y - c.y) < 2 && Math.abs(b.z - c.z) < 3) s.hurt(i, q * Math.random() * 1.6, null); } s.world.events.push({ k: 'ground', ship: s, v: hard }); } }
/* a captain keeps off the rocks: looks ahead, and turns to the side where the water stays deep the longest */
function shun(s) {
  const R = s.world.isles; if (!R || s.pos[1] > 30) return; const far = clamp(Math.abs(s.fwd || 0) * 22 + s.radius * 2, 160, 700); if (!R.near(s.pos[0], s.pos[2], far)) { s.shy = 0; return; } const k = s.ctrl, h = Math.atan2(s.R[2], s.R[8]), deep = -(s.box[4] - s.box[1]) * .35 - 4, run = a => { const x = Math.sin(h + a), z = Math.cos(h + a); for (let d = s.radius * .5; d < far; d += 25) if (R.h(s.pos[0] + x * d, s.pos[2] + z * d) > deep) return d; return far; };
  const w = Math.min(run(0), run(.12), run(-.12)); if (w >= far) { s.shy = 0; return; } let best = 0, bd = -1; for (const a of [.35, -.35, .7, -.7, 1.1, -1.1, 1.7, -1.7, 2.6, -2.6]) { const d = run(a) - Math.abs(a) * 25 + (s.shy && Math.sign(a) === s.shy ? 90 : 0); if (d > bd) { bd = d; best = a; } } s.shy = Math.sign(best); k.rudder = -s.shy; if (w < s.radius + 40) k.throttle = -.5; else if (w < far * .5) k.throttle = Math.min(k.throttle, .4); }
if (typeof module !== 'undefined') module.exports = IW;
Object.assign(IW, { Region, aground, shun, PIER, REGION: SIZE, rng });
})(typeof globalThis !== 'undefined' ? globalThis : this);
