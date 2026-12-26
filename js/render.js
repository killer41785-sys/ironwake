/* Ironwake graphics: ships, sea, sky, dock, smoke and sound. Reads the simulation, never changes it. */
{
const IW = globalThis.IW, { T, DIRS, WEDGES, WAVES, PAINTS, inGrid, cid } = IW;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion, C3 = THREE.Color;
const FOG = new C3('#bfc9c9'), SUN = new V3(-.55, .42, .5).normalize();

/* ---------- textures ---------- */
const tex = (draw, s = 128) => { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'); draw(g, s); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const speck = (g, s, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; const w = 2 + Math.random() * 14; g.fillRect(Math.random() * s, Math.random() * s, w, 1 + Math.random() * 3); } };
/* hull textures run on from block to block, so they have no edges of their own: hullMat draws those where a piece ends */
const wrapped = (g, s, x, y, w, h) => { for (const a of [0, -s]) for (const b of [0, -s]) g.fillRect(x + a, y + b, w, h); };
const skin = (n, a, streak) => { const t = tex((g, s) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, s, s); for (let i = 0; i < 60; i++) { const r = 30 + Math.random() * 90, x = Math.random() * s, y = Math.random() * s, v = Math.random() < .5 ? 0 : 255; for (const p of [0, -s, s]) for (const q of [0, -s, s]) { const h = g.createRadialGradient(x + p, y + q, 0, x + p, y + q, r); h.addColorStop(0, `rgba(${v},${v},${v},${a * .8})`); h.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = h; g.fillRect(x + p - r, y + q - r, 2 * r, 2 * r); } } for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; wrapped(g, s, Math.random() * s, Math.random() * s, 1 + Math.random() * 9, 1 + Math.random() * 2); } for (let i = 0; i < streak; i++) { g.fillStyle = `rgba(70,45,30,${Math.random() * .07})`; wrapped(g, s, Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 20 + Math.random() * 90); } }, 512); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const TX = {
  wood: tex((g, s) => { g.fillStyle = '#e8ddcc'; g.fillRect(0, 0, s, s); for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(90,50,20,${.06 + Math.random() * .14})`; g.fillRect(0, i * s / 4, s, s / 4); g.fillStyle = 'rgba(40,20,5,.5)'; g.fillRect(0, i * s / 4, s, 2); for (let k = 0; k < 7; k++) { g.fillStyle = 'rgba(80,40,10,.13)'; g.fillRect(0, i * s / 4 + Math.random() * s / 4, s, 1); } } }),
  alloy: skin(1600, .04, 40), steel: skin(2200, .05, 160), armor: skin(2600, .07, 90), cork: skin(9000, .2, 0),
  cabin: tex((g, s) => { g.fillStyle = '#f0f0ec'; g.fillRect(0, 0, s, s); speck(g, s, 60, .05); g.fillStyle = '#6b7072'; g.beginPath(); g.arc(s / 2, s * .42, 21, 0, 7); g.fill(); g.fillStyle = '#1d2a2e'; g.beginPath(); g.arc(s / 2, s * .42, 15, 0, 7); g.fill(); g.fillStyle = 'rgba(200,230,235,.5)'; g.beginPath(); g.arc(s / 2 - 5, s * .42 - 5, 5, 0, 7); g.fill(); })
};

/* ---------- block shapes ---------- */
function merge(parts) { // [geometry, colour] list -> one coloured geometry
  const P = [], N = [], U = [], C = []; for (const [g0, col] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, c = new C3(col), n = g.attributes.position.count; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); U.push(...(g.attributes.uv ? g.attributes.uv.array : new Array(n * 2).fill(0))); for (let i = 0; i < n; i++) C.push(c.r, c.g, c.b); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return o;
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cylY = (r, h, x = 0, y = 0, z = 0, r2 = r, n = 14) => new THREE.CylinderGeometry(r2, r, h, n).translate(x, y, z);
const cylZ = (r, h, x = 0, y = 0, z = 0, n = 14) => new THREE.CylinderGeometry(r, r, h, n).rotateX(Math.PI / 2).translate(x, y, z);
const cylX = (r, h, x = 0, y = 0, z = 0, n = 12) => new THREE.CylinderGeometry(r, r, h, n).rotateZ(Math.PI / 2).translate(x, y, z);
const cube = new THREE.BoxGeometry(1, 1, 1);
const wedgeGeo = (() => { // solid toward +z (d1) and -y (d2)
  const a = [-.5, -.5, -.5], b = [.5, -.5, -.5], c = [.5, -.5, .5], d = [-.5, -.5, .5], e = [.5, .5, .5], f = [-.5, .5, .5]; const t = [], u = [], q = (p, uv) => { t.push(...p.flat()); u.push(...uv); };
  q([a, f, e, a, e, b], [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0]); q([a, b, c, a, c, d], [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]); q([d, c, e, d, e, f], [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]); q([b, e, c], [0, 0, 1, 1, 1, 0]); q([a, d, f], [0, 0, 1, 0, 1, 1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g; })();
const S = '#5d666a', K = '#23282a', L = '#a9b0ae', R = '#b3261a', Y = '#c79a2b';
const SHAPES = {
  bridge: [[box(1, 1, 1), '#c9cdc6'], [box(1.03, .3, 1.03, 0, .16), '#16272d'], [box(1.1, .08, 1.1, 0, .46), S], [box(.04, .3, 1.05, .17, .16), '#c9cdc6'], [box(.04, .3, 1.05, -.17, .16), '#c9cdc6'], [box(1.05, .3, .04, 0, .16, .2), '#c9cdc6'], [box(1.05, .3, .04, 0, .16, -.2), '#c9cdc6']],
  engine: [[box(.96, .55, .96, 0, -.2), '#45564e'], [box(.5, .25, .9, 0, .18), '#5f746a'], ...[-.3, 0, .3].flatMap(z => [[cylY(.13, .3, .24, .25, z), L], [cylY(.13, .3, -.24, .25, z), L]]), [cylZ(.07, 1, 0, .4), R]],
  fuel: [[cylZ(.45, .98, 0, 0, 0, 18), '#8a8f8a'], [box(1, .12, 1, 0, -.44), K], [cylZ(.465, .08, 0, 0, .28, 18), R], [cylZ(.465, .08, 0, 0, -.28, 18), R]],
  funnel: [[cylY(.46, 1, 0, 0, 0, .43, 18), '#767e7e'], [cylY(.47, .22, 0, .39, 0, .45, 18), K], [cylY(.3, .02, 0, .505, 0, .3, 18), '#050505']],
  prop: [[cylZ(.13, .7, 0, 0, .15), S], [cylZ(.17, .3, 0, 0, -.3), '#a57a35'], ...[0, 1, 2, 3].map(i => [box(.3, .62, .07, 0, .33).rotateY(.6).rotateZ(i * Math.PI / 2).translate(0, 0, -.3), '#b98a3e']), [box(.12, .5, .4, 0, .3, .2), S]],
  rudder: [[box(.14, 1, .8, 0, 0, -.08), '#6b2a24'], [cylY(.08, 1.02, 0, 0, .3), K]],
  pump: [[box(.8, .5, .8, 0, -.25), '#3f5d63'], [cylX(.24, .8, 0, .12), '#55767d'], [cylY(.09, .5, .3, .25, .3), R]],
  breech: [[box(.94, .9, .96, 0, -.03), '#4a5255'], [box(.6, .6, .3, 0, 0, -.42), '#7a8385'], [box(.98, .1, .98, 0, .3), K], [cylX(.1, 1, 0, 0, -.25), R]],
  barrel: [[cylZ(.16, 1), '#555e61']], brake: [[cylZ(.16, 1), '#555e61'], [cylZ(.25, .6, 0, 0, .1), K]],
  light: [[cylZ(.09, 1), '#7d888b'], [cylZ(.12, .06, 0, 0, .3), K]], heavy: [[cylZ(.27, 1), '#454e51'], [cylZ(.32, .14, 0, 0, -.3), '#5d676a'], [cylZ(.32, .14, 0, 0, .3), '#5d676a']],
  jacket: [[cylZ(.14, 1), '#555e61'], [cylZ(.27, .84), '#4f7f8f'], ...[-.42, 0, .42].map(z => [cylZ(.3, .06, 0, 0, z), S]), [cylY(.05, .2, 0, .32, .25), R]],
  evac: [[cylZ(.16, 1), '#555e61'], [cylZ(.32, .56), '#8a9497'], [new THREE.CylinderGeometry(.16, .32, .16, 14).rotateX(Math.PI / 2).translate(0, 0, .36), '#6d777a'], [new THREE.CylinderGeometry(.32, .16, .16, 14).rotateX(Math.PI / 2).translate(0, 0, -.36), '#6d777a']],
  boost: [[cylZ(.16, 1), '#555e61'], [new THREE.CylinderGeometry(.36, .17, .5, 16).rotateX(Math.PI / 2).translate(0, 0, .22), K], [cylZ(.37, .06, 0, 0, .47), Y]],
  rotary: [[cylZ(.44, .22, 0, 0, -.36, 20), K], [cylZ(.44, .1, 0, 0, .4, 20), S], ...[0, 1, 2, 3, 4, 5].map(i => [cylZ(.09, 1, .29 * Math.cos(i * 1.0472), .29 * Math.sin(i * 1.0472), 0, 10), '#6d777a']), [cylZ(.1, .96), R]],
  chamber: [[box(.98, .98, .98), '#3f484b'], [cylZ(.36, 1.02, 0, 0, 0, 20), '#7a8385'], [cylZ(.24, 1.04, 0, 0, 0, 20), K], ...[[.38, .38], [-.38, .38], [.38, -.38], [-.38, -.38]].map(([x, y]) => [cylZ(.07, 1.05, x, y, 0, 6), Y])],
  shop: [[box(.98, .5, .98, 0, -.24), '#5a4a34'], [box(1, .07, 1, 0, .03), '#8c7450'], [cylZ(.13, .5, -.28, .19, 0, 14), Y], [cylZ(.13, .5, .02, .19, 0, 14), Y], [new THREE.ConeGeometry(.13, .22, 14).rotateX(-Math.PI / 2).translate(-.28, .19, -.36), '#8f2f22'], [new THREE.ConeGeometry(.13, .22, 14).rotateX(-Math.PI / 2).translate(.02, .19, -.36), S], [box(.24, .34, .3, .34, .23, .2), '#3f6b4f'], [cylY(.05, .22, .34, .16, -.14), S]],
  drive: [[box(.96, .2, .96, 0, -.4), K], [cylX(.34, .7, .06, 0, 0, 18), '#3f6b4f'], [cylX(.38, .1, -.32, 0, 0, 18), S], [cylX(.12, .98), S], [box(.4, .16, .4, .06, .38), Y]],
  motor: [[box(.96, .16, .96, 0, -.42), K], [cylY(.36, .6, 0, 0, 0, .36, 18), '#8a5a2c'], [cylY(.42, .1, 0, .34, 0, .42, 12), S], [cylY(.12, .3, 0, .4), K]],
  loader: [[box(.96, .16, .96, 0, -.42), K], [cylX(.36, .8, 0, .02, 0, 16), '#62707a'], ...[0, 1, 2, 3, 4, 5].map(i => [cylX(.09, .86, 0, .02 + .25 * Math.sin(i * 1.047), .25 * Math.cos(i * 1.047), 8), Y]), [box(.1, .8, .8, .43, 0), S], [box(.1, .8, .8, -.43, 0), S]],
  ammo: [[box(1, .1, 1, 0, -.45), '#5a3a2e'], [box(1, .1, 1, 0, .1), '#5a3a2e'], ...[-.3, 0, .3].flatMap(x => [-.3, 0, .3].flatMap(z => [[cylY(.12, .7, x, -.1, z, .12, 8), Y], [cylY(.12, .25, x, .37, z, .02, 8), S]]))],
  magaz: [[box(.96, .9, .96, 0, -.03), '#5f6242'], [box(1, .1, 1, 0, .42), '#3f412c'], [box(1, .08, 1, 0, -.46), '#3f412c'], [box(1.01, .22, .5, 0, .05), Y], [box(.5, .22, 1.01, 0, .05), Y], ...[-.36, .36].map(x => [box(.06, .9, 1.01, x, 0), '#3f412c']), [cylX(.05, .4, 0, .5), K]],
  vent: [[box(1, 1, 1), '#7d8684'], ...[-.3, -.1, .1, .3].flatMap(y => [[box(1.03, .07, .8, 0, y), K], [box(.8, .07, 1.03, 0, y), K]]), ...[-.3, -.1, .1, .3].map(z => [box(.8, 1.03, .07, 0, 0, z), K])],
  recoil: [[box(.9, .3, .95, 0, -.34), K], [cylZ(.19, .96, .24, .05), L], [cylZ(.19, .96, -.24, .05), L], [cylZ(.12, 1, .24, .05), R], [cylZ(.12, 1, -.24, .05), R]],
  fcs: [[box(.6, .5, .6, 0, -.25), S], [cylX(.2, 1.5, 0, .2), '#8b9492'], [cylZ(.13, .2, .66, .2, .16), '#16272d'], [cylZ(.13, .2, -.66, .2, .16), '#16272d']],
  crank: [[box(.98, .7, 1, 0, -.12), '#45564e'], [box(.7, .22, 1, 0, .33), '#5f746a'], [cylZ(.16, 1.04, 0, .02), L], [cylZ(.27, .1, 0, .02, .46), K], [cylZ(.27, .1, 0, .02, -.46), K], ...[-.3, .3].flatMap(z => [[cylX(.05, 1.02, 0, .12, z), R], [cylX(.05, 1.02, 0, -.3, z), K]])],
  cyl: [[box(.8, .16, .8, 0, -.42), '#45564e'], [cylY(.3, .9, 0, 0, 0, .3, 18), '#8b9492'], ...[-.26, -.1, .06, .22].map(y => [cylY(.42, .06, 0, y, 0, .42, 18), L]), [cylY(.34, .16, 0, .4, 0, .3, 18), R], [cylY(.07, .1, 0, .5), K]],
  inj: [[box(.7, .4, .8, 0, -.28), '#3f5d63'], [cylZ(.1, .96, .2, .1), '#b98a3e'], [cylZ(.1, .96, -.2, .1), '#b98a3e'], ...[-.3, 0, .3].map(z => [cylY(.07, .45, 0, .15, z), Y]), [cylX(.05, .9, 0, .3), K]],
  turbo: [[box(.6, .16, .6, 0, -.42), K], [cylX(.42, .34, -.18, 0, 0, 22), '#a9b0ae'], [cylX(.3, .36, .26, 0, 0, 20), '#7a4a2c'], [cylX(.2, .06, -.38, 0, 0, 16), K], [cylZ(.15, .5, -.18, .26, .28), '#a9b0ae'], [cylY(.13, .3, .26, .36), '#7a4a2c'], [cylX(.1, .98), S]],
  rad: [[box(.98, .96, .7), '#3a4144'], ...[-.36, -.24, -.12, 0, .12, .24, .36].map(x => [box(.05, .86, .8, x, 0), L]), [cylX(.09, 1.02, 0, .42), '#2e6f8a'], [cylX(.09, 1.02, 0, -.42), '#2e6f8a']],
  elbow: [[new THREE.SphereGeometry(.26, 14, 10), '#7a5a48'], [cylY(.24, .5, 0, .25), '#7a5a48'], [cylY(.33, .1, 0, .45, 0, .33, 16), S], [cylX(.24, .5, -.25), '#7a5a48'], [cylX(.33, .1, -.45, 0, 0, 16), S]],
  tee: [[cylY(.24, 1, 0, 0, 0, .24, 16), '#7a5a48'], [cylY(.33, .1, 0, .45, 0, .33, 16), S], [cylY(.33, .1, 0, -.45, 0, .33, 16), S], [cylX(.24, .5, -.25), '#7a5a48'], [cylX(.33, .1, -.45, 0, 0, 16), S]],
  pipe: [[cylY(.24, 1, 0, 0, 0, .24, 16), '#7a5a48'], [cylY(.33, .1, 0, .45, 0, .33, 16), S], [cylY(.33, .1, 0, -.45, 0, .33, 16), S]],
  look: [[box(.8, .5, .8, 0, -.25), '#c9cdc6'], [box(.96, .1, .96, 0, .02), S], [cylY(.03, .5, .42, .25, .42), K], [cylY(.03, .5, -.42, .25, .42), K], [cylY(.03, .5, .42, .25, -.42), K], [cylY(.03, .5, -.42, .25, -.42), K], [box(.96, .06, .96, 0, .48), '#c9cdc6'], [cylZ(.09, .4, .12, .24, .18), K], [cylZ(.09, .4, -.12, .24, .18), K]],
  radar: [[cylY(.2, .5, 0, -.25), S], [cylY(.3, .1, 0, .02), K], [box(1.7, .5, .1, 0, .32, .12), '#8b9492'], [box(1.7, .06, .3, 0, .1, .02), S], ...[-.6, -.3, 0, .3, .6].map(x => [box(.05, .5, .16, x, .32, .05), K]), [box(.12, .12, .5, 0, .32, .35), R]],
  track: [[box(.7, .4, .7, 0, -.3), S], [box(.9, .1, .2, 0, -.08), K], [new THREE.CylinderGeometry(.62, .2, .3, 20).rotateX(Math.PI / 2).translate(0, .28, .15), '#d3d6cd'], [new THREE.CylinderGeometry(.5, .5, .02, 20).rotateX(Math.PI / 2).translate(0, .28, .31), '#6b7476'], [cylZ(.05, .5, 0, .28, .5), R], [box(.1, .5, .3, .45, .1, -.05), S], [box(.1, .5, .3, -.45, .1, -.05), S]],
  ir: [[box(.5, .35, .5, 0, -.32), S], [new THREE.SphereGeometry(.4, 16, 12).translate(0, .1, 0), '#c9cdc6'], [cylZ(.24, .3, 0, .12, .3, 16), K], [cylZ(.19, .02, 0, .12, .46, 16), '#8a1f3a'], [cylY(.05, .3, 0, .55), K]],
  sonar: [[box(1, .6, 1, 0, .2), '#5d666a'], [new THREE.SphereGeometry(.48, 16, 12).translate(0, -.1, 0), '#2e4a57'], [cylY(.5, .06, 0, -.1, 0, .5, 16), Y]],
  gcomp: [[box(.92, .92, .92), '#3c4a45'], [box(.94, .3, .6, 0, .18), '#12211c'], ...[-.18, 0, .18].map(z => [box(.97, .05, .1, 0, .2, z), '#5fd08a']), [box(.6, .94, .1, 0, 0, .3), S], [cylY(.06, .96, .3, 0, -.3), Y]],
  central: [[box(.98, .98, .98), '#39424a'], ...[-.3, -.1, .1, .3].flatMap(y => [[box(1.01, .1, .7, 0, y), '#141b20'], [box(.7, .1, 1.01, 0, y), '#141b20']]), ...[-.25, 0, .25].flatMap(z => [[box(1.03, .04, .08, 0, .1, z), '#5fd0e0'], [box(.08, .04, 1.03, z, -.1), '#5fd0e0'], [box(1.03, .04, .08, 0, -.3, z), Y]]), [box(.8, .06, .8, 0, .5), S]],
  bank: [[box(.96, .96, .96), '#4a545b'], ...[-.3, 0, .3].flatMap(z => [[box(.99, .8, .18, 0, 0, z), '#1d262b'], [box(1.01, .05, .1, 0, .25, z), '#5fd0e0']])],
  mast: [[cylY(.07, 1), '#4c5457'], [cylX(.035, .9, 0, .25), '#4c5457']]
};
const ringShape = r => [[box(1, 1, 1), S], [cylY(r + .42, .16, 0, .5, 0, r + .42, 40), K], [cylY(r + .3, .2, 0, .5, 0, r + .3, 40), '#8b9492']];
SHAPES.ringS = ringShape(1); SHAPES.ringM = ringShape(2); SHAPES.ringL = ringShape(3);
/* Hull blocks of the same kind and paint look like one piece. tint() packs six bits into the colour of each block, one for each of DIRS as the block itself sees them:
   the same stuff goes on there. Where it does not, the edge gets a seam, a rounded corner and rivets. big = the texture is laid over the whole ship, not each block. */
const EDGES = { wood: [.5, 0, 0, 0], cork: [.35, 0, 0, 1], cabin: [.4, 0, 0, 0], alloy: [.45, .5, .02, 1], steel: [.55, .25, .017, 1], armor: [.7, .3334, .03, 1] }; // how dark, a rivet every so many metres (0 = none), its size, big
function hullMat(k, wedge) {
  const soft = k === 'wood' || k === 'cork', m = new THREE.MeshStandardMaterial({ map: TX[k], roughness: soft ? .9 : .6, metalness: soft || k === 'cabin' ? 0 : .35 }), [dark, bolt, rad, big] = EDGES[k], f = v => v.toFixed(4);
  m.clone = () => hullMat(k, wedge); m.customProgramCacheKey = () => 'hull-' + k + (wedge ? 'W' : '');
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 hL,hN,hX,hY,hZ;varying float hM;').replace('#include <color_vertex>', `#include <color_vertex>
hM=0.;mat3 hR=mat3(1.);vec3 hW=position;
#ifdef USE_INSTANCING_COLOR
hM=floor(instanceColor.x/4.);vColor.x=instanceColor.x-4.*hM;
#endif
#ifdef USE_INSTANCING
hR=mat3(instanceMatrix);hW=(instanceMatrix*vec4(position,1.)).xyz;
#endif
hL=position;hN=normal;hX=normalMatrix*hR[0];hY=normalMatrix*hR[1];hZ=normalMatrix*hR[2];
${big ? 'vec3 hA=abs(hR*normal);vMapUv=(hA.y>.6?hW.xz:hA.x>hA.z?hW.zy:hW.xy)/8.;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 hL,hN,hX,hY,hZ;varying float hM;vec3 hB;float hK,hI;
void hEdge(vec3 n,vec3 d,float bit,float dist){if(mod(floor(floor(hM+.5)/bit),2.)>.5)return;float a=fwidth(dist);hK=max(hK,1.-smoothstep(.012,.02+a,dist));hB+=d*(1.-smoothstep(0.,.055+a,dist));
${bolt ? `float t=dot(hL,normalize(cross(n,d)))+.5;vec2 q=vec2((fract(t/${f(bolt)})-.5)*${f(bolt)},dist-.095);float r=length(q),b=max(fwidth(t),a);hI=max(hI,(1.-smoothstep(${f(rad)},${f(rad)}+b*1.2,r))*clamp(1.4-b*28.,0.,1.));` : ''}}`)
      .replace('#include <map_fragment>', k === 'cabin' ? 'if(abs(hN.y)<.5){\n#include <map_fragment>\n}else diffuseColor.rgb*=vec3(.86,.86,.83);' : '#include <map_fragment>').replace('#include <color_fragment>', `#include <color_fragment>
hB=vec3(0.);hK=hI=0.;{vec3 n=normalize(hN),g=abs(n);
${wedge ? `if(g.x<.5&&g.y>.5&&g.z>.5){hEdge(n,vec3(1.,0.,0.),2.,.5-hL.x);hEdge(n,vec3(-1.,0.,0.),8.,.5+hL.x);hEdge(n,vec3(0.,.7,.7),1.,(.5-hL.z)*1.414);hEdge(n,vec3(0.,-.7,-.7),32.,(.5+hL.z)*1.414);}
else if(g.x>.5){hEdge(n,vec3(0.,0.,1.),1.,.5-hL.z);hEdge(n,vec3(0.,-1.,0.),32.,.5+hL.y);hEdge(n,vec3(0.,.707,-.707),64.,(hL.z-hL.y)*.707);}else` : ''}
{if(g.z<.5){hEdge(n,vec3(0.,0.,1.),1.,.5-hL.z);hEdge(n,vec3(0.,0.,-1.),4.,.5+hL.z);}if(g.x<.5){hEdge(n,vec3(1.,0.,0.),2.,.5-hL.x);hEdge(n,vec3(-1.,0.,0.),8.,.5+hL.x);}if(g.y<.5){hEdge(n,vec3(0.,1.,0.),16.,.5-hL.y);hEdge(n,vec3(0.,-1.,0.),32.,.5+hL.y);}}
diffuseColor.rgb*=(1.-${f(dark)}*hK)*(1.-.38*hI);}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(hX*hB.x+hY*hB.y+hZ*hB.z)*.75);');
  };
  return m;
}
const BASE = { wood: '#a87a4c', alloy: '#b4bcba', steel: '#7f8a8e', armor: '#565f63', cork: '#b99566', cabin: '#d3d6cd' };
const GEO = {}, MAT = {}, isHull = k => k in BASE;
for (let id = 1; id < 64; id++) { const t = T[id]; if (!t) continue; const b = t.key.replace('W', ''); if (t.wedge || isHull(t.key)) { GEO[id] = t.wedge ? wedgeGeo : cube; MAT[id] = MAT[t.key] || (MAT[t.key] = hullMat(b, t.wedge)); } else { GEO[id] = merge(SHAPES[t.key]); MAT[id] = MAT.part || (MAT.part = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .35 })); } }
const PIPES = {}; // an exhaust pipe takes its shape from what it is joined to. mask = one bit for each of DIRS
function pipeGeo(m) { if (!m) m = 48; if ([1, 2, 4, 8, 16, 32].includes(m)) m |= m === 16 ? 32 : m === 32 ? 16 : m < 4 ? m << 2 : m >> 2; /* one joint: a straight piece with an open end */ if (PIPES[m]) return PIPES[m];
  const C = '#7a5a48', p = [[new THREE.SphereGeometry(.26, 14, 10), C]]; DIRS.forEach((d, i) => { if (!(m >> i & 1)) return; const f = d[0] ? cylX : d[1] ? cylY : cylZ, at = v => d.map(q => q * v); p.push([f(.24, .5, ...at(.25)), C], [f(.33, .1, ...at(.45)), S]); }); return PIPES[m] = merge(p); }
