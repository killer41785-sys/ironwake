// Short ship codes for sharing ("IW2:"). The ship is written as a grid of cells, each guessed from the cells round it
// (the other side of the ship, the slice behind, the row below, the block beside), so a hull costs almost nothing.
// Whole-number maths only: every browser must read what another one wrote. Saves and co-op still use IW.pack.
(() => {
const IW = window.IW, HEAD = 'IW2:', bad = () => Error('This ship code is damaged or not complete');
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), text = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const sumOf = u => { let a = 1, b = 0; for (const v of u) { a = (a + v) % 65521; b = (b + a) % 65521; } return (a ^ b * 7) & 65535; };

const same = d => JSON.stringify([d.name, d.fc || 0, d.blocks.map(b => JSON.stringify(b)).sort()]);

// one bit at a time, by a chance out of 65536 kept for every situation it has met
class Coder {
  constructor(src) { this.src = src; this.at = 0; this.lo = 0; this.hi = 0xffffffff; this.out = []; this.p = new Map(); if (src) { this.v = 0; for (let i = 0; i < 4; i++) this.v = (this.v * 256 + this.next()) >>> 0; } }
  next() { if (this.at > this.src.length + 8) throw bad(); return this.src[this.at++] || 0; }
  bit(keys, b) {
    let sum = 0, w = 0; const L = keys.map(k => { let e = this.p.get(k); if (!e) this.p.set(k, e = [32768, 0]); const q = 1 + e[1] * e[1]; sum += e[0] * q; w += q; return e; });
    const p = Math.max(48, Math.min(65488, Math.floor(sum / w))), mid = this.lo + Math.floor((this.hi - this.lo) / 65536) * p;
    if (this.src) b = this.v <= mid ? 1 : 0;
    if (b) this.hi = mid; else this.lo = mid + 1;
    for (const e of L) { const n = e[1] + 1.5; e[0] = b ? e[0] + Math.floor((65535 - e[0]) / n) : e[0] - Math.floor(e[0] / n); if (e[1] < 30) e[1]++; }
    while (((this.lo ^ this.hi) >>> 24) === 0) { if (this.src) this.v = ((this.v << 8) | this.next()) >>> 0; else this.out.push(this.lo >>> 24); this.lo = (this.lo << 8) >>> 0; this.hi = ((this.hi << 8) | 255) >>> 0; }
    return b;
  }
  num(tag, bits, v) { let n = 1; for (let i = bits - 1; i >= 0; i--) n = n * 2 + this.bit([tag + n], v >> i & 1); return n - (1 << bits); }
  end() { for (let i = 3; i >= 0; i--) { this.out.push(this.lo >>> 24); this.lo = (this.lo << 8) >>> 0; if (i === 3) { this.out[this.out.length - 1]++; break; } } return Uint8Array.from(this.out); }
}

// the grid, read or written by the same steps: C has a source when reading, g holds the cells when writing
const cells = (C, g, box, K) => {
  const [X, Y, Z] = box, at = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= X ? 0 : g[(z * Y + y) * X + x], kb = 32 - Math.clz32(K);
  for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
    const i = (z * Y + y) * X + x, m = X - 1 - x, side = x > m ? 1 : 0, back = at(x, y, z - 1), low = at(x, y - 1, z), left = at(x - 1, y, z), far = side ? g[(z * Y + y) * X + m] : 0, back2 = at(x, y, z - 2), v = g[i];
    const guess = side ? [far, back, left, low] : [back, low, left, back2], seen = []; let got = -1;
    for (let j = 0; j < 4 && got < 0; j++) { const q = guess[j]; if (seen.includes(q)) continue; seen.push(q);
      const e = (back === low) * 1 + (back === left) * 2 + (low === left) * 4 + (back === back2) * 8 + (far === back) * 16 * side, tag = side * 4 + j;
      if (C.bit([`a${tag},${e},${q ? 1 : 0}`, `b${tag},${q},${back},${left}`, `c${tag},${back},${low},${left},${side ? far : back2}`, `d${tag},${y},${side ? m : x},${q}`], v === q ? 1 : 0)) got = q; }
    if (got < 0) got = C.num('n', kb, v); if (got > K) throw bad(); g[i] = got;
  }
};

