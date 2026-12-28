/* The red warnings of the ship report: which blocks each one is about. The shipyard lights them up while the mouse is on the warning */
(() => {
const IW = globalThis.IW, { T, DIRS } = IW, { at } = IW;
const id = k => T[k].id, CYL = id('cyl'), TURBO = id('turbo'), PROP = id('prop'), SCREW = id('screw'), CAPAC = id('capac');
// the blocks that pull hardest one way, just enough of them that moving them would put it right
const heavy = (B, pull, much) => { const L = B.map((b, i) => [i, (b.m || 0) * pull(b)]).filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]), out = []; let sum = 0; for (const [i, v] of L) { out.push(i); if ((sum += v) >= much || out.length >= 600) break; } return out; };
/* [what the warning says, (report, blocks, pick) -> the blocks]. pick(test) = every block that passes. No blocks = the warning is about something that is not there at all */
const LIST = [
  [/^Too heavy/, (r, B) => heavy(B, b => b.m > 1025 * T[b.t].vol ? 1 : 0, -r.reserve * r.mass)],
  [/^Top-heavy/, (r, B) => heavy(B, b => b.y - r.com[1], r.mass * Math.max(.1, .3 - r.gm))],
  [/^Weight is too far/, (r, B) => { const s = Math.sign(r.com[2] - r.cob[2]); return heavy(B, b => (b.z - r.cob[2]) * s, r.mass * Math.abs(r.com[2] - r.cob[2])); }],
  [/^Weight is off centre/, (r, B) => { const s = Math.sign(r.com[0] - r.cob[0]); return heavy(B, b => (b.x - r.cob[0]) * s, r.mass * Math.abs(r.com[0] - r.cob[0])); }],
  [/^A shaft propeller is not joined/, r => r.power.lines.filter(n => n.screws.length && !n.eng.size).flatMap(n => n.parts)],
  [/^A generator is not joined/, r => r.power.lines.filter(n => n.gens && !n.eng.size).flatMap(n => n.parts)],
  [/^The electric propellers get no power/, (r, B, pick) => pick(b => b.t === PROP)],
  [/^Nothing charges the batteries/, (r, B, pick) => pick(b => b.t === id('batt'))],
  [/^Every propeller only turns|^No engine to turn/, (r, B, pick) => pick(b => b.t === PROP || b.t === SCREW)],
  [/^The engine has no cylinder/, r => r.power.list.flatMap(e => e.parts)],
  [/^An engine needs more fuel injectors/, r => r.power.list.filter(e => e.short).flatMap(e => e.parts)],
  [/^An engine overheats/, r => r.power.list.filter(e => e.cool < .98).flatMap(e => e.parts)],
  [/^A cylinder does not touch/, (r, B, pick) => { const g = r.grid, L = new Set(r.power.list.filter(e => e.idle).flatMap(e => e.parts)); return pick((b, i) => b.t === CYL && L.has(i) && !DIRS.some(d => { const j = at(g, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0 && B[j].t === id('crank') && B[j].grp === b.grp; })); }],
  [/^Engine parts need a crankcase/, (r, B, pick) => pick(b => T[b.t].eng)],
  [/^Not enough fuel tanks/, (r, B, pick) => [...pick(b => b.t === id('fuel') || b.t === id('engine')), ...r.power.list.flatMap(e => e.parts)]],
  [/^Not enough funnels/, (r, B, pick) => pick(b => b.t === id('engine') || b.t === id('funnel'))],
  [/^An engine (has no exhaust|needs more exhaust)/, (r, B) => { const none = r.power.list.some(e => e.mw > 0 && e.vent < .01); return r.power.list.filter(e => e.mw > 0 && (none ? e.vent < .01 : e.vent < 1)).flatMap(e => [...e.parts.filter(i => B[i].t === CYL || B[i].t === TURBO), ...e.runs.flatMap(q => q.parts)]); }],
  [/^A propeller is above/, (r, B, pick) => pick(b => (b.t === PROP || b.t === SCREW) && b.y > r.waterline)],
  [/^The ammo converter/, (r, B, pick) => pick(b => b.t === id('mkammo'))],
  [/^The fuel converter/, (r, B, pick) => pick(b => b.t === id('mkfuel'))],
  [/^A launcher has no launch tube/, r => r.launchers.filter(l => !l.n).map(l => l.bi)],
  [/does not fit its/, r => r.launchers.filter(l => l.n && l.long).flatMap(l => [l.bi, ...l.tubes])],
  [/^Torpedoes cannot be launched/, r => r.launchers.filter(l => l.g.k && l.dir === 4).flatMap(l => [l.bi, ...l.tubes])],
  [/^Homing missiles need/, r => r.launchers.filter(l => l.g.s.g === 1 && !l.g.k).map(l => l.bi)],
  [/^Homing torpedoes need/, (r, B, pick) => [...r.launchers.filter(l => l.g.s.g === 1 && l.g.k).map(l => l.bi), ...pick(b => b.t === id('sonar'))]],
  [/^Laser guided missiles need/, (r, B, pick) => [...r.launchers.filter(l => l.g.s.g === 3).map(l => l.bi), ...pick(b => b.t === id('glaser'))]],
  [/^A missile launcher opens below/, r => r.launchers.filter(l => !l.g.k && l.grp < 0 && l.y + (l.dir === 4 ? l.n : 0) < r.waterline).flatMap(l => [l.bi, ...l.tubes])],
  [/^The defence radar has nothing/, (r, B, pick) => pick(b => b.t === id('dradar'))],
  [/^The defence computer/, (r, B, pick) => pick(b => b.t === id('dcomp'))],
  [/^No shell workshop/, r => r.guns.filter(g => IW.magOf(g.p).some(q => typeof q.sh === 'object')).map(g => g.bi)],
  [/^A firing piece has no barrel/, r => r.guns.filter(g => !g.p.n).map(g => g.bi)],
  [/^A gun has no magazine/, r => r.guns.filter(g => !g.p.ammo).flatMap(g => [g.bi, ...g.barrels])],
  [/^A railgun needs rail barrels/, (r, B) => r.guns.filter(g => g.p.mixed).flatMap(g => g.barrels.filter(i => B[i].t !== id('rail')))],
  [/^A railgun has no capacitor/, r => r.guns.filter(g => g.p.rail && !g.p.capac).flatMap(g => [g.bi, ...g.barrels])],
  [/^A railgun needs batteries/, r => r.guns.filter(g => g.p.rail).map(g => g.bi)],
  [/^A \d+ mm gun is held/, (r, B) => r.guns.filter(g => g.p.want > g.p.cal).flatMap(g => [g.bi, ...(g.p.bar < g.p.want ? g.barrels.filter(i => (T[B[i].t].max || 1000) < g.p.want) : [])])],
  [/^A gun has more loader drives/, (r, B) => r.guns.filter(g => g.cluster.drive > g.cluster.load).flatMap(g => g.cluster.parts.filter(i => B[i].t === id('drive') || B[i].t === id('loader')))],
  [/^Some blocks are not attached/, (r, B) => IW.looseBlocks(B, r.grid, r.turrets)],
  [/^No command bridge|^No propeller|^No rudder|^No guns/, () => []]
];
function warnParts(text, r, B) { const q = LIST.find(q => q[0].test(text)); if (!q) return null; const pick = f => { const L = []; B.forEach((b, i) => { if (b.alive !== false && f(b, i)) L.push(i); }); return L; }; return [...new Set(q[1](r, B, pick))].filter(i => B[i] && B[i].alive !== false); }
Object.assign(IW, { warnParts });
})();
