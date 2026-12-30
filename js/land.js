/* Land: the ground, and what wheels, tracks and suspension do on it. No graphics in here, like sim.js. Forward is +z, up is +y, port is +x. */
(function (G) {
'use strict';
const IW = G.IW, { T, DIRS, OX, OZ, at, clamp, optOf } = IW, GRAV = 9.81;
const ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;

/* ---------- the ground ---------- */
// grip = how much of its weight a wheel can push with, roll = what rolling costs, soft = the pressure in kPa it carries before a wheel sinks in
const SURF = [{ n: 'Grass', grip: .72, roll: .035, soft: 420 }, { n: 'Road', grip: .92, roll: .013, soft: 1e9 }, { n: 'Sand', grip: .55, roll: .07, soft: 190 }, { n: 'Mud', grip: .44, roll: .08, soft: 150 }];
const BASE = 60; // the land lies this high, so the sea of the ship battles is far below it
const RAMPS = [[45, 10], [70, 20], [95, 30], [120, 40]].map(([x, deg]) => ({ x, deg, k: Math.tan(deg / 57.3), top: 12 })), STEPS = [[60, .25], [85, .5], [110, .75], [135, 1]], DITCH = [[165, 1.2], [185, 2], [205, 3]];
const MUD = [-110, 105, 30], SAND = [-110, 205, 36];
class TestField {
  constructor() { this.name = 'Test field'; this.signs = [[0, 26, 'Road: 1,200 m'], ...RAMPS.map(r => [r.x, 58, r.deg + '° slope']), [-35, 50, 'Small bumps'], [-35, 172, 'Big bumps'], [-60, 50, 'Steps: 25, 50, 75 and 100 cm'], [-60, 154, 'Ditches: 1.2, 2 and 3 m'], [MUD[0], MUD[1] - 38, 'Mud'], [SAND[0], SAND[1] - 44, 'Sand'], [0, 446, 'Hills on both sides']]; }
  out(x, z) { // how far outside the flat middle and the long road, in metres
    const a = Math.hypot(Math.max(-155 - x, 0, x - 150), Math.max(-70 - z, 0, z - 420)), b = Math.hypot(Math.max(0, Math.abs(x) - 16), Math.max(-70 - z, 0, z - 1260)); return Math.min(a, b); }
  h(x, z) {
    const d = this.out(x, z); let h = BASE; if (d > 0) { const w = ss(d / 130), far = ss((d - 150) / 700); h += w * (12 * Math.sin(x * .0067 + 1) * Math.sin(z * .0059 + .5) + 6 * Math.sin(x * .013 + z * .009) + 1.8 * Math.sin(x * .041 - z * .037 + 2) + .35 * Math.sin(x * .13 + z * .11)) + far * 26 * Math.sin(x * .0031 + 2) * Math.sin(z * .0027 + 1); return h + .06 * w * Math.sin(x * .9) * Math.sin(z * .83); }
    if (x > 34 && x < 131 && z > 60) for (const r of RAMPS) { const e = Math.abs(x - r.x); if (e > 10.5) continue; const L = r.top / r.k, up = (z - 70) * r.k, dn = (70 + L + 24 - z) * .27 + r.top, y = clamp(Math.min(up, dn), 0, r.top); return h + y * clamp((10.5 - e) / 1.5, 0, 1); }
    if (x > -44 && x < -26) { const m = ss((9 - Math.abs(x + 35)) / 1.5); if (z > 60 && z < 159) h += m * .11 * (1 - Math.cos((z - 60) * 2 * Math.PI / 3)); else if (z > 182 && z < 292) h += m * .35 * (1 - Math.cos((z - 182) * 2 * Math.PI / 11)); }
    else if (x > -69 && x < -51) { const m = clamp((9 - Math.abs(x + 60)) / .3, 0, 1); for (const [a, k] of STEPS) if (z > a && z < a + 10) h += m * k * Math.min(clamp((z - a) / .12, 0, 1), clamp((a + 10 - z) / 3, 0, 1)); for (const [a, k] of DITCH) if (z > a && z < a + k + .3) h -= m * 1.4 * clamp(Math.min(z - a, a + k + .3 - z) / .15, 0, 1); }
    for (const [cx, cz, r] of [MUD, SAND]) { const e = Math.hypot(x - cx, z - cz); if (e < r) h -= .5 * ss((r - e) / 9); }
    return h; }
  surf(x, z) { // which of SURF lies here
    if (Math.abs(x) < 8 && z > -50 && z < 1230 || Math.abs(x) < 22 && Math.abs(z) < 20) return 1; if (z > 55 && x > 34 && x < 131) for (const r of RAMPS) if (Math.abs(x - r.x) < 10 && z > 66 && z < 70 + r.top / r.k + 24 + r.top / .27) return 1;
    if (x > -69 && x < -51 && z > 54 && z < 216) return 1; for (const [q, i] of [[MUD, 3], [SAND, 2]]) if (Math.hypot(x - q[0], z - q[1]) < q[2] - 1) return i; return 0; }
  normal(x, z, d = .3) { const a = this.h(x - d, z) - this.h(x + d, z), b = this.h(x, z - d) - this.h(x, z + d), l = 1 / Math.hypot(a, 2 * d, b); return [a * l, 2 * d * l, b * l]; }
  hit(p, e) { // where a line from p to e runs into the ground, 0 to 1; 2 = it does not
    const L = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), n = Math.max(1, Math.ceil(L / 4)), q = [0, 0, 0], under = t => { for (let i = 0; i < 3; i++) q[i] = p[i] + (e[i] - p[i]) * t; return q[1] < BASE + 60 && q[1] < this.h(q[0], q[2]); }; if (under(0)) return 0;
    for (let i = 1; i <= n; i++) if (under(i / n)) { let a = (i - 1) / n, b = i / n; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; under(m) ? b = m : a = m; } return a; } return 2; }
}