const pipeMask = (b, grid, B) => { if (IW.fixedPipe(b)) return IW.openOf(b); let m = 0; DIRS.forEach((d, i) => { const x = b.x + d[0], y = b.y + d[1], z = b.z + d[2], j = inGrid(x, y, z) ? grid[cid(x, y, z)] : -1; if (j >= 0 && B[j].grp === b.grp && IW.meet(b, B[j], i) && (IW.FLUE(B[j].t) || IW.HOT(B[j].t))) m |= 1 << i; }); return m; };
const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .55 });
const ROT4 = [0, 1, 2, 3].map(i => new Q4().setFromAxisAngle(new V3(0, 1, 0), i * Math.PI / 2));
const ROTW = WEDGES.map(([a, b]) => { const z = new V3(...DIRS[a]), y = new V3(...DIRS[b]).negate(), x = new V3().crossVectors(y, z); return new Q4().setFromRotationMatrix(new M4().makeBasis(x, y, z)); });
const FACES = WEDGES.map((_, r) => DIRS.map(d => { const v = new V3(...d).applyQuaternion(ROTW[r]); return [Math.round(v.x), Math.round(v.y), Math.round(v.z)]; })); // where each side of a slope points on the ship
const rotOf = b => T[b.t].port ? ROT4[0] : T[b.t].wedge ? ROTW[b.r] : T[b.t].rots === 4 ? ROT4[b.r & 3] : ROT4[0];
function gunGeo(cal, n, kinds, nb = 6) { // one continuous tapered barrel, or six around a drum. kinds = the type of each metre, from the firing piece out
  const has = t => kinds.includes(t), end = kinds[n - 1], brake = end === 22, rot = has(50), wide = kinds.reduce((a, t) => a + (t === 46 ? 1.35 : t === 45 ? .8 : 1), 0) / n, L = n + .55, out = [];
  const tube = (c, x, y) => { const p = [[0, .2], [c * 1.35, .2], [c * 1.35, .5 + L * .16], [c * 1.1, .5 + L * .18], [c * 1.05, L * .5], [c * .86, L * .52], [c * .74, L - (brake ? .9 : .25)]]; if (brake) p.push([c * 1.25, L - .85], [c * 1.25, L - .5], [c * .8, L - .48], [c * 1.25, L - .42], [c * 1.25, L]); else p.push([c * .9, L - .2], [c * .9, L]); p.push([c * .5, L], [c * .5, L - .3], [0, L - .3]);
    out.push([new THREE.LatheGeometry(p.map(q => new THREE.Vector2(Math.max(.001, q[0]), q[1])), rot ? 10 : 16).rotateX(Math.PI / 2).translate(x, y, 0), wide > 1.1 ? '#4a5356' : '#565f62']); };
  const big = Math.max(cal, 45) / 1000 * wide, c = rot ? Math.max(cal, 30) / 1000 * .8 : big, ring = c * 1.25 / Math.sin(Math.PI / nb); if (rot) for (let i = 0; i < nb; i++) tube(c, Math.cos(i * Math.PI * 2 / nb) * ring, Math.sin(i * Math.PI * 2 / nb) * ring); else tube(c, 0, 0);
  const w = rot ? ring + c * 1.3 : c * 1.3; kinds.forEach((t, i) => { const z = i + 1; if (t === 48) { const r = rot ? w * 1.08 : c * 1.95; out.push([cylZ(r, .5, 0, 0, z, 18), '#8a9497'], [new THREE.CylinderGeometry(w * .8, r, .16, 18).rotateX(Math.PI / 2).translate(0, 0, z + .33), '#6d777a'], [new THREE.CylinderGeometry(r, w * .8, .16, 18).rotateX(Math.PI / 2).translate(0, 0, z - .33), '#6d777a']); } else if (t === 47) out.push([cylZ(rot ? w * 1.05 : c * 1.7, .92, 0, 0, z, 18), '#4f7f8f'], [cylZ(rot ? w * 1.12 : c * 1.85, .07, 0, 0, z + .4, 18), S]); else if (t === 50) out.push([cylZ(w * 1.25, .5, 0, 0, z - .1, 20), K], [cylZ(w * 1.15, .12, 0, 0, z + .4, 20), S]); else if (t === 49) out.push([new THREE.CylinderGeometry(w * 1.9, w * .8, .7, 18, 1, true).rotateX(Math.PI / 2).translate(0, 0, L - .3), K], [cylZ(w * 1.93, .06, 0, 0, L + .02, 18), Y]); });
  if (rot) out.push([cylZ(w * 1.08, .1, 0, 0, L - .5, 20), S]); return merge(out);
}

