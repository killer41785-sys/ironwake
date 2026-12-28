/* One co-op game: the players, the lobby, and the world they fight in. No graphics and no network code in here. It runs in a background worker on the host's computer (js/host.js), and js/peer.js brings it the players' messages.
   say(pid, text) sends one player a message. Players only ever send wishes (steer, aim, fire, lock, build): what happens is worked out here.
   To the players: lobby, full (the whole world, when they come in), s (20 times a second: where ships are, what happened, new and lost shells), me (10 times a second: their own guns, locks and stores), sv (answer to building at sea), over. */
(function (G) {
'use strict';
const IW = G.IW, { World, Ship, clamp } = IW, DT = 1 / 60, MAXP = 4, MAXFOE = 8, MAXCODE = 300000, MAXB = 40000;
const STATES = ['idle', 'ready', 'loading', 'spin', 'turning', 'range', 'arc', 'masked', 'hot', 'empty', 'dead', 'wait', 'power', 'pd', 'guard'];
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, r4 = v => Math.round(v * 1e4) / 1e4, fin = (v, a, b, d = 0) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d;
const clean = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"]/g, '').trim().slice(0, n);
const SEAS = [.25, 1, 1.8, 2.8], RANGES = [600, 1200, 2000, 3000], SKILLS = [1.8, 1, .5];
function readShip(code) { // a ship code from a player -> {d, cost} or {no}
  if (typeof code !== 'string' || code.length > MAXCODE) return { no: 'That ship is too big for co-op.' }; let d; try { d = IW.unpack(code); } catch (e) { return { no: 'That ship code is damaged.' }; }
  if (d.blocks.length > MAXB) return { no: 'That ship is too big for co-op.' }; if (!d.blocks.some(b => b.t === 10)) return { no: 'Your ship needs a command bridge.' };
  const r = IW.report(d.blocks.map(b => ({ ...b }))), can = IW.canDo(d); if (r.waterline === null && !can.land) return { no: 'Your ship is too heavy to float.' }; d.name = clean(d.name, 40) || 'Ship'; return { d, can, cost: Math.round(r.cost), guns: r.guns.length, mass: Math.round(r.mass / 1000) };
}
const fuelled = p => !p.pick.can.fly || p.pick.d.blocks.some(b => b.t === 12);
const FOES = [...IW.STOCK, ...IW.AIRSTOCK]; // what you can choose to fight
class Room {
  constructor(code, say) { this.code = code; this.say = say; this.P = new Map(); this.next = 1; this.set = { mode: 'battle', place: 'sea', foe: { 'Longbow destroyer': 1 }, sea: 1, range: 1200, skill: 1 }; this.W = null; this.acc = 0; }
  /* ---------- coming and going ---------- */
  join(key, name) { // key = the player's secret, so a dropped connection gets its place back
    let p = [...this.P.values()].find(q => q.key === key); if (p) p.on = true; else { if ([...this.P.values()].length >= MAXP) { const idle = [...this.P.values()].find(q => !q.on && !(q.ship && !q.ship.dead && this.W)); if (!idle) return { no: 'That game is full.' }; this.P.delete(idle.id); } p = { id: this.next++, key, name: '', on: true, code: null, ship: null, inp: null, look: 0, pick: null }; this.P.set(p.id, p); }
    p.name = clean(name, 20) || 'Player ' + p.id; this.host = this.on()[0]; return { p };
  }
  leave(id) { const p = this.P.get(id); if (!p) return; p.on = false; if (p.ship) p.ship.ctrl.fire = false; if (this.host === p) this.host = this.on()[0] || p; if (!this.W) this.P.delete(id); this.lobby(); }
  on() { return [...this.P.values()].filter(p => p.on); }
  all(m) { const t = JSON.stringify(m); for (const p of this.on()) this.say(p.id, t); }
  to(p, m) { if (p.on) this.say(p.id, JSON.stringify(m)); }
  lobby() { for (const p of this.on()) this.to(p, { t: 'lobby', code: this.code, you: p.id, host: this.host ? this.host.id : 0, on: !!this.W, set: this.set, left: this.W && this.sv ? this.sv.mats : 0, P: [...this.P.values()].map(q => ({ id: q.id, n: q.name, on: q.on, ship: q.pick ? q.pick.d.name : '', cost: q.pick ? q.pick.cost : 0, sea: !!(this.W && q.ship && !q.ship.dead) })) }); }
  /* ---------- messages ---------- */
  hear(id, m) {
    const p = this.P.get(id); if (!p || !m || typeof m !== 'object') return; const s = p.ship, live = this.W && s && !s.dead && !s.gone;
    if (m.t === 'i') { if (!live) return; p.look = 0; p.inp = { th: fin(m.th, -1, 1), ru: fin(m.ru, -1, 1), fire: !!m.f, crew: !!m.c, hand: !!m.h, grp: fin(m.g, 0, 511) | 0, ln: fin(m.ln, 0, 7) | 0, lz: m.lz ? 1 : 0, nav: m.nv ? 1 : 0, pt: fin(m.pt, -1, 1), rl: fin(m.rl, -1, 1), yw: fin(m.yw, -1, 1), to: Array.isArray(m.to) && m.to.length === 3 && m.to.every(v => typeof v === 'number' && Math.abs(v) <= 1.01) ? m.to : null, aim: Array.isArray(m.a) && m.a.length === 3 && m.a.every(v => typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e6) ? m.a : null, tg: fin(m.tg, 0, 1e9) | 0 }; return; }
    if (m.t === 'ship') { const q = readShip(m.d); if (q.no) { p.pick = null; this.to(p, { t: 'no', m: q.no }); } else p.pick = q; return this.lobby(); }
    if (m.t === 'name') { p.name = clean(m.n, 20) || p.name; return this.lobby(); }
    if (m.t === 'set' && p === this.host && !this.W) { const o = m.o || {}, S = this.set; if (o.mode === 'battle' || o.mode === 'survival') S.mode = o.mode; if (o.place === 'sea' || o.place === 'land') S.place = o.place; if (SEAS.includes(o.sea)) S.sea = o.sea; if (RANGES.includes(o.range)) S.range = o.range; if (SKILLS.includes(o.skill)) S.skill = o.skill; if (o.foe && typeof o.foe === 'object') { const f = {}; let n = 0; for (const k of FOES) { const c = Math.min(MAXFOE - n, fin(o.foe[k], 0, MAXFOE) | 0); if (c > 0) { f[k] = c; n += c; } } S.foe = f; } return this.lobby(); }
    if (m.t === 'go') { if (this.W) { const no = this.launch(p); if (no) this.to(p, { t: 'no', m: no }); return; } if (p !== this.host) return this.to(p, { t: 'no', m: 'Only ' + this.host.name + ' can start.' }); const no = this.start(); if (no) this.to(p, { t: 'no', m: no }); return; }
    if (m.t === 'end' && p === this.host && this.W) return this.finish('end');
    if (m.t === 'save' && p === this.host) { const o = this.save(); return this.to(p, o ? { t: 'saved', o } : { t: 'no', m: 'There is nothing to save.' }); }
    if (m.t === 'load' && p === this.host && !this.W) { const no = this.load(m.o); if (no) this.to(p, { t: 'no', m: no }); return; }
    if (m.t === 'take' && this.W && s) { const q = this.W.ships.find(q => q.id === m.id), no = !q || q.team || q.dead || q.gone ? 'That one is lost.' : q.own ? q === s ? '' : 'Somebody else steers that one.' : this.helm(p, q); if (no) this.to(p, { t: 'no', m: no }); return; }
    if (m.t === 'job' && this.W && s) { const q = this.W.ships.find(q => q.id === m.id); if (!q || q.team || q.own || q.dead) return; if (m.ward !== undefined) q.ward = fin(m.ward, 0, 1e9) | 0 || s.id; else { const j = q.fc.job, f = m.f || {}; q.fc = IW.fcOf({ ...q.fc, ...Object.fromEntries(['job', 'gd', 'alt'].filter(k => Number.isInteger(f[k])).map(k => [k, f[k]])) }); if (q.fc.job !== j) { q.post = null; q.run = 0; } this.ev.push({ k: 'fc', ship$: q.id, f: q.fc }); } return; }
    if (!live) return;
    if (m.t === 'up') { if (this.sv) return; const air = IW.craft(s), back = !!m.k, n = [...this.P.values()].indexOf(p), h = back ? 0 : Math.atan2(s.R[2], s.R[8]), x = back ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * (air ? 90 : 18) : s.pos[0], z = back ? -30 : s.pos[2]; if (air) { IW.airPlace(s, x, z, (this.W.land ? this.W.land.h(x, z) : 0) + (IW.heliOf(s) ? 60 : 350), h); if (this.W.land) IW.rearm(s); } else if (this.W.land) IW.landPlace(s, x, z, h); return; }
    if (m.t === 'lock') { const e = this.W.ships.find(q => q.id === m.id && q.team !== s.team); if (e) { const no = s.lockOn(e); if (no) this.to(p, { t: 'no', m: no }); } }
    else if (m.t === 'free') { s.lock = null; s.free = 0; } else if (m.t === 'fc') { s.fc = IW.fcOf(m.f); s.free = 1; s.pickTargets(); }
    else if (m.t === 'sv' && this.sv) this.atSea(p, s, m);
  }
  atSea(p, s, m) { // building, mending and making stores in survival
    const V = this.sv, set = new Set((Array.isArray(m.i) ? m.i : []).slice(0, 4000).filter(i => Number.isInteger(i) && i >= 0 && i < s.b.length)); let r = null; this.drain();
    if (m.op === 'build' && typeof m.d === 'string' && m.d.length < MAXCODE) { let L; try { L = IW.unpack(m.d).blocks; } catch (e) { r = { no: 'That did not arrive in one piece.' }; } if (L) r = s.b.length + L.length > MAXB ? { no: 'The ship is too big for co-op.' } : V.build(L.map(b => ({ ...b, y: b.y - (fin(m.k, 0, IW.GY - 1) | 0) })), s); }
    else if (m.op === 'tune' && typeof m.d === 'string' && m.d.length < MAXCODE) { let L; try { L = IW.unpack(m.d).blocks; } catch (e) { r = { no: 'That did not arrive in one piece.' }; } if (L) r = V.tune(L, s); }
    else if (m.op === 'swap') { const q = readShip(m.d); r = q.no ? q : V.swap(q.d, s); if (!r.no) this.note(s, true); }
    else if (m.op === 'scrap') r = V.scrap(set, s); else if (m.op === 'patch') r = V.patch(set, s); else if (m.op === 'mend') r = V.mendAll(s); else if (m.op === 'ammo' || m.op === 'fuel') r = V.make(m.op, 1, s);
    else if (m.op === 'call') r = V.call(s); else if (m.op === 'chart') r = V.useChart(); else if (m.op === 'buy') { const q = readShip(m.d); r = q.no ? q : V.buy(q.d, s); if (!r.no) { r.ship.ward = s.id; r = { cost: r.cost, name: r.name }; } } else if (m.op === 'dye') { const c = fin(m.c, 0, IW.PAINTS.length - 1) | 0, L = [...set].filter(i => s.b[i].alive); for (const i of L) s.b[i].c = c; this.ev.push({ k: 'dye', ship$: s.id, L, c }); return; }
    if (r) { this.to(p, { t: 'sv', op: m.op, r }); this.told = 0; }
  }
  /* ---------- a game ---------- */
  start() {
    const S = this.set, L = this.on(); if (L.some(p => !p.pick)) return 'Waiting for ' + L.filter(p => !p.pick).map(p => p.name).join(', ') + ' to choose a ship.'; const land = S.mode === 'battle' && S.place === 'land', off = L.find(p => !(land ? p.pick.can.land : p.pick.can.sea)); if (off) return off.name + (land ? "'s ship cannot go on land." : "'s vehicle cannot swim. Pick a ship or an aircraft."); const foes = land ? [] : Object.entries(S.foe).flatMap(([n, c]) => Array(c).fill(n)); if (S.mode === 'battle' && !land && !foes.length) return 'Add at least one enemy.';
    if (S.mode === 'survival') { const big = L.find(p => p.pick.cost > IW.START); if (big) return big.name + "'s ship costs " + big.pick.cost + ' materials. Survival starts with ' + IW.START + ' each.'; if (L.every(p => p.pick.can.fly)) return 'At least one of you needs a ship. Aircraft take fuel, rounds and bombs from it.'; const dry = L.find(p => !fuelled(p)); if (dry) return dry.name + "'s aircraft needs a fuel tank."; }
    this.W = new World({ sea: S.sea, skill: S.mode === 'battle' ? S.skill : 1.6, land: land ? new IW.TestField() : null }); this.sv = null; this.clean();
    if (S.mode === 'survival') this.sv = new IW.Survival(this.W, null, 0); L.forEach(p => this.launch(p, true));
    if (S.mode === 'battle') { let x = 0, side = 1; foes.forEach((n, i) => { const d = IW.stock(n), w = 34 + d.blocks.length * .009; if (i) { x += w; side = -side; } const s = this.W.add(d, { team: 1, x: side * x + (Math.random() - .5) * S.range * .3, z: S.range + Math.abs(x) * .3, heading: Math.PI * .8 }); if (IW.craft(s)) IW.place(s, s.pos[0], s.pos[2] + 1200, Math.PI); }); }
    for (const s of this.W.ships) this.note(s); for (const p of L) this.full(p); this.lobby(); return '';
  }
  clean() { this.ev = []; this.seen = new Map(); this.fly = new Map(); this.wait = 0; this.tk = 0; this.told = 0; this.acc = 0; this.kept = []; this.paid = new Set(); if (this.W) this.W.flush = () => this.drain(); for (const [id, p] of this.P) { p.ship = null; p.inp = null; p.paid = false; if (!p.on) this.P.delete(id); } }
  /* a survival run the host keeps for another day. Everyone gets their own ship back, by the name they play under */
  save() {
    const V = this.sv, W = this.W; if (!V || !V.up().length) return null; const who = n => n.toLowerCase(), crew = [...this.P.values()].filter(p => p.ship && !p.ship.dead && !p.ship.gone).map(p => ({ n: p.name, host: p === this.host ? 1 : 0, b: p.ship.bought ? 1 : 0, S: IW.keepShip(p.ship) })), spare = W.ships.filter(s => !s.team && !s.own && !s.dead && !s.gone).map(IW.keepShip);
    return { ...IW.keepSea(W, V), crew: crew.concat(this.kept), spare, paid: [...new Set([...this.paid, ...[...this.P.values()].filter(p => p.paid).map(p => who(p.name))])] };
  }
  load(o) {
    let q; try { q = IW.loadSea(o); if (!Array.isArray(o.crew) || !o.crew.length) throw Error('empty'); for (const c of o.crew) IW.unpack(c.S.d); this.clean(); this.W = q.W; this.W.flush = () => this.drain(); this.sv = q.sv; this.kept = o.crew.map(c => ({ n: clean(c.n, 20), host: c.host ? 1 : 0, b: c.b ? 1 : 0, S: c.S })); this.paid = new Set(o.paid || []);
      for (const p of this.on()) { p.paid = this.paid.has(p.name.toLowerCase()); this.back(p); } if (!this.sv.crew.length) throw Error('nobody'); for (const S of (Array.isArray(o.spare) ? o.spare : []).slice(0, 8)) { const s = IW.putShip(this.W, S, 0); s.isPlayer = false; s.bought = 1; s.ward = this.sv.crew[0].id; this.sv.crew.push(s); this.sv.spare = true; } q.foes(); } catch (e) { this.W = this.sv = null; this.kept = []; for (const p of this.P.values()) p.ship = null; return e.message === 'nobody' ? 'Nobody here has a ship in that run. Use the same names as when you saved.' : 'That save is damaged and cannot be opened.'; }
    this.set.mode = 'survival'; for (const s of this.W.ships) this.note(s); for (const p of this.on()) if (p.ship) this.full(p); this.lobby(); return '';
  }
  back(p) { // this player's ship from the saved run, if there is one
    const i = this.kept.findIndex(c => c.n.toLowerCase() === p.name.toLowerCase()), j = i >= 0 ? i : p === this.host ? this.kept.findIndex(c => c.host) : -1; if (j < 0) return null; const k = this.kept.splice(j, 1)[0], s = IW.putShip(this.W, k.S, 0), V = this.sv; s.own = p.id; if (k.b) { s.bought = 1; V.spare = true; } p.ship = s; p.inp = null; p.paid = true; V.crew.push(s); if (!V.me) V.me = s; return s;
  }
  helm(p, s) { // this player takes over another vehicle of the team. The one they leave goes on by its orders
    const o = p.ship, clear = { nav: 0, hand: 0, launch: 0, fire: false, aim: null, pick: null, to: null, path: null, auto: 0, pitch: 0, roll: 0, yaw: 0, group: 0, laser: 0 }; this.drain(); if (o && !o.gone) { o.own = 0; o.isPlayer = false; Object.assign(o.ctrl, clear); o.post = null; o.run = 0; o.ward = s.id; if (this.sv) this.sv.spare = true; }
    for (const q of this.W.ships) if (o && q.ward === o.id && q !== s) q.ward = s.id; s.own = p.id; s.isPlayer = true; s.free = 1; s.lock = null; Object.assign(s.ctrl, clear); p.ship = s; p.inp = null; if (this.sv && this.sv.me === o) this.sv.me = s; this.ev.push({ k: 'helm', ship$: s.id, was: o ? o.id : 0, own: p.id }); this.lobby(); return '';
  }
  launch(p, first) { // put a player's ship to sea: at the start, when joining a survival game, or again after losing a ship
    if (p.ship && !p.ship.dead) return 'You are already at sea.'; const V = this.sv; if (V && !first && !p.ship && this.kept.length && V.up().length) { const a = V.up()[0]; this.drain(); const s = this.back(p); if (s) { s.pos[0] = a.pos[0] + a.R[0] * 70; s.pos[2] = a.pos[2] + a.R[6] * 70; s.vel = a.vel.slice(); this.full(p); this.note(s, true); this.lobby(); return ''; } } const land = !!this.W.land; if (!p.pick) return 'Choose a ship first.'; if (!(land ? p.pick.can.land : p.pick.can.sea)) return land ? 'That ship cannot go on land.' : 'That vehicle cannot swim.'; if (V && !fuelled(p)) return 'That aircraft needs a fuel tank.'; if (!first && !land) { if (!V) return 'You can join when this battle is over.'; if (!V.up().length) return 'This run is over.'; }
    const cost = p.pick.cost; if (V) { if (first || !p.paid && !this.paid.has(p.name.toLowerCase())) { if (cost > IW.START) return 'That ship costs ' + cost + ' materials. You start with ' + IW.START + '.'; V.mats += IW.START - cost; } else { if (cost > V.mats) return 'A new ' + p.pick.d.name + ' costs ' + cost + ' materials. The team has ' + V.mats + '.'; V.mats -= cost; } p.paid = true; }
    const air = p.pick.can.fly, n = [...this.P.values()].indexOf(p), side = (n % 2 ? 1 : -1) * Math.ceil(n / 2), a = V && !first ? V.up()[0] : null, o = land ? { x: side * (air ? 90 : 18), z: -30, heading: 0 } : a ? { x: a.pos[0] + a.R[0] * 70, z: a.pos[2] + a.R[6] * 70, heading: Math.atan2(a.R[2], a.R[8]) } : { x: side * (air ? 90 : 62), z: -Math.ceil(n / 2) * 18, heading: .5 };
    this.drain(); if (p.ship && !p.ship.gone) { const q = p.ship, W = this.W; if (V) V.breakUp(q); else { W.events.push({ k: 'wreck', ship: q, val: 0, blocks: [] }); this.drain(); q.gone = true; W.ships.splice(W.ships.indexOf(q), 1); for (const o of W.ships) { o.con.delete(q.id); o.locks.delete(q.id); } } this.drain(); } const s = this.W.add(p.pick.d, { team: 0, player: true, ...o }); s.own = p.id; if (land || IW.craft(s)) { IW.place(s, o.x, o.z, o.heading); if (land && IW.craft(s)) IW.airPlace(s, o.x, o.z, this.W.land.h(o.x, o.z) + (IW.heliOf(s) ? 60 : 350), 0); } else for (let i = 0; i < 90; i++) s.forces(DT); p.ship = s; p.inp = null; if (V) V.join(s); if (!first) { this.full(p); this.note(s, true); this.lobby(); } return '';
  }
  pack(s) { // everything about one ship, as it is now
    const off = [], cut = [], hp = [], lit = (s.fires || []).map(f => f.i); s.b.forEach((b, i) => { if (!b.alive) { off.push(i); if (b.off) cut.push(i); } else if (b.hp < IW.T[b.t].hp) hp.push(i, Math.ceil(b.hp)); });
    return { id: s.id, n: s.name, tm: s.team, own: s.own || 0, d: IW.pack({ name: s.name, blocks: s.b, fc: s.fc }), off, cut, hp, lit, wl: s.wl0, bo: s.boss ? 1 : 0, dead: s.dead ? s.why : 0, n0: s.n0, x: s.pos.map(r2), q: s.q.map(r4) };
  }
  note(s, tell) { this.seen.set(s.id, { b: s.b, lr: s.lastRebuild, hp: s.b.map(b => Math.ceil(b.hp)), n: 0, f: '' }); if (tell) this.ev.push({ k: 'ship', S: this.pack(s) }); }
  full(p) { this.drain(); this.to(p, { t: 'full', time: r3(this.W.time), sea: this.W.sea, land: this.W.land ? 1 : 0, mode: this.set.mode, me: p.id, S: this.W.ships.map(s => this.pack(s)), sh: this.W.shells.filter(s => this.fly.has(s.id)).map(s => this.shell(s)), loot: this.loot(), who: [...this.P.values()].map(q => [q.id, q.name]) }); }
  shell(s) { return [s.id, ...s.p.map(r2), ...s.v.map(v => Math.round(v * 10) / 10), Math.round(s.g.cal), +s.g.k.toPrecision(3), s.g.ra || 0, s.g.rail || 0]; }
  loot() { return this.sv ? this.sv.loot.map(l => [r2(l.p[0]), r2(l.p[2]), r2(l.v[0]), r2(l.v[1]), l.val, r2(l.r), l.ch || 0]) : null; }
  drain() { // turn what happened in the world into something that can be sent
    const W = this.W; for (const s of W.ships) { const q = this.seen.get(s.id); if (!q || q.b !== s.b) this.note(s, true); else if (q.lr !== s.lastRebuild) { q.lr = s.lastRebuild; q.rb = 1; } }
    for (const e of W.events) { if (e.k === 'cam') { const p = this.P.get(e.by.own); if (p) this.to(p, { t: 'cam', id: e.ship.id, c: e.c }); continue; } const o = {}; for (const k in e) { const v = e[k]; if (v instanceof Ship) o[k + '$'] = v.id; else if (k === 'g') o.g = v.bi; else if (k === 'sh' || v === undefined || v === null) continue; else if (k === 'blocks') { if (e.k === 'loose') o.L = v.map(b => b.i); } else o[k] = Array.isArray(v) ? v.map(r2) : typeof v === 'number' && !Number.isInteger(v) ? r3(v) : v; } this.ev.push(o); }
    W.events.length = 0; for (const s of W.ships) { const q = this.seen.get(s.id); if (q.rb) { q.rb = 0; q.n++; this.ev.push({ k: 'rb', ship$: s.id }); } }
  }
  tick(dt) { // dt = real seconds since the last call
    if (!this.W) return; if (!this.on().length) return; this.acc = Math.min(.12, this.acc + dt); while (this.acc >= DT && this.W) { this.acc -= DT; this.step(); }
  }
  step() {
    const W = this.W; for (const p of this.P.values()) { const s = p.ship; if (!s || s.dead || s.gone) continue; const c = s.ctrl, i = p.inp; if (++p.look > 120 && i) { i.fire = false; i.ln = 0; } const air = IW.craft(s), stick = () => { if (!air || !i) return; c.auto = 0; c.path = null; c.pitch = i.pt; c.roll = i.rl; c.yaw = i.yw; c.to = i.to; }; if (i) { c.laser = i.lz; c.nav = i.nav; } c.hand = 0; if (!p.on || !i || i.crew) { s.think(DT); if (air && (!p.on || !i)) IW.captain(s, DT); /* nobody at the stick: its crew flies it */ else if (p.on || !i) { stick(); c.throttle = i ? i.th : 0; c.rudder = i ? i.ru : 0; if (!i) { c.fire = false; c.launch = 0; } } c.group = i ? i.grp : 0; continue; }
      stick(); c.throttle = i.th; c.rudder = i.ru; c.group = i.grp; c.launch = i.ln; c.fire = i.fire; c.hand = i.fire ? i.hand ? 2 : 1 : 0; const e = i.tg ? W.ships.find(q => q.id === i.tg) : null; c.pick = e; c.aim = i.aim ? e ? i.aim.map((v, k) => v + e.pos[k]) : i.aim : null; c.aimVel = e && s.fcs ? e.vel : null; }
    W.step(DT); if (++this.tk % 3 === 0) this.send(); this.judge();
  }
  send() {
    const W = this.W, slow = this.tk % 30 === 0; this.drain(); const sh = [], sx = [], now = new Set(); for (const s of W.shells) { now.add(s.id); const k = (s.bounced ? 1 : 0) + (s.skipd ? 2 : 0) + (s.wet ? 4 : 0) + (s.pl || 0) * 8; if (this.fly.get(s.id) !== k) { this.fly.set(s.id, k); sh.push(this.shell(s)); } } for (const id of this.fly.keys()) if (!now.has(id)) { this.fly.delete(id); sx.push(id); }
    const S = W.ships.map(s => [s.id, ...s.pos.map(r2), ...s.q.map(r4), ...s.vel.map(r2), r2(s.thr), this.seen.get(s.id).n, s.turrets.map(t => r3(t.yaw)), s.guns.flatMap(g => [Math.round(g.yaw * 1000), Math.round(g.pitch * 1000)]), IW.craft(s) ? ['p', 'r', 'y', 't'].map(k => r2((s.fly || 0)[k] || 0)) : 0, W.land ? IW.landRow(s) : 0]), m = { t: 's', at: r3(W.time), S }; if (W.missiles.length || this.hadM) { this.hadM = W.missiles.length > 0; m.mi = W.missiles.map(q => [q.id, q.g.bomb ? 2 : q.g.k, q.g.cal, ...q.p.map(r2), ...q.d.map(r3), r2(q.sp), q.by.team, q.t < q.g.time ? 1 : 0, r2(q.g.len), ...(q.g.bomb ? [q.g.s.no, q.g.s.tl] : [])]); } if (this.ev.length) m.ev = this.ev; if (sh.length) m.sh = sh; if (sx.length) m.sx = sx; this.ev = [];
    if (slow) { const H = [], F = []; for (const s of W.ships) { const q = this.seen.get(s.id), L = []; s.b.forEach((b, i) => { const h = Math.ceil(b.hp); if (b.alive && h !== q.hp[i]) { L.push(i, h); q.hp[i] = h; } }); if (L.length) H.push([s.id, L]); const f = (s.fires || []).map(f => f.i).join(); if (f !== q.f) { q.f = f; F.push([s.id, f ? f.split(',').map(Number) : []]); } } if (H.length) m.H = H; if (F.length) m.F = F; if (this.sv) { m.vh = W.ships.filter(s => !s.team && !s.own && !s.dead && !s.gone).map(s => [s.id, s.doing || '', s.ward || 0]); m.loot = this.loot(); m.wd = W.ships.filter(s => s.wd && s.wd.length && !s.gone).map(s => [s.id, s.wd.map(w => [...w.p.map(r2), w.st, w.at || 0])]); } }
    this.all(m); if (this.tk % 6 === 0) for (const p of this.on()) if (p.ship && !p.ship.gone) this.to(p, this.own(p.ship));
  }
  own(s) { // what only this player needs: guns, locks, water, stores
    const L = s.lock, V = this.sv; return { t: 'me', at: r3(this.W.time), id: s.id, G: s.guns.map(g => [STATES.indexOf(g.state), r2(g.cd), Math.floor(g.left), Math.round(g.temp), g.k, r2(g.spin), g.short ? 1 : 0, r2(g.tof || 0), g.tg || 0, Math.floor(g.max)]), ML: s.launchers.map(l => [l.state, r2(l.cd), Math.floor(l.left)]), con: [...s.con.values()].map(c => [c.s.id, Math.round(c.dist), r4(c.err), c.by]), L: L ? [L.s.id, r2(L.p), r4(L.err), L.blind ? 1 : 0, L.by || []] : 0, K: [...s.locks.values()].map(q => [q.s.id, r2(q.p)]),
      det: [s.det.power, s.det.gunsWith, r2(s.det.lockTime)], w: s.comps.map(c => Math.round(c.water)), am: Math.round(s.ammo), fu: Math.round(s.fuel), ch: Math.round(s.charge / 1e4), fi: s.fired || 0, hi: s.hits || 0, fr: s.free, fx: IW.craft(s) || this.W.land ? [r2(s.stall || 0), r2(s.slipping || 0), s.gearbox ? s.gearbox.g : 0, s.gearbox && s.gearbox.r ? 1 : 0] : 0, pw: s.pwr ? [s.pwr.max, s.pwr.run, s.pwr.fill, s.pwr.gun].map(v => Math.round(v / 1e4)) : 0, sv: V ? [V.mats, V.beaten, V.got, V.level, V.kills, V.bosses, V.chart ? 1 : 0, V.course ? r2(V.course.x) : null] : 0 };
  }
  judge() {
    const W = this.W; if (W.land) return; /* the test field stays open until the host ends it */ const mine = W.ships.filter(s => !s.team), foes = W.ships.filter(s => s.team), lose = !mine.some(s => !s.dead), win = !this.sv && foes.length && foes.every(s => s.dead); if (!win && !lose) { this.wait = 0; return; } if ((this.wait += DT) > 6 && !(lose && mine.some(s => s.how && s.how.kind && W.time - s.how.t < 13)) /* time for the replay of what sank them */) this.finish(win ? 'win' : 'lose');
  }
  finish(how) {
    const W = this.W; if (!W) return; const foes = W.ships.filter(s => s.team), V = this.sv; this.send(); this.all({ t: 'over', how, mode: this.set.mode, land: W.land ? 1 : 0, secs: Math.round(W.time), beaten: V ? V.beaten : foes.filter(s => s.dead).length, foes: foes.length, got: V ? V.got : 0, level: V ? V.level : 0, P: [...this.P.values()].filter(p => p.ship).map(p => ({ n: p.name, ship: p.ship.name, fired: p.ship.fired || 0, hits: p.ship.hits || 0, hull: Math.round(p.ship.nAlive / p.ship.n0 * 100), dead: p.ship.dead ? p.ship.why : '' })) });
    this.W = this.sv = null; for (const [id, p] of this.P) { p.ship = null; p.inp = null; p.paid = false; if (!p.on) this.P.delete(id); } this.lobby();
  }
}
Object.assign(IW, { Room, FOES, STATES, readShip, MAXP, MAXFOE, cleanName: clean });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
