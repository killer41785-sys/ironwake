/* Mines and grapple cables you see. How they work is in mines.js */
{
const IW = globalThis.IW, { merge, V3 } = IW, PI = Math.PI;
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3 }), ROPE = new THREE.MeshStandardMaterial({ color: '#d8b04a', roughness: .6, metalness: .3 }), SEG = 14, _a = new V3(), _b = new V3(), _d = new V3(), UP = new V3(0, 1, 0);
const sphere = (r, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(r, 18, 12).translate(x, y, z), cyl = (a, b, h, y = 0, n = 18) => new THREE.CylinderGeometry(a, b, h, n).translate(0, y, 0);
const horn = (r, a, e) => { const d = new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); return new THREE.CylinderGeometry(r * .07, r * .11, r * .34, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(d.x * r * 1.12, d.y * r * 1.12, d.z * r * 1.12); };
/* the shape for a mine of radius 1: a horned ball at sea, a flat plate on land */
const sea = () => merge([[sphere(1), '#2f3836'], [new THREE.TorusGeometry(1.01, .06, 8, 28).rotateX(PI / 2), '#c8281b'], ...[.75, .1, -.6].flatMap((e, k) => Array.from({ length: k === 1 ? 6 : 4 }, (_, i) => [horn(1, i * 2 * PI / (k === 1 ? 6 : 4) + k * .4, e), '#d9b32b'])), [horn(1, 0, PI / 2), '#d9b32b']]);
const ground = () => merge([[cyl(1.25, 1.35, .5), '#59624a'], [cyl(.75, .8, .16, .32), '#3a413c'], [cyl(.22, .22, .12, .45), '#c8281b'], ...Array.from({ length: 8 }, (_, i) => [new THREE.BoxGeometry(.1, .1, .5).translate(0, .27, 1).rotateY(i * PI / 4), '#d9b32b'])]);
const hook = () => merge([[new THREE.CylinderGeometry(.1, .1, .9, 10).rotateX(PI / 2), '#c5ccce'], ...[0, 1, 2, 3].map(i => [new THREE.TorusGeometry(.34, .07, 8, 12, PI * .75).rotateY(PI / 2).translate(0, 0, .1).rotateZ(i * PI / 2), '#8f9b9e'])]);
let GEO = null;
function drawMines(st, W) {
  GEO = GEO || { 1: sea(), 0: sea(), 2: ground(), hook: hook(), rope: new THREE.CylinderGeometry(.09, .09, 1, 6) }; const V = st.mineV || (st.mineV = { M: new Map(), C: new Map() }), seen = new Set();
  for (const m of W.mines || []) { seen.add(m.id); let o = V.M.get(m.id); if (!o) { o = new THREE.Mesh(GEO[m.st], MAT); o.castShadow = true; o.rotation.y = m.id * 1.7; o.was = m.st; st.s.add(o); V.M.set(m.id, o); } if (o.was !== m.st) { o.was = m.st; o.geometry = GEO[m.st]; } const r = m.g.r; o.scale.setScalar(r); o.position.set(m.p[0], m.st === 1 ? W.waveH(m.p[0], m.p[2]) - r * .35 : m.p[1], m.p[2]); if (m.st === 1) o.rotation.z = Math.sin(W.time * 1.1 + m.id) * .12; }
  for (const [id, o] of V.M) if (!seen.has(id)) { st.s.remove(o); V.M.delete(id); }
  seen.clear(); for (const c of W.cables || []) { const b = c.s.b[c.bi]; if (!b) continue; seen.add(c.id); let o = V.C.get(c.id); if (!o) { o = { h: new THREE.Mesh(GEO.hook, MAT), R: Array.from({ length: SEG }, () => new THREE.Mesh(GEO.rope, ROPE)) }; o.h.castShadow = true; for (const m of [o.h, ...o.R]) { m.frustumCulled = false; st.s.add(m); } V.C.set(c.id, o); }
    const a = IW.hookSpot(c.s, b), e = c.p, D = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]) || .01, sag = c.on ? D * .015 : D * .05, P = f => [a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f + .3 * (1 - f) - sag * 4 * f * (1 - f), a[2] + (e[2] - a[2]) * f];
    for (let i = 0; i < SEG; i++) { _a.set(...P(i / SEG)); _b.set(...P((i + 1) / SEG)); _d.copy(_b).sub(_a); const l = _d.length() || .001, m = o.R[i]; m.position.copy(_a).addScaledVector(_d, .5); m.quaternion.setFromUnitVectors(UP, _d.divideScalar(l)); m.scale.set(1, l * 1.02, 1); }
    o.h.position.set(...e); o.h.lookAt(e[0] * 2 - a[0], e[1] * 2 - a[1], e[2] * 2 - a[2]); }
  for (const [id, o] of V.C) if (!seen.has(id)) { for (const m of [o.h, ...o.R]) st.s.remove(m); V.C.delete(id); }
}
const DSTATE = { ready: 'Ready', loading: 'Loading', empty: 'None left', wrong: 'Only works on a ship', nowinch: 'Needs a winch touching it', fly: 'Hook away', pull: 'Pulling. Press . to let go', dead: 'Lost' };
/* the cards beside the guns */
function devCards(s) { const by = new Map(); for (const d of s.devs || []) { if (d.arm) continue; const k = d.k + (d.big || 0); by.has(k) || by.set(k, []); by.get(k).push(d); }
  return [...by.values()].map(L => { const h = L[0].k === 'hook', g = L[0].g, on = L.find(d => d.state === 'pull') || L.find(d => d.state === 'fly') || L.find(d => d.state === 'ready') || L[0], full = h ? IW.HOOK.wait : g.every; return `<div class="gn mis"><b>${h ? '.' : ','}&ensp;${h ? 'Grapple hook' : g.name + 's'}</b><span>${h ? IW.HOOK.range + ' m' : L.reduce((a, d) => a + (d.v.left || 0), 0)}</span><p>${L.slice(0, 12).map(d => `<i class="${/ready|pull|fly/.test(d.state) ? 'ready' : 'loading'}"><u style="width:${(h || d.v.left >= 1) && !/wrong|nowinch/.test(d.state) ? (1 - Math.min(1, d.v.cd / full)) * 100 : 0}%"></u></i>`).join('')}</p>${DSTATE[on.state] || ''}</div>`; }).join(''); }
const whyDev = (s, k) => { const L = (s.devs || []).filter(d => d.k === k); if (s.dead || L.some(d => /ready|pull|fly/.test(d.state))) return ''; if (!L.length) return k === 'mine' ? 'No mine layers aboard. They are under Missiles and bombs.' : 'No grapple hook aboard. It is under Missiles and bombs.'; if (k === 'mine' && L.every(d => d.state === 'loading')) return ''; const d = L[0]; return (k === 'mine' ? 'No mines: ' : 'No hook: ') + DSTATE[d.state].toLowerCase() + '.'; };
Object.assign(IW, { drawMines, devCards, whyDev });
}
