/* Lasers: built like a cannon, from a firing piece with nothing but laser tubes in front of it (a focusing lens may go on the end), and laser pumps that touch it. findGuns in sim.js treats one as a gun, so turrets, vents, motors, gun numbers, locks and crews work as they do for cannons.
   What is different is here: it has no rounds but a beam, and the beam heats the spot it is held on. Drawing is in armview.js */
(function (root) {
'use strict';
const IW = root.IW, { T, clamp, at } = IW;
/* mw = what one pump takes out of the batteries, wide = mm of beam for each pump it can use, near + tube = metres it stays sharp, for the gun and for each metre of tube, lens = times as far with one, most = metres, whatever it is made of
   cold / hot = damage for each MJ on a fresh spot and on one that glows, soak = seconds until it does, spot = metres the beam may wander, wider = metres the hole grows by, warm / heat = degrees a second, for the laser and for each pump, wait = seconds of power it saves up after the batteries ran dry */
const LASER = { mw: 4, wide: 40, near: 150, tube: 80, lens: 1.35, most: 2400, cold: 10, hot: 100, soak: 3.5, spot: 2.2, wider: 1.5, warm: 14, heat: 16, smoke: .3, wait: 1.5, every: 4 };
const pumpsOf = p => Math.min(p.lpump || 0, Math.floor(p.cal / LASER.wide));
/* the figures of a laser, in the shape gunStats gives. base = the same gun with an ordinary shell */
function laserStats(p, base) {
  const n = pumpsOf(p), W = n * LASER.mw * 1e6, sharp = Math.min(LASER.most / 2, (LASER.near + LASER.tube * p.n) * (p.lens ? LASER.lens : 1)), g = { ...base, laser: 1, W, pumps: n, sharp, maxRange: sharp * 2, m: 0, mp: 0, k: 0, ra: 0, v0: 1e5, b: 0, f: 0, st: null, kid: null, kids: 0, frag: 0, tnt: 0, inc: 0, emp: 0, load: false, jet: 0, spall: 0, impulse: 0, push: 0, kick: 0, spread: .05, reload: .1, rounds: 1, gas: 0, clear: 1, evac: true, rot: false, rail: 0, pen: 0, pen1k: 0, v1k: 1e5 };
  g.heat = (LASER.warm + LASER.heat * n) * g.reload; g.steady = 20 + g.heat / g.reload / g.coolK; return g;
}
/* how sharp the beam is at this distance: all of it up to s.sharp, nothing at twice that */
const focus = (s, R) => clamp(2 - R / s.sharp, 0, 1);
const dps = (s, hot, armor = 100) => s.W / 1e6 * (LASER.cold + (LASER.hot - LASER.cold) * hot) * 160 / (110 + armor);
/* is there power for it? When the batteries ran dry it waits until they hold a little again */
function ready(s, g, dt) { const W = g.s.W; if (!W) return false; if (s.charge < W * dt) g.dry = true; else if (g.dry && s.charge >= Math.min(W * LASER.wait, s.pow.batts * IW.BATT * .5)) g.dry = false; return !g.dry; }
/* where the beam ends: [share of the way, what it hit]. It stops at the first thing, at the ground and at the water */
function trace(W, by, a, b) {
  let end = 1; const soil = W.land || W.isles; if (soil) end = Math.min(1, soil.hit(a, b)); if (!W.land && b[1] < 3) { const d = b[1] - a[1]; let lo = 0, hi = end; const over = f => a[1] + d * f > W.waveH(a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f); if (!over(hi)) { for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; over(m) ? lo = m : hi = m; } end = hi; } }
  let hit = null; for (const S of W.ships) { if (S === by || S.gone) continue; const h = S.raycast(a, b, null); if (h && h.t <= end && (!hit || h.t < hit.t)) hit = h; } return [hit ? hit.t : end, hit];
}
/* the hole gets wider the hotter the spot: everything round it melts, less towards the edge. -> was there anything */
function melt(S, by, H, d, G, k, skip) {
  const r = .5 + LASER.wider * H.h, c = H.l.map(Math.round), L = []; for (let x = -2; x < 3; x++) for (let y = -2; y < 3; y++) for (let z = -2; z < 3; z++) { const i = at(S.grid, c[0] + x, c[1] + y, c[2] + z); if (i < 0 || i === skip || !S.b[i].alive || S.b[i].grp >= 0) continue; const o = [c[0] + x - H.l[0], c[1] + y - H.l[1], c[2] + z - H.l[2]], a = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], w = Math.hypot(...o.map((q, n) => q - a * d[n])); if (w < r && Math.abs(a) < 2) L.push([i, w]); }
  for (const [i, w] of L) S.hurt(i, dps(G, H.h, T[S.b[i].t].armor) * k * (1 - .7 * w / r), by); return L.length > 0;
}
/* one step with the trigger held. u = the way from the gun to what it aims at: a mirror takes out the last bit of wobble */
function beam(s, g, m, u, dt) {
  const W = s.world, G = g.s, use = G.W * dt; s.charge = Math.max(0, s.charge - use); s.gunE = (s.gunE || 0) + use; g.temp += G.heat / G.reload * dt; if (g.temp > 520) g.hot = true; s.fought = W.time; if (W.time - (g.beamT || -9) > .3) { s.fired = (s.fired || 0) + 1; g.bt = 1; g.bn = 0; } g.beamT = W.time; g.bt = (g.bt || 0) + 1; g.bd = (g.bd || 0) + dt; if (g.bt < LASER.every) return; const t = g.bd; g.bt = 0; g.bd = 0;
  const a = m.tip, far = a.map((c, i) => c + u[i] * G.maxRange), [f, hit] = trace(W, s, a, far), R = f * G.maxRange, e = a.map((c, i) => c + u[i] * R); let k = focus(G, R), seen = 1; for (const c of W.smokes) { const q = [0, 1, 2].map(i => c.p[i] - a[i]), l = clamp(q[0] * u[0] + q[1] * u[1] + q[2] * u[2], 0, R); if (Math.hypot(...q.map((v, i) => v - u[i] * l)) < 20) seen *= LASER.smoke; } k *= seen;
  for (const q of W.missiles.slice()) { if (q.by.team === s.team || q.wet || q.gone) continue; const d = q.p.map((c, i) => c - a[i]), l = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; if (l > 0 && l < R + 2 && Math.hypot(...d.map((v, i) => v - u[i] * l)) < 1 + q.g.cal / 2000) W.shootDown(q, G.W / 1e6 * t * 12 * focus(G, l) * seen, s); }
  const H = g.spot || (g.spot = { S: null, l: null, h: 0, t: 0 }); if (W.time - H.t > .5) H.h = 0; H.t = W.time; const S = hit && hit.ship;
  if (S && S.team !== s.team && !S.dead) {
    const l = S.toLocal(hit.p), d = S.dirL(u), was = H.S === S ? H.l : null, o = was && l.map((c, i) => c - was[i]), along = o && o[0] * d[0] + o[1] * d[1] + o[2] * d[2], off = o ? Math.hypot(...o.map((c, i) => c - along * d[i])) : 99; /* deeper into the same hole is still the same spot */
    if (off > LASER.spot) H.h = off < LASER.spot * 3 ? H.h * .4 : 0; H.l = was && off <= LASER.spot ? l.map((c, i) => was[i] + along * d[i] + (c - was[i] - along * d[i]) * .1) : l; if (H.S !== S) s.hits = (s.hits || 0) + 1; H.S = S; H.h = Math.min(1, H.h + t / LASER.soak * Math.min(1, k * 1.5));
    const i = hit.i, b = S.b[i], D = q => dps(G, H.h, T[q.t].armor) * t * k; if (IW.burnOf(b.t) >= .8 && H.h > .25) S.light(i, 5, s); S.hurt(i, D(b), s); melt(S, s, H, d, G, t * k * .3, i);
  } else { /* straight through the hole it made: the edge goes on melting. Or it slipped off, and the spot cools */
    const O = H.S, d = O && !O.gone && !O.dead && O.dirL(u), q = d && O.toLocal(a).map((c, i) => H.l[i] - c), l = q && q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; const on = q && l > 0 && l < R + 1 && Math.hypot(...q.map((c, i) => c - l * d[i])) < LASER.spot && melt(O, s, H, d, G, t * focus(G, l) * seen * .4, -1); H.h = on ? Math.min(1, H.h + t / LASER.soak) : H.h * Math.max(0, 1 - .8 * t); if (O && (O.gone || O.dead)) { H.S = null; H.h = 0; } }
  W.events.push({ k: 'beam', ship: s, s: S || null, p: a.slice(), e, h: S ? H.h : 0, g, w: G.pumps, x: hit ? 1 : f < 1 ? 2 : 0 });
}
Object.assign(IW, { LASER, laserStats, laserFocus: focus, laserDps: dps, laserReady: ready, laserBeam: beam });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
