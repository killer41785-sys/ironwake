/* Survival: open ocean where an enemy turns up now and then, materials from their wrecks, and rebuilding a ship while it fights. No graphics in here. */
(function (G) {
'use strict';
const IW = G.IW, { T, World, Ship, valueOf, clamp } = IW;
const START = 8000;      // what the first ship and the starting materials are worth together
const REACH = 40;        // metres from the hull at which floating materials are picked up
const SALVAGE = .5;      // share of a wreck's remaining value that can be picked up
const KILL = .4;         // share of a beaten ship's full price that always floats up, however badly it was shot to pieces (it2: kills should pay more)
const WRECK = 4;         // seconds from being beaten to breaking up
const LEVELS = [ // the stages. min and max = what one enemy may be worth in materials, most = how many at once, gap = seconds between arrivals, skill = gunnery (lower is better), boss = the ship that brings the sea chart
  { min: 0, max: 10000, most: 2, gap: [90, 200], skill: 2.2, boss: 'Razorback' },
  { min: 3500, max: 20000, most: 2, gap: [80, 180], skill: 1.8, boss: 'Thunderhead' },
  { min: 6000, max: 42000, most: 2, gap: [80, 170], skill: 1.4, boss: 'Gemini' },
  { min: 8000, max: 90000, most: 3, gap: [70, 160], skill: 1, boss: 'Leviathan' },
  { min: 80000, max: 205000, most: 3, gap: [80, 170], skill: .94, boss: 'Blackwater' }, // from here on the capital ships of IW.FLEET
  { min: 105000, max: 300000, most: 3, gap: [80, 170], skill: .88, boss: 'Hailstorm' },
  { min: 190000, max: 600000, most: 3, gap: [80, 170], skill: .82, boss: 'Bastion' },
  { min: 215000, max: 810000, most: 3, gap: [90, 180], skill: .76, boss: 'Blackout' },
  { min: 360000, max: 1100000, most: 3, gap: [90, 180], skill: .7, boss: 'Juggernaut' },
  { min: 470000, max: 1800000, most: 3, gap: [90, 190], skill: .64, boss: 'Ironwake' }];
const FIRST = 6, AGAIN = [4, 10]; // beaten ships before a stage's first boss, and between its later ones (picked at random)
const WEST = 2000;       // metres to sail west to reach the next stage, from where the chart is used. West is +x
const AWAY = 5500;       // an enemy left this far behind gives up
const QUIET = 10;        // seconds without a fight before you may change ships
const KEYS = ['opt', 'num', 'td', 'cal', 'ch', 'sh', 'mag', 'nb', 'ms', 'r']; // what can be set on a block. The first three change nothing about the round
const PRICE = { ammo: 100, fuel: 50 }; // materials for a tonne
const CALL = 8, CROWD = 4; // seconds between two radio calls, and how many enemies may be about before the radio refuses
const OWN = 6;            // vehicles you may have at once
const MAKE = 100, WELD = { rate: 30, more: 1.15, walk: 3, group: 4 }; // kg a converter makes in 2 seconds. A welder: strength mended a second, what it costs compared with your own repairs, metres a second, lost blocks put back at a time
const costs = new Map(), worthOf = n => costs.has(n) ? costs.get(n) : costs.set(n, IW.stock(n).blocks.reduce((a, b) => a + valueOf(b), 0)).get(n);
const facOf = level => IW.FACTIONS.filter(f => level > 1 || f.id !== 'dravik'); // the four factions. Their land vehicles never come to sea
const enemiesOf = level => { const L = LEVELS[Math.min(level, LEVELS.length) - 1]; return [...IW.STOCK, ...IW.FLEET, ...facOf(level).flatMap(IW.facShips)].filter(n => worthOf(n) >= L.min && worthOf(n) <= L.max && (level > 1 || n !== 'Wasp missile boat')); }; // homing missiles start in stage 2
const flyersOf = level => { const L = LEVELS[Math.min(level, LEVELS.length) - 1]; return facOf(level).flatMap(f => f.air).filter(n => worthOf(n) <= L.max); }, FLY = .25; // the factions' aircraft, and how many of the arrivals are one
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/* What makes each boss a boss. pref = the distance it likes to fight at, tip = what the radio says when it turns up, act = what its captain does on top of an ordinary one, every step */
const foeOf = s => { let e = null, d = 1e9; for (const q of s.world.ships) if (q.team !== s.team && !q.dead && !q.gone) { const r = Math.hypot(q.pos[0] - s.pos[0], q.pos[2] - s.pos[2]); if (r < d) { d = r; e = q; } } return e && { s: e, d }; };
const tell = (s, n) => s.world.events.push({ k: 'trick', ship: s, n });
const hold = (s, g) => { g.cd = Math.max(g.cd, .05); }; // keep one gun quiet
function pumps(s, t) { // t tonnes a second out of the wet rooms, as long as the engines run
  if (s.dead || !(s.pow.W > 0)) return; const L = s.comps.filter(c => c.water > .01); for (const c of L) c.water = Math.max(0, c.water - t / 60 / L.length); }
const hurtBy = s => Math.max((1 - s.nAlive / s.n0) / .16, s.water / (.2 * (s.air0 || (s.air0 = s.comps.reduce((a, c) => a + c.cells.length, 1))))); // 0 = well, 1 = about to go down: by blocks lost or by water
function volley(s, o) { // launch nothing, then warn, then everything that is loaded
  const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + o.first }), e = foeOf(s), L = s.launchers; k.launch = 0; if (!e || !L.length || !s.con.has(e.s.id)) return; const n = L.filter(l => l.state === 'ready').length;
  if (!M.on) { if (W.time > M.t && e.d < o.far && e.d > 200 && n >= 4) { M.on = 1; M.t = W.time + o.warn; tell(s, 1); } return; } if (W.time < M.t) return; if (W.time > M.t + o.last) { M.on = 0; M.t = W.time + o.rest; return; } s.lcd = Math.min(s.lcd || 0, o.fast); k.launch = 3;
}
const BOSSES = {
  'Razorback': { pref: 550, tip: 'It rams. Turn out of its way when it charges, and shoot at its stern: it has no guns there.', act(s) { // stalks, then charges, then needs a while to come round again
    const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + 12 }), e = foeOf(s); s.ramming = 1; if (!e) return; const near = e.d < s.radius + e.s.radius;
    if (!M.on) { if (W.time > M.t && e.d < 1100 && e.d > 200) { M.on = 1; M.t = W.time + 100; M.hit = 0; M.from = W.time; tell(s, 1); } return; }
    if (near) M.hit += 1 / 60; if (W.time > M.t || M.hit > 6 || s.rammed > (M.from || 0)) { M.on = 0; M.t = W.time + 35; return; }
    s.ramming = 4; const v = Math.max(6, s.fwd), rx = e.s.pos[0] - s.pos[0], rz = e.s.pos[2] - s.pos[2], qa = e.s.vel[0] ** 2 + e.s.vel[2] ** 2 - v * v, qb = 2 * (rx * e.s.vel[0] + rz * e.s.vel[2]), D = qb * qb - 4 * qa * e.d * e.d, t = clamp(qa < -1 && D > 0 ? (-qb - Math.sqrt(D)) / (2 * qa) : e.d / v, 0, 60), /* where the two courses meet */ x = e.s.pos[0] + e.s.vel[0] * t - s.pos[0], z = e.s.pos[2] + e.s.vel[2] * t - s.pos[2]; const c = -((e.s.pos[0] - s.pos[0]) * (e.s.vel[0] - s.vel[0]) + (e.s.pos[2] - s.pos[2]) * (e.s.vel[2] - s.vel[2])) / e.d, lim = c > 5 && e.d - s.radius < c * 5 ? .2 : 1; /* at full speed it hardly turns any more: that is the moment to get out of its way */ k.rudder = clamp(-IW.wrap(Math.atan2(x, z) - Math.atan2(s.R[2], s.R[8])) * 2 + s.w[1] * 6, -lim, lim); k.throttle = 1; if (lim < 1 && s.R[2] * (e.s.pos[0] - s.pos[0]) + s.R[8] * (e.s.pos[2] - s.pos[2]) < 0) { M.on = 0; M.t = W.time + 35; s.ramming = 1; } /* missed */ } },
  'Thunderhead': { pref: 1300, tip: 'It fires all its missiles at once, then has to reload. Have defence guns ready, or get in close.', act(s) {
    const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + 24 }), e = foeOf(s), L = s.launchers; k.launch = 0; for (const m of W.missiles) if (m.by === s && !m.fan) { m.fan = 1; if (e) { const a = (Math.random() - .5) * 1.5 * e.s.radius; m.off = [a * e.s.R[2], m.off[1], a * e.s.R[8]]; } } /* spread along the whole ship */ if (!e || !L.length || !s.con.has(e.s.id)) return; const n = L.filter(l => l.state === 'ready').length;
    if (!M.on) { if (W.time > M.t && e.d < 2600 && e.d > 250 && n && n >= L.filter(l => l.left >= 1).length) { M.on = 1; M.t = W.time + 3; tell(s, 1); } return; } if (W.time < M.t) return; /* the warning first */ if (!n || W.time > M.t + 9) { M.on = 0; M.t = W.time + 40; return; } k.launch = 3; } },
  'Gemini': { pref: 850, tip: 'Two hulls and twelve big guns that all fire together. Between two broadsides you have a few seconds. Flood one hull and it leans over.', act(s) {
    const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + 8 }), G = s.guns.filter(g => IW.gunNum(g, s.mainCal) === 1 && g.left >= 1); if (!G.length) return; const n = G.filter(g => g.state === 'ready').length;
    if (!M.on && k.fire && W.time > M.t && (n >= G.length * .45 && G.filter(g => g.cd > 0).length < G.length * .2 || n && W.time > M.t + 8)) { M.on = 1; M.t = W.time + .6; } if (M.on && W.time > M.t) { M.on = 0; M.t = W.time + 5; } k.group = M.on ? 0 : 2; } },
  'Leviathan': { pref: 1500, tip: 'The flagship. Its railguns run on batteries and generators deep inside. It calls for help when it is hurt.', act(s) {
    const V = s.world.survival; if (s.act || !V || s.dead || s.nAlive > s.n0 * .82) return; s.act = { on: 1, t: 0 }; tell(s, 1); for (const q of [-1, 1]) { const h = Math.atan2(s.R[2], s.R[8]) + q * 1.6; V.arrive('Wasp missile boat', s.pos[0] + Math.sin(h) * 260, s.pos[2] + Math.cos(h) * 260, h - q * 1.6); } } },
  'Blackwater': { pref: 750, tip: 'Torpedo tubes all along both sides, and few big guns. When it swings its side to you, turn your bow towards it, or stay out of its reach.', act(s) { // the whole side at once, after a warning
    volley(s, { first: 20, warn: 4, last: 8, rest: 38, far: 1500, fast: .3 }); } },
  'Hailstorm': { pref: 600, tip: 'Dozens of small fast guns. They wear a ship down but do not get through thick armour. It keeps changing course, and stops to cool its guns after every storm.', act(s) {
    const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + 10 }); if (W.time > M.t) { M.on = M.on ? 0 : 1; M.t = W.time + (M.on ? 16 : 9); s.ai.side *= -1; s.ai.flip = W.time + 99; if (M.on && s.ctrl.fire) tell(s, 1); } if (!M.on) k.group = 2; } },
  'Bastion': { pref: 1000, tip: 'A floating fortress: slow, very wide and heavily armoured. Its crew mends it whenever nobody hits it for 15 seconds, so keep hitting it.', act(s) {
    const W = s.world, M = s.act || (s.act = { on: 0, t: W.time + 15 }); let h = 0; if (W.tick % 60) return; for (const b of s.b) if (b.alive) h += b.hp; if (M.h !== undefined && h < M.h - 40) { M.t = W.time + 15; M.on = 0; } M.h = h; if (W.time < M.t || s.dead) return;
    let n = 0; for (const b of s.b) if (b.alive && b.hp < T[b.t].hp) { b.hp = Math.min(T[b.t].hp, b.hp + T[b.t].hp * .05); n++; } if (n > 40 && !M.on) { M.on = 1; tell(s, 1); } M.h = s.b.reduce((a, b) => a + (b.alive ? b.hp : 0), 0); } },
  'Blackout': { pref: 1200, tip: 'It fires a volley of pulse missiles to knock out your electronics, and its big guns follow. Bring defence guns and a damage control computer.', act(s) {
    volley(s, { first: 22, warn: 3, last: 10, rest: 45, far: 2600, fast: .35 }); const M = s.act, W = s.world; if (M && !M.on && W.time < M.t - 30) return; /* the broadside right after it */ s.ctrl.group = 2; } },
  'Juggernaut': { pref: 1100, tip: 'One 1,000 mm gun, fixed in the bow. It has to point its whole hull at you to fire. When it lines up, get off its bow. Come too close and it rams. Strong pumps keep it afloat until its engines stop.', act(s) {
    pumps(s, 200);
    const W = s.world, k = s.ctrl, M = s.act || (s.act = { on: 0, t: W.time + 18 }), e = foeOf(s), g = s.guns.find(g => g.s.cal > 600), near = e && e.d < s.radius + e.s.radius + 250; s.ramming = near ? 3 : 1; if (!e || !g) return; const aim = () => { k.rudder = clamp(-IW.wrap(Math.atan2(e.s.pos[0] - s.pos[0], e.s.pos[2] - s.pos[2]) - Math.atan2(s.R[2], s.R[8])) * 2.5 + s.w[1] * 8, -1, 1); k.throttle = .6; };
    if (!M.on) { if (W.time > M.t && e.d < 2600 && s.con.has(e.s.id) && g.left >= 1 && g.cd <= .06) { M.on = 1; M.t = W.time + 45; M.from = W.time; M.n = g.left; tell(s, 1); } else { hold(s, g); if (near) aim(); } return; }
    aim(); if (W.time < (M.from || 0) + 6) hold(s, g); /* the warning first */ if (g.left < (M.n === undefined ? M.n = g.left : M.n) || W.time > M.t) { M.on = 0; M.t = W.time + 22; } } },
  'Ironwake': { pref: 1400, tip: 'The last of them, and it has everything: railguns, heavy guns, missiles and a ram. It calls battlecruisers when it is hurt, and near the end it fires all it has. Its pumps are enormous: hit the engines, or make more holes than they can keep up with.', act(s) {
    pumps(s, 350);
    const V = s.world.survival, W = s.world, M = s.act || (s.act = { on: 0, t: W.time + 30 }), hurt = hurtBy(s); if (s.dead) return; if (V && M.on < 1 && hurt > .25) { M.on = 1; tell(s, 1); for (const q of [-1, 1]) { const h = Math.atan2(s.R[2], s.R[8]) + q * 1.6; V.arrive('Halberd battlecruiser', s.pos[0] + Math.sin(h) * 420, s.pos[2] + Math.cos(h) * 420, h - q * 1.6); } }
    if (M.on < 2 && hurt > .65) { M.on = 2; tell(s, 2); } if (M.on === 2 && s.launchers.length) { s.ctrl.launch = s.ctrl.fire ? 3 : 0; s.lcd = Math.min(s.lcd || 0, .4); } } } };
