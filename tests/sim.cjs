// Checks for the simulation, no browser needed: node tests/sim.cjs
require('../js/sim.js'); require('../js/designs.js');
const IW = globalThis.IW, { T } = IW; let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (x !== '' ? '  (' + x + ')' : '')); };
const id = k => Object.values(T).find(t => t && t.key === k).id, clone = b => b.map(q => ({ ...q }));
const without = (d, ...k) => ({ name: d.name, blocks: clone(d.blocks).map(b => k.includes(T[b.t].key) ? { ...b, t: 3, r: 0 } : b) });
for (const n of IW.STOCK) {
  const d = IW.stock(n), r = IW.report(clone(d.blocks)); ok(n + ': no warnings', !r.warn.length && !r.det.notes.length, r.warn.concat(r.det.notes).join(' '));
  ok(n + ': every gun has a computer, computing covers the sensors', r.det.gunsWith === r.det.guns && r.det.over <= 1);
  const u = IW.unpack(IW.pack(d)); ok(n + ': ship code round trip', IW.report(clone(u.blocks)).det.err.toFixed(6) === r.det.err.toFixed(6) && u.blocks.length === d.blocks.length);
}
const D = IW.stock(IW.STOCK[2]), full = IW.report(clone(D.blocks)).det;
ok('more computing gives a better fix', IW.report(without(D, 'bank').blocks).det.err > full.err);
ok('fewer sensors give a worse fix', IW.report(without(D, 'radar', 'ir').blocks).det.err > full.err);
ok('no central computer, no computing', IW.report(without(D, 'central').blocks).det.power === 0);

const duel = (a, dist, sea = 1) => { const W = new IW.World({ sea, skill: 1 }), me = W.add(a, { team: 0, x: 0, z: 0, heading: Math.PI / 2, player: true }), foe = W.add(IW.stock(IW.STOCK[3]), { team: 1, x: 0, z: dist, heading: Math.PI / 2 }); foe.think = () => {}; foe.gunnery = () => {}; return { W, me, foe }; };
const run = (W, s) => { for (let i = 0; i < s * 60; i++) W.step(1 / 60); };
{ const { W, me, foe } = duel(D, 1500); run(W, 1); ok('a ship in range is detected', me.sees(foe) && me.con.get(foe.id).by.length >= 2); ok('locking on works', me.lockOn(foe) === ''); ok('a lock takes time', me.lock.p < 1); run(W, full.lockTime + 1); ok('then it is locked', me.lock && me.lock.p >= 1 && W.events.some(e => e.k === 'locked'));
  for (const b of me.b) if (T[b.t].key === 'central') me.hurt(me.b.indexOf(b), 1e6, foe); run(W, 1); ok('losing the central computer drops the lock', !me.lock && !!me.canLock(foe)); }
{ const { W, me, foe } = duel(D, 9000); run(W, 1); ok('a ship out of range is not detected and cannot be locked', !me.sees(foe) && !!me.lockOn(foe) && !me.lock); }
{ const { W, me, foe } = duel(without(D, 'radar', 'look', 'ir'), 900); run(W, 1); ok('no sensors: seen up close, never locked', me.sees(foe) && !!me.lockOn(foe)); }
{ const { W, me, foe } = duel(D, 1500); run(W, 1); me.lockOn(foe); foe.pos[2] = 9000; run(W, 4); ok('sailing out of range loses the lock', !me.lock); }

// accuracy: the same ship and guns, only the detection gear differs
const shoot = (d, lock, runs = 4) => { let f = 0, h = 0; for (let i = 0; i < runs; i++) { const { W, me, foe } = duel(d, 1700); foe.hurt = () => {}; foe.think = () => { foe.ctrl.throttle = .6; }; foe.isPlayer = false; run(W, 1); if (lock) me.lockOn(foe); me.guns.forEach(g => { g.left = 999; }); me.ctrl.fire = true; run(W, 70); f += me.fired || 0; h += me.hits || 0; } return [f, h, h / Math.max(1, f)]; };
const best = { name: 'best', blocks: clone(D.blocks) }; { const m = best.blocks.filter(b => T[b.t].key === 'ir' || T[b.t].key === 'look'); m.forEach(b => { b.t = id('track'); }); const c = best.blocks.find(b => T[b.t].key === 'central'); let n = 0; for (const b of best.blocks) if (n < 4 && b.y === c.y && Math.abs(b.x) <= 1 && Math.abs(b.z - c.z) <= 2 && b !== c && T[b.t].key !== 'bridge' && T[b.t].key !== 'bank' && Math.abs(b.x) + Math.abs(b.z - c.z) === 1) { b.t = id('bank'); b.r = 0; n++; } }
const worst = without(D, 'radar', 'ir', 'bank');
const eB = IW.report(clone(best.blocks)).det.err, eW = IW.report(clone(worst.blocks)).det.err, A = shoot(best, true), S = shoot(D, true), Z = shoot(worst, true), N = shoot(without(D, 'gcomp'), true), pc = q => q[1] + ' of ' + q[0] + ', ' + (q[2] * 100).toFixed(0) + '%';
console.log('     hits at 1.7 km on a moving cruiser: best sensors', pc(A), '| stock', pc(S), '| lookout only', pc(Z), '| no gun computers', pc(N), '| fix', eB.toFixed(4), full.err.toFixed(4), eW.toFixed(4));
ok('better detection hits more often than worse', A[2] > S[2] && S[2] > Z[2] * 1.1 && A[0] > 20); ok('guns without a gun computer do not follow the lock', N[0] === 0);

