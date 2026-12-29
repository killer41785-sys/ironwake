/* Docking at a port's pier: which berth is free, how a ship is pulled in, held and let go. No graphics in here. A docked ship has s.dock = {side, l, turn, st, t, sv}.
   side = 1 or -1 (which side of the pier), l = metres from the shore end to the middle of the ship, turn = 1 when its bow points to the shore, st = 'in' (being pulled in), 'tied' or 'off' (being pushed away), sv = what is being loaded */
(function (G) {
'use strict';
const IW = G.IW, { clamp } = IW, P = IW.PIER;
const BERTHS = [168, 124, 80], GAP = 2.5, FAST = 5, WAY = 6; // where the middle of a berth lies, metres between hull and pier, m/s you may do at most, and m/s a ship is pulled with
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const size = s => { const b = s.box; return { hl: (b[5] - b[2]) / 2, hw: (b[3] - b[0]) / 2, cx: (b[0] + b[3]) / 2, cz: (b[2] + b[5]) / 2, deep: s.wl0 ? Math.max(1.5, s.wl0 - b[1]) : 4 }; };
const local = (o, x, z) => { const a = x - o.root[0], b = z - o.root[1]; return [a * o.dir[1] - b * o.dir[0], a * o.dir[0] + b * o.dir[1]]; }; // [metres to the side of the pier, metres along it]
const world = (o, q, l) => [o.root[0] + o.dir[1] * q + o.dir[0] * l, o.root[1] - o.dir[0] * q + o.dir[1] * l];
const heading = s => Math.atan2(s.R[2], s.R[8]), nameOf = d => { const i = BERTHS.reduce((a, l, i) => Math.abs(l - d.l) < Math.abs(BERTHS[a] - d.l) ? i : a, 0); return (d.side > 0 ? 1 : 4) + 2 - i; }; // berths 1 to 3 on one side, 4 to 6 on the other, counted from the shore
function berthFor(o, s, taken) { // the free place nearest to a ship, or null. taken = [[side, l, half length]] of the others
  const z = size(s), [q, l] = local(o, s.pos[0], s.pos[2]), near = q >= 0 ? 1 : -1, low = 20 + (z.deep + 2) / .16 + z.hl; let best = null; for (const side of [near, -near]) { const T = taken.filter(t => t[0] === side), L = BERTHS.map(b => Math.max(b, low)); for (const t of T) { const e = t[1] + t[2] + z.hl + 5; if (e - z.hl < P.len - 12) L.push(Math.max(e, low)); }
    for (const c of L) { if (T.some(t => Math.abs(t[1] - c) < t[2] + z.hl + 4)) continue; const d = Math.abs(c - l) + (side === near ? 0 : 60); if (!best || d < best.d) best = { side, l: c, d }; } if (best) break; }
  return best && { side: best.side, l: best.l, turn: Math.abs(wrap(heading(s) - o.port)) > Math.PI / 2 ? 1 : 0, hl: z.hl }; }
const taken = (ships, s) => ships.filter(q => q !== s && q.dock && q.dock.st !== 'off' && !q.dead && !q.gone).map(q => [q.dock.side, q.dock.l, size(q).hl]);
const beside = s => P.w + size(s).hw + GAP; // from the middle of the pier to the middle of the ship
function middle(s) { const z = size(s), a = z.cx - s.com[0], b = z.cz - s.com[2]; return [s.pos[0] + s.R[0] * a + s.R[2] * b, s.pos[2] + s.R[6] * a + s.R[8] * b]; }
function put(o, s) { // straight into its berth, without the way there
  const d = s.dock, h = wrap(o.port + (d.turn ? Math.PI : 0)), c = world(o, d.side * beside(s), d.l); s.q = [0, Math.sin(h / 2), 0, Math.cos(h / 2)]; IW.qmat(s.q, s.R); const m = middle(s); s.pos[0] += c[0] - m[0]; s.pos[2] += c[1] - m[1]; s.vel = [0, 0, 0]; s.w = [0, 0, 0]; s.thr = 0; d.st = 'tied'; d.t = 0; }
function haul(o, s, dt) { // every step: the ropes, or the tugs. Up and down, rolling and pitching stay with the sea -> 'tied' when it has just come alongside, 'lost' when it is not there any more
  const d = s.dock, z = size(s), m = middle(s), [q, l] = local(o, m[0], m[1]), side = beside(s), away = q * d.side; d.t += dt; let vq, vl, turn = 0, k = 1.5;
  if (d.st === 'off') { if (d.t > 5 || away > side + 9) { s.dock = null; return ''; } vq = 2.4; vl = 0; }
  else { const e = wrap(o.port + (d.turn ? Math.PI : 0) - heading(s)), dl = d.l - l; if (d.st === 'tied') { if (Math.abs(dl) > 25 || Math.abs(away - side) > 25) { s.dock = null; return 'lost'; } vl = dl * .8; vq = (side - away) * .8; turn = e * .8; k = 5; }
    else { if (d.t > 150) { s.dock = null; return 'lost'; } const room = P.w + z.hl * Math.abs(Math.sin(e)) + z.hw * Math.abs(Math.cos(e)) + GAP + 1.5, far = Math.abs(dl) > 3 || Math.abs(e) > .08, want = far ? Math.max(room, side + 26) : side; vq = clamp((want - away) * .4, -WAY, WAY); if (!far) vq = clamp(vq, -2.8, WAY); vl = away > room - 6 || l > P.len + z.hl + 6 ? clamp(dl * .35, -WAY, WAY) : 0; if (away < room - 4 && l < P.len + z.hl + 6 && away < 0) { vq = 0; vl = WAY; } /* on the wrong side: round the end first */ turn = clamp(e * .4, -.14, .14); if (!far && Math.abs(away - side) < .7 && Math.abs(e) < .04) { d.st = 'tied'; d.t = 0; return 'tied'; } } s.w[1] += (turn - s.w[1]) * Math.min(1, dt * k * 2); }
  const x = o.dir[1] * d.side * vq + o.dir[0] * vl, y = -o.dir[0] * d.side * vq + o.dir[1] * vl, f = Math.min(1, dt * k); s.vel[0] += (x - s.vel[0]) * f; s.vel[2] += (y - s.vel[2]) * f; return ''; }
Object.assign(IW, { berthFor, berthName: nameOf, berthsTaken: taken, dockPut: put, dockHaul: haul, DOCKFAST: FAST, BERTHS, dockPlace: world, dockLocal: local, dockBeside: beside });
if (typeof module !== 'undefined') module.exports = IW;
})(typeof globalThis !== 'undefined' ? globalThis : this);