const captain = s => { const B = s.boss && BOSSES[s.name.replace(/^Boss: /, '')]; if (!B) return s; s.pref = B.pref; s.think = function (dt) { Ship.prototype.think.call(this, dt); B.act(this); }; return s; };
const kindOf = t => T[t].cat === 'Hull' ? 0 : 1; // which material a block is made of: 0 steel, 1 machinery
const mendOf = b => Math.max(1, Math.round(valueOf(b) * (1 - b.hp / T[b.t].hp))), whole = (m, set) => { const o = new Set(); for (const i of set) if (m.b[i]) for (const j of T[m.b[i].t].len && m.b[i].alive ? IW.pieceOf(m.b, m.grid, i) : [i]) o.add(j); return [...o]; }; // long pieces are taken, mended and lost as one
let cheap = 0; const least = () => cheap || (cheap = Math.min(...IW.STOCK.map(n => IW.stock(n).blocks.reduce((a, b) => a + valueOf(b), 0)))), COMEBACK = 30; // seconds before you can come back
const priceOf = L => { const p = [0, 0, 0]; for (const b of L) p[kindOf(b.t)] += valueOf(b); return p; }, sum = p => p[0] + p[1] + p[2];
class Survival {
  constructor(W, me, mats) { this.W = W; this.me = me; this.crew = []; // the players' ships: one alone, more in co-op
    this.mats = mats; this.level = 1; this.t = 25; this.loot = []; this.got = 0; this.beaten = 0; this.kills = 0; this.bossAt = FIRST; this.bosses = 0; this.chart = false; this.course = null; W.survival = this; W.skill = 1; this.last = ''; if (me) this.join(me); if (IW.Encounters) this.enc = new IW.Encounters(this); }
  /* paying. A price is [steel, machinery, chemicals]. Here all of it comes from one heap; the campaign keeps the three apart (campaign.js) */
  short(p) { return sum(p) > this.mats ? 'You have ' + this.mats + '.' : ''; } // '' or what is missing
  pay(p) { this.mats -= sum(p); }
  gain(p) { this.mats += sum(p); }
  purse() { const L = [this.mats, this.mats, this.mats]; L.one = 1; return L; } // how much of each there is; one = it is all the same heap
  get goal() { return this.enc ? this.enc.goal : null; }
  join(me) { this.crew.push(me); if (!this.me) this.me = me;
    me.supply = true; for (const g of me.guns) g.left = Math.floor(g.s.rounds * .2); for (const l of me.launchers) l.left = 0; me.ammo = me.stores * IW.STORE * .5; me.fuel = me.tanks * IW.TANK * .7;
    if (IW.craft && IW.craft(me)) { me.fuel = me.tanks * IW.TANK; for (const g of me.guns) g.left = g.s.rounds; if (!me.stores) for (const l of me.launchers) l.left = l.max; } } // an aircraft comes ready to go
  get most() { return OWN + (this.players > 1 ? 2 : 0); } // how many vehicles you may have, or your team in co-op
  up() { return this.crew.filter(m => !m.dead && !m.gone); }
  get players() { return this.crew.filter(m => !m.gone && !m.bought).length || 1; }
  /* ---------- several vehicles, each one paid for in full ---------- */
  buyCost(d) { return d.blocks.reduce((a, b) => a + valueOf(b), 0); }
  canBuy(d, m = this.me) { // '' or why not
    const c = this.buyCost(d), can = IW.canDo(d); if (!d.blocks.some(b => b.t === 10)) return 'It needs a command bridge.'; if (this.up().length >= this.most) return 'You already have ' + this.most + ' vehicles.'; if (!can.fly && can.drive) return 'It cannot swim.';
    if (can.fly && !d.blocks.some(b => b.t === 12)) return 'It needs a fuel tank.'; const r = IW.report(d.blocks.map(b => ({ ...b }))); if (!can.fly && r.waterline === null) return 'It is too heavy to float.'; { const w = this.short(priceOf(d.blocks)); if (w) return w; } if (m.dead) return 'Take the helm of another vehicle first.'; const q = this.calm(m); return q ? 'You were in a fight a moment ago. Wait ' + Math.ceil(q) + ' s more.' : ''; }
  buy(d, m = this.me) {
    const no = this.canBuy(d, m); if (no) return { no }; const cost = this.buyCost(d), h = Math.atan2(m.R[2], m.R[8]), s = this.W.add({ name: d.name, blocks: d.blocks.map(b => ({ ...b })), fc: { ...d.fc } }, { team: 0, x: m.pos[0], z: m.pos[2], heading: h }), air = IW.craft(s); let best = null;
    for (let i = 0; i < 12; i++) { const n = i >> 1, sd = i % 2 ? 1 : -1, r = m.radius + s.radius + 25 + n * 40, x = m.pos[0] + (Math.cos(h) * sd * r), z = m.pos[2] - (Math.sin(h) * sd * r), gap = Math.min(...this.W.ships.filter(q => q !== s && q !== m && (IW.craft(q) === air)).map(q => Math.hypot(q.pos[0] - x, q.pos[2] - z) - q.radius - s.radius), 1e9); if (!best || gap > best.gap) best = { x, z, gap }; if (gap > 20) break; }
    if (air) IW.place(s, best.x, best.z, h); else { s.pos[0] = best.x; s.pos[2] = best.z; s.pos[1] += this.W.waveH(best.x, best.z); } this.pay(priceOf(d.blocks)); s.bought = 1; this.spare = true; this.join(s); return { cost, name: s.name, ship: s };
  }
  tank(s) { // an aircraft near one of your ships takes on fuel and rounds from it
    const from = this.crew.find(q => q !== s && !q.dead && !q.gone && !IW.craft(q) && Math.hypot(q.pos[0] - s.pos[0], q.pos[2] - s.pos[2]) < q.radius + IW.NEARBY); if (!from) return; const f = clamp(s.tanks * IW.TANK - s.fuel, 0, Math.min(300, from.fuel)); s.fuel += f; from.fuel -= f;
    let can = Math.min(300, from.ammo); if (s.stores) { const a = clamp(s.stores * IW.STORE - s.ammo, 0, can); s.ammo += a; from.ammo -= a; } else if (!s.launchers.some(l => l.hang && !l.long && l.left < l.max)) /* bombs first */ for (const g of s.guns) { const n = Math.min(Math.min(g.s.rounds, Math.max(100, 3000 / g.kg)) - g.left, /* 3 tonnes of rounds are plenty */ Math.floor(can / g.kg)); if (n > 0) { g.left += n; can -= n * g.kg; from.ammo -= n * g.kg; } } }
  /* ---------- lost your ship: after a while you come back in another one, for its full price ---------- */
  spot() { // beside a ship of yours, or far from every enemy when nothing is left
    const U = this.up(), a = U.find(m => !(IW.craft && IW.craft(m))) || U[0]; if (a) return { x: a.pos[0] + a.R[0] * 70, z: a.pos[2] + a.R[6] * 70, heading: Math.atan2(a.R[2], a.R[8]) };
    const c = this.crew.length ? this.crew[this.crew.length - 1].pos : [0, 0, 0], F = this.W.ships.filter(s => s.team && !s.dead); let best = null; for (let i = 0; i < 16; i++) { const h = i / 8 * Math.PI, x = c[0] + Math.sin(h) * 1500, z = c[2] + Math.cos(h) * 1500, gap = Math.min(3000, ...F.map(s => Math.hypot(s.pos[0] - x, s.pos[2] - z))); if (!best || gap > best.gap) best = { x, z, gap, heading: h }; } return best; }
  noBack(d) { // '' or why this one cannot be what you come back in
    const c = this.buyCost(d), can = IW.canDo(d); if (!d.blocks.some(b => b.t === 10)) return 'It needs a command bridge.'; if (!can.sea) return 'It cannot swim.'; if (can.fly && !this.up().some(m => !IW.craft(m))) return 'An aircraft needs a ship to take fuel from.'; if (can.fly && !d.blocks.some(b => b.t === 12)) return 'It needs a fuel tank.'; { const w = this.short(this.backPrice(d)); if (w) return w; } return !can.fly && IW.report(d.blocks.map(b => ({ ...b }))).waterline === null ? 'It is too heavy to float.' : ''; }
  broke(own = []) { return this.mats < Math.min(least(), ...own); } // not enough left for any ship, ready-made or your own
  again(d) { const no = this.noBack(d); if (no) return { no }; const o = this.spot(), s = this.W.add({ name: d.name, blocks: d.blocks.map(b => ({ ...b })), fc: { ...d.fc } }, { team: 0, player: true, ...o }); if (IW.craft(s)) IW.place(s, o.x, o.z, o.heading); else for (let i = 0; i < 90; i++) s.forces(1 / 60); const paid = this.backPrice(d); this.pay(paid); this.spare = true; this.join(s); return { cost: sum(paid), name: s.name, ship: s }; }
  near(p, low) { let b = null, d = 1e9; for (const m of this.up()) { if (low && m.pos[1] > 80) continue; /* too high to reach the water */ const q = Math.hypot(m.pos[0] - p[0], m.pos[2] - p[2]); if (q < d) { d = q; b = m; } } return b ? { m: b, d } : null; }
  foes() { return this.W.ships.filter(s => s.team && !s.dead).length; }
  get stage() { return LEVELS[Math.min(this.level, LEVELS.length) - 1]; }
  get last_() { return this.level >= LEVELS.length; }
  call(m = this.me) { // the radio computer: one enemy ship, now
    if (m.dead) return { no: 'Your ship is lost.' }; if (!m.radio) return { no: m.b.some(b => b.t === 74 && b.alive) ? 'The radio computer is knocked out.' : 'This ship has no radio computer. It is under Detection.' }; if (this.boss()) return { no: 'The boss is here. Beat it first.' };
    const w = CALL - (this.W.time - (this.rang === undefined ? -99 : this.rang)), most = CROWD + this.players - 1; if (w > 0) return { no: 'The radio is ready again in ' + Math.ceil(w) + ' s.' }; if (this.foes() >= most) return { no: 'There are ' + this.foes() + ' enemies already. Beat one first.' };
    this.rang = this.W.time; const b = this.due(); this.spawn(b); this.t = Math.max(this.t, 30); return { ok: true, boss: b ? 1 : 0 };
  }
  get quiet() { return this.up().some(m => m.quiet > 0); } // a radio computer is set to: only when called
  boss() { return this.W.ships.find(s => s.boss && !s.dead) || null; }
  due() { return this.kills >= this.bossAt && !this.W.ships.some(s => s.boss); }
  useChart() { // sail west from here to reach the next stage
    if (this.course) return { no: 'You are already on your way west.' }; if (!this.chart) return { no: this.last_ ? 'This is the last stage. There is no chart to a next one.' : 'You have no sea chart. The boss of this stage drops it.' }; const U = this.up(); if (!U.length) return { no: 'Your ship is lost.' };
    this.chart = false; this.course = { x: Math.max(...U.map(m => m.pos[0])) + WEST }; this.W.events.push({ k: 'course', dist: WEST }); return { ok: true };
  }
  advance() { this.level++; this.kills = 0; this.bosses = 0; this.bossAt = FIRST; this.course = null; this.chart = false; this.loot = this.loot.filter(l => !l.ch); this.t = Math.max(this.t, 30); this.W.events.push({ k: 'stage', level: this.level }); }
  spawn(boss) {
    const U = this.up(), m = U[Math.random() * U.length | 0] || this.me, a = Math.random() * Math.PI * 2, d = 1500 + Math.random() * 500, S = this.stage, limit = this.level === 1 ? 3000 + 1500 * this.beaten : S.min + (S.max - S.min) * (this.kills + 1) / 4 /* small ones first */, fly = !boss && this.beaten >= 3 && Math.random() < FLY ? flyersOf(this.level).filter(n => worthOf(n) <= limit) : [], can = fly.length ? fly : enemiesOf(this.level).filter(n => worthOf(n) <= limit), pick = can.filter(n => n !== this.last || can.length < 2), name = boss ? S.boss : this.last = pick[Math.random() * pick.length | 0], x = m.pos[0] + Math.sin(a) * d, z = m.pos[2] + Math.cos(a) * d; return this.arrive(name, x, z, a + Math.PI, boss, a);
  }
  arrive(name, x, z, heading, boss, a) {
    const s = this.W.add(IW.stock(name), { team: 1, x, z, heading }); s.skill = this.stage.skill; if (IW.craft(s)) { this.after(s); IW.place(s, x, z, heading); } if (boss) { s.boss = true; s.name = 'Boss: ' + name; captain(s); }
    if (a !== undefined) this.W.events.push({ k: 'arrive', ship: s, boss: boss ? 1 : 0, from: COMPASS[Math.round(((-a * 180 / Math.PI + 720) % 360) / 45) % 8] }); else this.W.events.push({ k: 'arrive', ship: s, boss: 0, from: '' }); return s;
  }
  after(s) { const n = this.up().reduce((a, m) => { const d = Math.hypot(m.pos[0] - s.pos[0], m.pos[2] - s.pos[2]); return !a || d < a.d ? { m, d } : a; }, null); if (n) { s.ward = n.m.id; s.mark = n.m; s.markT = this.W.time; } } // an enemy aircraft comes for the nearest of your ships, and comes back after every pass
  step(dt) {
    const W = this.W, U = this.up(), more = this.players - 1, L = this.stage;
    for (const s of W.ships.slice()) if (s.team) { if (s.dead) { if (s.deadAt === undefined) { s.deadAt = W.time; this.beaten++; if (s.cargo) ; else if (s.boss) { this.bosses++; this.kills = 0; this.bossAt = AGAIN[0] + Math.floor(Math.random() * (AGAIN[1] - AGAIN[0] + 1)); } else { this.kills++; if (this.due()) this.t = Math.min(this.t, 25); } } else if (W.time - s.deadAt > WRECK) this.breakUp(s); } else if (W.tick % 60 === 0 && !s.cargo && U.length && this.near(s.pos).d > AWAY) { W.events.push({ k: 'left', ship: s }); this.remove(s); } }
    for (const m of W.ships) if (!m.team && !m.guest && m.dead && !m.gone && !m.paid) { if (m.sunkAt === undefined) m.sunkAt = W.time; else if (W.time - m.sunkAt > WRECK) this.scatter(m); } /* a lost ship of yours: everything it was worth, for whoever picks it up */
    for (const m of this.crew.slice()) if (m.dead && m !== this.me && !m.own && !m.gone && (m.bought || this.spare)) { if (m.deadAt === undefined) m.deadAt = W.time; else if (W.time - m.deadAt > WRECK) { this.breakUp(m); this.crew.splice(this.crew.indexOf(m), 1); } } // one of your own went down, and is cleared away
    if (W.tick % 60 === 0) for (const s of W.ships) if (s.team === 1 && !s.dead && !s.task && !s.cargo && !s.fac && IW.craft(s)) this.after(s);
    if (W.tick % 60 === 0) for (const m of U) if (IW.craft && IW.craft(m)) this.tank(m);
    for (const m of U) { if (W.tick % 120 === 0) this.convert(m); crew(this, m, dt); }
    if (U.length) {
      if (this.enc) this.enc.step(dt);
      if (this.course && U.some(m => m.pos[0] >= this.course.x)) this.advance();
      if ((this.t -= dt) <= 0) { if (this.quiet || this.enc && this.enc.busy) this.t = 5; else if (this.boss()) this.t = 15; /* the boss comes alone */ else if (this.due()) { this.spawn(true); this.t = L.gap[0]; } else if (this.foes() < (this.beaten < 3 ? 1 : L.most) + more) { this.spawn(); this.t = (L.gap[0] + Math.random() * (L.gap[1] - L.gap[0])) / (1 + .6 * more); } else this.t = 15; }
      this.loot = this.loot.filter(l => {
        l.p[0] += l.v[0] * dt; l.p[2] += l.v[1] * dt; l.v[0] *= 1 - .5 * dt; l.v[1] *= 1 - .5 * dt;
        const N = this.near(l.p, 1); if (!N) return true; const m = N.m, box = m.box; if (N.d > m.radius + REACH) return true; const q = m.toLocal([l.p[0], m.pos[1], l.p[2]]), dx = Math.max(box[0] - q[0], 0, q[0] - box[3]), dz = Math.max(box[2] - q[2], 0, q[2] - box[5]);
        if (Math.hypot(dx, dz) > REACH) return true; if (l.ch) { this.chart = true; W.events.push({ k: 'chart' }); return false; } this.mats += l.val; this.got += l.val; W.events.push({ k: 'pickup', val: l.val, p: l.p.slice() }); return false; });
    }
  }
  cap(what, m = this.me) { return what === 'ammo' ? m.stores * IW.STORE : m.tanks * IW.TANK; }
  make(what, tonnes = 1, m = this.me) { // turn materials into ammunition or fuel -> {kg, cost} or {no: why not}
    const cap = this.cap(what, m), room = cap - m[what], word = what === 'ammo' ? 'ammunition' : 'fuel'; if (m.dead) return { no: 'Your ship is lost.' }; if (!cap) return { no: what === 'ammo' ? 'Build an ammo storage first.' : 'Build a fuel tank first.' };
    if (room < 10) return { no: what === 'ammo' ? 'The ammo storage is full.' : 'The fuel tanks are full.' }; const cost = Math.min(Math.ceil(Math.min(room, tonnes * 1000) / 1000 * PRICE[what]), this.purse()[2]); if (cost < 1) return { no: 'You have no materials to turn into ' + word + '.' };
    const kg = Math.min(room, cost / PRICE[what] * 1000); this.pay([0, 0, cost]); m[what] += kg; return { kg, cost };
  }
  convert(m) { // the converters aboard, every 2 seconds
    for (const b of m.makers) { if (!b.alive) continue; const what = b.t === 75 ? 'ammo' : 'fuel', cost = MAKE / 1000 * PRICE[what], cap = this.cap(what, m) * IW.optOf(b)[2] / 100; b.on = 0; if (m[what] + MAKE > cap || this.purse()[2] - cost < IW.leaveOf(b)) continue; this.pay([0, 0, cost]); m[what] += MAKE; b.on = 1; }
  }
  remove(s) { const W = this.W; s.gone = true; W.ships.splice(W.ships.indexOf(s), 1); for (const o of W.ships) { o.con.delete(s.id); if (o.lock && o.lock.s === s) o.lock = null; o.locks.delete(s.id); } }
  worth(s) { if (!s.team && !s.guest) return s.b.reduce((a, b) => a + valueOf(b), 0); /* your own: all of it, also what was shot away */ let v = 0; for (const b of s.b) if (b.alive) v += valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1); return Math.round(((s.team ? s.cost * KILL : 0) + v * SALVAGE) * (s.cargo ? .5 : 1)); }
  scatter(s) { // its materials float up, once
    if (s.paid) return 0; s.paid = 1; const val = this.worth(s), left = []; s.b.forEach((b, i) => { if (b.alive) left.push(i); }); const from = left.length ? left : [0]; if (val > 0) { const n = clamp(Math.round(val / 220), 3, 16); let rest = val;
      for (let i = 0; i < n; i++) { const v = i === n - 1 ? rest : Math.floor(val / n); rest -= v; if (v <= 0) continue; const p = s.blockWorld(from[Math.random() * from.length | 0]), a = Math.random() * 6.283, q = 2 + Math.random() * 5; this.loot.push({ p: [p[0], 0, p[2]], v: [Math.cos(a) * q, Math.sin(a) * q], val: v, r: a }); } }
    return val; }
  breakUp(s) { // what is left of a beaten ship becomes floating materials
    const W = this.W, val = this.scatter(s), left = []; s.b.forEach((b, i) => { if (b.alive) left.push(i); });
    const ch = s.boss && !this.last_ && !this.chart && !this.course && !this.loot.some(l => l.ch); if (ch) this.loot.push({ p: [s.pos[0], 0, s.pos[2]], v: [0, 0], val: 0, r: 0, ch: 1 });
    W.events.push({ k: 'wreck', ship: s, val, ch: ch ? 1 : 0, blocks: left.map(i => ({ i, p: s.blockWorld(i) })) }); this.remove(s);
  }
  /* ---------- building at sea: every change is paid for from the materials ---------- */
  build(list, m = this.me) { // -> {cost} or {no: why not}
    const cost = list.reduce((a, b) => a + valueOf(b), 0); if (m.dead) return { no: 'Your ship is lost.' }; { const w = this.short(priceOf(list)); if (w) return { no: 'That needs ' + cost + ' materials. ' + w }; }
    const deck = [...IW.keepDeck(m.b, m.grid, list)].map(i => m.b[i]); for (const b of deck) b.fr = 2; const put = m.refit(list); if (!put.length) for (const b of deck) delete b.fr; if (!put.length) return { no: 'That would not be attached to the ship.' }; const paid = put.reduce((a, b) => a + valueOf(b), 0); this.pay(priceOf(put)); return { cost: paid };
  }
  scrap(set, m = this.me) { // take blocks off for half of what they are worth
    const L = whole(m, set).filter(i => m.b[i] && m.b[i].alive); if (!L.length || m.dead) return { no: 'Nothing there.' }; const n = m.b.filter(b => b.alive && b.t === 10).length; if (L.filter(i => m.b[i].t === 10).length >= n) return { no: 'The ship needs a command bridge.' };
    let v = 0; const back = [0, 0, 0]; for (const i of L) { const b = m.b[i], w = valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1) * SALVAGE; v += w; back[kindOf(b.t)] += w; b.alive = false; b.hp = 0; b.off = true; m.grid[IW.cid(b.x, b.y, b.z)] = -1; } v = Math.floor(v); { const a = Math.floor(back[0]); this.gain([a, v - a, 0]); } m.refit([]); m.dirty = m.cutAll = true; return { got: v };
  }
  tune(list, m = this.me) { // new settings for guns, launchers and pipes that are already on the ship. list = the blocks as they should be. A bigger gun costs the difference, a smaller one pays half of it back
    if (m.dead) return { no: 'Your ship is lost.' }; const todo = [], J = b => JSON.stringify(KEYS.slice(3).map(k => b[k])), at = IW.at; let up = 0, back = 0; for (const q of list) { const i = at(m.grid, q.x, q.y, q.z), b = m.b[i]; if (i < 0 || !b.alive || b.t !== q.t || !(q.t === 20 || T[q.t].lau || T[q.t].hang || T[q.t].port || IW.OPT0[q.t])) continue; const d = valueOf({ ...b, cal: q.cal }) - valueOf(b); d > 0 ? up += d : back -= d; todo.push([b, q]); }
    if (!todo.length) return { no: 'That part is gone.' }; const cost = up - Math.floor(back * SALVAGE); { const w = this.short([0, cost, 0]); if (w) return { no: 'That needs ' + cost + ' materials. ' + w }; } cost < 0 ? this.gain([0, -cost, 0]) : this.pay([0, cost, 0]);
    const G = new Map([...m.guns.map(g => [m.b[g.bi], [g.left, g.kg, IW.magId(m.b[g.bi])]]), ...m.launchers.map(l => [m.b[l.bi], [l.left, l.g.kg, '']])]), fresh = new Set(); for (const [b, q] of todo) { const was = J(b), r = T[b.t].port ? q.r || 0 : b.r; for (const k of KEYS) if (k !== 'r') b[k] = q[k]; b.r = r; if (J(b) !== was) fresh.add(b); } m.refit([]);
    for (const g of [...m.guns, ...m.launchers]) { const o = G.get(m.b[g.bi]), l = !!g.g; if (!o || !fresh.has(m.b[g.bi]) && o[1] === (l ? g.g.kg : g.kg)) continue; g.left = Math.min(l ? g.max : g.s.rounds, Math.floor(o[0] * o[1] / (l ? g.g.kg : g.kg) + .001)); g.cd = l ? g.reload : g.s.reload; } return { cost, n: todo.length }; // the same weight of rounds stays aboard, and the gun has to load again
  }
  swapCost(cost, m = this.me) { let v = 0; for (const b of m.b) if (b.alive) v += valueOf(b) * clamp(b.hp / T[b.t].hp, 0, 1); const d = Math.ceil(cost - v); return d > 0 ? d : -Math.floor(-d * SALVAGE); } // what another ship would cost: yours counts for what it is worth now, half of what is left over comes back
  swapPrice(d, m) { return [this.swapCost(d.blocks.reduce((a, b) => a + valueOf(b), 0), m), 0, 0]; }
  backPrice(d) { return priceOf(d.blocks); } // what coming back in this one costs
  backCost(d) { return sum(this.backPrice(d)); }
  calm(m = this.me) { return m.fought === undefined ? 0 : Math.max(0, QUIET - (this.W.time - m.fought)); } // seconds until the ship has been out of the fight long enough
  swap(d, m = this.me) { // trade the ship in for another one, where it lies
    if (m.dead) return { no: 'Your ship is lost.' }; if (IW.craft && (IW.craft(m) || IW.canDo(d).fly)) return { no: 'Aircraft are bought under Your vehicles.' }; const q = this.calm(m); if (q) return { no: 'You were in a fight a moment ago. Sail ' + Math.ceil(q) + ' s more without one.' }; if (!d.blocks.some(b => b.t === 10)) return { no: 'That ship needs a command bridge.' }; const rep = IW.report(d.blocks.map(b => ({ ...b }))); if (rep.waterline === null) return { no: 'That ship is too heavy to float.' };
    const cost = this.swapCost(d.blocks.reduce((a, b) => a + valueOf(b), 0), m); const P = this.swapPrice(d, m), w = this.short(P); if (w) return { no: d.name + ' costs ' + cost + ' more than your ship is worth. ' + w }; this.pay(P);
    let kg = m.ammo; for (const g of m.guns) kg += g.left * g.kg; for (const l of m.launchers) kg += l.left * l.g.kg; const n = new Ship(this.W, d, { team: m.team, player: true, heading: Math.atan2(m.R[2], m.R[8]), x: m.pos[0], z: m.pos[2], rep }); n.pos[1] += this.W.waveH(n.pos[0], n.pos[2]);
    const keep = { fuel: Math.min(m.fuel, n.fuel), charge: Math.min(m.charge, n.charge), supply: true }; for (const k of ['id', 'own', 'view', 'sn', 'con', 'locks', 'lock', 'free', 'ctrl', 'fired', 'hits', 'kills', 'dmgDone', 'vel', 'thr', 'isPlayer', 'team', 'skill', 'auto']) if (k in m) keep[k] = m[k]; for (const k of Object.keys(m)) delete m[k]; Object.assign(m, n, keep); // the same object, so everything that points at the ship still does
    m.ammo = Math.min(kg, m.stores * IW.STORE); kg -= m.ammo; for (const g of m.guns) { g.left = Math.min(g.s.rounds, Math.floor(kg / g.kg)); kg -= g.left * g.kg; } for (const l of m.launchers) { l.left = Math.min(l.max, Math.floor(kg / l.g.kg)); kg -= l.left * l.g.kg; } for (const q of n.devs || []) if (q.max) q.v.left = 0; /* its ammo storage makes new mines */ return { cost, name: d.name };
  }
  patch(set, m = this.me) { // mend damaged blocks: the share of the value that is missing
    let paid = 0, n = 0; for (const i of whole(m, set)) { const b = m.b[i]; if (!b || !b.alive || b.hp >= T[b.t].hp) continue; const P = T[b.t].len ? IW.pieceOf(m.b, m.grid, i) : [i], c = P.reduce((a, j) => a + mendOf(m.b[j]), 0); const pr = [0, 0, 0]; pr[kindOf(b.t)] = c; if (this.short(pr)) return { cost: paid, n, short: true }; this.pay(pr); paid += c; for (const j of P) m.b[j].hp = T[m.b[j].t].hp; n += P.length; } return { cost: paid, n };
  }
  lost(m = this.me) { return IW.wholes(m.b.filter(b => !b.alive && !b.off)); }
  bill(m = this.me) { let c = 0; for (const b of m.b) if (b.alive) { if (b.hp < T[b.t].hp) c += mendOf(b); } else if (!b.off) c += valueOf(b); return c; }
  mendAll(m = this.me) { // damaged blocks first, then the lost ones, lowest first, as far as the materials go
    const r = this.patch(m.b.keys(), m); const left = this.purse(); const by = new Map(), out = [], q = [];
    for (const b of this.lost(m)) by.set(IW.cid(b.x, b.y, b.z), b); const near = (x, y, z) => { for (const d of IW.DIRS) { if (!IW.inGrid(x + d[0], y + d[1], z + d[2])) continue; const k = IW.cid(x + d[0], y + d[1], z + d[2]), b = by.get(k); if (!b) continue; const L = T[b.t].len ? IW.pieceCells(b).map(c => by.get(IW.cid(c.x, c.y, c.z))) : [b]; for (const c of L) by.delete(IW.cid(c.x, c.y, c.z)); q.push({ L, y: Math.min(...L.map(c => c.y)), v: L.reduce((a, c) => a + valueOf(c), 0) }); } };
    for (const b of m.b) if (b.alive) near(b.x, b.y, b.z);
    while (q.length) { let k = 0; for (let i = 1; i < q.length; i++) if (q[i].y < q[k].y) k = i; const u = q.splice(k, 1)[0]; const kd = kindOf(u.L[0].t); if (u.v > left[kd]) continue; if (left.one) left[0] = left[1] = left[kd] - u.v; else left[kd] -= u.v; for (const b of u.L) { out.push({ t: b.t, x: b.x, y: b.y, z: b.z, r: b.r, c: b.c, cal: b.cal, ch: b.ch, sh: b.sh, mag: b.mag, nb: b.nb, num: b.num, td: b.td, ms: b.ms, opt: b.opt, fr: b.fr }); near(b.x, b.y, b.z); } }
    let n = r.n; if (out.length) { const put = m.refit(out); n += put.length; const c = put.reduce((a, b) => a + valueOf(b), 0); this.pay(priceOf(put)); r.cost += c; } return { cost: r.cost, n, left: this.bill(m) };
  }
}
/* ---------- the welders ---------- */
/* Each living welder's quarters has one welder, m.wd = [{q: its quarters, p: where it is on the ship's grid, path, job, st: 0 aboard, 1 on the way, 2 welding, at: what it welds}].
   They walk over the outside of the ship and through empty rooms, and pass through a wall when there is no other way. */