/* ---------- what a vehicle stands on ---------- */
const isWheel = t => t >= 152 && t < 156, isTrack = t => t === 154 || t === 155, canTrack = t => t === 152 || isTrack(t), FIXED = { k: 0, h: 0, tr: .06 };
function findChassis(blocks, grid, mp, lines) {
  const wheels = [], C = { wheels, tracks: [], lines: lines || [], lone: 0 }, by = new Map(), n = blocks.filter(b => isWheel(b.t) && b.alive !== false && !(b.grp >= 0) && !(b.r > 3)).length || 1, share = mp.m / n;
  blocks.forEach((b, i) => { if (!isWheel(b.t) || b.alive === false || b.grp >= 0 || b.r > 3) return; const d = DIRS[b.r & 3], j = at(grid, b.x - d[0], b.y, b.z - d[2]), m = j >= 0 && blocks[j].t === 156 && !(blocks[j].r > 3) && !((blocks[j].r ^ b.r) & 1) ? blocks[j] : null, o = optOf(b), s = m ? optOf(m) : null, S = s ? { k: s[0] * 5e4, h: s[1] / 100, tr: s[2] / 100 } : FIXED, R = o[0] / 20;
    const w = { i, x: b.x, y: b.y, z: b.z, d, side: Math.sign(b.x - mp.c[0]) || 1, along: d[0] ? 2 : 0, R, wd: isTrack(b.t) ? .62 : .3 + R * .35, track: null, steer: b.t === 153 ? o[1] / 57.3 : 0, sus: !!m, mount: j >= 0, h: S.h, tr: S.tr, k: S.k || share * GRAV / (.35 * S.tr), c: .35 * S.tr, pc: null, N: 0, a: 0, spin: 0, slip: 0, sx: 0, sy: 0, line: -1, sf: 0, load: R * R * 2.4e5 };
    w.cd = (m ? .6 : 1.1) * Math.sqrt(w.k * share); wheels.push(w); by.set(i, w); });
  // a track goes round the wheels it was put on: those with the same track number, in one line on one side
  const rows = new Map(); for (const w of wheels) { const no = canTrack(blocks[w.i].t) && w.along === 2 ? optOf(blocks[w.i])[1] : 0; if (!no) continue; const k = no + '|' + w.x + '|' + w.d[0]; rows.has(k) || rows.set(k, []); rows.get(k).push(w); }
  for (const L of rows.values()) { L.sort((a, b) => a.z - b.z || a.y - b.y); if (L.length < 2) continue; const t = { wheels: L, x: L[0].x, side: L[0].side, drive: L.filter(w => blocks[w.i].t !== 155).length, line: -1, at: 0, v: 0 }; for (const w of L) { w.track = t; w.wd = .62; } C.tracks.push(t);
    // the sloping ends of a track grip too: small wheels nobody sees, between the wheels on the ground and the ones held up at each end
    const lo = w => w.y - w.h - w.R, y0 = Math.min(...L.map(lo)), low = L.filter(w => lo(w) < y0 + .25), pads = []; for (const [a, b] of [[low[0], L[0]], [low[low.length - 1], L[L.length - 1]]]) if (a !== b) for (const q of [.33, .67]) { const R = mix(a.R, b.R, q); pads.push({ ...a, i: -1, pad: true, sus: false, x: a.x, y: mix(a.y - a.h - .35 * a.tr, b.y - b.h, q), z: mix(a.z, b.z, q), R, h: 0, tr: FIXED.tr, k: share * GRAV / (.35 * FIXED.tr), c: 0, line: -1 }); } for (const p of pads) p.cd = 1.1 * Math.sqrt(p.k * share); t.pads = pads; }
  for (const t of C.tracks) wheels.push(...t.pads);
  for (const w of wheels) if (!w.pad && isTrack(blocks[w.i].t) && !w.track) C.lone++;
  C.lines.forEach((n, l) => { for (const i of n.wheels) { const w = by.get(i); if (!w || !(n.P > 0)) continue; if (w.track) { w.track.line = l; for (const q of w.track.wheels.concat(w.track.pads)) q.line = l; } else w.line = l; } });
  const still = wheels.filter(w => !w.steer && w.along === 2), P = still.length ? still : wheels; { const X = wheels.map(w => w.x), lo = Math.min(...wheels.map(w => w.y - w.h - w.R)); C.tip = wheels.length ? Math.max(.1, Math.min(Math.max(...X) - mp.c[0], mp.c[0] - Math.min(...X)) / Math.max(.3, mp.c[1] - lo)) : 1; } C.pivot = P.length ? P.reduce((a, w) => a + w.z, 0) / P.length : 0; const st = wheels.filter(w => w.steer); C.base = st.length ? Math.max(1, ...st.map(w => Math.abs(w.z - C.pivot))) : 0; return C;
}
/* What a line of shafts can push with at speed v (m/s), backwards if dir < 0. Without a transmission there is one gear: slow to start, and no way back.
   An engine pulls best in the middle of its range, so more gears keep it there. g = the gear it is in, or -1 to pick the best one -> [newtons, gear] */
