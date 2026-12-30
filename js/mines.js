/* Mines and grapple hooks. A mine layer drops mines behind the vehicle, or under an aircraft: on water they float as sea mines, on land they lie there as landmines. A grapple hook flies out on a cable and its winch reels the enemy in, only from close by.
   The world keeps mines (W.mines) and cables (W.cables). What a layer or hook has left is kept on its block (b.dv), so it survives damage and rebuilding. Drawing is in mineview.js */
(function (root) {
'use strict';
const IW = root.IW, { T, clamp, DIRS, at, GRAV } = IW;
/* tnt = kg of explosive, r = how big it is, near = how close a hull has to come, max = carried, every = seconds between two, kg = what one takes from the ammo storage, live = how many of one vehicle can lie about */
const MINES = [
  { name: 'Small mine', tnt: 20, r: .28, near: 1.3, max: 10, every: .8, kg: 60, live: 24 },
  { name: 'Naval mine', tnt: 180, r: .62, near: 2.2, max: 6, every: 2.5, kg: 450, live: 12 }], ARM = 1.5, LIFE = 300;
/* range = metres from the hook to the hull, snap = the cable breaks, reel = m/s, near = it stops pulling there, pull = newtons for each winch, hard = the most it speeds a light vehicle up, m/s², land = the same over land, where it goes by weight alone, own = how much of the pull you feel yourself */
const HOOK = { range: 80, snap: 115, reel: 6, near: 8, pull: 9e5, winches: 3, hard: 14, land: 12, own: .4, fly: 90, hold: 30, wait: 8, miss: 3 };
let nextId = 1;
const winchesOf = (s, b) => DIRS.filter(d => { const j = at(s.grid, b.x + d[0], b.y + d[1], b.z + d[2]), q = j >= 0 && s.b[j]; return q && q.alive !== false && T[q.t].winch && q.grp === b.grp; }).length;
const notBoat = B => { const c = IW.canDo({ blocks: B }); return c.fly || c.drive; };
/* the mine layers and hooks of a ship, after every change to it */
function devsOf(s) {
  const L = []; let no = null; s.b.forEach((b, bi) => { const t = T[b.t]; if (!t.dev || !b.alive) return; if (IW.ARMS && IW.ARMS[t.dev]) L.push(IW.armOf(s, b, bi, () => no === null ? no = notBoat(s.b) : no)); else if (t.dev === 'mine') { const g = MINES[t.big ? 1 : 0]; if (t.big && no === null) no = notBoat(s.b); const v = b.dv || (b.dv = { left: s.supply ? 0 : g.max, cd: 0, at: 0, fill: 0 }); L.push({ bi, b, v, k: 'mine', big: t.big ? 1 : 0, g, max: g.max, wrong: t.big && no || !!IW.idleWay(b), state: 'ready' }); } else { const v = b.dv || (b.dv = { cd: 0 }); L.push({ bi, b, v, k: 'hook', n: Math.min(HOOK.winches, winchesOf(s, b)), state: 'ready' }); } }); return L;
}
const ground = (W, x, z) => W.land ? W.land.h(x, z) : W.isles ? W.isles.h(x, z) : -1e9;
const foe = (s, q) => q.team !== s.team && !q.dead && !q.gone;
const spotOf = (s, b) => { if (b.grp < 0 || b.grp === undefined) return s.toWorld(b.x, b.y, b.z); return s.toWorld(...s.turnP(b.grp, b.x, b.y, b.z)); };
/* ---------- laying ---------- */
function lay(s, d) {
  const W = s.world, b = d.b, g = d.g, air = IW.craft && IW.craft(s), B = s.box; let l;
  if (air) l = [b.x, B[1] - g.r - .3, b.z]; else { const e = IW.facing(b), x = -e[0], z = -e[2]; l = e[1] ? [b.x, B[1] - g.r - .3, b.z] : [x ? (x > 0 ? B[3] : B[0]) + x * (g.r + .4) : b.x, b.y, z ? (z > 0 ? B[5] : B[2]) + z * (g.r + .4) : b.z]; }
  const p = s.toWorld(...l), v = s.velAt(p).map(c => air ? c : c * .3), m = { id: nextId++, p, v, big: d.big, g, by: s, team: s.team, t: 0, st: 0, set: 0, boom: 0 }; W.mines.push(m); d.v.left--; d.v.cd = g.every; d.v.at = W.time; W.minesNew = 1; W.events.push({ k: 'mlay', ship: s, p: p.slice(), big: d.big });
  const mine = W.mines.filter(q => q.by === s && q.big === d.big); if (mine.length > g.live) W.mines.splice(W.mines.indexOf(mine[0]), 1); return m;
}
/* st: 0 falling, 1 on the water, 2 on land */
function mineGo(W, m) { m.gone = 1; W.minesNew = 1; W.explode(m.p.slice(), m.g.tnt, m.by, null, m.st === 1 ? { water: true } : {}); }
function mineStep(W, dt) {
  if (W.cables.length) cableStep(W, dt); if (!W.mines.length) return;
  for (const m of W.mines.slice()) {
    if (m.gone) continue; m.t += dt; const p = m.p, g = m.g;
    if (m.boom && W.time >= m.boom) { mineGo(W, m); continue; } if (m.t > LIFE) { m.gone = 1; W.minesNew = 1; continue; }
    if (!m.st) { const v = m.v, sp = Math.hypot(...v), k = Math.max(0, 1 - .004 * sp * dt); for (let i = 0; i < 3; i++) { v[i] *= k; if (i === 1) v[1] -= GRAV * dt; p[i] += v[i] * dt; } const h = ground(W, p[0], p[2]), w = W.land ? -1e9 : W.waveH(p[0], p[2]);
      if (h >= w && p[1] <= h + g.r * .3) { p[1] = h + g.r * .3; m.st = 2; m.set = m.t; W.minesNew = 1; W.events.push({ k: 'dust', p: p.slice(), cal: 60 }); } else if (h < w && p[1] <= w) { m.st = 1; m.set = m.t; W.minesNew = 1; W.events.push({ k: 'splash', p: [p[0], w, p[2]], cal: m.big ? 150 : 60 }); } }
    if (m.st === 1) p[1] = W.waveH(p[0], p[2]) - g.r * .35; if (!m.st && m.t < .5 || m.st && m.t - m.set < ARM || (W.tick + m.id) % 2) continue;
    for (const S of W.ships) if (S.team !== m.team && !S.dead && !S.gone && !S.calm && Math.hypot(S.pos[0] - p[0], S.pos[1] - p[1], S.pos[2] - p[2]) < S.radius + g.near && S.nearAt(p) < g.near) { m.by.hits = (m.by.hits || 0) + 1; mineGo(W, m); break; }
  }
  W.mines = W.mines.filter(m => !m.gone);
}
/* any blast close by sets mines off too, one after the other */
function mineBlast(W, p, r) { for (const m of W.mines) if (!m.gone && !m.boom && Math.hypot(m.p[0] - p[0], m.p[1] - p[1], m.p[2] - p[2]) < r + m.g.r) m.boom = W.time + .05 + Math.random() * .15; }
/* ---------- the grapple hook ---------- */
/* what the hook can reach: the enemy under the crosshair, or else the nearest block with a clear line to it. -> {S, i, d} or null */
function reach(s, d, range = HOOK.range, may = foe, over = false /* its own ship is not in the way */) {
  const W = s.world, o = spotOf(s, d.b), skip = new Set([d.bi]), clear = p => { const u = p.map((c, i) => c - o[i]), l = Math.hypot(...u) || 1, a = o.map((c, i) => c + u[i] / l * .8); if (!over && s.raycast(a, p, skip)) return false; const G = W.land || W.isles; return !G || G.hit(a, p.map((c, i) => c - u[i] / l * .5)) > 1; };
  const L = W.ships.filter(q => may(s, q) && Math.hypot(q.pos[0] - o[0], q.pos[1] - o[1], q.pos[2] - o[2]) < q.radius + range); if (!L.length) return null;
  if (s.ctrl.aim) { const u = s.ctrl.aim.map((c, i) => c - o[i]), l = Math.hypot(...u) || 1, e = o.map((c, i) => c + u[i] / l * range); let h = null; for (const q of L) { const x = q.raycast(o, e, null); if (x && (!h || x.t < h.t)) h = x; } if (h && clear(h.p)) return { S: h.ship, i: h.i, d: Math.hypot(...h.p.map((c, i) => c - o[i])) }; }
  let best = null; for (const q of L) { const N = []; q.b.forEach((b, i) => { if (!b.alive) return; const p = q.blockWorld(i), D = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]); if (D <= range && (!best || D < best.d)) N.push([D, i, p]); }); N.sort((a, b) => a[0] - b[0]); for (const [D, i, p] of N.filter((_, k) => k < 40 || k % 25 === 0).slice(0, 80)) if (clear(p)) { if (!best || D < best.d) best = { S: q, i, d: D }; break; } } return best;
}
function letGo(W, c, wait, why) { c.gone = 1; const b = c.s.b[c.bi]; if (b && b.dv) b.dv.cd = wait; W.events.push({ k: 'hook', ship: c.s, p: c.p.slice(), st: 2, why }); }
function throwHook(s, d, q) { const W = s.world, p = spotOf(s, d.b), c = { id: nextId++, s, bi: d.bi, S: q.S, i: q.i, p, on: 0, t: 0, L: 0 }; W.cables.push(c); W.events.push({ k: 'hook', ship: s, s: q.S, p: p.slice(), st: 0 }); return c; }
function cableStep(W, dt) {
  for (const c of W.cables) { const s = c.s, S = c.S, d = (s.devs || []).find(q => q.bi === c.bi); if (!d || s.dead || s.gone || !d.n) { letGo(W, c, HOOK.wait, 'lost'); continue; } if (S.dead || S.gone) { letGo(W, c, HOOK.miss, 'gone'); continue; } c.t += dt; const o = spotOf(s, d.b);
    if (!S.b[c.i] || !S.b[c.i].alive) { if (c.on) { letGo(W, c, HOOK.wait, 'torn'); continue; } const q = reach(s, d); if (!q || q.S !== S) { letGo(W, c, HOOK.miss, 'miss'); continue; } c.i = q.i; }
    const e = S.blockWorld(c.i);
    if (!c.on) { const u = e.map((v, i) => v - c.p[i]), l = Math.hypot(...u), go = HOOK.fly * dt; if (Math.hypot(...e.map((v, i) => v - o[i])) > HOOK.range + 5 || c.t > 3) { letGo(W, c, HOOK.miss, 'miss'); continue; } if (l > go + .6) { c.p = c.p.map((v, i) => v + u[i] / l * go); continue; } c.on = 1; c.t = 0; c.L = Math.hypot(...e.map((v, i) => v - o[i])); s.fought = S.fought = W.time; W.events.push({ k: 'hook', ship: s, s: S, p: e.slice(), st: 1 }); }
    c.p = e; const u = e.map((v, i) => o[i] - v), D = Math.hypot(...u) || 1, n = u.map(v => v / D); if (D > HOOK.snap) { letGo(W, c, HOOK.wait, 'snap'); continue; } if (c.t > HOOK.hold) { letGo(W, c, HOOK.wait, 'time'); continue; }
    c.L = clamp(c.L - HOOK.reel * dt, Math.max(HOOK.near, D - 3), D); const slack = D - c.L; if (slack <= 0) continue;
    const a = S.velAt(e), b = s.velAt(o), open = -(a[0] - b[0]) * n[0] - (a[1] - b[1]) * n[1] - (a[2] - b[2]) * n[2] /* how fast it gets away */, M = q => q.mass + q.water * IW.RHO, mu = 1 / (1 / M(s) + 1 / M(S)), small = Math.min(M(s), M(S)), top = W.land ? small * (HOOK.land + 2 * (d.n - 1)) /* enough to drag wheels and tracks that hold on to the ground */ : Math.min(d.n * HOOK.pull, HOOK.hard * small), F = clamp(top * slack / 1.5 + open * mu * 2, 0, top) * clamp((HOOK.reel * 1.3 + open) / 2, 0, 1) /* never faster than the winch turns */, low = q => W.land && !IW.craft(q) ? q.pos[1] - (q.com[1] - q.box[1]) * .7 : q.pos[1], J = n.map(v => v * F * dt);
    /* it pulls level with the middle of both, or down at the wheels, so a cable to a mast turns nobody over */
    S.fort || S.impulse([e[0], low(S), e[2]], J); s.fort || s.impulse([o[0], low(s), o[2]], J.map(v => -v * HOOK.own)); }
  W.cables = W.cables.filter(c => !c.gone); W.cablesNew = 1;
}
/* ---------- every step, for each vehicle ---------- */
function devStep(s, dt) {
  const L = s.devs; if (!L || !L.length) return; const W = s.world, k = s.ctrl, me = s.isPlayer && !s.auto; let bits = me ? k.launch || 0 : 0; s.dcd = Math.max(0, (s.dcd || 0) - dt);
  if (!me && !s.dead && (W.tick + s.id) % 15 === 0) { /* the crew lays mines in front of whoever follows, or on whoever is right below, and hooks what is no bigger than itself */ s.dAuto = 0; const air = IW.craft && IW.craft(s); for (const q of W.ships) { if (!foe(s, q) || q.calm || !s.sees(q)) continue; const x = q.pos[0] - s.pos[0], z = q.pos[2] - s.pos[2], D = Math.hypot(x, z), h = Math.hypot(s.vel[0], s.vel[2]), back = (x * s.vel[0] + z * s.vel[2]) / (D * h || 1); if (air ? D < q.radius + 60 : h > 2 && D < 450 && back < -.6) s.dAuto |= 8; if (!air && D < q.radius + HOOK.range && q.mass < s.mass * 1.2 && !W.cables.some(c => c.s === s)) s.dAuto |= 16; } if (IW.armsCrew) s.dAuto |= IW.armsCrew(s, L); }
  if (!me) bits = s.dAuto || 0; const tap = bits & 16 && !(s.dWas & 16); s.dWas = bits; const out = tap && me ? W.cables.filter(c => c.s === s) : [];
  for (const d of L) { const v = d.v; v.cd = Math.max(0, v.cd - dt); if (d.arm) continue; const c = d.k === 'hook' ? W.cables.find(c => c.s === s && c.bi === d.bi && !c.gone) : null; d.state = s.dead ? 'dead' : d.k === 'mine' ? d.wrong ? 'wrong' : v.left < 1 ? 'empty' : v.cd > 0 ? 'loading' : 'ready' : !d.n ? 'nowinch' : c ? c.on ? 'pull' : 'fly' : v.cd > 0 ? 'loading' : 'ready'; }
  if (IW.armsStep) IW.armsStep(s, L, bits, dt, me); if (s.dead) return; supply(s, L, dt);
  if (bits & 8 && !s.dcd && !s.dock) { let b = null; for (const d of L) if (d.k === 'mine' && d.state === 'ready' && (!b || d.v.at < b.v.at)) b = d; if (b) { lay(s, b); s.dcd = .35; b.state = 'loading'; } }
  if (out.length) { for (const c of out) if (!c.gone) letGo(W, c, HOOK.miss, 'let'); W.cables = W.cables.filter(c => !c.gone); W.cablesNew = 1; } else if (tap) { let far = false, n = 0; for (const d of L) if (d.k === 'hook' && d.state === 'ready') { const q = reach(s, d); if (q) { throwHook(s, d, q); n++; d.state = 'fly'; } else far = true; } if (far && !n) W.events.push({ k: 'hook', ship: s, p: s.pos.slice(), st: 3 }); }
}
/* new mines come out of the ammo storage, or for an aircraft or car without one from a ship of yours close by */
const wants = (W, d) => d.max > 0 && d.v.left < d.max && !(d.v.go > 0) && !(d.g.rest && W.time - (d.v.used || -9) < d.g.rest);
function supply(s, L, dt) {
  const W = s.world; if (!L.some(d => wants(W, d))) return; if (s.god) { for (const d of L) if (wants(W, d)) d.v.left = d.max; return; }
  let from = s.stores ? s : null; if (!from) { if ((s.dT = (s.dT || 0) - dt) <= 0) { s.dT = 1; s.dFrom = W.ships.find(q => q !== s && q.team === s.team && !q.dead && !q.gone && q.stores && q.ammo > 50 && Math.hypot(q.pos[0] - s.pos[0], q.pos[2] - s.pos[2]) < q.radius + IW.NEARBY && s.pos[1] - q.pos[1] < 260) || null; } from = s.dFrom; } if (!from || from.gone) return;
  for (const d of L) { if (!wants(W, d) || from.ammo < d.g.kg) continue; d.v.fill += 25 * dt; if (d.v.fill >= d.g.kg) { d.v.fill = 0; d.v.left = Math.min(d.max, d.v.left + 1); from.ammo -= d.g.kg; } break; }
}
/* ---------- saves and co-op ---------- */
const keepDevs = s => (s.devs || []).length ? s.devs.map(d => [d.bi, d.max ? r2(d.v.left) : 0, Math.round(d.v.cd * 10) / 10]) : undefined;
function putDevs(s, L) { if (Array.isArray(L)) for (const q of L) { const d = Array.isArray(q) && s.devs.find(d => d.bi === q[0]); if (!d) continue; if (d.max) d.v.left = clamp(d.k === 'flame' ? +q[1] || 0 : Math.floor(+q[1]) || 0, 0, d.max); d.v.cd = clamp(+q[2] || 0, 0, 60); } }
const DSTATES = ['ready', 'loading', 'empty', 'wrong', 'nowinch', 'fly', 'pull', 'dead', 'wind', 'fire'], r2 = v => Math.round(v * 100) / 100;
const packMines = W => W.mines.map(m => [m.id, m.big, m.st, m.team, ...m.p.map(r2), ...(m.st ? [] : m.v.map(r2))]), packCables = W => W.cables.map(c => [c.id, c.s.id, c.bi, c.on, ...c.p.map(r2)]);
const readMines = L => (L || []).map(a => ({ id: a[0], big: a[1], st: a[2], team: a[3], p: a.slice(4, 7), v: a.length > 7 ? a.slice(7, 10) : [0, 0, 0], g: MINES[a[1] ? 1 : 0] })), readCables = (W, L) => (L || []).map(a => ({ id: a[0], s: W.ships.find(s => s.id === a[1]), bi: a[2], on: a[3], p: a.slice(4, 7) })).filter(c => c.s && c.s.b[c.bi]);
const packDevs = s => (s.devs || []).map(d => [DSTATES.indexOf(d.state), r2(d.v.cd), r2(d.v.left || 0)]), readDevs = (s, L) => (L || []).forEach((q, i) => { const d = (s.devs || [])[i]; if (d) { d.state = DSTATES[q[0]] || 'dead'; d.v.cd = q[1]; d.v.left = q[2]; } });
Object.assign(IW, { MINES, HOOK, notBoat, devsOf, devStep, mineStep, mineBlast, hookReach: reach, hookSpot: spotOf, keepDevs, putDevs, packMines, packCables, readMines, readCables, packDevs, readDevs });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