IW.shortCode = d => {
  const u = bytes(IW.pack(d)), head = bytes(IW.pack({ ...d, blocks: [] })), kinds = new Map(), L = d.blocks.map(b => { const r = bytes(IW.pack({ name: 'x', blocks: [{ ...b, x: 0, y: 0, z: 0 }] })).subarray(3), k = r[0] + ',' + r.subarray(4).join(); if (!kinds.has(k)) kinds.set(k, kinds.size + 1); return [b.x, b.y, b.z, kinds.get(k)]; });
  const lo = [0, 1, 2].map(i => L.reduce((a, b) => Math.min(a, b[i]), 1e9)), box = [0, 1, 2].map(i => L.reduce((a, b) => Math.max(a, b[i]), -1e9) - lo[i] + 1), g = new Uint16Array(box[0] * box[1] * box[2]);
  for (const [x, y, z, k] of L) g[((z - lo[2]) * box[1] + y - lo[1]) * box[0] + x - lo[0]] = k;
  const C = new Coder(), rec = [...kinds.keys()].map(k => k.split(',').map(Number)); C.num('h', 8, head.length); for (const v of head) C.num('H', 8, v);
  for (const v of [L.length, kinds.size, ...lo.map(v => v + 512), ...box]) C.num('s', 16, v);
  for (const r of rec) { C.num('l', 8, r.length); r.forEach((v, i) => C.num('r' + Math.min(i, 9) + ',', 8, v)); }
  cells(C, g, box, kinds.size); const z = C.end(), sum = sumOf(z), all = new Uint8Array(z.length + 2); all[0] = sum >> 8; all[1] = sum & 255; all.set(z, 2);
  const code = HEAD + text(all).replace(/=+$/, ''); return same(IW.readCode(code)) === same(IW.unpack(text(u))) ? code : null; // null: not the same ship again, so the caller shares the longer kind
};
IW.readCode = t => {
  t = t.replace(/\s/g, ''); if (!t.startsWith(HEAD)) return IW.unpack(t); if (t.length > 2e5) throw Error('This ship code is too long'); let u; try { u = bytes(t.slice(4)); } catch (e) { throw bad(); }
  const z = u.subarray(2); if (u.length < 8 || sumOf(z) !== (u[0] << 8 | u[1])) throw bad();
  const C = new Coder(z), head = []; for (let n = C.num('h', 8); n > 0; n--) head.push(C.num('H', 8)); const s = []; for (let i = 0; i < 8; i++) s.push(C.num('s', 16)); const [n, K, lx, ly, lz, ...box] = s, lo = [lx - 512, ly - 512, lz - 512];
  if (!n || !K || K > n || !IW.inGrid(...lo) || !IW.inGrid(...lo.map((v, i) => v + box[i] - 1))) throw bad();
  const rec = []; for (let i = 0; i < K; i++) { const r = []; for (let j = C.num('l', 8); j > 0; j--) r.push(C.num('r' + Math.min(r.length, 9) + ',', 8)); rec.push(r); }
  const g = new Uint16Array(box[0] * box[1] * box[2]), o = [IW.OX, IW.OZ]; cells(C, g, box, K); const a = [...head]; let m = 0;
  for (let i = 0; i < g.length; i++) if (g[i]) { const r = rec[g[i] - 1], w = Math.floor(i / box[0]); m++; a.push(r[0], i % box[0] + lo[0] + o[0], w % box[1] + lo[1], Math.floor(w / box[1]) + lo[2] + o[1]); for (let j = 1; j < r.length; j++) a.push(r[j]); }
  if (m !== n) throw bad(); return IW.unpack(text(Uint8Array.from(a)));
};
})();