const gearsOf = n => { const o = n.gb || [1, 45], k = n.gb ? o[0] : 1, L = []; for (let i = 0; i < k; i++) L.push(o[1] / 3.6 * Math.pow(1.55, i - k + 1)); return L; };
const pull = (P, v, top) => { const x = v / top; return x >= 1.04 ? 0 : P / .7155 * (1.2 - .5 * x * x) / top * clamp((1.04 - x) / .04, 0, 1); };
function linePull(n, v, dir) { if (!(n.P > 0) || dir < 0 && !n.gear) return [0, 0]; const L = gearsOf(n), P = n.P * (n.gear ? .96 : 1); v = Math.abs(v); let b = 0, g = 0; (dir < 0 ? L.slice(0, Math.max(1, Math.ceil(L.length / 2))) : L).forEach((t, i) => { const f = pull(P, v, t); if (f > b) { b = f; g = i; } }); return [b, g + 1]; }
const sinkOf = (s, w, N) => { const A = w.track ? w.track.wide / w.track.wheels.length : w.wd * Math.max(.18, w.R * .45), q = N / A / 1000 / s.soft; return { q, roll: s.roll + .05 * Math.pow(Math.min(q, 9), 1.5) * (s.soft < 1e6 ? 1 : 0), grip: (s.grip + (w.track && s.soft < 1e6 ? .12 : 0)) / (1 + .3 * Math.min(q, 6)) }; };
const wideOf = t => { const L = t.wheels, y = Math.min(...L.map(w => w.y - w.h - w.R)), low = L.filter(w => w.y - w.h - w.R < y + .25); t.low = low.length; t.wide = .62 * Math.max(1, low[low.length - 1].z - low[0].z + .6); };

