// The centres of weight, lift and drag: node tests/centres.cjs
require('../js/sim.js'); require('../js/designs.js');
const IW = globalThis.IW, { T } = IW; let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (x !== '' ? '  (' + x + ')' : '')); };
const id = k => Object.values(T).find(t => t && t.key === k).id, copy = b => b.map(q => ({ ...q })), f1 = p => p.map(v => v.toFixed(2)).join(' ');
// what the sea really does to a ship moving at v: the point where that push would have to act to turn it the same way
const pushAt = (s, v, trim) => { const c = Math.cos(trim / 57.3), n = Math.sin(trim / 57.3); s.R.set([1, 0, 0, 0, c, -n, 0, n, c]); s.w = [0, 0, 0]; s.vel = v.slice(); s.ctrl.throttle = s.ctrl.rudder = 0; s.thr = s.rud = 0; s.hold = null; s.warm = false; s.forces(0); const K = s.hold, sf = -.5 * 1025 * .0032 * K[6] * Math.hypot(...v); return { F: [0, 1, 2].map(i => K[i] + sf * v[i]), T: K.slice(3, 6) }; };
for (const n of IW.STOCK) {
  const d = IW.stock(n), r = IW.report(copy(d.blocks)); ok(n + ': all three centres are inside the hull', [r.com, r.cob, r.cod].every(p => p && p.every(Number.isFinite) && Math.abs(p[0]) < 1.5 && p[1] > -.5 && Math.abs(p[2]) < 60), [r.com, r.cob, r.cod].map(f1).join(' | '));
  ok(n + ': lift and drag are under water', r.cob[1] < r.waterline && r.cod[1] < r.waterline);
  const W = new IW.World({ sea: 0 }), s = W.add(d, { team: 0, player: true }); const a = pushAt(s, [3, 0, 0], r.trim), b = pushAt(s, [-3, 0, 0], r.trim), z = (a.T[1] - b.T[1]) / (a.F[0] - b.F[0]);
  const e = r.trim / 57.3, m = (r.cod[2] - r.com[2]) * Math.cos(e) + (r.cod[1] - r.com[1]) * Math.sin(e); /* the marker, seen from a ship that sits a little nose down */ ok(n + ': pushed sideways, the sea acts at the centre of drag', Math.abs(z - m) < .15, z.toFixed(2) + ' and ' + m.toFixed(2) + ' m from the weight');
}
const box = (extra = []) => { const L = []; for (let x = -2; x <= 2; x++) for (let z = -8; z <= 8; z++) for (let y = 0; y < 4; y++) if (Math.abs(x) === 2 || Math.abs(z) === 8 || y === 0) L.push({ t: 3, x, y, z, r: 0, c: 0 }); for (let x = -2; x <= 2; x++) for (let z = -8; z <= 8; z++) L.push({ t: 3, x, y: 4, z, r: 0, c: 0 }); return IW.report([...L, ...extra]); };
const at = (x, z, n = 6) => Array.from({ length: n }, (_, i) => ({ t: id('armor'), x, y: 5 + i, z, r: 0, c: 0 })), p = box();
ok('a plain box is balanced', [0, 2].every(i => Math.abs(p.com[i]) + Math.abs(p.cob[i]) + Math.abs(p.cod[i]) < 1e-6) && Math.abs(p.trim) < 1e-6);
{ const f = box(at(0, 7)); ok('weight on the bow moves its centre forward and the bow down', f.com[2] > .2 && f.trim > 0 && Math.abs(f.cob[2]) < .01, f1(f.com)); }
{ const f = box(at(2, 0, 3)); ok('weight on one side moves its centre there', f.com[0] > .05 && f.list > 0, f1(f.com)); }
{ const keel = []; for (let z = -8; z <= -5; z++) for (let y = 1; y <= 3; y++) keel.push({ t: 3, x: 3, y: y - 1, z, r: 0, c: 0 }, { t: 3, x: 4, y: y - 1, z, r: 0, c: 0 }); const f = box(keel); ok('something sticking out in the water moves the drag to that side', f.cod[0] > p.cod[0] + .2 && f.cod[0] > f.com[0], f1(f.cod)); }
{ // and that really pulls the ship round. Left is +x
  const go = x => { const d = IW.stock('Kestrel gunboat'), B = copy(d.blocks); if (x) { const e = B.filter(b => b.y === 0 && !(b.grp >= 0)).reduce((a, b) => b.x * x > a.x * x ? b : a); for (let i = 1; i < 3; i++) for (let z = 0; z < 3; z++) B.push({ t: 3, x: e.x + x * i, y: 0, z: e.z + z, r: 0, c: 0 }); } const r = IW.report(copy(B)), W = new IW.World({ sea: 0 }), s = W.add({ ...d, blocks: B }, { team: 0, player: true }); s.ctrl.throttle = 1; for (let i = 0; i < 1200; i++) W.step(1 / 60); return [r.cod[0] - r.com[0], Math.atan2(s.R[2], s.R[8]) * 57.3]; }, L = go(1), M = go(0), R = go(-1);
  ok('the ship turns to the side the drag is on', L[0] > .3 && L[1] > 10 && R[0] < -.3 && R[1] < -10 && Math.abs(M[1]) < 3, [L, M, R].map(q => q.map(v => v.toFixed(1)).join(' m, ') + '°').join(' | ')); }
{ const L = []; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) L.push({ t: id('armor'), x, y: 0, z, r: 0, c: 0 }); const r = IW.report(L); ok('a ship that sinks has weight and lift, but no drag', r.waterline === null && r.com && r.cob && !r.cod); }
ok('an empty yard gives no trouble', !!IW.report([]));
console.log(bad ? bad + ' FAILED' : 'All checks passed'); process.exit(bad ? 1 : 0);
