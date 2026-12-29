/* Ironwake: contracts, crowns, the trading island and the pirates that sail about in the campaign. No graphics in here. */
(function (G) {
  'use strict';
  const IW = G.IW, { clamp } = IW, R = v => Math.round(v), sum = p => p[0] + p[1] + p[2], flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), xz = s => [s.pos[0], s.pos[2]], alive = s => s && !s.dead && !s.gone, pick = L => L[Math.random() * L.length | 0], num = (v, lo, hi, d = 0) => { v = +v; return Number.isFinite(v) ? clamp(v, lo, hi) : d; };
  const KINDS = ['s', 'd', 'b'], MOST = 3 /* running at once, for the whole team */, SOON = 2, LATER = 240 /* s until a dropped or failed one is replaced */, OLD = 900 /* s an offer hangs on the board */, SHARE = .6 /* of a wreck goes to the client */, PURSE = 300;
  const BUY = [2, 4, 3], SELL = [1, 2, 1] /* crowns for one steel, machinery, chemicals */;
  const REAL = 3400, FAR = 4400, HAND = 2200 /* closer than this their crew steers */, PACE = 7, GROUPS = 3, BACK = 240, HOMEFREE = 1600, TRADEFREE = 900;
  const WRECKS = ['Grey Heron', 'Lady Orsolya', 'Cormorant', 'Saint Brannoc', 'Windhover', 'Amber Star', 'Old Margit', 'Penhallow', 'Quiet Morning', 'Tern Island', 'Silver Dace', 'Hollin'];
  const GOODS = ['medicine', 'grain', 'engine parts', 'lamp oil', 'timber', 'post and parcels', 'coffee', 'pump gear', 'blankets', 'telephone wire'];
  const PIRATES = ['Grinning Widow', 'Black Marten', 'Ragged Queen', 'Crooked Tide', 'Red Lantern', 'Hungry Gull', 'Seven Knives', 'Mad Magpie', 'Broken Oath', 'Salt Devil', 'Laughing Eel', 'Last Penny'];

  class Trade {
    constructor(V, o) {
      this.V = V; this.R = V.region; o = o && typeof o === 'object' ? o : {}; this.m = R(num(o.m, 0, 1e8, PURSE)); this.rp = R(num(o.rp, 0, 1e6)); this.id = R(num(o.n, 1, 1e9, 1)); this.clock = 0; this.C = []; this.G = []; this.back = [];
      for (const q of Array.isArray(o.G) ? o.G.slice(0, 12) : []) { const L = q && Array.isArray(q.L) ? q.L.filter(n => [...IW.STOCK, ...IW.FLEET].includes(n)).slice(0, 3) : []; if (L.length && Array.isArray(q.p)) this.G.push({ L, p: [num(q.p[0], -IW.REGION, IW.REGION), num(q.p[1], -IW.REGION, IW.REGION)], P: [], S: null, job: R(num(q.job, 0, 1e9)) }); }
      for (const q of Array.isArray(o.C) ? o.C.slice(0, 40) : []) { const c = this.clean(q); if (c) { this.C.push(c); this.id = Math.max(this.id, c.id + 1); } }
      for (const g of this.G) if (g.job) { const c = this.C.find(c => c.st === 1 && c.k === 'b' && c.id === g.job); if (c) g.at = [c.x, c.z]; else g.job = 0; }
      for (const s of V.sites) if (s.job && !this.C.some(c => c.st === 1 && c.id === s.job)) s.job = 0;
      this.offers();
    }
    clean(q) { // a contract out of a save
      if (!q || !KINDS.includes(q.k) || !this.R.isles[q.o] || this.C.some(c => c.o === q.o && c.k === q.k || c.id === q.id)) return null; const E = IW.REGION, c = { id: R(num(q.id, 1, 1e9, 1)), k: q.k, o: q.o | 0, st: [0, 1, 2].includes(q.st) ? q.st : 0, left: num(q.left, 0, 1e5), n: String(q.n || '').slice(0, 40), pay: R(num(q.pay, 0, 1e6)), rp: R(num(q.rp, 0, 1000)), x: R(num(q.x, -E, E)), z: R(num(q.z, -E, E)) };
      if (c.st === 2) return c; if (c.k === 's') { c.c = [0, 1, 2].map(i => R(num(q.c && q.c[i], 0, 1e5))); c.got = R(num(q.got, 0, 1e6)); if (!sum(c.c)) return null; if (c.st === 1 && !this.enough(c) && !this.V.sites.some(s => s.job === c.id)) return null; }
      if (c.k === 'd') { if (!this.R.isles[q.to]) return null; c.to = q.to | 0; c.q = R(num(q.q, 1, 1e5, 1)); } if (c.k === 'b') { c.b = [...IW.STOCK, ...IW.FLEET].includes(q.b) ? q.b : null; if (!c.b) return null; if (c.st === 1 && !this.G.some(g => g.job === c.id)) this.G.push(this.pack(c)); }
      return c;
    }
    keep() { return { m: this.m, rp: this.rp, n: this.id, C: this.C.map(c => ({ ...c, left: R(c.left) })), G: this.G.map(g => ({ L: g.L, p: g.p.map(R), job: g.job })).filter(g => g.L.length) }; }
    say(e, o) { this.V.W.events.push({ k: 'camp', e, ...o }); }
    name(i) { const o = this.R.isles[i]; return o ? o.n : ''; }
    /* ---------- contracts ---------- */
    ports() { const V = this.V; return this.R.isles.filter(o => o === this.R.home || o.kind === 'trade' || V.un.B.some(b => b.o === o && b.own)); }
    enough(c) { return c.got >= sum(c.c) * .9; }
    need(c) { return c.c.map(v => R(v * SHARE)); }
    mine() { return Math.max(1200, ...this.V.up().filter(m => !IW.craft(m)).map(m => m.b.reduce((a, b) => a + IW.valueOf(b), 0))); }
    pool(lo, hi) { const L = [...IW.STOCK, ...IW.FLEET].map(n => [n, IW.worthOf(n)]).sort((a, b) => a[1] - b[1]), F = L.filter(q => q[1] >= lo && q[1] <= hi); return F.length ? pick(F)[0] : (L.filter(q => q[1] <= hi).pop() || L[0])[0]; }
    offers() { // one of each kind on the board of every port
      const P = this.ports(); this.C = this.C.filter(c => c.st === 1 || P.some(o => o.i === c.o)); for (const o of P) for (const k of KINDS) if (!this.C.some(c => c.o === o.i && c.k === k)) { const c = this.offer(o, k); if (c) this.C.push(c); }
    }
    quiet(p) { return this.V.un.B.every(b => b.own || flat(b.o.head, p) > 1800) && this.C.every(c => c.k === 'd' || flat([c.x, c.z], p) > 500); }
    spot(o, d0, d1) { for (let i = 0; i < 24; i++) { const p = this.R.open(Math.random, o.head[0], o.head[1], d0, d1); if (p && this.quiet(p)) return p; } return null; }
    offer(o, k) {
      const c = { id: this.id++, k, o: o.i, st: 0, left: 0, n: '', pay: 0, rp: 0, x: 0, z: 0 }, used = L => { const F = L.filter(n => !this.C.some(q => q.n === n)); return pick(F.length ? F : L); }, tens = v => R(v / 10) * 10;
      if (k === 'd') { const T = this.ports().filter(q => q !== o); if (!T.length) return null; const to = pick(T), far = this.far(o.head, to.head), U = this.V.up().filter(m => !IW.craft(m)), big = U.length ? Math.max(...U.map(m => this.V.cargo(m))) : 300; c.to = to.i; c.n = used(GOODS); c.q = tens(clamp(big * (.25 + Math.random() * .4), 60, 2000)); c.pay = tens(300 + far * .35 + c.q * .5); c.left = tens(far / 6 + 120); return c; }
      const p = this.spot(o, k === 's' ? 900 : 1900, k === 's' ? 3500 : 4600); if (!p) return null; c.x = R(p[0]); c.z = R(p[1]); const d = flat(p, o.head);
      if (k === 's') { const v = 700 + d * .35 + Math.random() * 500; c.n = used(WRECKS); c.c = [.65, .22, .13].map(q => tens(v * q)); c.got = 0; c.pay = tens(500 + d * .2); }
      else { const mine = this.mine(), b = this.pool(Math.max(800, mine * .5), Math.max(1500, mine)); c.n = used(PIRATES); c.b = b; c.pay = tens(800 + IW.worthOf(b) * .35); c.rp = Math.max(1, R(IW.worthOf(b) / 1000)); }
      return c;
    }
    far(a, b) { let p = a, d = 0; for (const q of this.R.path(a, b)) { d += flat(p, q); p = q; } return d + flat(p, b); }
    tied(m) { const o = m && m.dock && m.dock.st === 'tied' ? this.V.portOf(m) : null; return o; }
    running() { return this.C.filter(c => c.st === 1); }
    accept(id, m) {
      const c = this.C.find(q => q.id === id), o = this.tied(m); if (!c || c.st) return { no: 'That contract is gone.' }; if (!o || o.i !== c.o) return { no: 'Dock at ' + this.name(c.o) + ' first.' }; if (this.running().length >= MOST) return { no: 'You already have ' + MOST + ' contracts running. Finish or drop one first.' };
      if (c.k === 'd') { const r = Math.floor(this.V.room(m)); if (r < c.q) return { no: 'Your ship has room for ' + Math.max(0, r) + ' more. These crates need ' + c.q + '.' }; (m.crates = m.crates || []).push([c.id, c.q]); }
      if (c.k === 's') this.V.sites.push({ id: this.V.nextId++, n: c.n, x: c.x, z: c.z, a: R(Math.random() * 628) / 100, c: c.c.slice(), seen: 1, own: 0, job: c.id });
      if (c.k === 'b') this.G.push(this.pack(c)); c.st = 1; this.say('took', { n: c.n, v: c.k }); return { ok: 1 };
    }
    pack(c) { const L = [c.b]; if (IW.worthOf(c.b) > 6000) L.push(this.pool(1000, IW.worthOf(c.b) * .3)); return { L, p: [c.x, c.z], at: [c.x, c.z], P: [], S: null, job: c.id }; }
    drop(id) { const c = this.C.find(q => q.id === id); if (!c || c.st !== 1) return { no: 'That contract is not running.' }; this.end(c, LATER); this.say('dropped', { n: c.n, v: c.k }); return { ok: 1 }; }
    end(c, t) { // it is over, one way or the other: tidy up after it
      c.st = 2; c.left = t; const V = this.V; for (const m of V.W.ships) if (m.crates) m.crates = m.crates.filter(q => q[0] !== c.id); for (const s of V.sites.slice()) if (s.job === c.id) { if (t === LATER) V.sites.splice(V.sites.indexOf(s), 1); else s.job = 0; } for (const g of this.G) if (g.job === c.id) { g.job = 0; if (g.S) for (const s of g.S) s.job = 0; else if (t === LATER) g.L = []; } this.G = this.G.filter(g => g.L.length);
    }
    done(c, m) { this.m += c.pay; this.rp += c.rp; this.end(c, SOON); this.say('paid', { n: c.n, v: c.pay, w: c.k, rp: c.rp }); }
    fail(c, why) { this.end(c, LATER); this.say('failed', { n: c.n, v: c.k, w: why }); }
    lifted(id, q) { const c = this.C.find(o => o.id === id && o.st === 1); if (!c) return; const was = this.enough(c); c.got += q; if (!was && this.enough(c)) this.say('aboard', { n: c.n }); } // the winch brought up part of a client's cargo
    lost(m) { for (const [id] of m.crates || []) { const c = this.C.find(q => q.id === id && q.st === 1); if (c) this.fail(c, 'sunk'); } m.crates = null; }
    at(m) { // a ship lies at a pier: hand in what is finished
      const o = this.tied(m); if (!o) return; for (const c of this.running()) if (c.k === 'd') { if (c.to === o.i && (m.crates || []).some(q => q[0] === c.id)) this.done(c, m); } else if (c.k === 's' && this.enough(c)) { const p = this.need(c), V = this.V; if (V.as(m, () => V.purse().every((v, i) => v >= p[i] - .01))) { V.as(m, () => V.pay(p)); this.done(c, m); } else if (!c.told) { c.told = 1; this.say('short', { n: c.n, v: p, ship: m }); } }
    }
    deal(i, q, m) { // buy (q > 0) or sell at the trading island, straight to and from the hold
      if (!this.V.atTrade(m) || !this.tied(m)) return { no: 'Dock at the trading island first.' }; if (!(i >= 0 && i < 3)) return { no: '' }; i |= 0; const h = m.haul = m.haul || [0, 0, 0];
      if (q > 0) { const n = Math.floor(Math.min(q, this.m / BUY[i], this.V.room(m))); if (n < 1) return { no: this.m < BUY[i] ? 'You have too few crowns.' : 'The hold is full.' }; h[i] += n; this.m -= n * BUY[i]; return { ok: 1, n }; }
      const n = Math.floor(Math.min(-q, h[i])); if (n < 1) return { no: 'There is none of that in the hold.' }; h[i] -= n; this.m += n * SELL[i]; return { ok: 1, n: -n };
    }
    /* ---------- pirates ---------- */
    clear(p, d) { return this.V.up().every(m => flat(xz(m), p) > d); }
    ok(p) { return this.R.isles.every(o => (o.kind !== 'trade' || flat(o.head, p) > TRADEFREE + 200) && (!this.V.un.B.some(b => b.o === o && b.own) || flat(o.head, p) > TRADEFREE + 200)) && flat(this.R.home.head, p) > HOMEFREE + 300; }
    away(p) { for (let i = 0; i < 24; i++) { const q = this.R.open(Math.random, p[0], p[1], 900, 5000); if (q && this.ok(q)) return q; } return null; }
    crewUp() { // a new band, somewhere nobody is looking
      const H = this.R.home.head, p = this.away([(Math.random() - .5) * IW.REGION * 1.6, (Math.random() - .5) * IW.REGION * 1.6]); if (!p || !this.clear(p, REAL + 400)) return false; const far = Math.min(1, flat(p, H) / 7000), top = Math.max(1500, this.mine() * (.4 + .6 * far)), L = [this.pool(top * .35, top)]; if (far > .5 && Math.random() < .5) L.push(this.pool(800, top * .4)); this.G.push({ L, p, P: [], S: null, job: 0 }); return true;
    }
    route(g) { let to = null; if (g.at) to = this.R.open(Math.random, g.at[0], g.at[1], 200, 1000); else to = this.away(g.p); if (to) g.P = this.R.path(g.p, to); }
    wake(g) {
      const W = this.V.W, to = g.P[0] || [0, 0], h = Math.atan2(to[0] - g.p[0], to[1] - g.p[1]), far = Math.min(1, flat(g.p, this.R.home.head) / 7000), c = g.job && this.C.find(q => q.id === g.job);
      g.S = g.L.map((n, i) => { let x = g.p[0] - Math.sin(h) * i * 130 + Math.cos(h) * i * 60, z = g.p[1] - Math.cos(h) * i * 130 - Math.sin(h) * i * 60; if (this.R.h(x, z) > -14) { const p = this.R.open(Math.random, g.p[0], g.p[1], 60, 420, -16); if (p) [x, z] = p; } const s = W.add(IW.stock(n), { team: 1, x, z, heading: h }); s.kind = n; s.name = c && !i ? 'The ' + c.n : 'Pirate ' + n.toLowerCase(); s.job = c && !i ? c.id : 0; s.fac = 1; s.pirate = 1; s.pos[1] += W.waveH(x, z); s.skill = 2 - far * .9; s.press = .6; s.task = q => this.sail(g, q); this.say('unit', { ship: s }); return s; });
    }
    sleep(g) { this.count(g); for (const s of g.S) if (alive(s)) { this.V.W.events.push({ k: 'left', ship: s, why: 'fac' }); this.V.remove(s); } g.S = null; g.eng = 0; }
    count(g) { g.L = g.S.filter(alive).map(s => s.kind); }
    sail(g, s) { // every step, after the crew has made up its mind
      const N = this.V.near(s.pos), V = this.V; if (s.nAlive < s.n0) g.eng = 2; const port = N && V.portOf(N.m); if (N && N.d < HAND && !port) g.eng = g.eng || 1; else if (g.eng === 1 && port) g.eng = 0; /* once in a fight the whole band keeps after you */ const K = N && g.eng && s.known(N.m, !s.last.has(N.m.id) || V.W.time - (N.m.fought ?? -99) < 20); if (K) return this.R.hunt(s, K); const lead = g.S.find(alive); if (lead === s) { const p = g.P[0]; if (p) IW.steerTo(s, Math.atan2(p[0] - s.pos[0], p[1] - s.pos[2]), .5); return; }
      if (lead) { const h = Math.atan2(lead.R[2], lead.R[8]), q = lead.radius + s.radius + 35; IW.goTo(s, lead.pos[0] + Math.cos(h) * q - Math.sin(h) * 60, lead.pos[2] - Math.sin(h) * q - Math.cos(h) * 60, Math.max(0, lead.fwd || 0), s.radius + 25); }
    }
    move(g) { // once a second
      if (g.S) { for (const s of g.S) if (s.dead && !s.counted) { s.counted = 1; const c = s.job && this.C.find(q => q.id === s.job && q.st === 1); if (c) this.done(c); } const lead = g.S.find(alive); this.count(g); if (!lead) { g.L = []; return; } g.p = xz(lead); }
      const near = g.S ? 170 : 40; while (g.P.length && flat(g.P[0], g.p) < near) g.P.shift(); if (!g.P.length) this.route(g); if (!g.S && g.P.length) { const q = g.P[0], d = flat(q, g.p), s = Math.min(1, PACE / d); g.p = [g.p[0] + (q[0] - g.p[0]) * s, g.p[1] + (q[1] - g.p[1]) * s]; }
      const U = this.V.up(), d = U.length ? Math.min(...U.map(m => flat(xz(m), g.p))) : 1e9; if (!g.S && d < REAL && !this.V.quiet) this.wake(g); else if (g.S && d > FAR) this.sleep(g);
      if (d < 1600 && !g.told) { g.told = 1; const c = g.job && this.C.find(q => q.id === g.job); this.say('pirates', { n: c ? c.n : '', d: R(d), v: g.L.length }); }
    }
    step(dt) {
      const V = this.V; for (const m of V.W.ships) if (!m.team && m.crates && m.dead) this.lost(m); for (const c of this.C) if (c.st === 2 || c.st === 1 && c.k === 'd') c.left -= dt;
      if ((this.clock += dt) < 1) return; this.clock -= 1; for (const c of this.running()) if (c.k === 'd' && c.left <= 0) this.fail(c, 'late');
      const U = V.up(), open = new Set(U.map(m => this.tied(m)).filter(Boolean).map(o => o.i)); for (const c of this.C) if (!c.st) c.age = (c.age || 0) + 1; this.C = this.C.filter(c => c.st === 2 ? c.left > 0 : c.st || c.age < OLD || open.has(c.o)); this.offers(); for (const m of U) { if (m.crates) m.crates = m.crates.filter(q => this.C.some(c => c.st === 1 && c.id === q[0])); this.at(m); } for (const g of this.G) this.move(g); const n = this.G.length; this.G = this.G.filter(g => g.L.length || g.S && g.S.some(alive)); for (let i = this.G.length; i < n; i++) this.back.push(BACK);
      this.back = this.back.map(t => t - 1).filter(t => t > 0); if (!V.quiet && this.G.filter(g => !g.job).length + this.back.length < GROUPS && V.up().length) this.crewUp();
    }
    /* ---------- what a player's screen gets ---------- */
    view(m) { const o = this.tied(m), i = o ? o.i : -1; return { m: this.m, rp: this.rp, C: this.C.filter(c => c.st === 1 || !c.st && c.o === i).map(c => ({ ...c, left: R(c.left), ok: c.k === 's' && c.st && this.enough(c) ? 1 : 0, me: c.k === 'd' && (m && m.crates || []).some(q => q[0] === c.id) ? 1 : 0 })) }; }
  }
  Object.assign(IW, { Trade, TRADE: { BUY, SELL, SHARE, MOST } });
  if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
