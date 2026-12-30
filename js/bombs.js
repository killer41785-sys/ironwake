/* Bombs: what they are put together from, how they fall, and the two parts that carry them: a bomb mount, with one bomb or missile hanging under it, and a bomb bay, with several behind doors.
   A bomb lives in the block's ms like a missile does, with k = 2, and flies in the world's list of missiles with g.bomb set, so defence guns, replays and co-op know it. Drawing is in bombview.js */
(function (root) {
'use strict';
const IW = root.IW, { T, clamp, DIRS, at, GRAV } = IW, MOUNT = 164, BAY = 165, STRONG = 2500, N6 = DIRS;
const lim = (v, a, b, d) => { v = +v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
/* fill = the most of its weight that can be filling, w = weight of a cubic metre */
const NOSES = [
  { name: 'Round', fill: .42, w: 2100, desc: 'Plenty of room for filling.' },
  { name: 'Hardened point', fill: .16, w: 3600, desc: 'Goes through deck armour first, then blows up inside. Heavy, with little room for filling. The higher you drop it, the more it goes through.' },
  { name: 'Drum', fill: .52, w: 1900, desc: 'The most filling. Falls badly from high up. Dropped low and fast it skips over the water into the side of a ship. With a depth fuze it sinks instead: a depth charge.' },
  { name: 'Laser eye', fill: .36, w: 2100, desc: 'Steers to the spot of a guidance laser on your vehicle.' },
  { name: 'Seeker', fill: .34, w: 2100, desc: 'Steers to the enemy you locked on to, or the first one it sees. Needs a radar or thermal sight.' },
  { name: 'Target lock', fill: .32, w: 2150, desc: 'Follows only the ship you picked: the one you locked on to with T, or else the one under your crosshair when you let go. It keeps after that ship when you turn away or pick another. It does not drop without a target.' }];
/* side = how hard it can steer, m/s²; cd = drag; a = area of a parachute, in bomb widths */
const LOCK = 5; // the nose that follows the picked target, guidance 4
const TAILS = [
  { name: 'Fins', side: 9, cd: .16, desc: 'Falls straight.' },
  { name: 'Big fins', side: 18, cd: .22, desc: 'A little slower. A guided bomb steers twice as hard with them.' },
  { name: 'Parachute', side: 3, cd: 1.3, wide: 5, desc: 'Falls slowly, so you can drop it from low down and be gone before it goes off.' },
  { name: 'Wings', side: 13, cd: .1, desc: 'Glides about 8 metres forward for every metre it drops. With a seeker or a laser eye it finds its way from far off.' },
  { name: 'None', side: 2, cd: .7, desc: 'Light and simple, for drums. Tumbles in the air.' }];
const BFUZES = [
  { name: 'On contact', desc: 'Goes off when it hits something.' },
  { name: 'Inside', unit: 'm', min: 1, max: 15, step: 1, d: 4, desc: 'Goes off this far inside a ship. Only with a hardened point: other noses do not get in.' },
  { name: 'In the air', unit: 'm', min: 5, max: 300, step: 5, d: 80, desc: 'Goes off this high above the ground, the water or a ship. Best for bomblets.' },
  { name: 'Under water', unit: 'm', min: 2, max: 40, step: 1, d: 8, desc: 'Sinks, and goes off this deep. A blast under the keel hurts most.' }];
const BRECIPES = [['Standard bomb', { d: 450, len: 4 }], ['Armour-piercing bomb', { d: 400, len: 5, no: 1, fu: 1, v: 4 }], ['Cluster bomb', { d: 450, len: 4, he: 0, cl: 10, fu: 2, v: 80 }], ['Depth charge', { d: 500, len: 3, no: 2, tl: 4, fu: 3, v: 8 }], ['EMP bomb', { d: 450, len: 4, he: 0, emp: 10, fu: 2, v: 5 }], ['Skipping bomb', { d: 600, len: 3, no: 2, tl: 4 }], ['Laser bomb', { d: 450, len: 5, no: 3, tl: 1 }], ['Glide bomb', { d: 400, len: 5, no: 4, tl: 3 }], ['Target lock bomb', { d: 450, len: 4, no: 5, tl: 1 }]].map(([name, m]) => ({ name, m: { k: 2, ...m } }));
function bombSpec(m) {
  if (m && m.ok) return m; m = m || BRECIPES[0].m; const n = (k, a, b, d) => Math.round(lim(m[k], a, b, d)), no = n('no', 0, 5, 0), fu = n('fu', 0, 3, 0), F = BFUZES[fu];
  const s = { ok: 1, k: 2, g: no === 3 ? 3 : no === 4 ? 1 : no === LOCK ? 4 : 0, dep: 0, d: Math.round(lim(m.d, 200, 800, 450) / 10) * 10, len: n('len', 2, 12, 4), no, tl: n('tl', 0, 4, 0), he: n('he', 0, 10, m.inc || m.emp || m.cl ? 0 : 10), inc: n('inc', 0, 10, 0), emp: n('emp', 0, 10, 0), cl: n('cl', 0, 10, 0), fu, v: F.unit ? n('v', F.min, F.max, F.d) : 0, name: String(m.name || '').replace(/[<>&"]/g, '').slice(0, 24) };
  if (!(s.he + s.inc + s.emp + s.cl)) s.he = 10; return s;
}
const bombTag = s => { if (s.name) return s.name; const id = JSON.stringify({ ...s, name: '' }), r = BRECIPES.find(q => JSON.stringify(bombSpec(q.m)) === id); if (r) return r.name; const w = s.cl > s.he + s.inc + s.emp ? 'cluster ' : s.emp > s.he + s.inc ? 'EMP ' : s.inc > s.he ? 'fire ' : '', a = s.fu === 3 ? 'depth charge' : ['', 'armour-piercing ', s.tl === 4 && !w ? 'skipping ' : '', 'laser ', 'homing ', 'target lock '][s.no] + w + (s.tl === 3 ? 'glide ' : s.tl === 2 ? 'parachute ' : '') + 'bomb'; return a[0].toUpperCase() + a.slice(1); };
const BST = new Map();
function bombStats(m) {
  const s = bombSpec(m), id = JSON.stringify(s), o = BST.get(id); if (o) return o; const N = NOSES[s.no], TL = TAILS[s.tl], R = s.d / 2000, A = Math.PI * R * R, L = s.len / 2, vol = A * L * (s.no === 2 ? .98 : .8), mass = vol * N.w + [25, 45, 40, 110, 5][s.tl] * Math.pow(s.d / 450, 2), F = mass * N.fill, w = s.he + s.inc + s.emp + s.cl;
  const g = { s, k: 0, bomb: 1, n: s.len, len: L, cal: s.d, m: mass, kg: Math.round(mass), b: 1, f: 0, v: 0, df: 1, load: true, small: false, kid: null, kids: 0, arm: s.no === 1 ? 2 : 0, jet: 0, tnt: F * s.he / w, inc: F * s.inc / w, emp: F * s.emp / w, sp: 0, turn: 0, time: 0, range: 4000, hp: Math.round(40 * s.d / 400 * (s.no === 1 ? 2.5 : 1)), reload: 6 + mass / 60 };
  const D = TL.wide ? A * TL.wide * TL.wide : A; g.cd = .5 * 1.2 * TL.cd * D / mass; if (s.no === 2 && s.tl !== 2) g.cd *= 1.5; g.side = TL.side;
  if (s.cl) { const kg = F * s.cl / w, n = clamp(Math.round(kg / 5), 6, 60), cm = kg / n; g.kids = n; g.kid = IW.kidOf(cm, .6, 1, { tnt: cm * .55, inc: 0, emp: 0 }); }
  if (s.no === 1) g.shell = { cal: s.d, sh: 0, s, m: mass, mp: 0, A, k: 1e-5, b: 0, f: 1, v: s.fu === 1 ? s.v : 3, pk: 3, df: .5, cap: true, ra: 0, tnt: g.tnt, inc: g.inc, emp: g.emp, load: g.tnt + g.inc + g.emp > 0, frag: 0, kid: null, small: false }; /* inside a ship it goes on as a shell */
  if (BST.size > 300) BST.clear(); BST.set(id, g); return g;
}
/* how much armour it goes through when it lands this fast */
const bombPen = (g, v) => g.shell ? IW.penFor(g.shell, v) : 0;
/* one step through the air. to = where it wants to go, or null */
function fallStep(p, v, g, dt, to) {
  const sp = Math.hypot(v[0], v[1], v[2]) || 1, a = [-g.cd * sp * v[0], -g.cd * sp * v[1] - GRAV, -g.cd * sp * v[2]], wings = g.s.tl === 3;
  if (to || wings) { const h = Math.hypot(v[0], v[2]) || 1; let u = to ? [to[0] - p[0], to[1] - p[1], to[2] - p[2]] : [v[0] / h, -.12, v[2] / h]; if (to) { const D = Math.hypot(u[0], u[2]) || 1; if (wings && -u[1] / D < .13) u = [u[0] / D, -.12, u[2] / D]; else if (!wings) { const t = D / Math.max(20, h); u[1] += GRAV / 2 * Math.min(t, 12) ** 2; } /* no wings: aim high, it keeps falling */ } const l = Math.hypot(...u) || 1, n = v.map(c => c / sp), w = [0, 1, 2].map(i => (u[i] / l * sp - v[i]) * 1.6 + (i === 1 && wings ? GRAV : 0)), al = w[0] * n[0] + w[1] * n[1] + w[2] * n[2], q = w.map((c, i) => c - al * n[i]), m = Math.hypot(...q) || 1, most = g.side * Math.min(1, (sp / 75) ** 2), f = Math.min(1, most / m), lift = m * f; if (!wings && q[1] * f > 4.5) q[1] = 4.5 / f; /* fins alone cannot carry it: it always keeps falling */ for (let i = 0; i < 3; i++) a[i] += q[i] * f - n[i] * lift * (wings ? .1 : .35); }
  for (let i = 0; i < 3; i++) { v[i] += a[i] * dt; p[i] += v[i] * dt; }
}
const floor = (W, x, z) => W.land ? W.land.h(x, z) : W.isles ? Math.max(0, W.isles.h(x, z)) : 0;
/* where a bomb let go now would land: [point, seconds, speed]. With a to it steers there */
function bombFall(s, l, to) { const W = s.world, g = l.g, e = s.tubeEnd(l), p = e.p.slice(), v = s.velAt(e.p), dt = .08; if (l.bay && l.door < 1) for (let i = 0; i < 3; i++) p[i] += v[i] * .5 * (1 - l.door); v[1] -= 3; let t = 0; let open = 0; for (; t < 90; t += dt) { if (open) { const k = g.kid.k * Math.hypot(...v); for (let i = 0; i < 3; i++) { v[i] -= v[i] * k * dt + (i === 1 ? GRAV * dt : 0); p[i] += v[i] * dt; } } else fallStep(p, v, g, dt, to || null); if (!open && g.kid && g.s.fu === 2 && t > .4 && p[1] - floor(W, p[0], p[2]) <= g.s.v) { open = 1; v[0] *= .45; v[2] *= .45; v[1] = Math.min(-8, v[1] * .4) * .75; } /* the middle of where the bomblets come down */ if (p[1] <= floor(W, p[0], p[2])) break; } return { p, t, v: Math.hypot(...v) }; }
/* a bomb on its way, one step. false = it is over */
function fallBomb(W, m, dt) {
  const g = m.g, s = g.s, p = m.p.slice(), v = m.d.map(c => c * m.sp), sea = !W.land; m.t += dt; if (m.t > 150) return false; if (m.d0 === undefined) m.d0 = 1;
  const to = s.g && m.t > .5 && !m.wet ? W.guide(m) : null; if (m.wet) { for (let i = 0; i < 3; i++) v[i] += ((i === 1 ? s.no === 2 ? -5 : -9 : 0) - v[i]) * Math.min(1, dt * 1.6); for (let i = 0; i < 3; i++) p[i] += v[i] * dt; } else fallStep(p, v, g, dt, to);
  const o = m.p; let hit = null; for (const S of W.ships) { if (S.gone || S === m.by && m.t < 3) continue; const h = S.raycast(o, p, null); if (h && (!hit || h.t < hit.t)) hit = h; } m.sp = Math.hypot(...v) || .01; m.d = v.map(c => c / m.sp);
  if (hit) { m.p = hit.p; struck(W, m, hit); return false; }
  if (s.fu === 2 && !m.wet && m.t > .4 && v[1] < 0) { let h = p[1] - floor(W, p[0], p[2]); for (const S of W.ships) if (!S.gone && S !== m.by && Math.hypot(S.pos[0] - p[0], S.pos[2] - p[2]) < S.radius * .7 + 4) h = Math.min(h, p[1] - S.pos[1] - (S.box[4] - S.com[1]) * .6); if (h <= s.v) { m.p = p; goOff(W, m, p); return false; } }
  if (W.land || W.isles) { const f = (W.land || W.isles).hit(o, p); if (f < 1 && (W.land || o[1] + (p[1] - o[1]) * f > 0)) { m.p = o.map((c, i) => c + (p[i] - c) * f); m.p[1] += .4; W.events.push({ k: 'dust', p: m.p.slice(), cal: g.cal }); goOff(W, m, m.p); return false; } }
  if (!W.land && !m.wet) { const w = W.waveH(p[0], p[2]); if (p[1] < w) { const h = Math.hypot(v[0], v[2]); W.events.push({ k: 'splash', p: [p[0], w, p[2]], cal: Math.min(400, g.cal) });
      if (s.no === 2 && s.fu !== 3 && h > 38 && -v[1] / h < .42 && (m.sk || 0) < 9) { m.sk = (m.sk || 0) + 1; const q = [v[0] * .87, clamp(-v[1] * .5, 2.5, 6), v[2] * .87]; m.sp = Math.hypot(...q); m.d = q.map(c => c / m.sp); m.p = [p[0], w + .15, p[2]]; return true; }
      if (s.fu === 3 || g.shell || s.no === 2) { m.wet = true; m.p = p; return true; } m.p = [p[0], w, p[2]]; goOff(W, m, m.p, true, .7); return false; } }
  else { const deep = s.fu === 3 ? s.v : g.shell ? 4 : 0; let near = false; if (!deep || s.fu === 3) for (const S of W.ships) if (!S.gone && S !== m.by && Math.hypot(S.pos[0] - p[0], S.pos[1] - p[1], S.pos[2] - p[2]) < S.radius + 2 && S.nearAt(p) < 1.8) near = true; if (near || deep && p[1] <= -deep) { m.p = p; goOff(W, m, p, true); return false; } }
  m.p = p; return p[1] > -60;
}
const pseudo = (m, p) => ({ p: p.slice(), v: m.d.map(c => c * m.sp), g: m.g, by: m.by, t: m.t, passed: new Set(), fuse: -1, id: m.id, from: m.from, mis: 1 });
function goOff(W, m, p, water, size = 1) { const s = pseudo(m, p), g = m.g; if (g.tnt || g.inc || g.emp) W.burst(p, s, size, water ? { water: true } : undefined); if (g.kids && !water) { s.v = [s.v[0] * .6, Math.min(-8, s.v[1] * .4), s.v[2] * .6]; W.open(s, 11, true); } W.rec = null; }
function struck(W, m, h) { // it hit a ship
  const g = m.g, s = pseudo(m, h.p); if (g.shell && g.shell.load) { s.g = g.shell; s.t = Math.max(1, m.t); s.p = h.p.map((c, i) => c - m.d[i] * .05); W.shells.push(s); return; }
  W.strike(m, h); if (g.kids) { s.v = h.n.map(c => c * 14); s.p = h.p.map((c, i) => c + h.n[i] * .6); W.open(s, 14, true); }
}
/* ---------- mounts and bays ---------- */
const isHang = t => t === MOUNT || t === BAY, holds = t => !!T[t].lau || isHang(t);
/* every mount, and every bay: blocks that touch are one bay. Each comes out as a launcher, so firing, resupply, saves and co-op treat it like one.
   slots = where each one hangs, the last goes first */
function findHangs(blocks, grid) {
  const out = [], vis = new Set(); blocks.forEach((b, i) => { if (!isHang(b.t) || b.alive === false || vis.has(i) || b.r > 3) return; const g = IW.misStats(b.ms || BRECIPES[0].m), r = (b.r || 0) & 3, along = r & 1 ? 0 : 2, base = { bi: i, num: b.num || 0, td: IW.tdOf(null), grp: b.grp, dir: r, x: b.x, y: b.y, z: b.z, tubes: [], g, hang: 1 }, wide = g.cal / 1000;
    if (b.t === MOUNT) { vis.add(i); const y = b.y - .56 - wide / 2, half = Math.max(0, Math.round(g.len / 2 - .55)), under = []; for (let k = -half; k <= half; k++) under.push([b.x + DIRS[r][0] * k, b.y - 1, b.z + DIRS[r][2] * k]); out.push({ ...base, n: 1, c: { n: 1, racks: 0, ciws: 0, parts: [i] }, max: 1, reload: g.reload, long: g.kg > STRONG, heavy: g.kg > STRONG, slots: [{ x: b.x, y, z: b.z }], under }); return; }
    const parts = [], st = [i]; vis.add(i); while (st.length) { const q = st.pop(), u = blocks[q]; parts.push(q); for (const e of N6) { const j = at(grid, u.x + e[0], u.y + e[1], u.z + e[2]); if (j < 0 || vis.has(j) || blocks[j].t !== BAY || blocks[j].grp !== b.grp || blocks[j].alive === false || blocks[j].r > 3) continue; vis.add(j); st.push(j); } }
    const rows = new Map(), under = []; for (const j of parts) { const u = blocks[j], k = (along ? u.x : u.z) + ',' + u.y; rows.has(k) || rows.set(k, []); rows.get(k).push(along ? u.z : u.x); if (!parts.some(q => blocks[q].x === u.x && blocks[q].z === u.z && blocks[q].y === u.y - 1)) under.push([u.x, u.y - 1, u.z]); }
    const slots = []; let n = 0; const across = Math.max(1, Math.floor(.96 / (wide * 1.04))), step = .96 / across; for (const [k, L] of rows) { const [c, y] = k.split(',').map(Number); L.sort((a, b) => a - b); let a = 0; for (let e = 0; e < L.length; e++) if (e + 1 === L.length || L[e + 1] !== L[e] + 1) { const m = e - a + 1, fit = Math.floor((m + .1) / g.len); n = Math.max(n, m); for (let q = 0; q < fit; q++) { const s = L[a] - .5 + m * (q + .5) / fit; for (let u = 0; u < across; u++) for (let w = 0; w < across; w++) { const x = c - .48 + step * (u + .5), Y = y - .48 + step * (w + .5); slots.push(along ? { x, y: Y, z: s } : { x: s, y: Y, z: x }); } } a = e + 1; } }
    if (wide > .96) slots.length = 0; slots.sort((a, b) => b.y - a.y || Math.abs(a.z) - Math.abs(b.z)); if (slots.length > 80) slots.splice(0, slots.length - 80);
    out.push({ ...base, n, c: { n: 1, racks: 0, ciws: 0, parts }, max: slots.length, reload: .15, long: !slots.length, bay: 1, door: 0, openT: -9, slots, under }); });
  return out;
}
/* what hangs on a block counts in its weight, so an aircraft gets lighter when it lets go. L = the launchers of a live ship */
function loadHangs(blocks, grid, L, empty) { for (const h of findHangs(blocks, grid)) { const o = L && L.find(l => l.bi === h.bi), n = o ? Math.min(o.left, h.max) : empty ? 0 : h.max; for (const i of h.c.parts) blocks[i].kg = n * h.g.kg / h.c.parts.length; } }
const kindOf = g => g.bomb ? 2 : g.k;
/* the ship that is picked: locked on to, or under the crosshair. A crew picks what it attacks */
function picked(s) { const ok = q => q && !q.dead && !q.gone && q.team !== s.team && Math.hypot(q.pos[0] - s.pos[0], q.pos[2] - s.pos[2]) < 6000, L = s.lock && s.lock.s; return ok(L) ? L : ok(s.ctrl.pick) ? s.ctrl.pick : !s.isPlayer && ok(s.mark) ? s.mark : null; }
/* where a guided bomb goes: ahead of the ship, as far as it sails until then */
const leadOf = (p, v, q) => { const D = Math.hypot(q.pos[0] - p[0], q.pos[2] - p[2]), t = Math.min(40, D / Math.max(25, Math.hypot(v[0], v[2]))); return [q.pos[0] + q.vel[0] * t, Math.max(.8, q.pos[1] + 1), q.pos[2] + q.vel[2] * t]; };
/* why a mount or bay cannot let go now */
function hangState(s, l) {
  if (l.heavy) return 'heavy'; if (l.long) return 'longbay'; if (l.left < 1) return 'empty'; if (l.cd > 0) return 'loading'; for (const [x, y, z] of l.under) if (at(s.grid, x, y, z) >= 0) return l.bay ? 'shut' : 'below';
  const D = s.det.types, G = l.g.s.g; if (G === 1 && (l.g.k ? !D[35] : !D[32] && !D[33] && !D[34])) return l.g.k ? 'nosonar' : 'noradar'; if (G === 3 && !s.lasers) return 'nolaser'; if (G === 4 && !picked(s)) return 'notarget'; return 'ready';
}
/* where the next one leaves from */
function hangEnd(s, l) { const q = l.slots[Math.max(0, Math.min(l.slots.length, Math.ceil(l.left)) - 1)] || l, d = DIRS[l.dir]; let x = q.x, z = q.z, y = l.bay ? Math.min(...l.under.map(u => u[1])) + .2 - l.g.cal / 2000 : q.y; const loc = d.slice(); if (l.grp >= 0) [x, y, z] = s.turnP(l.grp, x, y, z); return { loc, l: [x, y, z], p: s.toWorld(x, y, z), d: s.dirW(loc) }; }
const NEARBY = 400; // metres from a ship's side within which an aircraft takes on bombs, fuel and rounds
/* the bay doors, and an empty aircraft beside one of your ships takes on new bombs from its ammo storage */
function hangStep(s, dt) {
  const W = s.world; let any = false; for (const l of s.launchers) if (l.hang) { any = any || l.left < l.max; if (l.bay) { if (s.ctrl.launch >> kindOf(l.g) & 1 && l.state === 'ready') { l.openT = W.time + 2.2; if (l.door < 1) l.want = 1; /* a short press counts: it falls when the doors are open */ } l.door = clamp(l.door + (W.time < l.openT ? dt / .5 : -dt / .8), 0, 1); } }
  if (!any || s.stores || s.dead || (s.armT = (s.armT || 0) - dt) > 0) return; s.armT = 1; const from = W.ships.find(q => q !== s && q.team === s.team && !q.dead && !q.gone && q.stores && q.ammo > 50 && Math.hypot(q.pos[0] - s.pos[0], q.pos[2] - s.pos[2]) < q.radius + NEARBY && s.pos[1] - q.pos[1] < 260); s.arming = from ? from.name : ''; if (!from) return;
  let can = 350; for (const l of s.launchers) { if (!l.hang || l.long || l.left >= l.max) continue; const kg = Math.min(can, from.ammo); if (kg <= 0) break; from.ammo -= kg; can -= kg; l.fill = (l.fill || 0) + kg; while (l.fill >= l.g.kg && l.left < l.max) { l.fill -= l.g.kg; l.left++; s.dirty = true; } }
}
/* hang a full load again, for a new try on the test field */
function rearm(s) { for (const l of s.launchers) if (l.hang) { l.left = l.max; l.cd = 0; } for (const d of s.devs || []) if (d.max) { d.v.left = d.max; d.v.cd = 0; } s.dirty = true; }
Object.assign(IW, { picked, leadOf, NEARBY, NOSES, TAILS, BFUZES, BRECIPES, bombSpec, bombStats, bombTag, bombPen, bombFall, fallBomb, fallStep, findHangs, loadHangs, hangState, hangEnd, hangStep, isHang, holds, kindOf, rearm, HANGMAX: STRONG });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