/* ---------- a ship on screen ---------- */
const _q = new Q4(), UP = new V3(0, 1, 0), _m = new M4(), _p = new V3(), _s = new V3(1, 1, 1), _c = new C3(), ZERO = new M4().makeScale(0, 0, 0);
class ShipView {
  constructor(scene, data, opt = {}) { // data: {b|blocks, turrets, guns, grid}
    this.d = data; this.b = data.b || data.blocks; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); scene.add(this.root); this.cut = opt.cut === undefined ? 99 : opt.cut; this.wl = opt.wl; this.slots = new Array(this.b.length); this.hp = new Float32Array(this.b.length); this.t = 0; this.lines = !!opt.lines; this.f = new Float32Array(this.b.length).fill(1); this.pc = this.b.map(b => b.c || 0);
    const own = new Set(); for (const g of data.guns) for (const i of g.barrels) own.add(i); this.own = own; this.mounts = data.turrets.map(t => { const g = new THREE.Group(); g.position.set(t.x, 0, t.z); this.body.add(g); return g; });
    const lots = new Map(); this.b.forEach((b, i) => { if (b.alive === false || b.y > this.cut) return; this.hp[i] = b.hp === undefined ? 1e9 : b.hp; if (own.has(i)) return; const pm = T[b.t].port ? pipeMask(b, data.grid, this.b) : 0, k = (b.grp * 100 + b.t) * 64 + pm; let l = lots.get(k); if (!l) lots.set(k, l = { grp: b.grp, t: b.t, pm, list: [] }); l.list.push(i); });
    for (const l of lots.values()) { const m = new THREE.InstancedMesh(T[l.t].port ? pipeGeo(l.pm) : GEO[l.t], MAT[l.t], l.list.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const o = l.grp >= 0 ? data.turrets[l.grp] : { x: 0, z: 0 };
      l.list.forEach((i, s) => { this.slots[i] = [m, s, o]; if (this.seen(i)) this.place(i); else m.setMatrixAt(s, ZERO); this.tint(i, 1); }); (l.grp >= 0 ? this.mounts[l.grp] : this.body).add(m); }
    this.gunViews = new Map(); this.syncGuns(); this.spin = []; this.b.forEach((b, i) => { if (b.t === 32 && this.slots[i]) this.spin.push(i); }); this.sa = Math.random() * 6;
  }
  seen(i) { const b = this.b[i]; if (!isHull(T[b.t].key) || b.grp >= 0) return true; for (const e of DIRS) { const x = b.x + e[0], y = b.y + e[1], z = b.z + e[2]; if (!inGrid(x, y, z) || y > this.cut) return true; const j = this.d.grid[cid(x, y, z)]; if (j < 0 || this.b[j].grp >= 0 || !isHull(T[this.b[j].t].key)) return true; } return false; }
  place(i) { const s = this.slots[i]; if (!s) return; const b = this.b[i]; _m.compose(_p.set(b.x - s[2].x, b.y, b.z - s[2].z), rotOf(b), _s); s[0].setMatrixAt(s[1], _m); s[0].instanceMatrix.needsUpdate = true; }
  joins(i) { // the sides where the same block goes on, one bit for each of DIRS
    const b = this.b[i], t = T[b.t], k = t.key.replace('W', ''); if (this.lines || !isHull(k)) return 0; let m = 0; (t.wedge ? FACES[b.r] : DIRS).forEach((e, n) => { const x = b.x + e[0], y = b.y + e[1], z = b.z + e[2]; if (!inGrid(x, y, z) || y > this.cut) return; const j = this.d.grid[cid(x, y, z)], o = j >= 0 && this.b[j]; if (o && o.alive !== false && o.grp === b.grp && (o.c || 0) === (b.c || 0) && T[o.t].key.replace('W', '') === k) m |= 1 << n; }); return m; }
  near(i) { const b = this.b[i]; for (const e of DIRS) { const x = b.x + e[0], y = b.y + e[1], z = b.z + e[2], j = inGrid(x, y, z) ? this.d.grid[cid(x, y, z)] : -1; if (j >= 0) this.tint(j, this.f[j]); } }
  tint(i, f) { const s = this.slots[i]; this.f[i] = f; if (!s) return; const b = this.b[i], k = T[b.t].key.replace('W', ''); if ((b.c || 0) !== this.pc[i]) { this.pc[i] = b.c || 0; this.near(i); } if (b.c) _c.set(PAINTS[b.c]); else if (isHull(k)) { _c.set(BASE[k]); if (this.wl != null && b.grp < 0 && k !== 'wood' && k !== 'cork' && k !== 'cabin') { if (b.y < Math.round(this.wl)) _c.set('#71302a'); else if (b.y === Math.round(this.wl)) _c.set('#2b2f30'); } } else _c.set('#ffffff'); const h = ((b.x * 7 + b.y * 13 + b.z * 31) & 7) / 7; _c.multiplyScalar((isHull(k) && !this.lines ? .98 : .93 + h * .1) * f); if (isHull(k)) _c.r += 4 * this.joins(i); s[0].setColorAt(s[1], _c); s[0].instanceColor.needsUpdate = true; }
  gone(i) { const s = this.slots[i]; if (s) { s[0].setMatrixAt(s[1], ZERO); s[0].instanceMatrix.needsUpdate = true; } const b = this.b[i]; for (const e of DIRS) { const x = b.x + e[0], y = b.y + e[1], z = b.z + e[2]; if (!inGrid(x, y, z)) continue; const j = this.d.grid[cid(x, y, z)]; if (j >= 0) { this.place(j); this.tint(j, this.f[j]); } } if (this.own.has(i)) this.regun = true; }
  syncGuns() { this.regun = false; const live = new Set(); for (const g of this.d.guns) { live.add(g.bi); const on = g.barrels.filter(i => this.b[i].alive !== false).map(i => this.b[i].t), n = on.length, key = g.p.cal + '|' + on + '|' + g.p.nb; let v = this.gunViews.get(g.bi); if (!v) { v = { o: new THREE.Group() }; v.o.rotation.order = 'YXZ'; const t = g.grp >= 0 ? this.d.turrets[g.grp] : { x: 0, z: 0 }; v.o.position.set(g.x - t.x, g.y, g.z - t.z); (g.grp >= 0 ? this.mounts[g.grp] : this.body).add(v.o); this.gunViews.set(g.bi, v); } if (v.key !== key) { if (v.m) { v.o.remove(v.m); v.m.geometry.dispose(); } v.m = null; if (n && g.y <= this.cut) { v.m = new THREE.Mesh(gunGeo(g.p.cal, n, on, g.p.nb), gunMat); v.m.castShadow = true; v.o.add(v.m); } v.key = key; } v.o.visible = true; } for (const [i, v] of this.gunViews) if (!live.has(i)) v.o.visible = false; }
  sync(dt) { const s = this.d; if (s.pos) { this.root.position.set(...s.pos); this.root.quaternion.set(...s.q); this.body.position.set(-s.com[0], -s.com[1], -s.com[2]); }
    s.turrets.forEach((t, i) => { this.mounts[i].rotation.y = t.yaw; }); if (this.regun) this.syncGuns();
    if (s.pos && !s.dead && this.spin.length) { this.sa += dt * 1.6; for (const i of this.spin) { const l = this.slots[i], b = this.b[i]; if (!b.alive) continue; _m.compose(_p.set(b.x - l[2].x, b.y, b.z - l[2].z), _q.setFromAxisAngle(UP, this.sa), _s); l[0].setMatrixAt(l[1], _m); l[0].instanceMatrix.needsUpdate = true; } } // search radars turn
    for (const g of s.guns) { const v = this.gunViews.get(g.bi); if (!v) continue; const d = DIRS[g.dir]; v.o.rotation.y = Math.atan2(d[0], d[2]) + (g.yaw || 0); v.o.rotation.x = -(g.pitch || 0); if (v.m) v.m.position.z = -(g.anim || 0) * Math.min(.7, g.p.cal / 350 + .08) * (g.s.rot ? .2 : 1); if (v.m && g.spin) v.m.rotation.z += g.spin * dt * 24; }
    if (s.pos && (this.t -= dt) < 0) { this.t = .35; this.b.forEach((b, i) => { if (b.alive && b.hp < this.hp[i] - 1) { this.hp[i] = b.hp; this.tint(i, .35 + .6 * b.hp / T[b.t].hp); } }); } }
  drop() { this.root.parent && this.root.parent.remove(this.root); this.root.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); }
}

