/* Survival: waves of enemies, materials from their wrecks, and rebuilding a ship while it fights. No graphics in here. */
(function (G) {
'use strict';
const IW = G.IW, { T, World, Ship, valueOf, clamp } = IW;
const START = 8000;      // what the first ship and the starting materials are worth together
const REACH = 40;        // metres from the hull at which floating materials are picked up
const SALVAGE = .5;      // share of a wreck's remaining value that can be picked up
const WRECK = 4;         // seconds from being beaten to breaking up
const BREAK = 40;        // seconds between waves
const FLEET = [['Mosquito patrol boat', 1], ['Harrier corvette', 2.5], ['Longbow destroyer', 6], ['Anvil cruiser', 13], ['Colossus battleship', 28]];
const points = n => 1 + (n - 1) * .9 + (n - 1) * (n - 1) * .12;
function waveOf(n) { // which ships come in wave n: about one big one and some company, five at most
  let p = points(n); const out = []; while (out.length < 5 && p >= .95) { let can = FLEET.filter(f => f[1] <= p + .05); if (n > 4 && can.length > 2) can = can.slice(1); const f = out.length || Math.random() < .3 ? can[Math.random() * can.length | 0] : can[can.length - 1]; out.push(f[0]); p -= f[1]; } return out;
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
class Survival {
  constructor(W, me, mats) { this.W = W; this.me = me; this.mats = mats; this.wave = 0; this.t = 12; this.coming = []; this.fighting = false; this.loot = []; this.got = 0; this.beaten = 0; this.next = 0; W.survival = this; }
  foes() { return this.W.ships.filter(s => s.team && !s.dead).length + this.coming.length; }
  call() { if (!this.fighting && this.t > .1) this.t = .1; } // the player asks for the next wave
  begin() {
    const n = ++this.wave, m = this.me, a = Math.random() * Math.PI * 2, L = waveOf(n); this.fighting = true; this.W.skill = Math.max(.5, 1.7 - .08 * n);
    this.coming = L.map((name, i) => ({ name, a: a + (i - (L.length - 1) / 2) * .09, d: 1400 + i % 2 * 120 })); this.next = 0;
    this.W.events.push({ k: 'wave', n, ships: L, from: COMPASS[Math.round(((-a * 180 / Math.PI + 720) % 360) / 45) % 8] }); return m;
  }
  step(dt) {
    const W = this.W, m = this.me;
    if (this.coming.length) { if ((this.next -= dt) <= 0) { this.next = .5; const c = this.coming.shift(), s = W.add(IW.stock(c.name), { team: 1, x: m.pos[0] + Math.sin(c.a) * c.d, z: m.pos[2] + Math.cos(c.a) * c.d, heading: c.a + Math.PI }); W.events.push({ k: 'arrive', ship: s }); } }
    for (const s of W.ships.slice()) if (s.team && s.dead) { if (s.deadAt === undefined) { s.deadAt = W.time; this.beaten++; } else if (W.time - s.deadAt > WRECK) this.breakUp(s); }
    if (!m.dead) {
      if (this.fighting) { if (!this.foes()) { this.fighting = false; this.t = BREAK; for (const g of m.guns) g.left = Math.max(g.left, g.s.rounds); W.events.push({ k: 'clear', n: this.wave }); } }
      else if ((this.t -= dt) <= 0) this.begin();
      const box = m.box; this.loot = this.loot.filter(l => {
        l.p[0] += l.v[0] * dt; l.p[2] += l.v[1] * dt; l.v[0] *= 1 - .5 * dt; l.v[1] *= 1 - .5 * dt;
        if (Math.hypot(l.p[0] - m.pos[0], l.p[2] - m.pos[2]) > m.radius + REACH) return true; const q = m.toLocal([l.p[0], m.pos[1], l.p[2]]), dx = Math.max(box[0] - q[0], 0, q[0] - box[3]), dz = Math.max(box[2] - q[2], 0, q[2] - box[5]);
        if (Math.hypot(dx, dz) > REACH) return true; this.mats += l.val; this.got += l.val; W.events.push({ k: 'pickup', val: l.val, p: l.p.slice() }); return false; });
    }
  }
  worth(s) { let v = 0; for (const b of s.b) if (b.alive) v += valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1); return Math.round(v * SALVAGE); }
  breakUp(s) { // what is left of a beaten ship becomes floating materials
    const W = this.W, val = this.worth(s), left = []; s.b.forEach((b, i) => { if (b.alive) left.push(i); }); if (val > 0) { const n = clamp(Math.round(val / 220), 3, 16); let rest = val;
      for (let i = 0; i < n; i++) { const v = i === n - 1 ? rest : Math.floor(val / n); rest -= v; if (v <= 0) continue; const p = s.blockWorld(left[Math.random() * left.length | 0]), a = Math.random() * 6.283, q = 2 + Math.random() * 5; this.loot.push({ p: [p[0], 0, p[2]], v: [Math.cos(a) * q, Math.sin(a) * q], val: v, r: a }); } }
    W.events.push({ k: 'wreck', ship: s, val, blocks: left.map(i => ({ i, p: s.blockWorld(i) })) }); s.gone = true; W.ships.splice(W.ships.indexOf(s), 1);
    for (const o of W.ships) { o.con.delete(s.id); if (o.lock && o.lock.s === s) o.lock = null; }
  }
  /* ---------- building at sea: every change is paid for from the materials ---------- */
  build(list) { // -> {cost} or {no: why not}
    const cost = list.reduce((a, b) => a + valueOf(b), 0); if (this.me.dead) return { no: 'Your ship is lost.' }; if (cost > this.mats) return { no: 'That needs ' + cost + ' materials. You have ' + this.mats + '.' };
    const put = this.me.refit(list); if (!put.length) return { no: 'That would not be attached to the ship.' }; const paid = put.reduce((a, b) => a + valueOf(b), 0); this.mats -= paid; return { cost: paid };
  }
  scrap(set) { // take blocks off for half of what they are worth
    const m = this.me, L = [...set].filter(i => m.b[i] && m.b[i].alive); if (!L.length || m.dead) return { no: 'Nothing there.' }; const n = m.b.filter(b => b.alive && b.t === 10).length; if (L.filter(i => m.b[i].t === 10).length >= n) return { no: 'The ship needs a command bridge.' };
    let v = 0; for (const i of L) { const b = m.b[i]; v += valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1) * SALVAGE; b.alive = false; b.hp = 0; b.off = true; m.grid[IW.cid(b.x, b.y, b.z)] = -1; } v = Math.floor(v); this.mats += v; m.refit([]); m.dirty = true; return { got: v };
  }
  patch(set) { // mend damaged blocks: the share of the value that is missing
    const m = this.me; let paid = 0, n = 0; for (const i of set) { const b = m.b[i]; if (!b || !b.alive || b.hp >= T[b.t].hp) continue; const c = Math.max(1, Math.round(valueOf(b) * (1 - b.hp / T[b.t].hp))); if (c > this.mats) return { cost: paid, n, short: true }; this.mats -= c; paid += c; b.hp = T[b.t].hp; n++; } return { cost: paid, n };
  }
  lost() { return this.me.b.filter(b => !b.alive && !b.off); }
  bill() { const m = this.me; let c = 0; for (const b of m.b) if (b.alive) { if (b.hp < T[b.t].hp) c += Math.max(1, Math.round(valueOf(b) * (1 - b.hp / T[b.t].hp))); } else if (!b.off) c += valueOf(b); return c; }
  mendAll() { // damaged blocks first, then the lost ones, lowest first, as far as the materials go
    const m = this.me, r = this.patch(m.b.keys()); let left = this.mats; const by = new Map(), out = [], q = [];
    for (const b of this.lost()) by.set(IW.cid(b.x, b.y, b.z), b); const near = (x, y, z) => { for (const d of IW.DIRS) { if (!IW.inGrid(x + d[0], y + d[1], z + d[2])) continue; const k = IW.cid(x + d[0], y + d[1], z + d[2]), b = by.get(k); if (b) { by.delete(k); q.push(b); } } };
    for (const b of m.b) if (b.alive) near(b.x, b.y, b.z);
    while (q.length) { let k = 0; for (let i = 1; i < q.length; i++) if (q[i].y < q[k].y) k = i; const b = q.splice(k, 1)[0], v = valueOf(b); if (v > left) continue; left -= v; out.push({ t: b.t, x: b.x, y: b.y, z: b.z, r: b.r, c: b.c, cal: b.cal, ch: b.ch, sh: b.sh }); near(b.x, b.y, b.z); }
    let n = r.n; if (out.length) { const put = m.refit(out); n += put.length; const c = put.reduce((a, b) => a + valueOf(b), 0); this.mats -= c; r.cost += c; } return { cost: r.cost, n, left: this.bill() };
  }
}
Ship.prototype.refit = function (add) { // put new blocks on a living ship and work everything out again. Returns the blocks that really went on
  const old = this.b, gunOf = new Map(this.guns.map(g => [old[g.bi], g])), yaw = new Map(this.turrets.map(t => [old[t.ring], t.yaw])), was = this.comp, wet = this.comps; let b, all, turrets, grid;
  for (let pass = 0; pass < 4; pass++) {
    const cells = new Set(add.map(k => IW.cid(k.x, k.y, k.z))); add = add.filter(k => this.grid[IW.cid(k.x, k.y, k.z)] < 0);
    b = old.filter(k => k.alive || !cells.has(IW.cid(k.x, k.y, k.z))); const n = b.length; for (const k of add) b.push({ t: k.t, x: k.x, y: k.y, z: k.z, r: k.r || 0, c: k.c || 0, cal: k.cal, ch: k.ch, sh: k.sh, hp: T[k.t].hp, alive: true });
    all = b.map(k => ({ ...k, alive: true })); /* shot-away blocks still count as walls here, so a hole stays a hole and does not flood a space at once */ turrets = IW.findTurrets(all, IW.makeGrid(all)); b.forEach((k, i) => { k.grp = all[i].grp; }); grid = IW.makeGrid(b);
    const loose = new Set(IW.looseBlocks(b, grid, turrets)), bad = new Set(); for (let i = n; i < b.length; i++) if (loose.has(i)) bad.add(i - n); if (!bad.size) break; add = add.filter((k, i) => !bad.has(i));
  }
  this.b = b; this.grid = grid; this.turrets = turrets; for (const t of turrets) t.yaw = yaw.get(b[t.ring]) || 0;
  const air = IW.findAir(all, null); this.comp = air.comp; this.comps = air.comps; for (const c of this.comps) { let w = 0; for (const p of c.cells) { const o = was[IW.cid(p[0], p[1], p[2])]; if (o > 0) w += wet[o - 1].water / wet[o - 1].cells.length; } c.water = Math.min(w, c.cells.length); } this.water = this.comps.reduce((a, c) => a + c.water, 0);
  const at = new Map(b.map((k, i) => [k, i])); this.guns = []; for (const [k, g] of gunOf) if (at.has(k)) { g.bi = at.get(k); this.guns.push(g); }
  this.findHoles(); this.refresh(); for (const g of this.guns) if (g.s.rounds > g.max) { g.left += g.s.rounds - g.max; g.max = g.s.rounds; }
  this.n0 = b.filter(k => !k.off).length; this.cost = b.reduce((s, k) => s + (k.alive ? valueOf(k) : 0), 0); this.zr = null; for (const s of this.world.shells) if (s.in === this) { s.in = null; s.passed = null; }
  if (this.guns.length) this.pref = clamp(280 + this.mainCal * 3.6, 350, 1500); return b.slice(b.length - add.length);
};
const step = World.prototype.step; World.prototype.step = function (dt) { step.call(this, dt); if (this.survival) this.survival.step(dt); };
Object.assign(IW, { Survival, waveOf, START, REACH });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