const SIDE = IW.DIRS, EDGE = []; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const e = SIDE[i].map((v, k) => v + SIDE[j][k]); if (e.some(v => v)) EDGE.push(e); }
let far = null, from = null; const STEPS = 14;
function seek(m, p, want) { // the cheapest way from p to a cell next to one of these blocks. want = Map cell -> anything -> {path, cell} or null
  const N = IW.NCELL, grid = m.grid; if (!far) { far = new Uint16Array(N); from = new Int32Array(N); } far.fill(65535); const free = (x, y, z) => !IW.inGrid(x, y, z) || grid[IW.cid(x, y, z)] < 0;
  const cost = (x, y, z) => { if (!free(x, y, z)) return 8; if (y && !free(x, y - 1, z)) return 1; for (const e of SIDE) if (!free(x + e[0], y + e[1], z + e[2])) return 2; for (const e of EDGE) if (!free(x + e[0], y + e[1], z + e[2])) return 3; return 0; }; // 0 = nothing to hold on to
  const Q = Array.from({ length: STEPS }, () => []), s = p.map((v, i) => Math.round(v)); if (!IW.inGrid(...s)) return null; const s0 = IW.cid(...s); far[s0] = 0; from[s0] = -1; Q[0].push(s0); let left = 1;
  for (let d = 0; left; d++) { const L = Q[d % STEPS]; for (let i = 0; i < L.length; i++) { const c = L[i]; left--; if (far[c] !== d) continue; const x = c % IW.GX - IW.OX, y = (c / IW.GX | 0) % IW.GRIDY, z = (c / (IW.GX * IW.GRIDY) | 0) - IW.OZ;
    for (const e of SIDE) { const X = x + e[0], Y = y + e[1], Z = z + e[2]; if (!IW.inGrid(X, Y, Z)) continue; const k = IW.cid(X, Y, Z); if (want.has(k)) { const path = []; for (let q = c; q >= 0; q = from[q]) path.push([q % IW.GX - IW.OX, (q / IW.GX | 0) % IW.GRIDY, (q / (IW.GX * IW.GRIDY) | 0) - IW.OZ]); return { path: path.reverse(), cell: k }; }
      if (far[k] <= d + 1) continue; const w = cost(X, Y, Z); if (!w || far[k] <= d + w) continue; far[k] = d + w; from[k] = c; Q[(d + w) % STEPS].push(k); left++; } } L.length = 0; if (d > 60000) break; }
  return null;
}
function findJob(V, m, w) { // the nearest lost block that would hold or badly damaged one, and when there are none, the nearest damaged one
  let want = new Map(); const mild = new Map(), busy = new Set(); for (const o of m.wd) if (o !== w && o.job) for (const b of o.job.L) busy.add(b); let gone = 0; m.b.forEach(b => { if (b.alive) { if (b.hp < T[b.t].hp - .5 && !busy.has(b)) (b.hp < T[b.t].hp * .5 ? want : mild).set(IW.cid(b.x, b.y, b.z), b); } else if (!b.off) gone++; });
  if (gone) { const L = V.lost(m).filter(b => !busy.has(b) && !(b.nope > V.W.time) && m.grid[IW.cid(b.x, b.y, b.z)] < 0); w.lost = new Map(L.map(b => [IW.cid(b.x, b.y, b.z), b])); for (const [k, b] of w.lost) if (SIDE.some(e => { const j = IW.at(m.grid, b.x + e[0], b.y + e[1], b.z + e[2]); return j >= 0 && (m.b[j].grp < 0 || m.b[j].grp === b.grp); })) want.set(k, b); } else w.lost = null;
  let r = want.size ? seek(m, w.p, want) : null; if (!r) { if (!mild.size) return false; want = mild; r = seek(m, w.p, want); if (!r) return false; } const b = want.get(r.cell); let L = [b];
  if (b.alive) { if (T[b.t].len) L = IW.pieceOf(m.b, m.grid, m.b.indexOf(b)).map(i => m.b[i]); } else { const S0 = w.lost, seen = new Set(), add = c => { for (const q of T[c.t].len ? IW.pieceCells(c) : [c]) { const k = IW.cid(q.x, q.y, q.z), o = S0.get(k); if (o && !seen.has(o)) { seen.add(o); L.push(o); } } }; L = []; add(b); for (let i = 0; i < L.length && L.length < WELD.group; i++) for (const e of SIDE) { const o = S0.get(IW.cid(L[i].x + e[0], L[i].y + e[1], L[i].z + e[2])); if (o && L.length < WELD.group) add(o); } }
  w.job = { L, new: !b.alive, need: L.reduce((a, q) => a + T[q.t].hp / (T[q.t].len || 1), 0), done: 0 }; w.path = r.path; w.k = 0; w.at = [b.x, b.y, b.z]; return true;
}
function crew(V, m, dt) {
  if (!m.beds.length) { if (m.wd) m.wd = null; return; } if (!m.wd) m.wd = []; if (m.wd.length !== m.beds.length || m.wd.some(w => !w.q.alive)) { m.wd = m.wd.filter(w => w.q.alive && m.beds.includes(w.q)); for (const q of m.beds) if (q.alive && !m.wd.some(w => w.q === q)) m.wd.push({ q, p: [q.x, q.y, q.z], st: 0, t: Math.random(), owe: 0, path: null, job: null }); }
  for (const w of m.wd) {
    if (!w.job && (w.t -= dt) <= 0) { w.t = 1 + Math.random() * .5; if (V.purse()[0] - 1 >= IW.leaveOf(w.q) && findJob(V, m, w)) ; else if (!w.path && Math.hypot(w.p[0] - w.q.x, w.p[1] - w.q.y, w.p[2] - w.q.z) > .6) { const r = seek(m, w.p, new Map([[IW.cid(w.q.x, w.q.y, w.q.z), 1]])); w.path = r ? r.path.concat([[w.q.x, w.q.y, w.q.z]]) : [[w.q.x, w.q.y, w.q.z]]; w.k = 0; w.at = null; } }
    if (w.path) { let s = WELD.walk * dt; while (s > 0 && w.k < w.path.length) { const g = w.path[w.k], d = Math.hypot(g[0] - w.p[0], g[1] - w.p[1], g[2] - w.p[2]); if (d <= s) { w.p = g.slice(); w.k++; s -= d; } else { for (let i = 0; i < 3; i++) w.p[i] += (g[i] - w.p[i]) / d * s; s = 0; } } w.st = 1; if (w.k >= w.path.length) { w.path = null; w.st = 0; } if (w.path) continue; }
    const J = w.job; if (!J) { w.st = 0; continue; } const stop = () => { w.job = null; w.t = 0; w.st = 0; };
    if (J.new ? J.L.some(b => m.grid[IW.cid(b.x, b.y, b.z)] >= 0) : !J.L.some(b => b.alive && b.hp < T[b.t].hp)) { stop(); continue; } // somebody else did it, or it is gone
    const step = J.new ? Math.min(WELD.rate * dt, J.need - J.done) : WELD.rate * dt, bill = WELD.more * (J.new ? J.L.reduce((a, b) => a + valueOf(b), 0) * step / J.need : J.L.reduce((a, b) => a + (b.alive ? valueOf(b) * Math.min(step, T[b.t].hp - b.hp) / T[b.t].hp : 0), 0)); const kd = kindOf(J.L[0].t); if (V.purse()[kd] - Math.floor(w.owe + bill) < IW.leaveOf(w.q)) { stop(); w.t = 3; continue; } w.st = 2; w.owe += bill; const pay = Math.floor(w.owe); w.owe -= pay; { const p = [0, 0, 0]; p[kd] = pay; V.pay(p); }
    if (!J.new) { for (const b of J.L) if (b.alive) b.hp = Math.min(T[b.t].hp, b.hp + step); continue; }
    if ((J.done += step) < J.need - 1e-6) continue; if (V.W.flush) V.W.flush(); /* what happened so far still means the old blocks */ const put = m.refit(J.L); if (!put.length) for (const b of J.L) b.nope = V.W.time + 30; else V.W.events.push({ k: 'mended', ship: m, n: put.length }); stop();
  }
}
/* ---------- a saved run ---------- */
const R = (v, n) => Math.round(v * n) / n;
function keepShip(s) { // a ship as it is now, small enough to store
  const off = [], cut = [], hp = [], out = []; s.b.forEach((b, i) => { if (!b.alive) { off.push(i); if (b.off) cut.push(i); } else if (b.hp < T[b.t].hp) hp.push(i, R(b.hp, 10)); });
  return { d: IW.pack({ name: s.name, blocks: s.b, fc: s.fc }), off, cut, hp, lit: (s.fires || []).map(f => f.sp ? [f.i, R(f.t, 10), 1] : [f.i, R(f.t, 10)]), x: s.pos.map(v => R(v, 1000)), q: s.q.map(v => R(v, 1e5)), v: s.vel.map(v => R(v, 1000)), w: s.w.map(v => R(v, 1e4)), wl: s.wl0, n0: s.n0, thr: R(s.thr, 100), wat: s.comps.map(c => R(c.water, 100)), am: R(s.ammo, 10), fu: R(s.fuel, 10), ch: Math.round(s.charge), dv: IW.keepDevs ? IW.keepDevs(s) : undefined, ml: s.launchers.map(l => [l.bi, Math.floor(l.left), R(l.cd, 10)]), g: s.guns.map(g => [g.bi, Math.floor(g.left), Math.floor(g.max), Math.round(g.temp), g.k, R(g.cd, 10)]), yaw: s.turrets.map(t => R(t.yaw, 1000)), hl: s.haul ? s.haul.map(Math.round) : undefined, cr: s.crates && s.crates.length ? s.crates : undefined, pd: s.paid ? 1 : undefined, dk: s.dock && s.dock.st === 'tied' ? [s.dock.side, R(s.dock.l, 10), s.dock.turn, s.dock.o || 0] : undefined, dead: s.dead ? s.why : '', at: s.deadAt, boss: s.boss ? 1 : 0, act: s.act ? [s.act.on, R(s.act.t, 10)] : 0, skill: s.skill, fi: s.fired || 0, hi: s.hits || 0 };
}
function putShip(W, S, team) {
  const d = IW.unpack(S.d), s = new Ship(W, d, { team, player: !team }), off = new Set(S.off), cut = new Set(S.cut); s.wl0 = S.wl; s.supply = !team; for (const i of off) { const b = s.b[i]; b.alive = false; b.hp = 0; b.off = cut.has(i); s.grid[IW.cid(b.x, b.y, b.z)] = -1; } for (let i = 0; i < S.hp.length; i += 2) s.b[S.hp[i]].hp = S.hp[i + 1];
  if (off.size) { s.findHoles(); s.refresh(); } s.pos = S.x.slice(); s.q = S.q.slice(); IW.qmat(s.q, s.R); s.vel = S.v.slice(); s.w = S.w.slice(); s.thr = S.thr; s.n0 = S.n0; s.comps.forEach((c, i) => { c.water = clamp(S.wat[i] || 0, 0, c.cells.length); }); s.water = s.comps.reduce((a, c) => a + c.water, 0); s.ammo = Math.min(S.am, s.stores * IW.STORE); s.fuel = Math.min(S.fu, s.tanks * IW.TANK); s.charge = Math.min(+S.ch || 0, s.pow.batts * IW.BATT);
  const by = new Map(s.guns.map(g => [g.bi, g])); for (const [bi, left, max, temp, k, cd] of S.g) { const g = by.get(bi); if (g) { g.left = left; g.max = max; g.temp = temp; g.cd = cd; if (k < g.seq.length) { g.k = k; g.s = g.L[g.seq[k]].s; } } } for (const [bi, left, cd] of S.ml || []) { const l = s.launchers.find(l => l.bi === bi); if (l) { l.left = clamp(+left || 0, 0, l.max); l.cd = +cd || 0; } } if (IW.putDevs) IW.putDevs(s, S.dv); s.turrets.forEach((t, i) => { t.yaw = t.want = S.yaw[i] || 0; }); for (const [i, t, sp] of S.lit) s.light(i, t, null, sp); if (S.dead) { s.dead = true; s.why = S.dead; s.deadAt = S.at; } if (S.skill) s.skill = S.skill; if (S.pd) s.paid = 1; if (!team && Array.isArray(S.dk) && S.dk.every(Number.isFinite)) s.dk = S.dk; if (Array.isArray(S.hl)) s.haul = [0, 1, 2].map(i => clamp(+S.hl[i] || 0, 0, 1e6)); if (Array.isArray(S.cr)) s.crates = S.cr.slice(0, 6).filter(q => Array.isArray(q) && q[0] > 0 && q[1] > 0).map(q => [q[0] | 0, clamp(q[1] | 0, 1, 1e5)]); if (S.boss) { s.boss = true; captain(s); if (Array.isArray(S.act)) s.act = { on: clamp(S.act[0] | 0, 0, 2), t: +S.act[1] || 0, hit: 0 }; } s.fired = S.fi; s.hits = S.hi; W.ships.push(s); return s;
}
const keepSea = (W, V) => ({ v: 1, when: Date.now(), time: R(W.time, 1000), sea: R(W.sea, 100), mood: W.mood, mats: V.mats, level: V.level, t: R(V.t, 10), got: V.got, beaten: V.beaten, kills: V.kills, bossAt: V.bossAt, bosses: V.bosses, chart: V.chart ? 1 : 0, course: V.course ? R(V.course.x, 10) : null, last: V.last, loot: V.loot.map(l => [R(l.p[0], 10), R(l.p[2], 10), R(l.v[0], 100), R(l.v[1], 100), l.val, R(l.r, 100), l.ch || 0, l.c || 0]), enc: V.enc ? V.enc.keep() : undefined, camp: V.camp ? V.keep() : undefined, foes: W.ships.filter(s => s.team && !s.cargo && !s.fac && !s.gone).map(keepShip) });
const keepRun = (W, me, V) => { const L = V.crew.filter(s => s !== me && !s.dead && !s.gone), all = [me, ...L], ward = s => all.findIndex(q => q.id === s.ward && s.ward); return { ...keepSea(W, V), me: keepShip(me), mine: [me.bought ? 1 : 0, ward(me)], own: L.map(s => ({ ...keepShip(s), b: s.bought ? 1 : 0, wa: ward(s) })) }; };
function loadSea(o) { // the sea as it was, without the players' ships -> {W, sv}, or an error is thrown when the save is damaged
  if (!o || o.v !== 1) throw Error('not a save'); const camp = o.camp ? IW.campOf(o.camp) : null, W = new World({ sea: o.sea, mood: o.mood === undefined ? o.sea : o.mood, skill: 1, isles: camp && camp.region }); W.time = o.time; const sv = camp ? new IW.Campaign(W, null, camp) : new Survival(W, null, o.mats); const n = (v, d) => Number.isFinite(v) ? v : d; Object.assign(sv, { level: clamp(n(o.level, 1) | 0, 1, LEVELS.length), kills: n(o.kills, Math.min(o.beaten, FIRST) /* saved before there were bosses */), bossAt: n(o.bossAt, FIRST), bosses: n(o.bosses, 0), chart: !!o.chart, course: Number.isFinite(o.course) ? { x: o.course } : null, t: o.t, got: o.got, beaten: o.beaten, last: o.last, loot: o.loot.map(l => ({ p: [l[0], 0, l[1]], v: [l[2], l[3]], val: l[4], r: l[5], ch: l[6] || 0, c: l[7] || 0 })) }); return { W, sv, foes: () => { for (const f of o.foes) putShip(W, f, 1); if (sv.enc) sv.enc.load(o.enc); } }; }