/* ---------- smoke, fire, spray ---------- */
class Puffs {
  constructor(scene, n = 3200) { this.n = n; this.k = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); const g = this.g = new THREE.BufferGeometry(); this.A = { position: new Float32Array(n * 3), tint: new Float32Array(n * 4), size: new Float32Array(n * 3) }; g.setAttribute('position', new THREE.BufferAttribute(this.A.position, 3)); g.setAttribute('tint', new THREE.BufferAttribute(this.A.tint, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.A.size, 3));
    const t = tex((c, s) => { for (let i = 0; i < 46; i++) { const a = Math.random() * 7, r = Math.random() * s * .27, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r, q = s * (.1 + Math.random() * .13), h = c.createRadialGradient(x, y, 0, x, y, q); const v = 190 + Math.random() * 65 | 0; h.addColorStop(0, `rgba(${v},${v},${v},.3)`); h.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = h; c.fillRect(0, 0, s, s); } });
    this.m = new THREE.ShaderMaterial({ uniforms: { t: { value: t }, h: { value: 800 }, fog: { value: FOG } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 tint;attribute vec3 size;uniform float h;varying vec4 c;varying vec2 g;varying float f;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(900.,size.x*h*projectionMatrix[1][1]*.5/max(.1,-m.z));c=tint;g=size.yz;f=1.-exp(-pow(-m.z*.00023,1.6));}',
      fragmentShader: 'uniform sampler2D t;uniform vec3 fog;varying vec4 c;varying vec2 g;varying float f;void main(){vec2 u=gl_PointCoord-.5;float s=sin(g.x),k=cos(g.x);u=mat2(k,s,-s,k)*u+.5;vec4 x=texture2D(t,u);float a=x.a*c.a;vec3 col=mix(c.rgb*x.rgb*1.15,fog,f*(1.-g.y));gl_FragColor=vec4(col,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-g.y));}' });
    this.o = new THREE.Points(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 5; scene.add(this.o); }
  add(p, v, o) { const q = this.p[this.k]; this.k = (this.k + 1) % this.n; q.x = p[0]; q.y = p[1]; q.z = p[2]; q.vx = v[0]; q.vy = v[1]; q.vz = v[2]; q.life = q.max = o.life; q.s0 = o.s0; q.s1 = o.s1; q.r = o.c[0]; q.g = o.c[1]; q.b = o.c[2]; q.a = o.a || 1; q.glow = o.glow || 0; q.drag = o.drag || 1; q.grav = o.grav || 0; q.rot = Math.random() * 6.3; q.wind = o.wind === undefined ? 1 : o.wind; }
  step(dt) { const A = this.A; for (let i = 0; i < this.n; i++) { const q = this.p[i]; if (q.life <= 0) { A.size[i * 3] = 0; A.tint[i * 4 + 3] = 0; continue; } q.life -= dt; const k = Math.exp(-q.drag * dt), f = Math.max(0, q.life / q.max); q.vx = q.vx * k + 2.2 * q.wind * dt; q.vy = q.vy * k + q.grav * dt; q.vz = q.vz * k + 1.1 * q.wind * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; A.position[i * 3] = q.x; A.position[i * 3 + 1] = q.y; A.position[i * 3 + 2] = q.z; const e = 1 - f; A.size[i * 3] = q.s0 + (q.s1 - q.s0) * Math.sqrt(e); A.size[i * 3 + 1] = q.rot + e * .6; A.size[i * 3 + 2] = q.glow; const a = q.a * Math.min(1, f * 1.7) * Math.min(1, e * 14 + .25); A.tint[i * 4] = q.r; A.tint[i * 4 + 1] = q.g; A.tint[i * 4 + 2] = q.b; A.tint[i * 4 + 3] = a; } for (const k in this.A) this.g.attributes[k].needsUpdate = true; }
  clear() { for (const q of this.p) q.life = 0; }
}
class Foam { // flat patches lying on the water
  constructor(scene, n = 500) { this.n = n; this.k = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.al = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('al', this.al);
    const t = tex((c, s) => { for (let i = 0; i < 260; i++) { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * s * .42, q = 2 + Math.random() * 7; c.fillStyle = `rgba(255,255,255,${.35 * (1 - r / s * 2)})`; c.beginPath(); c.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, q, 0, 7); c.fill(); } });
    this.m = new THREE.ShaderMaterial({ uniforms: { t: { value: t } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, vertexShader: 'attribute float al;varying float a;varying vec2 u;void main(){a=al;u=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D t;varying float a;varying vec2 u;void main(){float k=texture2D(t,u).a*a;gl_FragColor=vec4(.86,.9,.9,k);}' });
    this.o = new THREE.InstancedMesh(g, this.m, n); this.o.frustumCulled = false; this.o.renderOrder = 2; scene.add(this.o); }
  add(x, z, s0, s1, life, a) { const q = this.p[this.k]; this.k = (this.k + 1) % this.n; Object.assign(q, { x, z, s0, s1, life, max: life, a, r: Math.random() * 6.3 }); }
  step(dt, H) { const u = new V3(0, 1, 0), q4 = new Q4(); for (let i = 0; i < this.n; i++) { const q = this.p[i]; if (q.life <= 0) { this.o.setMatrixAt(i, ZERO); continue; } q.life -= dt; const f = Math.max(0, q.life / q.max), s = q.s0 + (q.s1 - q.s0) * (1 - f); _m.compose(_p.set(q.x, H(q.x, q.z) + .12, q.z), q4.setFromAxisAngle(u, q.r), _s.set(s, 1, s)); this.o.setMatrixAt(i, _m); this.al.array[i] = q.a * f; } _s.set(1, 1, 1); this.o.instanceMatrix.needsUpdate = true; this.al.needsUpdate = true; }
  clear() { for (const q of this.p) q.life = 0; }
}
class Chunks { // bits of ship flying about
  constructor(scene, n = 700) { this.n = n; this.k = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); this.o = new THREE.InstancedMesh(cube, MAT.steel, n); this.o.frustumCulled = false; this.o.castShadow = true; for (let i = 0; i < n; i++) { this.o.setMatrixAt(i, ZERO); this.o.setColorAt(i, _c.set('#666')); } scene.add(this.o); }
  add(p, v, s, col) { const i = this.k, q = this.p[i]; this.k = (i + 1) % this.n; q.x = p[0]; q.y = p[1]; q.z = p[2]; q.v = v; q.s = s; q.life = 14; q.q = new Q4().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0)); q.ax = new V3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); q.w = 1 + Math.random() * 6; q.wet = false; this.o.setColorAt(i, _c.set(col).multiplyScalar(.5)); this.o.instanceColor.needsUpdate = true; }
  step(dt, H, foam) { const r = new Q4(); for (let i = 0; i < this.n; i++) { const q = this.p[i]; if (q.life <= 0) continue; q.life -= dt; const v = q.v, h = q.y < 6 ? H(q.x, q.z) : -9; if (q.y < h) { if (!q.wet) { q.wet = true; if (q.s > .5) foam.add(q.x, q.z, 1, 5, 3, .7); } const k = Math.exp(-3 * dt); v[0] *= k; v[1] = v[1] * k - 2 * dt; v[2] *= k; q.w *= k; } else v[1] -= 9.81 * dt; q.x += v[0] * dt; q.y += v[1] * dt; q.z += v[2] * dt; q.q.multiply(r.setFromAxisAngle(q.ax, q.w * dt)); if (q.life <= 0 || q.y < -25) { q.life = 0; this.o.setMatrixAt(i, ZERO); } else { _m.compose(_p.set(q.x, q.y, q.z), q.q, _s.set(q.s, q.s, q.s)); this.o.setMatrixAt(i, _m); } } _s.set(1, 1, 1); this.o.instanceMatrix.needsUpdate = true; }
  clear() { this.p.forEach((q, i) => { q.life = 0; this.o.setMatrixAt(i, ZERO); }); this.o.instanceMatrix.needsUpdate = true; }
}