// full battles between AI crews end, and nobody fires at a ship they cannot see
for (const [a, b] of [[1, 1], [2, 2], [3, 3]]) { const W = new IW.World({ sea: 1, skill: 1 }), x = W.add(IW.stock(IW.STOCK[a]), { team: 0, x: 0, z: 0, heading: 0 }), y = W.add(IW.stock(IW.STOCK[b]), { team: 1, x: 0, z: 1600, heading: Math.PI }), t0 = Date.now(); while (W.time < 420 && !x.dead && !y.dead) W.step(1 / 60); ok('AI battle, ' + x.name, (x.fired || 0) > 5 && (y.fired || 0) > 5 && [x, y].every(s => s.pos.every(Number.isFinite)), Math.round(W.time) + ' s, hits ' + (x.hits || 0) + '/' + x.fired + ' and ' + (y.hits || 0) + '/' + y.fired + ', ' + (x.dead ? x.why : y.dead ? y.why : 'no end') + ', ' + ((Date.now() - t0) / W.time).toFixed(0) + ' ms per second'); }
// a bridge inside the hull, below the waterline, does not count as a ship that went down
{ const hull = (by, open, holes) => { const B = [], p = (t, x, y, z) => B.push({ t, x, y, z, r: 0, c: 0 }); for (let x = -5; x <= 5; x++) for (let z = -14; z <= 14; z++) for (let y = 0; y <= 8; y++) if (Math.abs(x) === 5 || Math.abs(z) === 14 || !y || y === 8 && !open) { if (x === 0 && y === 8 && z === 6 && by > 8) continue; p(3, x, y, z); } for (let y = 9; y < 20; y++) p(17, 0, y, 0); p(10, 0, by, 6); if (by > 8) p(3, 0, 8, 6); for (let x = -3; x <= 3; x++) for (let z = -5; z <= 4; z++) for (let y = 1; y < 5; y++) p(4, x, y, z); return { name: 'x', blocks: B }; };
  const run = (d, sea, hole, secs = 60) => { const W = new IW.World({ sea }), m = W.add(d, { team: 0, player: true }); if (hole) m.b.forEach((b, i) => { if (b.y === 0 && Math.abs(b.x) < 5 && Math.abs(b.z) < 14 && Math.abs(b.x) === 4 && b.z % 3 === 0) m.hurt(i, 1e6, null); }); let t = 0; while (t < secs && !m.dead) { W.step(1 / 60); t += 1 / 60; } return { t, dead: m.dead, why: m.why, wl: m.wl0, deck: m.deck }; };
  const low = [.25, 1.8, 2.8].map(s => run(hull(1), s)), wl = low[0].wl; ok('a bridge below the waterline: the ship stays afloat, in a storm too', wl > 2 && low.every(q => !q.dead), 'waterline ' + wl.toFixed(1) + ', deck ' + low[0].deck); ok('the deck is the top of the hull, not of the tower', low[0].deck === 8); const o = run(hull(1, true), .25); ok('also without a deck', !o.dead && o.deck === 8);
  const s1 = run(hull(1), .25, true, 400), s2 = run(hull(9), .25, true, 400); ok('with holes in the bottom it still sinks', s1.dead && s1.why === 'sunk' && s2.dead && s2.why === 'sunk', Math.round(s1.t) + ' s, with the bridge on deck ' + Math.round(s2.t) + ' s'); }
ok('no ready-made ship changed: their bridges are above the hull', IW.STOCK.every(d => { const W = new IW.World({ sea: 0 }), m = W.add(IW.stock(d.name || d), { team: 0 }); return m.b.filter(b => b.t === 10).some(b => b.y >= m.deck); }));
console.log(bad ? bad + ' FAILED' : 'All checks passed'); process.exit(bad ? 1 : 0);