/* Places on the hull that can scrape the ground: up to 160 of the blocks on its outside */
function skin(s) { const L = []; for (const b of s.b) { if (!b.alive || b.t >= 152 && b.t < 157 || b.grp >= 0) continue; let f = 0; for (const e of DIRS) if (at(s.grid, b.x + e[0], b.y + e[1], b.z + e[2]) < 0) f++; if (f > 1) L.push(b); } L.sort((a, b) => a.y - b.y); const n = L.length, o = []; for (let i = 0; i < n && o.length < 160; i += Math.max(1, n / 160)) o.push(L[i | 0]); return o; }
function chassisOf(s) { if (s.chassis) return s.chassis; const old = s.chassis0, C = s.chassis = s.chassis0 = findChassis(s.b, s.grid, { m: s.mass, c: s.com }, s.pow.lines); C.tracks.forEach(wideOf); C.skin = skin(s); if (old) for (const w of C.wheels) { const q = old.wheels.find(q => q.i === w.i); if (q && w.i >= 0) for (const k of ['c', 'pc', 'spin', 'a', 'sx', 'sy']) w[k] = q[k]; } return C; }

function landForces(s, dt, add) {
  const G = s.world.land, C = chassisOf(s), R = s.R, up = [R[1], R[4], R[7]], M = s.mass, k = s.ctrl, thr = s.thr;
  if (Math.abs(k.rudder || 0) < .02 && Math.abs(s.rud) < .05) { const h = Math.atan2(R[2], R[8]); if (s.keep === undefined || Math.abs(s.w[1]) > .12) s.keep = h; let e = s.keep - h; e -= Math.round(e / 6.2832) * 6.2832; s.trimR = clamp(-(e * 2.5 - s.w[1] * 1.2) * (s.fwd < 0 ? -1 : 1), -.3, .3); } else { s.keep = undefined; s.trimR = 0; } /* hands off the wheel: the driver keeps it straight */
  const rud = Math.abs(s.fwd || 0) > .8 ? clamp(s.rud + s.trimR, -1, 1) : s.rud, fwdW = [R[2], R[5], R[8]], v0 = s.vel[0] * fwdW[0] + s.vel[1] * fwdW[1] + s.vel[2] * fwdW[2], still = Math.abs(v0) < 1, off = s.dead;
  const lineN = C.lines.map(() => 0), lineV = C.lines.map(() => 0); let use = 0, load = 0;
  const brake = off || k.brake ? 1 : Math.abs(k.throttle || 0) < .05 && still ? 1 : thr * v0 < 0 && Math.abs(v0) > 1.2 ? Math.min(1, Math.abs(thr) * 1.2) : 0;
  const lim = GRAV * Math.min(.55, .5 * C.tip), bend = C.base ? Math.min(1, Math.atan(C.base * lim / Math.max(1, v0 * v0)) / .6) : 1; // the faster, the less the wheels turn, or it rolls over
  for (const w of C.wheels) { // how hard the ground pushes back on each wheel
    const y1 = w.y - w.h - .35 * w.tr, hub = s.toWorld(w.x, y1, w.z), a = w.steer ? -rud * Math.min(w.steer, .6 * bend + .02) * Math.sign(w.z - C.pivot || 1) : 0; w.a += clamp(a - w.a, -dt * 2.4, dt * 2.4);
    const ca = Math.cos(w.a), sa = Math.sin(w.a), f = s.dirW(w.along === 2 ? [sa, 0, ca] : [ca, 0, -sa]), u = up[1]; let pen = -9, bx = hub[0], bz = hub[2];
    for (const o of [-.75, 0, .75]) { const x = hub[0] + f[0] * w.R * o, z = hub[2] + f[2] * w.R * o, q = G.h(x, z) - (hub[1] + f[1] * w.R * o - w.R * Math.sqrt(1 - o * o)); if (q > pen) { pen = q; bx = x; bz = z; } }
    pen = u > .25 ? pen / u : -9; const c = clamp(pen, 0, w.tr), rate = w.pc === null ? 0 : (Math.max(0, pen) - w.pc) / dt; w.c = c; w.on = pen > 0; w.pc = Math.max(0, pen); w.N = 0; if (pen <= 0) { w.sx = w.sy = 0; w.c = Math.max(0, w.c); continue; }
    w.N = clamp(w.k * Math.min(pen, w.tr) + (pen > w.tr ? w.k * 7 * (pen - w.tr) : 0) + w.cd * clamp(rate, -3, 3), 0, M * 60); if (pen > w.tr) w.hard = s.world.time;
    w.n = G.normal(bx, bz, w.R * .6); const gy = G.h(bx, bz); w.p = [bx, gy, bz]; w.sf = G.surf(bx, bz); w.sk = sinkOf(SURF[w.sf], w, w.N); let q = f[0] * w.n[0] + f[1] * w.n[1] + f[2] * w.n[2]; const g = f.map((v, i) => v - w.n[i] * q), l = 1 / (Math.hypot(...g) || 1); w.f = g.map(v => v * l); w.s = [w.n[1] * w.f[2] - w.n[2] * w.f[1], w.n[2] * w.f[0] - w.n[0] * w.f[2], w.n[0] * w.f[1] - w.n[1] * w.f[0]];
    const v = s.velAt(w.p); w.vf = v[0] * w.f[0] + v[1] * w.f[1] + v[2] * w.f[2]; w.vs = v[0] * w.s[0] + v[1] * w.s[1] + v[2] * w.s[2]; load += w.N; if (w.line >= 0) { lineN[w.line] += w.N; lineV[w.line] += w.N * w.vf; }
  }
  // the engines: each shaft line shares its push over its wheels by the weight on them
  const E = s.gearbox || (s.gearbox = { g: 0, t: 0 }), dir = thr < 0 ? -1 : 1, push = C.lines.map((n, l) => { if (off || !lineN[l] || Math.abs(thr) < .03 || brake > .5) return 0; const v = lineV[l] / lineN[l]; let [F, g] = linePull(n, v * dir > 0 ? v : 0, dir); F = Math.min(F, M * GRAV * (.4 + Math.max(0, fwdW[1] * dir) * 1.05)); /* the driver feeds it in, or it would rear up */ if (g !== E.g) { if (E.g && g > E.g) E.t = .12; E.g = g; } const G = gearsOf(n), ask = Math.abs(thr) > .97 ? 1 : clamp((Math.abs(thr) * G[G.length - 1] - v * dir) / .8, 0, 1); /* half throttle = half speed, uphill too */ return F * dir * ask * (E.t > 0 ? .25 : 1) * (s.supply && s.fuel <= 0 ? .15 : 1); });
  E.t -= dt; E.r = thr < -.03; if (still && Math.abs(thr) < .03) E.g = 0;
  const tr = C.tracks.length > 0, turn = tr && Math.abs(rud) > .03 && !off, wmax = Math.min(.75, Math.min(4.2, lim) / Math.max(1, Math.abs(v0))), wd = -rud * wmax; let spin = 0;
  for (const w of C.wheels) { if (!w.N) { w.spin += (w.sv || 0) * dt; continue; } const mu = w.sk.grip, top = mu * w.N, t = w.track, L = w.line >= 0 ? C.lines[w.line] : null; let F = 0, hold = brake * .8;
    if (L) F = push[w.line] * w.N / lineN[w.line];
    if (t && turn) { const want = -(w.x - s.com[0]) * (wd - s.w[1]) * 3 * w.N, go = L && L.gear || want * w.vf < 0; /* only a transmission can drive one side forward and the other back; without it a track can only be slowed */ hold = k.brake ? 1 : 0; if (go) F += clamp(want, -.85 * top, .85 * top) * (want * w.vf > 0 ? s.turnK === undefined ? 1 : s.turnK : 1); }
    const wants = Math.abs(F); if (hold) F = 0; else { if (w.line < 0 || Math.abs(thr) < .03) F -= clamp(w.vf * 2, -1, 1) * w.N * (w.line >= 0 ? .03 : 0); }
    if (hold) { w.sx = clamp(w.sx + w.vf * dt, -.04, .04); F = -clamp((w.sx * 24 + w.vf * 2.5) * w.N, -top * hold, top * hold); } else { w.sx = 0; use += Math.max(0, clamp(F, -top, top) * w.vf); F = clamp(F, -top, top); }
    w.slip = !hold && wants > top * 1.02 ? Math.min(1, wants / top - 1) : 0; spin = Math.max(spin, w.slip);
    F -= clamp(w.vf * 4, -1, 1) * Math.min(w.sk.roll, hold ? 0 : 9) * w.N; // rolling, and ploughing through what it sinks into
    const side = (t && turn ? .5 : 1) * top, room = Math.sqrt(Math.max(.12 * side * side, side * side - (t ? .3 : 1) * F * F)); w.sy = clamp((w.sy + w.vs * dt) * Math.exp(-Math.abs(w.vf) * dt / .5), -.04, .04); const S = -clamp((w.sy * 24 + w.vs * 2.5) * w.N, -room, room);
    add(w.p, [w.n[0] * w.N + w.f[0] * F + w.s[0] * S, w.n[1] * w.N + w.f[1] * F + w.s[1] * S, w.n[2] * w.N + w.f[2] * F + w.s[2] * S]);
    w.sv = hold > .9 ? 0 : (w.vf + (w.slip ? w.slip * 5 * Math.sign(F || 1) : 0)) / w.R; w.spin += w.sv * dt; }
  for (const t of C.tracks) { let v = 0, n = 0; for (const w of t.wheels) if (w.N) { v += (w.sv || 0) * w.R; n++; } t.v = n ? v / n : 0; t.at += t.v * dt; for (const w of t.wheels) if (!w.N) w.sv = t.v / w.R; }
  { const P = C.lines.reduce((a, n, l) => a + (lineN[l] ? n.P : 0), 0), k = use > P ? clamp((s.turnK === undefined ? 1 : s.turnK) * P / use, .05, 1) : 1; s.turnK = s.turnK === undefined ? k : mix(s.turnK, k, .3); use = Math.min(use, P); } /* turning takes engine power too */
  s.landW = use; s.landLoad = load / (M * GRAV); s.slipping = spin; s.fwd = v0;
  // the hull itself on the ground
  const fly = IW.isAir && s.b.some(IW.isAir), W = s.world; let hit = 0; const n = Math.max(4, C.hits || 4), ks = M * GRAV / .05 / n, cs = 2 * .5 * Math.sqrt(ks * M / n), low = s.pos[1] - s.radius; if (low < BASE + 60) for (const b of C.skin) { if (!b.alive) continue; const p = s.toWorld(b.x, b.y, b.z), g = G.h(p[0], p[2]), pen = g - p[1] + .5; if (pen <= 0) continue; hit++; const N = G.normal(p[0], p[2], .5); p[1] -= .5; const v = s.velAt(p), vn = v[0] * N[0] + v[1] * N[1] + v[2] * N[2], crash = vn < -7 && fly && !(b.crash > W.time - .15) ? (b.crash = W.time, s.hurt(s.b.indexOf(b), (vn * vn - 40) * .9)) : 0, F = clamp(ks * Math.min(pen, .6) - cs * vn, 0, M * 40 / n * 4), t = [v[0] - N[0] * vn, v[1] - N[1] * vn, v[2] - N[2] * vn], l = Math.hypot(...t), m = l > 1e-4 ? Math.min(.55 * F, M / n * l * 8) / l : 0; add(p, [N[0] * F - t[0] * m, N[1] * F - t[1] * m, N[2] * F - t[2] * m]); }
  C.hits = hit; s.scrape = hit;
  if (IW.airOf && s.b.some(IW.isAir)) return; /* what flies has its own wind, in air.js */
  const B = s.box, A = (B[3] - B[0]) * (B[4] - B[1]) * .6, sp = Math.hypot(...s.vel), D = -.5 * 1.22 * A * sp; add(s.pos, [s.vel[0] * D, s.vel[1] * D, s.vel[2] * D]); // the wind
}
/* The wheels on a co-op player's screen: L = for each one how far it is pressed in (cm, -1 = off the ground), its angle and its turning speed, sent by the host */
function landShow(s, L, dt) { const C = chassisOf(s), G = s.world.land, k = Math.min(1, dt * 15); if (L.length !== C.wheels.length * 3) return;
  C.wheels.forEach((w, i) => { const c = L[i * 3]; w.c += (Math.max(0, c) / 100 - w.c) * k; w.a += (L[i * 3 + 1] / 100 - w.a) * k; w.sv = L[i * 3 + 2] / 10; w.spin += w.sv * dt; w.N = c < 0 ? 0 : 1; w.slip = 0; if (w.N) { const p = s.toWorld(w.x, w.y - w.h, w.z); w.p = [p[0], G.h(p[0], p[2]), p[2]]; w.sf = G.surf(p[0], p[2]); } });
  for (const t of C.tracks) { let v = 0, n = 0; for (const w of t.wheels) if (w.N) { v += w.sv * w.R; n++; } t.at += (n ? v / n : 0) * dt; } }