/* ---------- sea and sky ---------- */
const SKY = 'vec3 skyc(vec3 d){float h=max(d.y,0.);vec3 c=mix(vec3(.52,.58,.585),vec3(.13,.25,.33),pow(h,.55));float s=max(dot(d,SUN),0.);c+=vec3(.95,.72,.45)*(pow(s,6.)*.16+pow(s,60.)*.35);return c;}';
const SUND = `#define SUN vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)})\n`;
const NOISE = 'float hs(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.55);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}';
function makeSky() { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: SUND + SKY + NOISE + 'uniform float time;varying vec3 d;void main(){vec3 v=normalize(d);vec3 c=skyc(v);if(v.y>.01){vec2 u=v.xz/(v.y+.12)*1.4+time*.004;float n=ns(u)*.5+ns(u*2.1+3.)*.28+ns(u*4.7)*.15+ns(u*9.)*.07;float k=smoothstep(.42,.78,n)*smoothstep(.01,.2,v.y);float l=ns(u*2.1+vec2(.25,-.2));c=mix(c,mix(vec3(.42,.46,.48),vec3(.86,.83,.78),l*.7+max(dot(v,SUN),0.)*.35),k*.8);}float s=dot(v,SUN);c+=vec3(3.,2.4,1.7)*smoothstep(.9994,.9998,s);gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }); const o = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), m); o.frustumCulled = false; o.renderOrder = -10; return o; }
function makeSea() {
  const NA = 160, NR = 150, P = [], I = []; for (let r = 0; r <= NR; r++) { const d = r === 0 ? 0 : 1.2 * (Math.pow(1.064, r) - 1) / .064 * .75 + r * .5; for (let a = 0; a < NA; a++) { const t = a / NA * 6.283185; P.push(Math.cos(t) * d, 0, Math.sin(t) * d); } } for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) { const b = (a + 1) % NA, i = r * NA; I.push(i + a, i + b, i + NA + a, i + b, i + NA + b, i + NA + a); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const W = WAVES.map(w => `W(${w.kx.toFixed(6)},${w.kz.toFixed(6)},${w.a.toFixed(4)},${w.w.toFixed(6)},${w.ph.toFixed(3)})`).join('');
  const m = new THREE.ShaderMaterial({ uniforms: { time: { value: 0 }, sea: { value: 1 }, c: { value: new V3() }, fog: { value: FOG } },
    vertexShader: `uniform float time,sea;uniform vec3 c;varying vec3 w;void main(){vec3 p=position+vec3(c.x,0.,c.z);float h=0.;\n#define W(a,b,A,o,f) h+=A*sin(a*p.x+b*p.z-o*time+f);\n${W}\np.y=h*sea*(1.-smoothstep(900.,2600.,length(position.xz)));w=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: SUND + SKY + NOISE + `uniform float time,sea;uniform vec3 fog;varying vec3 w;void main(){float D=length(w-cameraPosition),h=0.;vec2 g=vec2(0.);{vec3 p=w;\n#undef W\n#define W(a,b,A,o,f) {float q=a*p.x+b*p.z-o*time+f;g+=vec2(a,b)*A*cos(q);h+=A*sin(q);}\n${W}}g*=sea;
vec2 u=w.xz;float e=.35,fd=1./(1.+D*.004);vec2 a1=u*.22+time*vec2(.35,.22),a2=u*.61-time*vec2(.3,.42),a3=u*1.7+time*vec2(.5,-.3);
#define DN(q,s) vec2(ns(q+vec2(e,0.))-ns(q-vec2(e,0.)),ns(q+vec2(0.,e))-ns(q-vec2(0.,e)))*s
g+=(DN(a1,.3)+DN(a2,.22)+DN(a3,.16)*fd)*(.45+.4*sea)*mix(.35,1.,fd);vec3 n=normalize(vec3(-g.x,1.,-g.y)),v=normalize(cameraPosition-w),r=reflect(-v,n);r.y=abs(r.y);float F=.02+.98*pow(1.-max(dot(n,v),0.),5.);F=min(F,.72);
vec3 deep=vec3(.012,.038,.046),sc=vec3(.03,.105,.108)*(max(h*sea*.5+.35,0.)+pow(max(dot(-v,SUN),0.),3.)*.5);vec3 c=mix(deep+sc*.55,skyc(r),F);c+=vec3(1.6,1.2,.8)*pow(max(dot(r,SUN),0.),220.)*1.6;
float f=smoothstep(.72,1.2,h*.95+ns(u*.35+time*.1)*.55)*sea*smoothstep(.35,.7,ns(u*1.3-time*.3))*.55;c=mix(c,vec3(.72,.76,.75),clamp(f,0.,.7)*fd);
c=mix(c,skyc(normalize(vec3(-v.x,.0,-v.z))),1.-exp(-pow(D*.00023,1.6)));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }); const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o;
}
function makeDock() { // where ships are built
  const g = new THREE.Group(), con = tex((c, s) => { c.fillStyle = '#9b9c96'; c.fillRect(0, 0, s, s); speck(c, s, 900, .08); c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 2; for (let i = 0; i <= 8; i++) { c.globalAlpha = i % 4 ? .35 : 1; c.beginPath(); c.moveTo(i * s / 8, 0); c.lineTo(i * s / 8, s); c.moveTo(0, i * s / 8); c.lineTo(s, i * s / 8); c.stroke(); } }, 512); con.wrapS = con.wrapT = THREE.RepeatWrapping; con.repeat.set(15, 28); con.offset.set(.0625 * 0, 0);
  const M = new THREE.MeshStandardMaterial({ map: con, roughness: .95 }), W = new THREE.MeshStandardMaterial({ color: '#83857f', roughness: .95 }), Ye = new THREE.MeshStandardMaterial({ color: '#b3372a', roughness: .7, metalness: .2 }), Dk = new THREE.MeshStandardMaterial({ color: '#3a4144', roughness: .8 }), bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const f = new THREE.Mesh(new THREE.PlaneGeometry(120, 224).rotateX(-Math.PI / 2), M); f.position.set(.5, -1.52, .5); f.receiveShadow = true; g.add(f);
  for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) bx(6, 3 + i * 3, 170, s * (31 + i * 5), -1.5 + (3 + i * 3) / 2, 0, W); bx(170, 9, 200, s * 131, 3, 0, W); for (let z = -70; z <= 70; z += 20) bx(.7, 1, .7, s * 45, 8, z, Dk); }
  for (let z = -40; z <= 40; z += 4) bx(3, 1, .8, 0, -1.01, z, Dk);
  for (const [s, z] of [[1, -46], [-1, 38]]) { const x = s * 54; for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) bx(.9, 26, .9, x + a, 20, z + b, Ye); bx(9.5, 1, 9.5, x, 33, z, Ye); bx(5, 4, 6, x, 36, z, Dk); const j = bx(46, 1.6, 1.8, x - s * 18, 39, z, Ye); j.rotation.z = -s * .12; bx(.15, 16, .15, x - s * 36, 34, z, Dk); bx(12, 1.6, 2.4, x + s * 8, 38, z, Dk); }
  for (let i = 0; i < 7; i++) bx(20, 12 + (i * 7) % 9, 22, 98 * (i % 2 ? 1 : -1), 13, -75 + i * 25, i % 3 ? Dk : W); return g;
}

