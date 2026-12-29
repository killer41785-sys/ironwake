/* Encounters in Survival: one every 10 to 15 minutes. A mining barge to guard, a convoy to raid, a friendly ship to save. No graphics in here.
   V.enc runs them, V.goal is what the players' screens show: [kind, phase, number, x, z] or null. The ships in one carry s.task, their own captain, and s.guest (a friend that is not yours to steer) or s.cargo (an enemy without guns). */
(function (G) {
'use strict';
const IW = G.IW, { T, valueOf, clamp } = IW, R = v => Math.round(v * 100) / 100;
const EVERY = [600, 900];   // seconds from the start of one encounter to the next
const KINDS = ['barge', 'convoy', 'help'];
const GUARD = 3000;         // metres the barge sails under your guard before it joins you
const NEAR = 1200;          // it only sails on while one of your ships is this close
const BEHIND = 500, SLOW = 18 / 1.944; // how far behind you the barge follows, and its top speed in m/s
const WAVES = [700, 1800];  // metres into the trip at which more enemies come for it
const toughOf = s => s.b.length < 2000 ? .45 : s.b.length < 4000 ? .09 : .03; // share of the damage the barge takes, by its size
const PAL = .25;             // share of the damage that a friendly ship takes
const MEND = 900;           // metres within which your welders look after the barge
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), say = (V, e, o) => V.W.events.push({ k: 'enc', e, ...o });
const size = V => V.level < 4 ? 1 : V.level < 7 ? 2 : 3;
const alive = s => s && !s.dead && !s.gone;
class Encounters {
  constructor(V) { this.V = V; this.t = EVERY[0] + Math.random() * (EVERY[1] - EVERY[0]); this.now = null; this.barge = null; this.pals = []; this.last = ''; this.owe = 0; this.tick = 0; }
  get busy() { return !!this.now; }
  get goal() { const n = this.now; if (n) return n.goal(); const b = this.barge; return alive(b) ? ['dig', 0, this.rate, R(b.pos[0]), R(b.pos[2])] : null; }
  get rate() { const L = this.V.stage; return Math.round((L.min + L.max) / 2 * .03 / 10) * 10; } // materials a minute: about a seventh of what fighting brings in at that stage
  add(name, team, x, z, h) { const s = this.V.W.add(IW.stock(name), { team, x, z, heading: h }); s.name = name.replace(/ \d$/, ''); s.pos[1] += this.V.W.waveH(x, z); return s; }
  foe(at, d, a) { // an enemy of this stage, d metres from a place. a = the direction, any when left out
    const V = this.V, U = V.up(), m = U[0]; if (!m) return null; const L = V.stage, max = Math.min(L.max, V.level === 1 ? 3000 + 1500 * V.beaten : 1e9), can = IW.enemiesOf(V.level).filter(n => IW.worthOf(n) <= max), n = can[Math.random() * can.length | 0]; if (a === undefined) a = Math.random() * Math.PI * 2; const x = at[0] + Math.sin(a) * d, z = at[2] + Math.cos(a) * d;
    return V.arrive(n, x, z, a + Math.PI, false, Math.atan2(x - m.pos[0], z - m.pos[2])); }
  place(d) { const U = this.V.up().filter(m => !IW.craft(m)), m = U[0] || this.V.up()[0], a = Math.random() * Math.PI * 2; return { p: [m.pos[0] + Math.sin(a) * d, 0, m.pos[2] + Math.cos(a) * d], a, m }; } // d metres away from the players
  begin(kind) { const V = this.V; if (!V.up().length || this.now) return false; const L = KINDS.filter(k => k !== 'barge' || !alive(this.barge)), k = kind || (this.last ? L.filter(q => q !== this.last)[Math.random() * L.filter(q => q !== this.last).length | 0] : L[0]) || L[0]; this.last = k; this.t = EVERY[0] + Math.random() * (EVERY[1] - EVERY[0]); this.now = this[k + 'Go'](); return true; }
  end() { this.now = null; this.V.t = Math.max(this.V.t, 40); }
  wait(F, s) { // before you are there it takes next to nothing, and its attackers only fire now and then, unless you are closer to them
    s.tough = .03;
    const V = this.V, W = V.W; if (W.time % 10 < 1.5) return; for (const f of F) if (alive(f)) { const N = V.near(f.pos); if (!N || N.d > flat(f.pos, s.pos)) { f.ctrl.fire = false; f.ctrl.launch = 0; } } }
  /* ---------- the mining barge ---------- */
  barge_(s) { // its captain. Before it joins it sails its own way, later it follows you
    const E = this; s.guest = 1; s.meek = 1; s.tough = toughOf(s); s.task = s => { const k = s.ctrl, n = E.now && E.now.s === s ? E.now : null; if (n) { const U = E.V.up(); s.doing = n.go ? 'Under way' : 'Waiting for you'; if (n.go) IW.steerTo(s, n.h, 1); else { k.throttle = (s.fwd || 0) > 1 ? -.2 : 0; k.rudder = 0; } }
      else { const U = E.V.up().filter(m => !IW.craft(m)), m = U.find(q => q.id === s.ward) || U[0]; if (!m) { k.throttle = 0; k.rudder = 0; s.doing = 'Waiting for you'; return; } s.ward = m.id; const h = Math.atan2(m.R[2], m.R[8]); s.doing = 'Digging'; const d = flat(s.pos, m.pos); if (d < BEHIND * .8 && (m.fwd || 0) < 2) { k.throttle = (s.fwd || 0) > 1 ? -.2 : 0; k.rudder = 0; } /* you lie still: so does it */ else IW.goTo(s, m.pos[0] - Math.sin(h) * BEHIND, m.pos[2] - Math.cos(h) * BEHIND, Math.max(0, m.fwd || 0), s.radius + 40); }
      if ((s.fwd || 0) > SLOW) k.throttle = Math.min(k.throttle, (s.fwd - SLOW) > .5 ? 0 : .3); }; return s; }
  bargeGo() { const E = this, V = this.V, o = this.place(1700), h = o.a + (Math.random() < .5 ? 1 : -1) * Math.PI / 2, s = this.add('Mining barge ' + size(V), 0, o.p[0], o.p[2], h), n = { k: 'barge', s, h, done: 0, wave: 0, go: false, foes: [], goal: () => ['barge', n.go ? 1 : 0, Math.max(0, Math.round(GUARD - n.done)), R(s.pos[0]), R(s.pos[2])] };
    this.barge_(s); say(V, 'barge', { ship: s, from: IW.compassOf(o.a) }); const raid = k => { const f = E.foe(s.pos, k ? 1500 : 900); if (f) { n.foes.push(f); if (!k) f.skill *= 4; /* it holds out until you are there */ } }; for (let i = 0; i < (V.level > 1 ? 2 : 1); i++) raid(0);
    n.step = dt => { if (!alive(s)) { say(V, 'bargelost', {}); return E.end(); } const N = V.near(s.pos), close = N && N.d < NEAR; if (close && !n.met) { n.met = 1; s.tough = toughOf(s); for (const f of n.foes) f.skill = V.stage.skill; say(V, 'bargego', { v: GUARD }); } if (!n.met) E.wait(n.foes, s); n.go = close; n.done += Math.max(0, s.fwd || 0) * (close ? dt : 0);
      if (n.wave < WAVES.length && n.done > WAVES[n.wave]) { n.wave++; for (let i = 0; i < 1 + (V.players > 2 ? 1 : 0) + (V.level > 3 && n.wave > 1 ? 1 : 0); i++) raid(1); say(V, 'bargewave', {}); }
      if (n.done >= GUARD) { E.barge = s; s.ward = N ? N.m.id : 0; say(V, 'bargejoin', { v: E.rate }); return E.end(); } if (!n.met && (n.wait = (n.wait || 0) + dt) > 420) { for (const f of n.foes) f.skill = V.stage.skill; n.met = 1; s.tough = toughOf(s); } }; return n; }
  dig(dt) { // what the barge brings in, and your welders mending it
    const V = this.V, b = this.barge; if (!b) return; if (!alive(b)) { if (b.dead && !b.told) { b.told = 1; say(V, 'digover', {}); } this.barge = null; return; } this.owe += this.rate / 60 * dt; const n = Math.floor(this.owe); if (n > 0) { this.owe -= n; V.mats += n; V.got += n; }
    if ((this.tick += dt) < 1) return; this.tick = 0; let hands = 0; for (const m of V.up()) if (m.wd && flat(m.pos, b.pos) < MEND) for (const w of m.wd) if (!w.job && !w.path && V.mats > IW.leaveOf(w.q) + 20) hands++; b.weld = 0; if (!hands) return; let work = hands * IW.WELD.rate, bill = b.bill || 0;
    for (const q of b.b) if (q.alive && q.hp < T[q.t].hp) { const v = Math.min(work, T[q.t].hp - q.hp); q.hp += v; work -= v; bill += IW.WELD.more * valueOf(q) * v / T[q.t].hp; b.weld = 1; if (work <= 0) break; }
    if (work > 0) { const L = b.b.filter(q => !q.alive && !q.off && b.grid[IW.cid(q.x, q.y, q.z)] < 0 && !(q.nope > V.W.time) && IW.DIRS.some(e => IW.at(b.grid, q.x + e[0], q.y + e[1], q.z + e[2]) >= 0)); if (L.length) { b.weld = 1; b.saved = (b.saved || 0) + work; const put = []; for (const q of L) { const h = T[q.t].hp; if (b.saved < h || put.length >= 6) break; b.saved -= h; put.push(q); } if (put.length) { if (V.W.flush) V.W.flush(); const got = b.refit(put); if (!got.length) for (const q of put) q.nope = V.W.time + 30; bill += IW.WELD.more * got.reduce((a, q) => a + valueOf(q), 0); } } }
    const pay = Math.min(V.mats, Math.floor(bill)); b.bill = bill - pay; V.mats -= pay; }
  /* ---------- a convoy ---------- */
  convoyGo() { const E = this, V = this.V, o = this.place(1900), h = o.a + (Math.random() - .5) * 1.2, side = [Math.cos(h), -Math.sin(h)], fwd = [Math.sin(h), Math.cos(h)], at = (a, b) => [o.p[0] + side[0] * a + fwd[0] * b, o.p[2] + side[1] * a + fwd[1] * b], C = [], num = 3 + (V.players > 2 ? 1 : 0);
    for (let i = 0; i < num; i++) { const [x, z] = at((i % 2 ? 1 : -1) * 45, -i * 110), s = this.add('Cargo ship ' + size(V), 1, x, z, h); s.cargo = 1; s.meek = 1; s.task = s => { s.ctrl.fire = false; s.ctrl.launch = 0; IW.steerTo(s, h, 1); }; C.push(s); say(V, i ? 'none' : 'convoy', { ship: s, from: IW.compassOf(o.a), v: num }); }
    const guard = (V.level < 3 ? 1 : 2) + (V.players > 2 ? 1 : 0); for (let i = 0; i < guard; i++) { const [x, z] = at((i % 2 ? 1 : -1) * 260, -60 - i * 40), f = E.foe([x, 0, z], 0, 0); if (f) { const q = Math.atan2(o.m.pos[0] - x, o.m.pos[2] - z); f.escort = 1; f.home = q; } }
    const n = { k: 'convoy', goal: () => { const L = C.filter(alive), c = L.sort((a, b) => flat(a.pos, o.m.pos) - flat(b.pos, o.m.pos))[0]; return ['convoy', 0, L.length, c ? R(c.pos[0]) : 0, c ? R(c.pos[2]) : 0]; }, step: () => { for (const s of C) if (alive(s) && V.near(s.pos) && V.near(s.pos).d > 4200) { s.away = 1; V.W.events.push({ k: 'left', ship: s, why: 'cargo' }); V.remove(s); } if (C.some(alive)) return; const sunk = C.filter(s => s.dead).length; say(V, 'convoyend', { v: sunk, of: num }); E.end(); } }; return n; }
  /* ---------- a distress call ---------- */
  helpGo() { const E = this, V = this.V, o = this.place(1800), L = IW.enemiesOf(V.level), sorted = L.slice().sort((a, b) => IW.worthOf(a) - IW.worthOf(b)), name = sorted[Math.floor(sorted.length * (.35 + Math.random() * .4))], s = this.add(name, 0, o.p[0], o.p[2], Math.random() * 6.28), F = []; s.guest = 1; s.tough = PAL; s.skill = V.stage.skill;
    for (const b of s.b) if (Math.random() < .3 && b.t !== 10) b.hp *= .35 + Math.random() * .3; for (const c of s.comps) if (Math.random() < .4) c.water = c.cells.length * .12; for (let i = 0; i < (V.level > 1 || V.players > 2 ? 2 : 1); i++) { const f = E.foe(s.pos, 900); if (f) { f.skill *= 4; F.push(f); } } say(V, 'help', { ship: s, from: IW.compassOf(o.a) });
    const n = { k: 'help', goal: () => ['help', F.filter(alive).length, 0, R(s.pos[0]), R(s.pos[2]), s.name], wait: 0, step: dt => { if (!alive(s)) { say(V, 'helplost', { name: s.name }); return E.end(); } const N = V.near(s.pos); if (!n.met && (N && N.d < NEAR || (n.wait += dt) > 420)) { n.met = 1; s.tough = PAL; for (const f of F) f.skill = V.stage.skill; } if (!n.met) E.wait(F, s); if (F.some(alive)) return; s.ward = N ? N.m.id : 0; s.until = V.level; E.pals.push(s); say(V, 'saved', { ship: s, name: s.name }); E.end(); } }; return n; }
  step(dt) { const V = this.V, W = V.W; for (const s of W.ships.slice()) if (s.guest && s.dead && !s.gone) { if (s.deadAt === undefined) s.deadAt = W.time; else if (W.time - s.deadAt > 4) V.breakUp(s); }
    this.dig(dt); for (const s of this.pals.slice()) if (!alive(s) || s.until !== V.level) { this.pals.splice(this.pals.indexOf(s), 1); if (alive(s)) { W.events.push({ k: 'left', ship: s, why: 'home' }); V.remove(s); } }
    if (this.now) { V.t = Math.max(V.t, 20); this.now.step(dt); return; } this.t -= dt; if (this.t <= 0) { if (V.boss() || V.quiet || V.due() || V.foes() > 1 && this.t > -120) return; this.begin(); } }
  /* ---------- a saved run: the barge and a rescued ship come along, an encounter that was going on does not ---------- */
  keep() { const K = IW.keepShip; return { t: R(this.busy ? 90 : Math.max(20, this.t)), last: this.last, barge: alive(this.barge) ? K(this.barge) : null, pals: this.pals.filter(alive).map(s => ({ ...K(s), until: s.until })) }; }
  load(o) { if (!o) return; const W = this.V.W; this.t = Number.isFinite(o.t) ? o.t : this.t; this.last = KINDS.includes(o.last) ? o.last : ''; const back = S => { const s = IW.putShip(W, S, 0); s.isPlayer = false; s.supply = false; s.guest = 1; s.tough = PAL; return s; }; if (o.barge) this.barge = this.barge_(back(o.barge)); for (const S of (o.pals || []).slice(0, 3)) { const s = back(S); s.until = S.until; this.pals.push(s); } }
}
Object.assign(IW, { Encounters, ENCOUNTERS: KINDS, GUARD });
})(typeof globalThis !== 'undefined' ? globalThis : this);