const landRow = s => chassisOf(s).wheels.flatMap(w => [w.N ? Math.round((w.c || 0) * 100) : -1, Math.round((w.a || 0) * 100), Math.round((w.sv || 0) * 10)]);
/* Set a vehicle down on its wheels */
function landPlace(s, x, z, heading) { const h = heading === undefined ? Math.atan2(s.R[2], s.R[8]) : heading; s.q = [0, Math.sin(h / 2), 0, Math.cos(h / 2)]; IW.qmat(s.q, s.R); s.vel = [0, 0, 0]; s.w = [0, 0, 0]; s.pos = [x, 0, z]; const C = chassisOf(s), G = s.world.land; let y = -1e9; for (const w of C.wheels) { w.pc = null; w.sx = w.sy = w.a = 0; const p = s.toWorld(w.x, w.y - w.h, w.z); y = Math.max(y, G.h(p[0], p[2]) + w.R - p[1]); } for (const b of C.skin) { const p = s.toWorld(b.x, b.y, b.z); y = Math.max(y, G.h(p[0], p[2]) + .5 - p[1]); } s.pos[1] = y + .02; s.thr = 0; }

/* What the shipyard shows: speed, the steepest slope, and what is wrong */
function landReport(blocks, r) {
  const mp = { m: r.mass, c: r.com }, C = findChassis(blocks, r.grid, mp, r.power.lines); C.tracks.forEach(wideOf); C.wheels = C.wheels.filter(w => !w.pad); const W = [], out = { chassis: C, warn: W, wheels: C.wheels.length, tracks: C.tracks.length }, L = C.wheels, low = Math.min(...L.map(w => w.y - w.h - w.R)), down = L.filter(w => w.y - w.h - w.R < low + .25 + w.tr * .3), each = r.mass * GRAV / Math.max(1, down.length), driven = down.filter(w => w.line >= 0), part = driven.length / Math.max(1, down.length);
  const road = SURF[1], res = v => Math.max(road.roll, .013) * r.mass * GRAV + .5 * 1.22 * out.area * v * v; { let x0 = 99, x1 = -99, y0 = 99, y1 = -99; for (const b of blocks) { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); y0 = Math.min(y0, b.y); y1 = Math.max(y1, b.y); } out.area = (x1 - x0 + 1) * (y1 - y0 + 1) * .6; }
  const use = [...new Set(driven.map(w => w.line))].map(l => C.lines[l]), F = (v, d = 1) => Math.min(use.reduce((a, n) => a + linePull(n, v, d)[0], 0), road.grip * part * r.mass * GRAV); let v = 0; while (v < 60 && F(v) > res(v)) v += .1; out.speed = v * 3.6; out.slope = Math.min(Math.asin(clamp(use.reduce((a, n) => a + linePull(n, 1.5, 1)[0], 0) / (r.mass * GRAV) - road.roll, 0, 1)), Math.atan(road.grip * part)) * 57.3; out.each = each;
  const area = C.tracks.length ? C.tracks.reduce((a, t) => a + t.wide, 0) + down.filter(w => !w.track).reduce((a, w) => a + w.wd * Math.max(.18, w.R * .45), 0) : down.reduce((a, w) => a + w.wd * Math.max(.18, w.R * .45), 0); out.press = r.mass * GRAV / Math.max(.01, area) / 1000; out.gears = use.length && use[0].gb ? use[0].gb[0] : 1; out.power = use.reduce((a, n) => a + n.P, 0); out.back = use.some(n => n.gear);
  if (!L.length) return out; if (!driven.length) W.push(r.power.engines ? 'No engine power reaches a wheel. Join the engine to the inner side of a drive wheel, with a transmission, drive shafts or a suspension.' : 'No engine to turn the wheels.'); else if (!out.back) W.push('Without a transmission it has one gear and cannot reverse.');
  if (C.lone) W.push('Track wheels without a track. Press Inspect, then Make tracks, and click the wheels.'); if (C.tracks.some(t => !t.drive)) W.push('A track has no track drive wheel, so it only rolls along.'); if (C.tracks.length === 1) W.push('Only one track. It needs one on each side.'); if (C.tracks.length > 1 && driven.length && C.tracks.some(t => t.drive && t.line < 0)) W.push('A track gets no engine power.');
  if (!C.tracks.length && !L.some(w => w.steer)) W.push('Nothing steers. Add steering wheels.'); if (L.some(w => !w.mount)) W.push('A wheel has nothing on its inner side to hold it. Press R, X or Z to turn it.'); if (L.some(w => w.along !== 2)) W.push('A wheel points across the vehicle. Press R, X or Z to turn it.');
  const c = r.com, x0 = Math.min(...down.map(w => w.x)), x1 = Math.max(...down.map(w => w.x)), z0 = Math.min(...down.map(w => w.z)), z1 = Math.max(...down.map(w => w.z)); if (c[0] < x0 || c[0] > x1 || c[2] < z0 || c[2] > z1) W.push('Its weight is not between its wheels, so it falls over.'); else if (Math.min(x1 - c[0], c[0] - x0) / Math.max(.5, c[1] - low) < .55) W.push('Tall and narrow: it tips over easily. Put the wheels farther apart, or weight lower.');
  if (down.some(w => !w.track && each > w.load)) W.push('The wheels carry too much weight. Add more, or make them bigger.'); { const S = L.filter(w => w.sus && w.k * w.tr < each * 1.15); if (S.length) W.push('The suspension is too soft for this weight. Make it stiffer, or set it to automatic.'); }
  { const Q = L.slice().sort((a, b) => a.z - b.z); if (Q.some((w, i) => Q.slice(i + 1).some(q => q.x === w.x && q.y === w.y && q.z - w.z < q.R + w.R - .03))) W.push('Two wheels are too close and touch each other.'); }
  let y0 = 99; for (const b of blocks) if (!(b.t >= 152 && b.t < 157)) y0 = Math.min(y0, b.y - .5); out.clear = y0 - low; if (out.clear < .05) W.push('The hull is lower than the wheels. Move the wheels down, or raise the suspension height.'); return out;
}
Object.assign(IW, { SURF, TestField, findChassis, landForces, landPlace, landShow, landRow, landReport, linePull, isWheel, isTrackWheel: isTrack, canTrack, landBase: BASE, chassisOf });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