/* ---------- stage ---------- */
class Stage {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = this.s = new THREE.Scene(); s.fog = new THREE.FogExp2(FOG, .00019); this.cam = new THREE.PerspectiveCamera(55, 1, .4, 14000);
    this.sky = makeSky(); s.add(this.sky); const es = new THREE.Scene(); es.add(makeSky()); const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(es, 0, .1, 100).texture; pm.dispose();
    s.add(new THREE.HemisphereLight('#dfe8ea', '#4a5550', .55)); const l = this.sun = new THREE.DirectionalLight('#ffe2bd', 3.1); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0006; l.shadow.normalBias = .06; s.add(l, l.target);
    this.sea = makeSea(); s.add(this.sea); this.dock = makeDock(); s.add(this.dock); this.foam = new Foam(s); this.puffs = new Puffs(s); this.chunks = new Chunks(s);
    this.tr = new THREE.InstancedMesh(new THREE.SphereGeometry(.5, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd9a0', fog: false, toneMapped: false }), 1500); this.tr.frustumCulled = false; s.add(this.tr); this.shake = 0; this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.puffs.m.uniforms.h.value = h * this.r.getPixelRatio(); }
  mode(dock) { this.dock.visible = dock; this.sea.visible = this.foam.o.visible = !dock; this.tr.count = 0; this.puffs.clear(); this.foam.clear(); this.chunks.clear(); }
  light(x, y, z, r) { const l = this.sun, c = l.shadow.camera; l.target.position.set(x, y, z); l.position.set(x + SUN.x * 160, y + SUN.y * 160, z + SUN.z * 160); if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 20; c.far = 340; c.updateProjectionMatrix(); } }
  draw(time, sea) { this.sky.material.uniforms.time.value = time; const u = this.sea.material.uniforms; u.time.value = time; u.sea.value = sea; u.c.value.copy(this.cam.position); this.r.render(this.s, this.cam); }
  shells(list) { const n = Math.min(1500, list.length); for (let i = 0; i < n; i++) { const s = list[i], d = _p.set(...s.v), v = d.length(), z = d.divideScalar(v || 1); const D = this.cam.position.distanceTo(new V3(...s.p)), w = Math.max(s.g.cal / 1000 * 1.2, .0018 * Math.min(1, .4 + s.g.cal / 65) * D), len = Math.min(26, 3 + v * .02); const q = new Q4().setFromUnitVectors(new V3(0, 0, 1), z); _m.compose(new V3(s.p[0], s.p[1], s.p[2]).addScaledVector(z, -len / 2), q, new V3(w, w, len)); this.tr.setMatrixAt(i, _m); } this.tr.count = n; this.tr.instanceMatrix.needsUpdate = true; }
  /* effects */
  flash(p, d, cal, v) { const c = cal / 100, P = this.puffs, rn = () => (Math.random() - .5); for (let i = 0; i < Math.min(9, 3 + c * 2); i++) { const f = i / 6; P.add([p[0] + d[0] * f * c, p[1] + d[1] * f * c, p[2] + d[2] * f * c], [v[0] + d[0] * 26 * c + rn() * 8, v[1] + d[1] * 26 * c + rn() * 8, v[2] + d[2] * 26 * c + rn() * 8], { life: .09 + .05 * c, s0: 1 + c * 1.4, s1: 1.5 + c * 3.6, c: [5, 2.7, .9], glow: 1, drag: 5 }); } for (let i = 0; i < Math.min(16, 2 + c * 5); i++) { const f = 10 + Math.random() * 22 * Math.sqrt(c); P.add(p, [v[0] + d[0] * f + rn() * 5, v[1] + d[1] * f + rn() * 4, v[2] + d[2] * f + rn() * 5], { life: 1.4 + Math.random() * 2 + c * .7, s0: .7 * c + .3, s1: 2 + c * 4.5, c: [.42, .38, .33], a: .55, drag: 2.2, grav: .5 }); } }
  boom(p, tnt, water) { const r = Math.cbrt(tnt), P = this.puffs, rn = () => Math.random() - .5; for (let i = 0; i < 5 + r * 4; i++) P.add([p[0] + rn() * r, p[1] + rn() * r, p[2] + rn() * r], [rn() * 14 * r, rn() * 14 * r + 3, rn() * 14 * r], { life: .16 + .1 * r * Math.random(), s0: r * 1.4, s1: r * 4, c: [4.5, 2.1 - Math.random(), .5], glow: .95, drag: 4 }); for (let i = 0; i < 5 + r * 5; i++) P.add(p, [rn() * 16 * r, (Math.random() * .9) * 9 * r, rn() * 16 * r], { life: 1.5 + Math.random() * 2.5 + r * .7, s0: r * 1.2, s1: r * 5.5, c: [.12, .115, .11], a: .7, drag: 2.3, grav: 1.1 }); for (let i = 0; i < Math.min(26, 4 + r * 4); i++) P.add(p, [rn() * 60, Math.random() * 38, rn() * 60], { life: .5 + Math.random() * .8, s0: .35, s1: .1, c: [5, 2.6, .7], glow: 1, drag: .7, grav: -14, wind: 0 }); }
  splash(p, cal) { const c = Math.sqrt(cal / 100), P = this.puffs, rn = () => Math.random() - .5; for (let i = 0; i < 9 + c * 12; i++) { const f = Math.random(); P.add([p[0] + rn() * c, p[1], p[2] + rn() * c], [rn() * 5 * c, (6 + f * 17) * c, rn() * 5 * c], { life: 1.1 + c * (.6 + f * .6), s0: .8 * c, s1: (4.8 - f * 1.8) * c, c: [.62, .68, .69], a: .6, drag: .6, grav: -10.5, wind: .4 }); } this.foam.add(p[0], p[2], 2 * c, 9 * c, 5, .9); }
  spark(p, n, cal) { const c = Math.sqrt(cal / 100), P = this.puffs; for (let i = 0; i < 8 + c * 5; i++) P.add(p, [n[0] * 14 + (Math.random() - .5) * 26, n[1] * 14 + Math.random() * 18, n[2] * 14 + (Math.random() - .5) * 26], { life: .2 + Math.random() * .4, s0: .3 * c, s1: .05, c: [5, 3.4, 1.4], glow: 1, drag: 1.5, grav: -12, wind: 0 }); P.add(p, [n[0] * 3, 2, n[2] * 3], { life: 1, s0: .5 * c, s1: 2.5 * c, c: [.3, .3, .3], a: .5, drag: 2 }); }
}

/* ---------- sound, all synthesised ---------- */
class Sound {
  constructor() { this.on = true; this.n = 0; } start() { if (this.x) { if (this.x.state === 'suspended') this.x.resume().catch(() => {}); return; } try { const X = this.x = new (window.AudioContext || window.webkitAudioContext)(); this.out = X.createDynamicsCompressor(); const g = this.vol = X.createGain(); g.gain.value = .55; this.out.connect(g); g.connect(X.destination); const b = this.noise = X.createBuffer(1, X.sampleRate * 3, X.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const m = this.eng = X.createBufferSource(); m.buffer = b; m.loop = true; const f = this.ef = X.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 90; const eg = this.eg = X.createGain(); eg.gain.value = 0; m.connect(f); f.connect(eg); eg.connect(this.out); m.start(); } catch (e) { this.x = null; } }
  hush(b) { this.on = !b; if (this.vol) this.vol.gain.value = b ? 0 : .55; }
  bang(dist, size, freq, len, thump = 1) { const X = this.x; if (!X || !this.on || this.n > 22) return; const a = Math.min(1, size * 26 / (dist + 26)); if (a < .012) return; this.n++; setTimeout(() => this.n--, len * 700); const t = X.currentTime + Math.min(6, dist / 340), s = X.createBufferSource(); s.buffer = this.noise; const f = X.createBiquadFilter(); f.type = 'lowpass'; const q = freq / (1 + dist / 500); f.frequency.setValueAtTime(q * 6, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, q * .5), t + len); const g = X.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 1.5, len + .05); if (thump && a > .06) { const o = X.createOscillator(), h = X.createGain(); o.frequency.setValueAtTime(110 * thump, t); o.frequency.exponentialRampToValueAtTime(28, t + len * .5); h.gain.setValueAtTime(a * .8, t); h.gain.exponentialRampToValueAtTime(.001, t + len * .55); o.connect(h); h.connect(this.out); o.start(t); o.stop(t + len * .6); } }
  engine(v) { if (this.x) this.eg.gain.setTargetAtTime(v, this.x.currentTime, .3); }
}
Object.assign(IW, { merge, Stage, ShipView, Sound, GEO, MAT, rotOf, pipeGeo, V3 });
}