function loadRun(o) { const { W, sv, foes } = loadSea(o), me = putShip(W, o.me, 0); sv.me = me; sv.crew.push(me); const all = [me], M = o.mine || [0, -1]; if (M[0]) me.bought = 1; if (sv.camp) sv.rest = { friends: o.friends, paid: o.paid }; for (const S of (o.own || []).slice(0, sv.camp ? 8 : OWN)) { const s = putShip(W, S, 0); s.isPlayer = false; if (S.b) s.bought = 1; sv.crew.push(s); all.push(s); } sv.spare = all.length > 1; [M[1], ...(o.own || []).map(S => S.wa)].forEach((w, i) => { if (all[i] && all[w]) all[i].ward = all[w].id; }); foes(); return { W, me, sv }; }
Ship.prototype.lift = function (k) { for (const c of this.blows || []) { const R = []; IW.qmat(c.q, R); for (const p of c.P) for (const q of p) q[1] += k; for (let i = 0; i < 3; i++) c.o[i] -= R[1 + i * 3] * k; } for (const w of this.wd || []) { w.p[1] += k; w.path = w.job = null; w.t = 0; } // everything k blocks higher in the building grid, to make room under the keel. The ship itself does not move
  for (const b of this.b) b.y += k; this.com[1] += k; if (this.wl0 !== null) this.wl0 += k; this.b = this.b.filter(b => b.y < IW.GY); this.grid = IW.makeGrid(this.b); const c = new this.comp.constructor(this.comp.length); this.comps.forEach((q, i) => { q.cells = q.cells.filter(p => (p[1] += k) < IW.GY); for (const p of q.cells) c[IW.cid(p[0], p[1], p[2])] = i + 1; }); this.comp = c;
};
Ship.prototype.refit = function (add) { // put new blocks on a living ship and work everything out again. Returns the blocks that really went on
  const low = add.reduce((a, k) => Math.min(a, k.y), 0); let up = 0; if (low < 0) { const k = up = Math.min(-low, IW.GY - 1 - this.b.reduce((a, b) => Math.max(a, b.alive ? b.y : 0), 0)); this.lift(k); add = add.map(b => ({ ...b, y: b.y + k })).filter(b => IW.inGrid(b.x, b.y, b.z)); } /* built under the keel */
  const old = this.b, gunOf = new Map(this.guns.map(g => [old[g.bi], g])), yaw = new Map(this.turrets.map(t => [old[t.ring], t.yaw])), was = this.comp, wet = this.comps; let b, all, turrets, grid;
  for (let pass = 0; pass < 4; pass++) {
    const cells = new Set(add.map(k => IW.cid(k.x, k.y, k.z))); add = IW.wholes(add.filter(k => this.grid[IW.cid(k.x, k.y, k.z)] < 0));
    b = old.filter(k => k.alive || !cells.has(IW.cid(k.x, k.y, k.z))); if (b.length < old.length) { const d = new Set(IW.wholes(b.filter(k => !k.alive))); b = b.filter(k => k.alive || d.has(k)); } const n = b.length; for (const k of add) b.push({ t: k.t, x: k.x, y: k.y, z: k.z, r: k.r || 0, c: k.c || 0, cal: k.cal, ch: k.ch, sh: k.sh, mag: k.mag, nb: k.nb, num: k.num, td: k.td, ms: k.ms, opt: k.opt, fr: k.fr, hp: T[k.t].hp, alive: true });
    all = b.map(k => ({ ...k, alive: true })); /* shot-away blocks still count as walls here, so a hole stays a hole and does not flood a space at once */ turrets = IW.findTurrets(all, IW.makeGrid(all)); b.forEach((k, i) => { k.grp = all[i].grp; }); grid = IW.makeGrid(b);
    const loose = new Set(IW.looseBlocks(b, grid, turrets)), bad = new Set(); for (let i = n; i < b.length; i++) if (loose.has(i)) bad.add(i - n); if (!bad.size) break; add = IW.wholes(add.filter((k, i) => !bad.has(i)));
  }
  if (up && !add.length) { this.lift(-up); return this.refit([]); } // nothing held under there
  if (this.blows) { const at = new Map(b.map((k, i) => [k, i])), was = this.b, to = i => at.get(was[i]); for (const c of this.blows) { c.gone = c.gone.map(to).filter(i => i !== undefined); c.dmg = new Map([...c.dmg.keys()].map(to).filter(i => i !== undefined).map(i => [i, 1])); } } // what each hit broke, by its new number
  this.b = b; this.grid = grid; this.turrets = turrets; for (const t of turrets) t.yaw = yaw.get(b[t.ring]) || 0;
  const air = IW.findAir(all, null); this.comp = air.comp; this.comps = air.comps; for (const c of this.comps) { let w = 0; for (const p of c.cells) { const o = was[IW.cid(p[0], p[1], p[2])]; if (o > 0) w += wet[o - 1].water / wet[o - 1].cells.length; } c.water = Math.min(w, c.cells.length); } this.water = this.comps.reduce((a, c) => a + c.water, 0);
  const at = new Map(b.map((k, i) => [k, i])); if (this.fires) this.fires = this.fires.filter(q => { const i = at.get(old[q.i]); q.i = i; return i !== undefined; }); this.guns = []; for (const [k, g] of gunOf) if (at.has(k)) { g.bi = at.get(k); this.guns.push(g); }
  this.findHoles(); this.refresh(); for (const g of this.guns) if (g.s.rounds > g.max) { if (!this.supply) g.left += g.s.rounds - g.max; g.max = g.s.rounds; }
  this.n0 = b.filter(k => !k.off).length; this.cost = b.reduce((s, k) => s + (k.alive ? valueOf(k) : 0), 0); this.zr = null; for (const s of this.world.shells) if (s.in === this) { s.in = null; s.passed = null; }
  if (this.guns.length) this.pref = clamp(280 + this.mainCal * 3.6, 350, 1500); return b.slice(b.length - add.length);
};
const step = World.prototype.step; World.prototype.step = function (dt) { step.call(this, dt); if (this.survival) this.survival.step(dt); };
Object.assign(IW, { priceOf, matKind: kindOf, crew, worthOf, WELD, compassOf: a => COMPASS[Math.round(((-a * 180 / Math.PI + 720) % 360) / 45) % 8], COMEBACK, BOSSTIP: n => (BOSSES[n] || { tip: '' }).tip, Survival, keepRun, loadRun, keepSea, loadSea, keepShip, putShip, enemiesOf, flyersOf, PRICE, START, REACH, OWNMAX: OWN, STAGES: LEVELS.length, WEST, FIRSTBOSS: FIRST });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
