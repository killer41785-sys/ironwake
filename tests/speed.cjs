// The top speed in the ship report against the real one: node tests/speed.cjs
require('../js/sim.js'); require('../js/designs.js');
const IW = globalThis.IW, { T } = IW; let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (x !== '' ? '  (' + x + ')' : '')); };
const both = bl => { const cp = () => bl.map(b => ({ ...b })), W = new IW.World({ sea: 0 }), s = W.add({ name: 't', blocks: cp() }, { team: 0, player: true }); s.ctrl.throttle = 1; for (let i = 0; i < 100 * 60; i++) W.step(1 / 60); return [IW.report(cp()).speed * 1.944, s.fwd * 1.944]; };
const check = (n, bl) => { const [a, b] = both(bl); ok(n, Math.abs(a - b) <= .8, a.toFixed(1) + ' shown, ' + b.toFixed(1) + ' real'); return a; };
for (const n of IW.STOCK) check(n, IW.stock(n).blocks);
const L = IW.stock('Longbow destroyer').blocks, full = check('Longbow again', L);
ok('without half its propellers it is slower', check('Longbow with half its propellers', (() => { let k = 0; return L.filter(b => b.t !== 14 || k++ % 2); })()) < full);
ok('with square blocks instead of slopes it is slower', check('Longbow without slopes', L.map(b => T[b.t].wedge ? { ...b, t: b.t - 4, r: 0 } : b)) < full - 1);
ok('no propeller, no speed', IW.report(L.filter(b => b.t !== 14).map(b => ({ ...b }))).speed === 0);
console.log(bad ? bad + ' FAILED' : 'All checks passed'); process.exit(bad ? 1 : 0);
