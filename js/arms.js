/* Special weapons: the Storm Coil, the hedgehog, the rocket rack, the flamethrower, the mortar and the smoke launcher, and the ram spike, which needs no key. They are devices like the mine layers in mines.js (dev on the block, state in b.dv), each with its own key.
   Rockets fly as ordinary shells. Hedgehog charges are in W.charges. Everything seen or heard goes out as an event, so co-op needs nothing of its own. Drawing is in armview.js */
(function (root) {
'use strict';
const IW = root.IW, { T, clamp, DIRS, at, GRAV } = IW, RAD = Math.PI / 180;
/* bit = in ctrl.launch, max = carried, kg = what one takes from the ammo storage, every = seconds between two uses, side / up / down = how far it turns from where it points, in degrees */
const ARMS = {
  /* range = to the first enemy, jump = from hull to hull, jumps = how many more, keep = what each jump leaves, dmg = at the point it strikes, r = metres around it, emp = kg of pulse filling */
  coil: { name: 'Storm Coil', key: '/', code: 'Slash', bit: 32, range: 180, jump: 110, jumps: 4, keep: .75, wind: 1.4, every: 16, dmg: 260, r: 3.2, emp: .2 },
  /* n = charges in a throw, tnt = each, deep = goes off at this depth, near / far = how far it throws, mid = without a target, ring = metres, deck = what is left of a blast that never got off the deck */
  hog: { name: 'Hedgehog', key: ';', code: 'Semicolon', bit: 64, n: 12, max: 36, kg: 45, every: 10, tnt: 20, deep: 5, near: 45, far: 110, mid: 70, ring: 6.5, sink: 6, fly: 2.6, deck: .3, side: 25 },
  /* gap = seconds between rockets, tnt = each, off = how far they stray, in degrees, tall = the share of that up and down */
  rack: { name: 'Rocket rack', key: "'", code: 'Quote', bit: 128, n: 24, max: 24, kg: 25, every: 30, gap: .12, near: 200, far: 1800, cal: 122, m: 45, tnt: 4, v0: 45, ra: 52, off: 2.2, tall: .4, side: 40, top: 45 },
  /* max = seconds of fuel, dps = on the block in the middle for a block that burns like a plain one, t = seconds a fire keeps going */
  flame: { name: 'Flamethrower', key: '[', code: 'BracketLeft', bit: 256, max: 12, kg: 40, every: 0, range: 60, dps: 60, t: 14, side: 60, up: 35, down: 35, rest: 2 },
  /* lift = how steeply it throws, in degrees, off = how far a shell strays, as a share of the distance, pk / dm = how it gets through a deck, v = metres it goes on inside */
  mort: { name: 'Mortar', key: ']', code: 'BracketRight', bit: 512, max: 12, kg: 110, every: 7, near: 120, far: 900, lift: 66, off: .009, cal: 280, m: 200, tnt: 3.5, pk: 4, dm: 800, v: 3, side: 180 },
  /* go x gap = seconds it makes smoke, r = how big a cloud gets, in metres, t = seconds it lasts, seen = closer than this smoke hides nobody */
  smoke: { name: 'Smoke launcher', key: '\\', code: 'Backslash', bit: 1024, max: 3, kg: 60, every: 25, go: 15, gap: .8, r0: 14, r: 32, t: 22, seen: 60, side: 180 },
  /* n = bomblets, open = metres above whatever is below where it lets them out, long = how unevenly they fly on, which makes the strip long, wide = m/s to the sides, kg / jet / tnt = of one bomblet, jet in mm */
  clus: { name: 'Cluster dispenser', key: '-', code: 'Minus', bit: 2048, max: 4, kg: 320, every: 3, n: 64, open: 90, long: .35, wide: 5, bomb: 4, jet: 170, tnt: .7, side: 180 },
  /* n = in one launch, live = of one vehicle in the air, fuel = seconds, sp = m/s, far = metres it finds a target, ring = metres off the hull they circle at, up = above it, cal / gap = their gun */
  drone: { name: 'Drone launcher', key: '=', code: 'Equal', bit: 4096, max: 8, kg: 150, every: 40, n: 4, live: 8, go: 4, gap: .5, fuel: 60, sp: 42, hp: 45, far: 2000, ring: 150, least: 215, up: 45, cal: 30, shot: 1.1, side: 180 } };
/* The ram spike. least = m/s below which it does nothing, dmg = for each m/s on the block in the middle, at 50 tonnes of push, wide / deep = metres of the hole, every = seconds between two stabs, guard = what its own ship is spared of the crash */
const RAM = { least: 4, dmg: 90, wide: 1.6, deep: 1.5, more: .45, most: 10, every: 1.5, guard: 3 };
const KINDS = Object.keys(ARMS), foe = (s, q) => q.team !== s.team && !q.dead && !q.gone, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73;
const ground = (W, x, z) => W.land ? W.land.h(x, z) : W.isles ? W.isles.h(x, z) : -1e9;
/* the device for a block, for devsOf in mines.js */
function armOf(s, b, bi, no) { const k = T[b.t].dev, g = ARMS[k], v = b.dv || (b.dv = { left: g.max && !s.supply ? g.max : 0, cd: 0, at: 0, fill: 0 }); return { bi, b, v, k, g, arm: 1, max: g.max || 0, wrong: k === 'hog' && no() || k === 'clus' && !IW.canDo({ blocks: s.b.filter(q => q.alive) }).fly, state: 'ready' }; }
/* where it points, as three directions in the world: ahead, to its left, up */
function face(s, b) { const d = DIRS[(b.r || 0) & 3]; let x = d[0], z = d[2]; if (b.grp >= 0) { const a = s.turn(b.grp, b.x, b.z), c = s.turn(b.grp, b.x + x, b.z + z); x = c[0] - a[0]; z = c[1] - a[1]; } return [s.dirW([x, 0, z]), s.dirW([z, 0, -x]), s.dirW([0, 1, 0])]; }
/* turns towards a direction as far as it can. -> [direction, how many degrees it falls short] */
function swing(s, d, u) {
  const g = d.g, F = face(s, d.b), dot = a => a[0] * u[0] + a[1] * u[1] + a[2] * u[2], f = dot(F[0]), l = dot(F[1]), h = dot(F[2]), yaw = Math.atan2(l, f), up = Math.atan2(h, Math.hypot(f, l)), y = clamp(yaw, -g.side * RAD, g.side * RAD), p = clamp(up, -(g.down || 10) * RAD, (g.up || 70) * RAD), c = Math.cos(p), k = [Math.cos(y) * c, Math.sin(y) * c, Math.sin(p)];
  return [[0, 1, 2].map(i => F[0][i] * k[0] + F[1][i] * k[1] + F[2][i] * k[2]), Math.max(Math.abs(yaw - y), Math.abs(up - p)) / RAD];
}
const toward = (o, p) => { const u = p.map((c, i) => c - o[i]), l = Math.hypot(...u) || 1; return u.map(c => c / l); };
/* ---------- Storm Coil ---------- */
/* lightning tears at everything within a few metres, whatever its armour, and a small pulse knocks out electronics */
function strike(W, by, S, p, k) { const g = ARMS.coil, L = []; S.b.forEach((b, i) => { if (!b.alive) return; const D = dist(S.blockWorld(i), p); if (D < g.r) L.push([i, g.dmg * k * (1 - D / g.r * .8)]); }); by.hits = (by.hits || 0) + 1; for (const [i, d] of L) S.hurt(i, d, by); W.pulse(p, g.emp * k, by); }
/* the block of S nearest to p that is above the water */
function nearest(W, S, p, far) { let best = null, bd = far; S.b.forEach((b, i) => { if (!b.alive) return; const q = S.blockWorld(i), D = dist(q, p); if (D < bd && (W.land || q[1] > W.waveH(q[0], q[2]) - .3)) { bd = D; best = q; } }); return best && [best, bd]; }
const coilAim = (s, d) => IW.hookReach(s, d, d.g.range, (a, q) => foe(a, q) && !q.calm, true);
function zap(s, d, h) {
  const W = s.world, g = d.g, o = IW.hookSpot(s, d.b), P = [o[0], o[1] + .6, o[2]], done = new Set([h.S]), G = W.land || W.isles; let S = h.S, p = S.blockWorld(h.i), k = 1; d.v.cd = g.every; s.fought = W.time;
  for (let n = 0; ; n++) { P.push(...p); strike(W, s, S, p, k); if (n >= g.jumps) break; let best = null; for (const q of W.ships) { if (done.has(q) || !foe(s, q) || q.calm || dist(q.pos, p) > q.radius + g.jump) continue; const e = nearest(W, q, p, best ? best[1] : g.jump); if (e && !(G && G.hit([p[0], p[1] + 1, p[2]], [e[0][0], e[0][1] + 1, e[0][2]]) < 1)) best = [e[0], e[1], q]; } if (!best) break; p = best[0]; S = best[2]; done.add(S); k *= g.keep; }
  W.events.push({ k: 'zap', ship: s, p: o, P });
}
/* ---------- hedgehog ---------- */
function throwHogs(s, d) {
  const W = s.world, g = d.g, o = IW.hookSpot(s, d.b), a = s.ctrl.aim, F = face(s, d.b), [u] = swing(s, d, a ? toward(o, [a[0], o[1], a[2]]) : F[0]), h = Math.hypot(u[0], u[2]) || 1, R = a ? clamp(Math.hypot(a[0] - o[0], a[2] - o[2]), g.near, g.far) : g.mid, c = [o[0] + u[0] / h * R, o[2] + u[2] / h * R], n = Math.min(g.n, Math.floor(d.v.left)), V = []; o[1] += .8;
  for (let i = 0; i < n; i++) { const r = i % 3 ? g.ring : g.ring * .4, q = i * 2 * Math.PI / n, x = c[0] + Math.cos(q) * r + gauss() * .7, z = c[1] + Math.sin(q) * r + gauss() * .7, v = [(x - o[0]) / g.fly, (W.waveH(x, z) - o[1]) / g.fly + GRAV * g.fly / 2, (z - o[2]) / g.fly]; W.charges.push({ p: o.slice(), v, by: s, g, t: 0, wet: 0 }); V.push(...v); }
  d.v.left -= n; d.v.cd = g.every; s.fought = W.time; W.events.push({ k: 'hogs', ship: s, p: o, V });
}
function armStep(W, dt) {
  if (W.cans.length) canStep(W, dt);
  if (W.smokes.length) { for (const c of W.smokes) c.t += dt; W.smokes = W.smokes.filter(c => c.t < ARMS.smoke.t); }
  for (const c of W.charges) { const p = c.p, o = p.slice(), g = c.g; c.t += dt; if (c.wet) { for (const i of [0, 2]) c.v[i] *= Math.max(0, 1 - 3 * dt); c.v[1] += (-g.sink - c.v[1]) * Math.min(1, 4 * dt); } else c.v[1] -= GRAV * dt; for (let i = 0; i < 3; i++) p[i] += c.v[i] * dt;
    let hit = null; for (const S of W.ships) { if (S.gone || S === c.by && c.t < 1) continue; const h = S.raycast(o, p, null); if (h && (!hit || h.t < hit.t)) hit = h; }
    const w = W.waveH(p[0], p[2]), go = (q, k) => { c.gone = 1; const deep = c.wet && W.waveH(q[0], q[2]) - q[1] > .3; W.explode(q.slice(), g.tnt * k, c.by, null, deep ? { water: true } : {}); };
    if (hit && !c.wet && (c.hop = (c.hop || 0) + 1) < 4) { /* on a deck it bounces and rolls off over the nearer side */ const S = hit.ship, x = S.dirW([S.toLocal(hit.p)[0] < 0 ? -1 : 1, 0, 0]), n = hit.n; c.v = [x[0] * 5 + n[0] * 2 + S.vel[0], 4, x[2] * 5 + n[2] * 2 + S.vel[2]]; c.p = hit.p.map((q, i) => q + n[i] * .35); W.events.push({ k: 'hop', ship: c.by, p: c.p.slice(), V: c.v.slice() }); continue; }
    if (hit) { c.by.hits = (c.by.hits || 0) + 1; go(hit.p, c.wet ? 1 : g.deck); continue; } /* most of a blast on deck goes up into the air */
    if (!c.wet && p[1] < w) { c.wet = 1; W.events.push({ k: 'splash', p: [p[0], w, p[2]], cal: 90 }); } if (p[1] < ground(W, p[0], p[2])) { go(p, 1); continue; }
    if (c.wet) { const D = w - p[1]; if (D >= g.deep || D > 2 && W.ships.some(S => S !== c.by && !S.gone && dist(S.pos, p) < S.radius + 2 && S.nearAt(p) < 3)) go(p, 1); } else if (c.t > 20) c.gone = 1; }
  W.charges = W.charges.filter(c => !c.gone);
}
/* ---------- rockets ---------- */
let RG = null, RT = null; /* what a rocket is as a shell, and how far it flies: [degrees, metres, seconds] */
function rocket() { if (RG) return RG; const g = ARMS.rack, c = g.cal / 1000, A = Math.PI * c * c / 4; return RG = { cal: g.cal, sh: { b: 1, fill: 20, name: 'Barrage rocket' }, m: g.m, mp: 0, v0: g.v0, A, k: .5 * 1.22 * .5 * A / g.m, b: 1, f: 0, v: 0, pk: .4, dm: 100, df: .6, cap: false, tnt: g.tnt, inc: 0, emp: 0, load: true, kid: null, kids: 0, frag: 0, small: false, ra: g.ra }; }
function ranges() { if (RT) return RT; RT = []; const g = rocket(), dt = 1 / 30; for (let a = 0; a <= ARMS.rack.top; a++) { let x = 0, y = 2, vx = g.v0 * Math.cos(a * RAD), vy = g.v0 * Math.sin(a * RAD), t = 0; while (y > 0 && t < 60) { const sp = Math.hypot(vx, vy), k = g.k * sp, b = t < 2 ? g.ra / sp : 0; vx += (b - k) * vx * dt; vy += (b - k) * vy * dt - GRAV * dt; x += vx * dt; y += vy * dt; t += dt; } RT.push([a, x, t]); } return RT; }
/* the elevation for a distance, and the time it takes */
function lay(R) { const L = ranges(); for (let i = 1; i < L.length; i++) if (L[i][1] >= R) { const f = clamp((R - L[i - 1][1]) / (L[i][1] - L[i - 1][1]), 0, 1); return [i - 1 + f, L[i - 1][2] + (L[i][2] - L[i - 1][2]) * f]; } const e = L.reduce((a, q) => q[1] > a[1] ? q : a); return [e[0], e[2]]; }
function rocketDir(s, d, a, vel) { const o = IW.hookSpot(s, d.b), F = face(s, d.b); if (!a) return swing(s, d, [F[0][0], .15, F[0][2]]); let e = a; for (let n = 0; n < 2 && vel; n++) { const t = lay(Math.hypot(e[0] - o[0], e[2] - o[2]))[1]; e = a.map((c, i) => c + (i === 1 ? 0 : vel[i] * t)); }
  const x = e[0] - o[0], z = e[2] - o[2], R = Math.hypot(x, z) || 1, up = lay(R)[0] * RAD + Math.atan2(a[1] - o[1], R), c = Math.cos(up); return swing(s, d, [x / R * c, Math.sin(up), z / R * c]); }
function fireRocket(s, d) {
  const W = s.world, g = d.g, G = rocket(), [u] = rocketDir(s, d, s.ctrl.aim, s.ctrl.aimVel), n = d.v.go, F = face(s, d.b), o = IW.hookSpot(s, d.b).map((c, i) => c + u[i] * .7 + F[1][i] * ((n % 4) - 1.5) * .22 + F[2][i] * ((n >> 2) % 3 - 1) * .22), side = [u[2], 0, -u[0]], a1 = gauss() * g.off * RAD, a2 = gauss() * g.off * g.tall * RAD, e = u.map((c, i) => c + side[i] * a1 + (i === 1 ? a2 : 0)), l = Math.hypot(...e), v0 = s.velAt(o), v = e.map((c, i) => c / l * G.v0 + v0[i]);
  W.shells.push({ p: o.slice(), v, g: G, by: s, t: 0, passed: new Set(), fuse: -1, id: 'r' + ++rid, from: { p: o.slice(), v: v.slice(), o: s.toWorld(0, 0, 0), q: s.q.slice() } }); s.fought = W.time; W.events.push({ k: 'rkt', ship: s, p: o, d: u });
}
let rid = 0;
/* ---------- flames ---------- */
function spray(s, d) {
  const W = s.world, g = d.g, o = IW.hookSpot(s, d.b), a = s.ctrl.aim, [u] = swing(s, d, a ? toward(o, a) : face(s, d.b)[0]), from = o.map((c, i) => c + u[i] * .75), skip = new Set([d.bi]); let far = 0;
  for (let n = 0; n < 3; n++) { const e = n ? u.map(c => c + gauss() * .05) : u, to = o.map((c, i) => c + e[i] * g.range), G = W.land || W.isles; if (s.raycast(from, from.map((c, i) => c + e[i] * g.range), skip)) continue; /* your own ship is in the way */
    let end = G ? Math.min(1, G.hit(from, to)) : 1; if (!W.land && e[1] < 0) { const w = W.waveH(o[0] + e[0] * 20, o[2] + e[2] * 20); end = Math.min(end, Math.max(0, (from[1] - w) / (-e[1] * g.range))); }
    let hit = null; for (const S of W.ships) { if (S === s || S.gone || dist(S.pos, from) > S.radius + g.range) continue; const h = S.raycast(from, to, null); if (h && h.t <= end && (!hit || h.t < hit.t)) hit = h; } far = Math.max(far, (hit ? hit.t : end) * g.range); if (hit) scorch(s, hit.ship, hit.i, g); }
  W.events.push({ k: 'flame', ship: s, p: from, d: u, l: far, bi: d.bi });
}
/* Timber catches at once and passes the fire on, steel only gets hot for a moment, heavy armour hardly notices */
function scorch(by, S, i, g) {
  const b = S.b[i], near = [i]; for (const e of DIRS) { const j = at(S.grid, b.x + e[0], b.y + e[1], b.z + e[2]); if (j >= 0 && S.b[j].alive) near.push(j); }
  for (const j of near) { const f = IW.burnOf(S.b[j].t); S.hurt(j, g.dps / 30 * f * (j === i ? 1 : .3), by); if (f >= .8) S.light(j, g.t * (.8 + Math.random() * .4), by, 1); else if (f >= .3 && j === i) S.light(j, 3, by); }
}
/* ---------- mortar ---------- */
/* where a shell should come down: the crosshair, or, if that is on an enemy, the deck behind it, along its middle */
function deckOf(s, a) { let S = null, D = 1e9; for (const q of s.world.ships) { if (!foe(s, q)) continue; const d = dist(q.pos, a); if (d < q.radius + 3 && d < D) { D = d; S = q; } } if (!S) return a; const l = S.toLocal(a); return S.toWorld(S.com[0], IW.craft && IW.craft(S) ? S.com[1] : Math.max(S.com[1], S.deck || 0), clamp(l[2], S.box[2] + 1, S.box[5] - 1)); }
/* -> {v, t} to throw a shell at p, always just as steeply: the charge makes the distance. Or why not */
function lob(s, d, p) {
  const g = d.g, o = IW.hookSpot(s, d.b), x = p[0] - o[0], z = p[2] - o[2], R = Math.hypot(x, z); if (R < g.near) return 'near'; if (R > g.far) return 'far'; const up = Math.tan(g.lift * RAD), T2 = 2 * (R * up - (p[1] - o[1])) / GRAV; if (T2 < 4) return 'far'; const t = Math.sqrt(T2), h = R / t, v = [x / t, h * up, z / t], l = Math.hypot(...v), a = o.map((c, i) => c + v[i] / l * .9);
  return s.raycast(a, a.map((c, i) => c + v[i] / l * 60), new Set([d.bi])) ? 'blocked' : { v, t, a };
}
let MG = null; const bomb = () => { if (MG) return MG; const g = ARMS.mort, c = g.cal / 1000; return MG = { cal: g.cal, sh: { b: 0, fill: 10, name: 'Mortar shell' }, m: g.m, mp: 0, v0: 90, A: Math.PI * c * c / 4, k: 0, b: 0, f: 1, v: g.v, pk: g.pk, dm: g.dm, df: 1, cap: false, tnt: g.tnt, inc: 0, emp: 0, load: true, kid: null, kids: 0, frag: 0, small: false }; };
function fireMortar(s, d, q) { const W = s.world, g = d.g, e = g.off * Math.hypot(q.v[0], q.v[2]), v = [q.v[0] + gauss() * e, q.v[1], q.v[2] + gauss() * e]; W.shells.push({ p: q.a.slice(), v, g: bomb(), by: s, t: 0, passed: new Set(), fuse: -1, id: 'r' + ++rid, from: { p: q.a.slice(), v: v.slice(), o: s.toWorld(0, 0, 0), q: s.q.slice() } }); d.v.left--; d.v.cd = g.every; s.fought = W.time; W.events.push({ k: 'lob', ship: s, p: q.a.slice(), d: v.map(c => c / Math.hypot(...v)), t: q.t }); }
/* ---------- smoke ---------- */
/* a cloud stays where it was made, so a moving vehicle leaves a trail and is inside only while the launcher works */
function puff(s, d) { const W = s.world, p = IW.hookSpot(s, d.b).map((c, i) => c + (i === 1 ? 3 : clamp(s.vel[i], -15, 15) * .8)); W.smokes.push({ p, t: 0 }); W.events.push({ k: 'smk', ship: s, p: p.slice() }); }
/* does smoke hide b from a? It has to cover nearly all of it. Works both ways */
function smoked(W, a, b) {
  const g = ARMS.smoke; if (!W.smokes.length || dist(a.pos, b.pos) < Math.max(g.seen, a.radius + b.radius)) return false; const o = a.top(), B = b.box, y = (b.com[1] + B[4]) / 2; let n = 0;
  for (let i = 0; i < 5; i++) { const p = b.toWorld(b.com[0], y, B[2] + (B[5] - B[2]) * (i + .5) / 5), u = p.map((c, k) => c - o[k]), L = u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1; if (W.smokes.some(c => { const f = clamp(((c.p[0] - o[0]) * u[0] + (c.p[1] - o[1]) * u[1] + (c.p[2] - o[2]) * u[2]) / L, 0, 1), r = g.r0 + (g.r - g.r0) * Math.min(1, c.t / 3); return Math.hypot(o[0] + u[0] * f - c.p[0], o[1] + u[1] * f - c.p[1], o[2] + u[2] * f - c.p[2]) < r; })) n++; }
  return n > 3;
}
/* ---------- cluster dispenser ---------- */
/* what is right below: the ground, the sea, or the top of a vehicle that is not its own */
function floorAt(W, p, by) { let h = Math.max(ground(W, p[0], p[2]), W.land ? -1e9 : 0); for (const S of W.ships) if (S !== by && !S.gone && Math.hypot(S.pos[0] - p[0], S.pos[2] - p[2]) < S.radius * .7 + 6 && S.pos[1] < p[1]) h = Math.max(h, S.pos[1] + (S.box[4] - S.com[1]) * .5); return h; }
const canOut = (s, d) => { const p = s.toWorld(d.b.x, s.box[1] - 1, d.b.z), v = s.velAt(p); v[1] -= 3; return [p, v]; };
function dropCan(s, d) { const W = s.world, [p, v] = canOut(s, d), c = { id: ++rid, p, v, by: s, t: 0 }; W.cans.push(c); d.v.left--; d.v.cd = d.g.every; s.fought = W.time; W.events.push({ k: 'can', ship: s, p: p.slice(), V: v.slice(), id: c.id }); }
/* where the middle of the strip would come down now: {p, t} */
function canFall(s, d) { const W = s.world, [p, v] = canOut(s, d); let t = 0, open = 0; for (; t < 60; t += .05) { if (!open && t > .5 && p[1] - floorAt(W, p, s) < ARMS.clus.open) { open = 1; v[1] *= .6; } v[1] -= GRAV * .05; for (let i = 0; i < 3; i++) p[i] += v[i] * .05; if (p[1] < floorAt(W, p, s)) break; } return { p, t }; }
let BG = null; /* a bomblet: a small shell with a shaped charge */
const bomblet = () => { if (BG) return BG; const g = ARMS.clus; return BG = { ...IW.kidOf(g.bomb, .6, 1, { tnt: g.tnt, inc: 0, emp: 0 }), b: 2, jet: g.jet, sh: { b: 2, fill: 20, name: 'Bomblet' } }; };
function canStep(W, dt) {
  for (const c of W.cans) { c.t += dt; c.v[1] -= GRAV * dt; for (let i = 0; i < 3; i++) c.p[i] += c.v[i] * dt; const h = c.p[1] - floorAt(W, c.p, c.by); if (!(c.t > .5 && h < ARMS.clus.open) && h > 3) continue; c.gone = 1; W.events.push({ k: 'copen', p: c.p.slice(), id: c.id }); if (h < 0) continue;
    const g = ARMS.clus, l = Math.hypot(c.v[0], c.v[2]) || 1, u = [c.v[0] / l, c.v[2] / l]; for (let i = 0; i < g.n; i++) { const f = 1 + g.long * (2 * (i + Math.random()) / g.n - 1), w = (Math.random() * 2 - 1) * g.wide; W.shells.push({ p: c.p.map(q => q + gauss() * .4), v: [c.v[0] * f - u[1] * w, c.v[1] * .6 + gauss(), c.v[2] * f + u[0] * w], g: bomblet(), by: c.by, t: 0, passed: new Set(), fuse: -1, id: 'r' + ++rid }); } }
  W.cans = W.cans.filter(c => !c.gone);
}
/* ---------- drones ---------- */
/* a drone flies in W.missiles, so defence guns, shells and co-op know it, but steers itself: flyDrone */
let DG = null, DS = null; const droneG = () => { if (DG) return DG; const g = ARMS.drone; return DG = { drone: 1, k: 0, cal: 500, len: 1.4, s: { g: 0, k: 0 }, m: 60, kg: 60, hp: g.hp, arm: 0, sp: g.sp, time: g.fuel, turn: 0, tnt: 0, inc: 0, emp: 0, load: false }; };
const droneGun = () => DS || (DS = IW.gunStats({ cal: ARMS.drone.cal, ch: 1, sh: 1, n: 2, nb: 1, load: 1, ammo: 1, vent: 1, recoil: 1, fcs: 0 }));
const flies = (W, s) => W.missiles.filter(m => m.g.drone && m.by === s && !m.gone).length;
const mark = (W, by, p) => { let b = null, D = ARMS.drone.far; for (const q of W.ships) if (foe(by, q) && !q.calm) { const d = dist(q.pos, p) - q.radius; if (d < D && (p !== by.pos || by.con.has(q.id))) { D = d; b = q; } } return b; };
/* whom to send them after: the one that is locked or under the crosshair, or the nearest that is seen */
function prey(s) { const q = IW.picked ? IW.picked(s) : null; return q && !q.calm && s.world.ships.includes(q) && dist(q.pos, s.pos) - q.radius < ARMS.drone.far ? q : mark(s.world, s, s.pos); }
function sendDrone(s, d) {
  const W = s.world, g = d.g, o = IW.hookSpot(s, d.b), n = ++rid, v = s.vel.map((c, i) => c + (i === 1 ? 12 : gauss() * 2)), sp = Math.hypot(...v); W.missiles.push({ id: 'd' + n, p: [o[0], o[1] + 1.3, o[2]], d: v.map(c => c / sp), sp, g: droneG(), by: s, t: 0, tgt: d.v.tgt && foe(s, d.v.tgt) ? d.v.tgt : null, hp: g.hp, wet: false, off: [0, 0, 0], way: n % 2 ? 1 : -1, lane: n % 4, gun: Math.random() * g.shot, look: 0, bi: -1 }); s.fought = W.time; W.events.push({ k: 'drone', ship: s, p: o });
}
function flyDrone(W, m, dt) {
  const g = ARMS.drone, p = m.p, v = m.d.map(c => c * m.sp), low = W.land || W.isles, at0 = (x, z) => Math.max(ground(W, x, z), W.land ? -1e9 : W.waveH(x, z)); m.t += dt; const put = () => { for (let i = 0; i < 3; i++) p[i] += v[i] * dt; m.sp = Math.hypot(...v) || .01; m.d = v.map(c => c / m.sp); };
  if (m.t > g.fuel) { if (m.t - dt <= g.fuel) W.events.push({ k: 'ddry', ship: m.by, p: p.slice() }); v[1] -= GRAV * dt; put(); const h = at0(p[0], p[2]); if (p[1] > h && m.t < g.fuel + 30) return true; W.events.push({ k: W.land || low && ground(W, p[0], p[2]) > 0 ? 'dust' : 'splash', p: [p[0], h, p[2]], cal: 60 }); return false; }
  if (m.tgt && !foe(m.by, m.tgt)) m.tgt = null; if (!m.tgt && W.time > m.look) { m.look = W.time + .5; m.tgt = mark(W, m.by, p); } const S = m.tgt, c = S || (m.by.gone ? null : m.by), R = c ? S ? Math.max(g.least, c.radius + g.ring) : c.radius + 40 : 100, o = c ? c.pos : p, x = p[0] - o[0], z = p[2] - o[2], D = Math.hypot(x, z) || 1, k = clamp((D - R) / 70, -1, 1) * 1.45, a = [x / D, z / D], cs = Math.cos(k), sn = Math.sin(k), dir = [-a[1] * m.way * cs - a[0] * sn, a[0] * m.way * cs - a[1] * sn];
  let y = Math.max(c ? c.pos[1] : p[1], at0(p[0], p[2])) + g.up + m.lane * 7; if (low) for (const q of [40, 90]) y = Math.max(y, ground(W, p[0] + dir[0] * q, p[2] + dir[1] * q) + 30); const to = [dir[0] * g.sp + (c && D < R * 2 ? c.vel[0] : 0), clamp((y - p[1]) * .8, -14, 20), dir[1] * g.sp + (c && D < R * 2 ? c.vel[2] : 0)], f = Math.min(1, dt * 1.8); for (let i = 0; i < 3; i++) v[i] += (to[i] - v[i]) * f; put(); if (p[1] < at0(p[0], p[2])) { W.shootDown(m, 1e9, m.by); return false; }
  for (const q of W.ships) if (!q.gone && (q !== m.by || m.t > 2) && dist(q.pos, p) < q.radius && q.raycast(p.map((c, i) => c - v[i] * dt), p, null)) { W.shootDown(m, 1e9, q); return false; }
  if ((m.gun -= dt) > 0 || !S || D > R + 90 || m.t < 1.5) return true; m.gun = g.shot * (.9 + Math.random() * .2); if (!(S.b[m.bi] && S.b[m.bi].alive) || Math.random() < .12) { m.bi = -1; for (let n = 0; n < 12 && m.bi < 0; n++) { const i = Math.random() * S.b.length | 0; if (S.b[i].alive && S.blockWorld(i)[1] > at0(...[0, 2].map(j => S.blockWorld(i)[j]))) m.bi = i; } if (m.bi < 0) return true; }
  const G = droneGun(), e = S.blockWorld(m.bi), t = dist(e, p) / G.v0 * 1.12, u = e.map((c, i) => c + S.vel[i] * t - p[i] + (i === 1 ? GRAV * t * t / 2 : 0)), l = Math.hypot(...u), q = u.map(c => c / l + gauss() * .004), end = p.map((c, i) => c + u[i]); for (const F of W.ships) if (F.team === m.by.team && !F.gone && dist(F.pos, p) < l + F.radius && F.raycast(p, end, null)) return true; if (low && low.hit(p, end) < .97) return true;
  W.shells.push({ p: p.slice(), v: q.map(c => c * G.v0), g: G, by: m.by, t: 0, passed: null, fuse: -1, id: 'r' + ++rid, from: { p: p.slice(), v: q.map(c => c * G.v0), o: m.by.toWorld(0, 0, 0), q: m.by.q.slice() } }); W.events.push({ k: 'dfire', ship: m.by, p: p.slice(), d: q }); return true;
}
/* ---------- ram spike ---------- */
/* the spikes of A that run into B: each tears a deep, narrow hole where it points, whatever the plate, once in a while. mu = the mass behind it, in kg. The world calls this when two vehicles touch */
function ramHits(W, A, B, mu) {
  const L = (A.rams || []).filter(b => b.alive && b.grp < 0 && !(b.rt > W.time)); if (!L.length || A.dead) return; const H = [];
  for (const b of L) { const u = A.dirW(DIRS[(b.r || 0) & 3]), p = A.toWorld(b.x, b.y, b.z), tip = p.map((c, i) => c + u[i] * .9), a = A.velAt(p), c = B.velAt(p), v = u.reduce((q, n, i) => q + n * (a[i] - c[i]), 0); if (v < RAM.least || B.nearAt(tip) > 1.3) continue; H.push([b, u, tip, v]); }
  if (!H.length) return; const k = clamp(Math.cbrt(mu / 5e4), .4, 2) / Math.sqrt(H.length), R0 = W.rec; A.spiked = W.time; if (B.isPlayer) W.rec = W.blow(B, A, null, H[0][2]); let top = 0;
  for (const [b, u, p, v] of H) { b.rt = W.time + RAM.every; top = Math.max(top, v); const D = RAM.dmg * v * k, deep = Math.min(RAM.most, RAM.deep + RAM.more * v * k), l = B.toLocal(p), n = B.dirL(u), T0 = []; B.b.forEach((q, i) => { if (!q.alive || q.grp >= 0) return; const x = q.x - l[0], y = q.y - l[1], z = q.z - l[2], f = x * n[0] + y * n[1] + z * n[2]; if (f < -1.5 || f > deep) return; const w = Math.sqrt(Math.max(0, x * x + y * y + z * z - f * f)); if (w < RAM.wide) T0.push([i, D * (1 - .6 * Math.max(0, f) / deep) * (1 - .4 * w / RAM.wide) * 160 / (110 + T[q.t].armor)]); }); for (const [i, d] of T0) B.hurt(i, d, A); }
  W.rec = R0; A.hits = (A.hits || 0) + 1; W.events.push({ k: 'spike', ship: A, s: B, p: H[0][2], v: top });
}
const ramGuard = s => W2(s) ? RAM.guard : 1, W2 = s => s.spiked !== undefined && s.world.time - s.spiked < 1.5;
/* ---------- every step, for each vehicle: mines.js calls this with the devices and the keys held ---------- */
function armsStep(s, L, bits, dt, me) {
  const W = s.world, A = s.acd || (s.acd = {}), was = s.aWas || 0; s.aWas = bits;
  for (const k of KINDS) { const g = ARMS[k], D = L.filter(d => d.k === k); if (!D.length) continue; A[k] = Math.max(0, (A[k] || 0) - dt); const held = !!(bits & g.bit) && !s.dead && !s.dock;
    for (const d of D) { const v = d.v; d.state = s.dead ? 'dead' : d.wrong ? 'wrong' : v.wind > 0 ? 'wind' : v.go > 0 ? 'fire' : v.cd > 0 ? 'loading' : g.max && v.left < (k === 'flame' ? .1 : 1) ? 'empty' : 'ready'; if (s.dead) { v.wind = v.go = 0; continue; }
      if (v.wind > 0 && (v.wind -= dt) <= 0) { v.wind = 0; const h = coilAim(s, d); if (h) zap(s, d, h); else { v.cd = 2; W.events.push({ k: 'noarm', ship: s, p: s.pos.slice(), a: k }); } }
      if (v.go > 0 && (v.gt -= dt) <= 0) { if (k === 'smoke') { puff(s, d); v.go--; } else if (k === 'drone') { sendDrone(s, d); v.left = Math.max(0, v.left - 1); v.go = v.left >= 1 ? v.go - 1 : 0; } else { fireRocket(s, d); v.left = Math.max(0, v.left - 1); v.go = v.left >= 1 ? v.go - 1 : 0; } v.gt += g.gap; if (!v.go) v.cd = g.every; }
      if (k === 'flame' && held && d.state === 'ready') { v.left = Math.max(0, v.left - dt); v.used = W.time; d.state = 'fire'; if ((v.gt = (v.gt || 0) - dt) <= 0) { v.gt = Math.max(0, v.gt + .1); spray(s, d); s.fought = W.time; } } }
    if (k === 'flame' || !held || A[k] > 0) continue; let d = null; for (const q of D) if (q.state === 'ready' && (!d || q.v.at < d.v.at)) d = q; if (!d) continue; A[k] = .4;
    if (k === 'coil') { if (!coilAim(s, d)) { if (me && !(was & g.bit)) W.events.push({ k: 'noarm', ship: s, p: s.pos.slice(), a: k }); continue; } d.v.wind = g.wind; d.state = 'wind'; W.events.push({ k: 'coil', ship: s, p: IW.hookSpot(s, d.b), bi: d.bi }); } else if (k === 'mort') { const a = s.ctrl.aim, q = a ? lob(s, d, deckOf(s, a)) : 'far'; if (typeof q === 'string') { if (me && !(was & g.bit)) W.events.push({ k: 'noarm', ship: s, p: s.pos.slice(), a: k, why: q }); continue; } fireMortar(s, d, q); d.state = 'loading'; } else if (k === 'smoke') { d.v.left--; d.v.go = g.go; d.v.gt = 0; d.state = 'fire'; W.events.push({ k: 'smoke', ship: s, p: IW.hookSpot(s, d.b) }); } else if (k === 'clus') { dropCan(s, d); d.state = 'loading'; } else if (k === 'drone') { const q = prey(s), n = Math.min(g.n, g.live - flies(W, s), Math.floor(d.v.left)); if (!q || n < 1) { if (me && !(was & g.bit)) W.events.push({ k: 'noarm', ship: s, p: s.pos.slice(), a: k, why: q ? 'many' : 'none' }); continue; } d.v.tgt = q; d.v.go = n; d.v.gt = 0; d.state = 'fire'; W.events.push({ k: 'drones', ship: s, s: q, p: IW.hookSpot(s, d.b), n }); } else if (k === 'hog') { throwHogs(s, d); d.state = 'loading'; } else { d.v.go = Math.min(g.n, Math.floor(d.v.left)); d.v.gt = 0; d.state = 'fire'; }
    d.v.at = W.time; }
}
/* what a crew would press now */
function armsCrew(s, L) {
  const W = s.world; let bits = 0; const E = W.ships.filter(q => foe(s, q) && !q.calm && s.sees(q)); if (!E.length) return 0;
  for (const d of L) { if (!d.arm || d.wrong || bits & d.g.bit) continue; const o = IW.hookSpot(s, d.b), g = d.g; if (d.k === 'smoke') { /* hit hard, seen, and not in smoke yet */ if (s.nAlive < s.n0 * .85 && !L.some(q => q.k === 'smoke' && q.v.go > 0) && !W.smokes.some(c => dist(c.p, s.pos) < g.r) && E.some(q => q.con.has(s.id))) bits |= g.bit; continue; }
    if (d.k === 'clus') { if (d.v.left >= 1 && !(d.v.cd > 0) && s.pos[1] - floorAt(W, s.pos, s) > 25) { const f = canFall(s, d); if (E.some(q => q.pos[1] < s.pos[1] - 20 && Math.hypot(q.pos[0] + q.vel[0] * f.t - f.p[0], q.pos[2] + q.vel[2] * f.t - f.p[2]) < q.radius * .5 + 12)) bits |= g.bit; } continue; } if (d.k === 'drone') { if (d.state === 'ready' && flies(W, s) < g.live && prey(s)) bits |= g.bit; continue; }
    for (const q of E) { const D = Math.hypot(q.pos[0] - o[0], q.pos[2] - o[2]), low = W.land || q.pos[1] < 12, on = u => swing(s, d, u)[1] < 4;
      if (d.k === 'coil' ? D < g.range + q.radius * .5 : d.k === 'flame' ? D < g.range + q.radius * .6 && on(toward(o, q.pos)) : d.k === 'mort' ? low && Math.hypot(q.vel[0], q.vel[2]) < 4 /* it would miss anything faster */ && typeof lob(s, d, q.pos) !== 'string' : d.k === 'hog' ? low && D > g.near - 8 && D < g.far + 8 && on(toward(o, [q.pos[0], o[1], q.pos[2]])) : low && D > g.near * 1.3 && D < g.far * .8 && rocketDir(s, d, q.pos)[1] < 4) { bits |= g.bit; break; } } }
  return bits;
}
/* the bang when it is shot to pieces with its load, in kg */
const armBang = (t, left) => t === 'hog' ? 4 + left * .8 : t === 'rack' ? 4 + left * .9 : t === 'mort' ? 4 + left * 3 : t === 'smoke' ? 1 + left * .3 : t === 'clus' ? 3 + left * 8 : t === 'drone' ? 3 + left : 3 + left * .7;
Object.assign(IW, { flyDrone, droneG, droneGun, bomblet, canFall, ARMS, RAM, ramHits, ramGuard, smoked, mortarLob: lob, armOf, armStep, armsStep, armsCrew, armBang, rocketLay: lay, rocketRanges: ranges, rocketShell: rocket });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
