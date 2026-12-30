/* The red warnings of the ship report: which blocks each one is about. The shipyard lights them up while the mouse is on the warning */
(() => {
const IW = globalThis.IW, { T, DIRS } = IW, { at } = IW;
const id = k => T[k].id, CYL = id('cyl'), TURBO = id('turbo'), PROP = id('prop'), SCREW = id('screw'), CAPAC = id('capac');
// the blocks that pull hardest one way, just enough of them that moving them would put it right
const heavy = (B, pull, much) => { const L = B.map((b, i) => [i, (b.m || 0) * pull(b)]).filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]), out = []; let sum = 0; for (const [i, v] of L) { out.push(i); if ((sum += v) >= much || out.length >= 600) break; } return out; };
const gap = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z), touch = (r, B, i, f) => DIRS.some(d => { const b = B[i], j = at(r.grid, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0 && B[j].grp === b.grp && f(B[j], j); });
const stops = (r, B, L) => { const n = i => DIRS.filter(d => { const b = B[i], j = at(r.grid, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0 && B[j].grp === b.grp && (IW.FLUE(B[j].t) || IW.HOT(B[j].t)); }).length, E = L.filter(i => n(i) < 2); return E.length ? E : L; };
// of these blocks the n that are farthest from the helpers they lack: 2 cylinders too many light up 2 cylinders, not the engine
const far = (B, L, help, n) => { const H = help.map(i => B[i]), D = new Map(L.map(i => [i, Math.min(1e9, ...H.map(h => gap(h, B[i])))])); return L.slice().sort((a, b) => D.get(b) - D.get(a)).slice(0, Math.max(1, Math.ceil(n - 1e-6))); };
const kind = (B, L, ...t) => L.filter(i => t.includes(B[i].t)), CRANK = id('crank'), FBOX = id('fbox'), hub = (r, B) => i => B[i].t === FBOX || touch(r, B, i, b => b.t === CRANK);
// where a line that is joined to no engine stops: the end nearest to one
const loose = (r, B, L) => { const C = B.filter(b => IW.HUB(b.t) && b.alive !== false); return L.flatMap(n => [...n.screws, ...n.parts.filter(i => B[i].t === id('gen')), ...(C.length ? [n.parts.reduce((a, i) => { const q = i => Math.min(...C.map(c => gap(c, B[i]))); return q(i) < q(a) ? i : a; }, n.parts[0])] : [])]); };
/* [what the warning says, (report, blocks, pick) -> the blocks]. pick(test) = every block that passes. No blocks = the warning is about something that is not there at all */
const LIST = [
  [/^No engine power reaches a wheel|^A track gets no engine|^Without a transmission it has one gear/, (r, B, pick) => pick(b => b.t === 152 || b.t === 154)],
  [/^Track wheels without a track/, (r, B) => r.land.chassis.wheels.filter(w => IW.isTrackWheel(B[w.i].t) && !w.track).map(w => w.i)],
  [/^A track has no track drive|^Only one track/, (r, B) => r.land.chassis.tracks.filter(t => !t.drive || r.land.chassis.tracks.length === 1).flatMap(t => t.wheels.map(w => w.i))],
  [/^A wheel has nothing on its inner side/, r => r.land.chassis.wheels.filter(w => !w.mount).map(w => w.i)],
  [/^A wheel points across/, r => r.land.chassis.wheels.filter(w => w.along !== 2).map(w => w.i)],
  [/^Its weight is not between|^Tall and narrow/, (r, B) => heavy(B, b => b.y - r.com[1], r.mass * .3)],
  [/^The wheels carry too much|^Nothing steers|^The hull is lower than/, r => r.land.chassis.wheels.map(w => w.i)],
  [/^The suspension is too soft/, (r, B, pick) => pick(b => b.t === 156)],
  [/^Two wheels are too close/, r => { const L = r.land.chassis.wheels; return L.filter(w => L.some(q => q !== w && q.x === w.x && q.y === w.y && Math.abs(q.z - w.z) < q.R + w.R - .03)).map(w => w.i); }],
  [/^Too heavy to float/, (r, B) => heavy(B, b => b.m > 1025 * T[b.t].vol ? 1 : 0, -r.reserve * r.mass)],
  [/^No engine power reaches the rotor/, (r, B) => { const L = r.power.lines.filter(n => n.P < 1 && n.parts.some(i => B[i].t === 160)); return [...loose(r, B, L), ...L.flatMap(n => kind(B, n.parts, 160))]; }],
  [/^A rotor gets no engine|^Too heavy for its rotor|^Its weight is not under the rotor/, (r, B, pick) => pick(b => b.t === 160)],
  [/^No engine power reaches the tail rotor/, (r, B) => { const L = r.power.lines.filter(n => n.P < 1 && n.parts.some(i => B[i].t === 161)); return [...loose(r, B, L), ...L.flatMap(n => kind(B, n.parts, 161))]; }],
  [/^It will spin round/, (r, B, pick) => { const L = pick(b => b.t === 161); return L.length ? L : pick(b => b.t === 160); }],
  [/^Top-heavy/, (r, B) => heavy(B, b => b.y - r.com[1], r.mass * Math.max(.1, .3 - r.gm))],
  [/^Weight is too far/, (r, B) => { const s = Math.sign(r.com[2] - r.cob[2]); return heavy(B, b => (b.z - r.cob[2]) * s, r.mass * Math.abs(r.com[2] - r.cob[2])); }],
  [/^Weight is off centre/, (r, B) => { const s = Math.sign(r.com[0] - r.cob[0]); return heavy(B, b => (b.x - r.cob[0]) * s, r.mass * Math.abs(r.com[0] - r.cob[0])); }],
  [/^A shaft propeller is not joined/, (r, B) => loose(r, B, r.power.lines.filter(n => n.screws.length && !n.eng.size))],
  [/^A generator is not joined/, (r, B) => loose(r, B, r.power.lines.filter(n => n.gens && !n.eng.size))],
  [/^The electric propellers get no power/, (r, B, pick) => pick(b => b.t === PROP)],
  [/^Nothing charges the batteries/, (r, B, pick) => pick(b => b.t === id('batt'))],
  [/^Every propeller only turns|^No engine to turn/, (r, B, pick) => pick(b => b.t === PROP || b.t === SCREW)],
  [/^The engine has no cylinder/, (r, B) => r.power.list.filter(e => !e.cyl && !e.steam).flatMap(e => kind(B, e.parts, CRANK))],
  [/^An engine has more than 3 turbochargers/, (r, B) => r.power.list.filter(e => e.most).flatMap(e => e.parts.filter(i => B[i].t === (e.turbo > e.cyl * 3 ? TURBO : id('inj'))))],
  [/^An engine needs more fuel injectors/, (r, B) => r.power.list.filter(e => e.short).flatMap(e => far(B, kind(B, e.parts, CYL).filter(hub(r, B)), kind(B, e.parts, id('inj')), e.short))],
  [/^An engine overheats/, (r, B) => r.power.list.filter(e => e.cool < .98).flatMap(e => { const C = kind(B, e.parts, CYL).filter(hub(r, B)), R = kind(B, e.parts, id('rad')); /* the cylinders that stay hot, and radiators with no free side */ return [...far(B, C, R, C.length * (1 - e.cool)), ...R.filter(i => !DIRS.some(d => at(r.grid, B[i].x + d[0], B[i].y + d[1], B[i].z + d[2]) < 0))]; })],
  [/^A cylinder does not touch/, (r, B, pick) => { const g = r.grid, L = new Set(r.power.list.filter(e => e.idle).flatMap(e => e.parts)); return pick((b, i) => b.t === CYL && L.has(i) && !DIRS.some(d => { const j = at(g, b.x + d[0], b.y + d[1], b.z + d[2]); return j >= 0 && B[j].t === id('crank') && B[j].grp === b.grp; })); }],
  [/^A firebox has no boiler/, (r, B) => r.power.list.filter(e => e.steam && !e.boil).flatMap(e => kind(B, e.parts, FBOX))],
  [/^A steam plant has no turbine/, (r, B) => r.power.list.filter(e => e.steam && !e.can).flatMap(e => kind(B, e.parts, id('boiler')))],
  [/^The steam plant makes no power/, (r, B) => r.power.list.filter(e => e.steam && !e.mw).flatMap(e => e.parts)],
  [/^A boiler stays cold/, (r, B) => r.power.list.filter(e => e.cold).flatMap(e => { const L = kind(B, e.parts, id('boiler')), hot = new Set(), st = kind(B, e.parts, FBOX); while (st.length) { const b = B[st.pop()]; for (const d of DIRS) { const j = at(r.grid, b.x + d[0], b.y + d[1], b.z + d[2]); if (j >= 0 && B[j].t === id('boiler') && B[j].grp === b.grp && !hot.has(j)) { hot.add(j); st.push(j); } } } return L.filter(i => !hot.has(i)); })],
  [/^A steam plant needs more condensers/, (r, B) => r.power.list.filter(e => e.steam && e.can && e.wet < .99).flatMap(e => kind(B, e.parts, id('sturb'), id('spist')))],
  [/^Steam parts need a firebox/, (r, B, pick) => pick(b => T[b.t].stm)],
  [/^Engine parts need a crankcase/, (r, B, pick) => pick(b => T[b.t].eng)],
  [/^Not enough fuel tanks/, (r, B, pick) => { const F = pick(b => b.t === id('fuel')); return F.length ? F : [...pick(b => b.t === id('engine')), ...r.power.list.flatMap(e => kind(B, e.parts, CRANK, FBOX))]; }],
  [/^Not enough funnels/, (r, B, pick) => pick(b => b.t === id('engine') || b.t === id('funnel'))],
  [/^An engine (has no exhaust|needs more exhaust)/, (r, B) => { const none = r.power.list.some(e => e.mw > 0 && e.vent < .01); return r.power.list.filter(e => e.mw > 0 && (none ? e.vent < .01 : e.vent < 1)).flatMap(e => { const H = kind(B, e.parts, CYL, FBOX).filter(hub(r, B)), dead = e.runs.filter(q => !q.outs.length).flatMap(q => q.wet.length ? q.wet : q.shut.length ? q.shut : stops(r, B, q.parts)); /* pipes that lead nowhere: where they stop */ if (dead.length) return dead; const bare = H.filter(i => !touch(r, B, i, b => IW.FLUE(b.t))); return none ? H : far(B, bare.length ? bare : H, e.runs.flatMap(q => q.parts), H.length * (1 - e.vent)); }); }],
  [/^A propeller is above/, (r, B, pick) => pick(b => (b.t === PROP || b.t === SCREW) && b.y > r.waterline)],
  [/^An upright propeller/, (r, B, pick) => pick(b => IW.lifts(b))],
  [/^Too many welder/, (r, B, pick) => pick(b => b.t === id('weld'))],
  [/^Too many ammo/, (r, B, pick) => pick(b => b.t === id('mkammo'))],
  [/^Too many fuel/, (r, B, pick) => pick(b => b.t === id('mkfuel'))],
  [/^The ammo converter/, (r, B, pick) => pick(b => b.t === id('mkammo'))],
  [/^The fuel converter/, (r, B, pick) => pick(b => b.t === id('mkfuel'))],
  [/^A large launcher needs a full/, r => r.launchers.half],
  [/^A launcher has no launch tube/, r => r.launchers.filter(l => !l.n).map(l => l.bi)],
  [/does not fit its/, r => r.launchers.filter(l => l.n && l.long && !l.hang).flatMap(l => [l.bi, ...l.tubes])],
  [/^Torpedoes cannot be launched/, r => r.launchers.filter(l => l.g.k && l.dir === 4).flatMap(l => [l.bi, ...l.tubes])],
  [/^A bomb mount holds/, r => r.launchers.filter(l => l.heavy).map(l => l.bi)],
  [/^A bomb bay is too short/, r => r.launchers.filter(l => l.bay && l.long).flatMap(l => l.c.parts)],
  [/^Something is in the way under/, r => r.launchers.filter(l => l.hang).flatMap(l => l.under.map(q => at(r.grid, ...q)).filter(i => i >= 0))],
  [/^A naval mine layer only/, (r, B, pick) => pick(b => T[b.t].dev && T[b.t].big)],
  [/^A ram spike has/, (r, B, pick) => pick(b => { const d = DIRS[b.r || 0]; return T[b.t].ram && at(r.grid, b.x + d[0], b.y + d[1], b.z + d[2]) >= 0; })],
  [/^Turned the wrong way/, (r, B, pick) => pick(b => IW.idleWay(b))],
  [/^A hedgehog only/, (r, B, pick) => pick(b => T[b.t].dev === 'hog')],
  [/^A grapple hook has no winch/, (r, B, pick) => pick(b => T[b.t].dev === 'hook')],
  [/^Homing missiles and bombs need/, r => r.launchers.filter(l => l.g.s.g === 1 && !l.g.k).map(l => l.bi)],
  [/^Homing torpedoes need/, (r, B, pick) => { const S = pick(b => b.t === id('sonar')); return S.length ? S : r.launchers.filter(l => l.g.s.g === 1 && l.g.k).map(l => l.bi); }],
  [/^Laser guided missiles and bombs need/, (r, B, pick) => { const S = pick(b => b.t === id('glaser')); return S.length ? S : r.launchers.filter(l => l.g.s.g === 3).map(l => l.bi); }],
  [/^A missile launcher opens below/, r => r.launchers.filter(l => !l.hang && !l.g.k && l.grp < 0 && l.y + (l.dir === 4 ? l.n : 0) < r.waterline).flatMap(l => [l.bi, ...l.tubes])],
  [/^The defence radar has nothing/, (r, B, pick) => pick(b => b.t === id('dradar'))],
  [/^The defence computer/, (r, B, pick) => pick(b => b.t === id('dcomp'))],
  [/^No shell workshop/, r => r.guns.filter(g => IW.magOf(g.p).some(q => typeof q.sh === 'object')).map(g => g.bi)],
  [/^A firing piece has no barrel/, r => r.guns.filter(g => !g.p.n).map(g => g.bi)],
  [/^A gun has no magazine/, r => r.guns.filter(g => !g.p.ammo).map(g => g.bi)],
  [/^A railgun needs rail barrels/, (r, B) => r.guns.filter(g => g.p.mixed).flatMap(g => g.barrels.filter(i => B[i].t !== id('rail')))],
  [/^A laser needs laser tubes/, r => r.guns.filter(g => g.p.lmix).map(g => g.bi)],
  [/^A laser has no laser pump/, r => r.guns.filter(g => g.p.laser && !g.p.lpump).map(g => g.bi)],
  [/^A laser needs batteries/, r => r.guns.filter(g => g.p.laser).map(g => g.bi)],
  [/^A laser has more pumps/, (r, B) => r.guns.filter(g => g.p.laser && g.p.lpump > g.s.pumps).flatMap(g => g.cluster.parts.filter(i => B[i].t === 304))],
  [/^A laser cannot work with/, (r, B) => r.guns.filter(g => g.p.laser).flatMap(g => g.cluster.parts.filter(i => B[i].t === 70))],
  [/^A cluster dispenser only/, (r, B, pick) => pick(b => T[b.t].dev === 'clus')],
  [/^A railgun has no capacitor/, r => r.guns.filter(g => g.p.rail && !g.p.capac).map(g => g.bi)],
  [/^A railgun needs batteries/, r => r.guns.filter(g => g.p.rail).map(g => g.bi)],
  [/^A \d+ mm gun is held/, (r, B) => r.guns.filter(g => g.p.want > g.p.cal).flatMap(g => [g.bi, ...(g.p.bar < g.p.want ? g.barrels.filter(i => (T[B[i].t].max || 1000) < g.p.want) : [])])],
  [/^A gun has more loader drives/, (r, B) => r.guns.filter(g => g.cluster.drive > g.cluster.load).flatMap(g => far(B, kind(B, g.cluster.parts, id('drive')), kind(B, g.cluster.parts, id('loader')), g.cluster.drive - g.cluster.load))],
  [/^Some blocks are not attached/, (r, B) => IW.looseBlocks(B, r.grid, r.turrets)],
  [/^No command bridge|^No propeller|^No rudder|^No guns/, () => []]
];
function warnParts(text, r, B) { const q = LIST.find(q => q[0].test(text)); if (!q) return null; const pick = f => { const L = []; B.forEach((b, i) => { if (b.alive !== false && f(b, i)) L.push(i); }); return L; }; return [...new Set(q[1](r, B, pick))].filter(i => B[i] && B[i].alive !== false); }
Object.assign(IW, { warnParts });
})();
