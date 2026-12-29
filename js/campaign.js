/* The campaign: a region of islands with a home port, wrecks to salvage and cargo to bring home. Built on Survival (survival.js). No graphics in here.
   Materials come in three kinds: steel, machinery and chemicals. V.stock is what lies in the home port, ship.haul is what a ship carries. Building happens in port; at sea you can only repair with what is aboard. */
(function (G) {
'use strict';
const IW = G.IW, { T, clamp, Survival, Region, priceOf, matKind: kindOf } = IW;
const KINDS = ['steel', 'machinery', 'chemicals'];
const LOCKER = 300, HOLD = 25;   // materials that fit into any ship without a hold, and into one cargo hold block
const HEAVY = 55;                // kg one of them weighs
const FIRSTSHIP = 8000, GIFT = [1800, 700, 500]; // what the first ship may cost, and what lies in port besides what is left of that
const WINCH = 40, CRANE = 80;    // materials a second: out of a wreck, and off the ship in port
const REACH = 90, CALM = 3;      // metres from a wreck, and m/s, at which the winch and the cranes work
const EYE = 1500, EAR = 2600;    // how far you find wrecks: by eye, and with sonar
const CELL = 300, N = 40;        // the chart is uncovered in squares of this size
const PEACE = 1600;              // no pirates this close to the home port
const BACK = .6, SUNK = .3;      // of a lost ship's price: what counts towards the next one, and what stays in the wreck
const FREE = 'Mosquito patrol boat'; // always free when you have lost your ship
const R = v => Math.round(v), sum = p => p[0] + p[1] + p[2], live = m => m && !m.dead && !m.gone, speed = m => Math.hypot(m.vel[0], m.vel[2]);
const pack = f => { let s = ''; for (let i = 0; i < f.length; i += 4) s += (f[i] | f[i + 1] << 1 | f[i + 2] << 2 | f[i + 3] << 3).toString(16); return s; }, unpack = s => { const f = new Uint8Array(N * N); for (let i = 0; i < N * N / 4; i++) { const v = parseInt((s || '')[i], 16) || 0; for (let k = 0; k < 4; k++) f[i * 4 + k] = v >> k & 1; } return f; };
const num3 = p => [0, 1, 2].map(i => Number.isFinite(p && p[i]) ? Math.max(0, p[i]) : 0);
const campOf = o => { const region = new Region(o.seed), S = Array.isArray(o.sites) ? o.sites.slice(0, 60).filter(s => s && Number.isFinite(s.x) && Number.isFinite(s.z)).map((s, i) => ({ id: i + 1, n: String(s.n || 'Wreck').slice(0, 60), x: s.x, z: s.z, a: +s.a || 0, c: num3(s.c), seen: s.seen ? 1 : 0, own: s.own ? 1 : 0 })) : region.wrecks().map((s, i) => ({ id: i + 1, seen: 0, own: 0, ...s })); return { region, stock: num3(o.stock), sites: S, fog: unpack(o.fog) }; };
class Campaign extends Survival {
  constructor(W, me, camp) { super(W, null, 0); this.enc = null; this.camp = true; Object.assign(this, camp); this.who = null; this.t = 120; this.clock = 0; this.nextId = this.sites.reduce((a, s) => Math.max(a, s.id), 0) + 1; W.isles = this.region; if (me) { this.first(me); } }
  first(me, cost = this.buyCost({ blocks: me.b }), n = 0) { // a ship's first day: at the pier, full of fuel and rounds. What it did not cost lies in port
    const rest = Math.max(0, FIRSTSHIP - cost), a = R(rest * .3), b = R(rest * .1); [rest - a - b, a, b].forEach((v, i) => { this.stock[i] += v + GIFT[i]; }); this.join(me); this.moor(me, n); return me; }
  moor(m, n = 0) { const o = this.slot(n, m.radius); m.pos[0] = o.x; m.pos[2] = o.z; m.vel = [0, 0, 0]; m.w = [0, 0, 0]; m.q = [0, Math.sin(o.heading / 2), 0, Math.cos(o.heading / 2)]; IW.qmat(m.q, m.R); }
  slot(n, r) { const H = this.region.home, o = this.region.berth(H, r, n % 2 ? 1 : -1), k = (n >> 1) * (r * 2 + 25); return { x: o.x + H.dir[0] * k, z: o.z + H.dir[1] * k, heading: o.heading }; }
  join(m) { super.join(m); m.haul = m.haul || [0, 0, 0]; m.fuel = m.tanks * IW.TANK; m.ammo = m.stores * IW.STORE; for (const g of m.guns) g.left = g.s.rounds; for (const l of m.launchers) l.left = l.max; }
  /* ---------- the three kinds ---------- */
  as(m, f) { const was = this.who; this.who = m; try { return f(); } finally { this.who = was; } }
  inPort(m = this.who || this.me) { return !m || !live(m) || !!(this.region.portAt(m.pos[0], m.pos[2]) === this.region.home && m.pos[1] < 60); }
  purse() { const m = this.who || this.me, h = m && live(m) && m.haul || [0, 0, 0]; return this.inPort(m) ? this.stock.map((v, i) => Math.floor(v + h[i])) : h.map(Math.floor); }
  get mats() { return this.stock ? sum(this.purse()) : 0; } set mats(v) { }
  short(p) { const L = this.purse(), i = [0, 1, 2].find(i => p[i] > L[i]); return i === undefined ? '' : 'You have ' + L[i] + ' ' + KINDS[i] + (this.inPort() ? '' : ' aboard') + ', and it takes ' + Math.ceil(p[i]) + '.'; }
  pay(p) { const m = this.who || this.me, port = this.inPort(m), h = m && live(m) && m.haul || [0, 0, 0]; p.forEach((v, i) => { if (v < 0) { const q = [0, 0, 0]; q[i] = -v; return this.gain(q); } if (port) { const a = Math.min(v, this.stock[i]); this.stock[i] -= a; v -= a; } h[i] = Math.max(0, h[i] - v); }); }
  gain(p) { const m = this.who || this.me; if (this.inPort(m)) return p.forEach((v, i) => { this.stock[i] += v; }); p.forEach((v, i) => { m.haul[i] += Math.min(v, Math.max(0, this.room(m))); }); }
  cargo(m = this.me) { return LOCKER + (m.holds || 0) * HOLD; }
  room(m = this.me) { return this.cargo(m) - sum(m.haul || [0, 0, 0]); }
  /* ---------- what only works in port ---------- */
  shore(m, f) { return this.inPort(m) ? this.as(m, f) : { no: 'You can only build in your home port. At sea you can repair with what is aboard.' }; }
  build(L, m = this.me) { return this.shore(m, () => super.build(L, m)); } scrap(s, m = this.me) { return this.shore(m, () => super.scrap(s, m)); } tune(L, m = this.me) { return this.shore(m, () => super.tune(L, m)); } swap(d, m = this.me) { return this.shore(m, () => { const h = m.haul, r = super.swap(d, m); m.haul = h; return r; }); }
  patch(s, m = this.me) { return this.as(m, () => super.patch(s, m)); } mendAll(m = this.me) { return this.as(m, () => super.mendAll(m)); } make(w, t = 1, m = this.me) { return this.as(m, () => super.make(w, t, m)); } convert(m) { return this.as(m, () => super.convert(m)); }
  swapPrice(d, m) { const p = priceOf(d.blocks); for (const b of m.b) if (b.alive) p[kindOf(b.t)] -= IW.valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1); return p.map(v => v > 0 ? Math.ceil(v) : -Math.floor(-v * .5)); }
  canBuy(d, m = this.me) { return this.inPort(m) ? this.as(m, () => super.canBuy(d, m)) : 'New vehicles are built in your home port.'; }
  buy(d, m = this.me) { return this.as(m, () => super.buy(d, m)); }
  /* ---------- after losing a ship ---------- */
  backPrice(d, m = this.who || this.me) { if (d.name === FREE) return [0, 0, 0]; const p = priceOf(d.blocks), o = m && m.dead ? priceOf(m.b) : [0, 0, 0]; return p.map((v, i) => Math.max(0, Math.ceil(v - o[i] * BACK))); }
  spot() { return this.slot(this.up().length, 25); }
  broke() { return false; } // there is always the free boat
  worth(s) { return s.team || s.guest ? super.worth(s) : 0; }
  scatter(s) { if (s.paid) return 0; if (!s.team && !s.guest) { s.paid = 1; const h = s.haul || [0, 0, 0], c = priceOf(s.b).map((v, i) => R(v * SUNK + h[i])); if (sum(c) > 200) { const w = { id: this.nextId++, n: 'Wreck of the ' + s.name.replace(/^The /, ''), x: R(s.pos[0]), z: R(s.pos[2]), a: Math.atan2(s.R[2], s.R[8]), c, seen: 1, own: 1 }; this.sites.push(w); this.W.events.push({ k: 'camp', e: 'sunk', n: w.n, v: sum(c) }); } return 0; }
    const n = this.loot.length, v = super.scatter(s); this.loot.slice(n).forEach((l, i) => { l.c = i % 10 === 9 ? 2 : i % 3 === 2 ? 1 : 0; }); return v; }
  useChart() { return { no: 'There are no stages in the campaign. M opens the chart.' }; } call() { return { no: 'Nobody answers.' }; } boss() { return null; }
  /* ---------- every step ---------- */
  see(x, z, r) { let n = 0; const H = IW.REGION, a = v => Math.floor((v + H) / CELL), k = Math.ceil(r / CELL); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const X = a(x) + i, Z = a(z) + j; if (X < 0 || Z < 0 || X >= N || Z >= N || Math.hypot((X + .5) * CELL - H - x, (Z + .5) * CELL - H - z) > r) continue; if (!this.fog[Z * N + X]) { this.fog[Z * N + X] = 1; n++; } } return n; }
  find(m) { const ear = m.det && m.det.types && m.det.types[35]; for (const s of this.sites) if (!s.seen) { const d = Math.hypot(s.x - m.pos[0], s.z - m.pos[2]); if (d < EYE || ear && d < EAR) { s.seen = 1; this.W.events.push({ k: 'camp', e: 'found', n: s.n, v: sum(s.c), d: R(d) }); } } }
  spill(m) { // more aboard than fits: a hold was shot away
    const over = -this.room(m), all = sum(m.haul); if (over <= 0 || !all) return; m.haul.forEach((v, i) => { const q = v / all * over; m.haul[i] -= q; if (q >= 5) for (let k = 0, n = Math.min(4, Math.ceil(q / 60)); k < n; k++) this.loot.push({ p: [m.pos[0] + (Math.random() - .5) * 12, 0, m.pos[2] + (Math.random() - .5) * 12], v: [Math.random() * 6 - 3, Math.random() * 6 - 3], val: R(q / n), r: Math.random() * 6, c: i }); }); this.W.events.push({ k: 'camp', e: 'spill', v: R(over), ship: m }); }
  second(m) { // once a second for each of your ships
    if (IW.craft && IW.craft(m)) { this.see(m.pos[0], m.pos[2], EYE * 1.5); return this.find(m); } this.see(m.pos[0], m.pos[2], EYE); this.find(m); this.spill(m); const slow = speed(m) < CALM, port = this.region.portAt(m.pos[0], m.pos[2]) === this.region.home; m.busy = '';
    if (port && !m.port) { m.port = 1; this.W.events.push({ k: 'camp', e: 'port', ship: m }); } else if (!port) m.port = 0;
    if (port && slow && sum(m.haul) > 0) { m.busy = 'unload'; let left = CRANE; m.haul.forEach((v, i) => { const q = Math.min(v, left); m.haul[i] -= q; this.stock[i] += q; left -= q; m.landed = (m.landed || 0) + q; }); if (sum(m.haul) < .5) { m.haul = [0, 0, 0]; this.W.events.push({ k: 'camp', e: 'landed', v: R(m.landed), ship: m }); m.landed = 0; } return; }
    const s = this.sites.find(s => s.seen && Math.hypot(s.x - m.pos[0], s.z - m.pos[2]) < REACH + m.radius); if (!s) { m.told = 0; return; } if (!slow) return; const room = this.room(m); if (room < 1) { if (m.told !== s.id) { m.told = s.id; this.W.events.push({ k: 'camp', e: 'full', ship: m }); } return; }
    m.busy = 'winch'; const all = sum(s.c), take = Math.min(WINCH, room, all); s.c.forEach((v, i) => { const q = all ? v / all * take : 0; s.c[i] -= q; m.haul[i] += q; }); this.got += take; if (sum(s.c) < 1) { this.sites.splice(this.sites.indexOf(s), 1); this.W.events.push({ k: 'camp', e: 'empty', n: s.n, ship: m }); } }
  hunt() { // a pirate turns up: stronger the farther you are from home, and never much stronger than you are
    const W = this.W, U = this.up().filter(m => !IW.craft(m)), H = this.region.home.head, m = U[Math.random() * U.length | 0]; if (!m) return; const far = Math.hypot(m.pos[0] - H[0], m.pos[2] - H[1]); if (far < PEACE) return; const mine = Math.max(...U.map(q => q.b.reduce((a, b) => a + IW.valueOf(b), 0))), top = mine * (.35 + .55 * Math.min(1, far / 7000)), all = [...IW.STOCK, ...IW.FLEET].map(n => [n, IW.worthOf(n)]).sort((a, b) => a[1] - b[1]), can = all.filter(q => q[1] <= top && q[1] >= top * .2), L = can.length ? can : all.slice(0, 2), name = L[Math.random() * L.length | 0][0];
    const p = this.region.open(Math.random, m.pos[0], m.pos[2], 1500, 2100, -14); if (!p || Math.hypot(p[0] - H[0], p[1] - H[1]) < PEACE) return; const a = Math.atan2(p[0] - m.pos[0], p[1] - m.pos[2]), s = this.arrive(name, p[0], p[1], a + Math.PI, false, a); s.skill = 2 - Math.min(1, far / 7000) * .9; return s; }
  step(dt) {
    const W = this.W, U = this.up(); for (const s of W.ships.slice()) if (s.team) { if (s.dead) { if (s.deadAt === undefined) { s.deadAt = W.time; this.beaten++; } else if (W.time - s.deadAt > 4) this.breakUp(s); } else if (W.tick % 60 === 0 && U.length) { const N = this.near(s.pos), H = this.region.home.head; if (N.d > 4500 || this.inPort(N.m) && N.d > 700 && Math.hypot(s.pos[0] - H[0], s.pos[2] - H[1]) > 900) { W.events.push({ k: 'left', ship: s }); this.remove(s); } } }
    for (const m of W.ships) if (!m.team && !m.guest && m.dead && !m.gone && !m.paid) { if (m.sunkAt === undefined) m.sunkAt = W.time; else if (W.time - m.sunkAt > 4) this.scatter(m); }
    for (const m of this.crew.slice()) if (m.dead && m !== this.me && !m.own && !m.gone && (m.bought || this.spare)) { if (m.deadAt === undefined) m.deadAt = W.time; else if (W.time - m.deadAt > 4) { this.breakUp(m); this.crew.splice(this.crew.indexOf(m), 1); } }
    if (W.tick % 60 === 0) for (const m of U) if (IW.craft && IW.craft(m)) this.tank(m); for (const m of U) this.as(m, () => { if (W.tick % 120 === 0) this.convert(m); IW.crew(this, m, dt); }); if (!U.length) return;
    if ((this.clock += dt) >= 1) { this.clock -= 1; for (const m of U) this.second(m); }
    if ((this.t -= dt) <= 0) { this.t = 100 + Math.random() * 160; if (!this.quiet && this.foes() < 2 + this.players - 1) this.hunt(); }
    this.loot = this.loot.filter(l => { l.p[0] += l.v[0] * dt; l.p[2] += l.v[1] * dt; l.v[0] *= 1 - .5 * dt; l.v[1] *= 1 - .5 * dt; if ((l.age = (l.age || 0) + dt) > 900) return false; if (l.no > W.time) return true; const N = this.near(l.p, 1); if (!N || N.d > N.m.radius + IW.REACH) return true; const m = N.m, box = m.box, q = m.toLocal([l.p[0], m.pos[1], l.p[2]]); if (Math.hypot(Math.max(box[0] - q[0], 0, q[0] - box[3]), Math.max(box[2] - q[2], 0, q[2] - box[5])) > IW.REACH) return true;
      const k = l.c || 0, port = this.inPort(m), v = port ? l.val : Math.min(l.val, Math.floor(this.room(m))); if (v < 1) { l.no = W.time + 3; if (m.told !== 'l') { m.told = 'l'; W.events.push({ k: 'camp', e: 'full', ship: m }); } return true; } if (port) this.stock[k] += v; else m.haul[k] += v; this.got += v; l.val -= v; W.events.push({ k: 'pickup', val: v, p: l.p.slice() }); return l.val > 0; });
  }
  get goal() { return null; }
  view(m = this.me) { return { st: this.stock.map(Math.floor), h: (m && m.haul || [0, 0, 0]).map(Math.floor), cap: m ? this.cargo(m) : 0, port: this.inPort(m) ? 1 : 0, busy: m && m.busy || '', ag: m && m.aground > .02 ? 1 : 0, S: this.sites.filter(s => s.seen).map(s => [s.id, s.n, s.x, s.z, R(sum(s.c)), s.own, R(s.a * 100) / 100]) }; } // what a player's screen shows
  keep() { return { seed: this.region.seed, stock: this.stock.map(R), sites: this.sites.map(s => ({ n: s.n, x: s.x, z: s.z, a: R(s.a * 100) / 100, c: s.c.map(R), seen: s.seen, own: s.own })), fog: pack(this.fog) }; }
}
Object.assign(IW, { Campaign, campOf, packFog: pack, unpackFog: unpack, CAMPN: N, CAMPCELL: CELL, KINDS3: KINDS, HEAVY, HOLDS: HOLD, LOCKER, FIRSTSHIP, FREEBOAT: FREE, WINCHAT: REACH });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
