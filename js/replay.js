/* When your ship is lost: what killed it, in words (IW.killTale) and as a slow motion replay of the shot (Replay). The facts come from Ship.howLost in js/sim.js.
   First the gun that fired, then the shell on its way in, then a look inside the ship: the same drawing as the hit camera, over the whole screen. */
{
const IW = globalThis.IW, { T, num, clamp, esc } = IW, V3 = THREE.Vector3, Q4 = THREE.Quaternion, UP = new V3(0, 1, 0), EPS = .02;
const FIRE = 1.7, FLY = 2.8, BANG = .5, LOOK = 6.5, list = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1];
IW.killTale = h => { // [short, who and with what, what it did]
  if (!h) return null; h = { ...h, name: h.name.replace(/^Boss: /, '') }; const gun = h.kind === 'shell' ? `${num(h.cal)} mm ${h.rail ? 'railgun' : 'gun'} (${h.tag})` : h.kind ? new RegExp(h.kind, 'i').test(h.tag) ? h.tag[0].toLowerCase() + h.tag.slice(1) : `${h.kind} (${h.tag})` : '', dist = h.dist > 30 ? ', from ' + num(h.dist) + ' m away' : '', many = h.n > 1 && h.kind === 'shell' ? ' ' + num(h.n) + ' shells of that salvo hit.' : '';
  const who = h.kind === 'ram' ? h.name + ' rammed you.' : h.kind ? (h.me ? `Your own ${gun} hit your ship.` : `${h.name} hit you with ${/^[aeiou8]/.test(gun) || /^1[18] mm/.test(gun) ? 'an' : 'a'} ${gun}${dist}.${many}`) : h.name && !h.me ? h.name + ' did the last damage.' : '';
  const no = h.src === 'mag' || h.mag, it = h.kind === 'ram' ? 'The collision' : 'It', w = h.why; let did = '';
  if (w === 'bridge destroyed') did = h.src === 'mag' ? 'It set off your ammunition, and the explosion destroyed your last bridge.' : h.src === 'fuel' ? 'It blew up fuel, batteries or a pulse charger, and that destroyed your last bridge.' : h.src === 'fire' ? (h.kind ? 'The fire it started burned down your last bridge.' : 'A fire burned down your last bridge.') : h.kind ? it + (h.r === 'pen' ? ' went through your hull and destroyed your last bridge.' : ' destroyed your last bridge.') : 'Your last bridge was destroyed.';
  else if (w === 'bridge shot away') did = h.kind ? it + (no ? ' set off your ammunition, and that cut your last bridge off the ship.' : ' cut your last bridge off the ship.') : 'Your last bridge was cut off the ship.';
  else if (w === 'broken in two') did = h.kind ? it + (no ? ' set off your ammunition, and that broke your ship in two.' : ' broke your ship in two.') : 'Your ship broke in two.';
  else { const end = w === 'capsized' ? 'and your ship rolled over' : 'until your ship sank'; did = h.kind ? it + ' made the worst hole' + (h.holes ? ', and ' + num(h.holes) + (h.holes === 1 ? ' other hit made more.' : ' other hits made more.') : '.') + ' Water came in ' + end + '.' : w === 'capsized' ? 'Your ship rolled over. No hit had let water in.' : 'Your ship went under. No hit had let water in.'; }
  const n = Object.entries(h.lost || {}).filter(([t]) => +t !== 10 || !/^bridge d/.test(w)).sort((a, b) => T[b[0]].hp - T[a[0]].hp || b[1] - a[1]).slice(0, 4).map(([t, k]) => (k > 1 ? num(k) + ' × ' : '') + T[t].name.toLowerCase());
  return [w[0].toUpperCase() + w.slice(1), who, did, n.length ? 'It also destroyed: ' + list(n) + '.' : '']; };
IW.killHtml = h => { const t = IW.killTale(h); return t ? `<p class="killer"><b>What killed you</b> ${esc([t[1], t[2]].filter(Boolean).join(' '))}</p>` : ''; };
const quat = q => new Q4(q[0], q[1], q[2], q[3]);
class Replay {
  constructor(stage, hc, snd) {
    this.st = stage; this.hc = hc; this.snd = snd; this.on = false; const e = this.el = document.createElement('div'); e.id = 'replay'; e.hidden = true; e.innerHTML = '<b>Slow motion</b><button type="button">Skip, Esc</button><div role="status"><strong></strong><span></span></div>'; document.getElementById('hud').append(e); e.querySelector('button').onclick = () => this.stop();
  }
  can(h) { return !!(h && h.kind && (h.P.length || h.B.length)); }
  start(F, h, done) { // F = the battle
    if (!this.can(h)) return false; const me = F.me; Object.assign(this, { on: true, F, h, done, me, t: 0, ph: '', shells: [], miss: [], back: [], focus: me, time: h.at }); this.el.hidden = false; document.getElementById('hud').classList.add('rep'); this.st.puffs.clear(); this.st.foam.clear(); this.st.chunks.clear(); this.st.shake = 0; if (this.st.under) this.st.deep(false); const tale = this.tale = IW.killTale(h);
    this.by = F.W.ships.find(s => s.id === h.by && s !== me && s.view && !s.gone) || null; const still = matchMedia('(prefers-reduced-motion:reduce)').matches; this.Q = quat(h.q); this.O = new V3(...h.o);
    if (h.v && h.P.length && !still) { const p = h.P[0], a = this.world(p[0]), b = this.hit = this.world(p[1] || p[0]); this.dir = b.clone().sub(a).normalize(); if (!isFinite(this.dir.x) || this.dir.lengthSq() < .5) this.dir.set(...h.v).normalize(); this.sp = Math.max(8, Math.hypot(...h.v));
      this.len = Math.min(clamp(this.sp * .4, 45, 170), Math.max(30, h.dist * .75)); /* the ship as it was then: what broke since is put back for a moment */ me.b.forEach((b, i) => { if (!b.alive && b.gt >= h.at - EPS) { me.view.place(i); this.back.push(i); } }); this.go(this.by && h.from && h.dist > 60 ? 'fire' : 'fly'); }
    else this.go('look'); this.say(tale[1] || tale[0], ''); return true;
  }
  world(p) { return new V3(...p).applyQuaternion(this.Q).add(this.O); }
  say(a, b) { const s = this.el.querySelector('div').children; s[0].textContent = a; s[1].textContent = b; }
  put(s, o, q) { const r = s.view.root, Q = quat(q); r.quaternion.copy(Q); r.position.set(...s.com).applyQuaternion(Q).add(new V3(...o)); r.visible = true; } // where a ship was then
  go(ph) { this.ph = ph; this.pt = 0; const h = this.h, S = this.st;
    if (ph === 'fly') { S.puffs.clear(); this.shells = []; this.miss = []; }
    if (ph === 'bang') { this.shells = []; this.miss = []; const p = this.hit.toArray(), n = this.dir.toArray().map(v => -v); S.boom(p, clamp(h.kind === 'shell' ? Math.pow(h.cal / 100, 2) * 2 : 40, .4, 60)); S.spark(p, n, Math.max(60, h.cal)); this.snd.bang(20, clamp(h.cal / 300, .35, 1), 90, 2.2); this.heal(); }
    if (ph === 'look') { this.shells = []; this.miss = []; this.heal(); if (S.under) S.deep(false); this.hc.big(this.me, h, EPS); const br = this.me.b.some(b => b.t === 10 && !b.alive && b.gt >= h.at - EPS); this.say([this.tale[1], this.tale[2]].filter(Boolean).join(' '), [this.tale[3], 'Red: destroyed.' + (br ? ' Blue: your bridge.' : '')].filter(Boolean).join(' ')); } }
  heal() { for (const i of this.back) if (!this.me.b[i].alive) this.me.view.gone(i); this.back = []; }
  body(p, d, v) { const h = this.h; if (h.kind === 'shell') { this.shells = []; this.slug(p, d); } else { const q = this.miss[0] || { g: { k: h.kind === 'torpedo' ? 1 : 0, cal: h.cal, len: h.len || 5, time: 99 }, t: 0 }; q.p = p.toArray(); q.d = d.toArray(); q.sp = v; this.miss = [q]; } }
  slug(p, d) { // the shell itself, big enough to see
    if (!this.mesh) { const M = new THREE.MeshStandardMaterial({ color: '#6f7466', metalness: .55, roughness: .38 }), N = new THREE.MeshStandardMaterial({ color: '#b8772c', metalness: .5, roughness: .4 }), g = this.mesh = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(.5, .47, 2.3, 24).rotateX(Math.PI / 2), M), n = new THREE.Mesh(new THREE.LatheGeometry([[.5, 0], [.46, .45], [.34, .95], [.16, 1.4], [0, 1.6]].map(q => new THREE.Vector2(...q)), 24).rotateX(Math.PI / 2), M), r = new THREE.Mesh(new THREE.CylinderGeometry(.53, .53, .22, 24).rotateX(Math.PI / 2), N), f = this.glow = new THREE.Mesh(new THREE.CircleGeometry(.4, 20).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffb35a', toneMapped: false })); n.position.z = 1.15; r.position.z = -.75; f.position.z = -1.17; a.castShadow = n.castShadow = true; g.add(a, n, r, f); this.st.s.add(g); }
    const w = Math.max(.16, this.h.cal / 1000); this.mesh.visible = true; this.mesh.scale.set(w, w, w); this.mesh.position.copy(p); this.mesh.quaternion.setFromUnitVectors(new V3(0, 0, 1), d); this.glow.material.color.set(this.h.rail ? '#8fd0ff' : '#ffb35a'); }
  cam(p, at, sub) { const C = this.st.cam, H = this.F.W.waveH(p.x, p.z) + 1.3; if (sub) p.y = Math.min(p.y, -1.6); else if (p.y < H) p.y = H; this.st.deep(!!sub); C.position.copy(p); C.up.copy(UP); C.lookAt(at); if (Math.abs(C.fov - 55) > .01) { C.fov = 55; C.updateProjectionMatrix(); } }
  step(dt) { // instead of the battle's own camera. After it the picture is drawn, unless this.dark
    dt = Math.min(dt, .05); this.t += dt; this.pt += dt; const h = this.h, S = this.st, me = this.me, sl = dt * .35; if (me.gone || !me.view || !me.view.root.parent) { if (this.ph !== 'look') this.go('look'); } else if (this.ph !== 'look') { this.put(me, h.o, h.q); h.yaw.forEach((y, i) => { if (me.view.mounts[i]) me.view.mounts[i].rotation.y = y; }); }
    if (this.mesh) this.mesh.visible = false; if (this.ph !== 'look') { S.puffs.step(this.ph === 'fire' ? sl * 2 : sl); S.foam.step(sl, (x, z) => this.F.W.waveH(x, z)); }
    if (this.ph === 'fire') { const f = h.from, s = this.by, d = new V3(...f.v).normalize(), p = new V3(...f.p); this.focus = s; if (s.gone || !s.view.root.parent) return this.go('fly'); this.put(s, f.o, f.q); this.time = h.at - 3 + this.t * .3; const k = this.pt - .35, r = Math.min(26, 7 + h.cal / 22), side = new V3().crossVectors(d, UP).normalize();
      if (k > 0) { if (!this.shot) { this.shot = true; if (h.kind === 'shell') S.flash(f.p, d.toArray(), clamp(h.cal, 60, 240), [0, 0, 0], h.rail); else if (h.kind === 'missile') S.flash(f.p, d.toArray().map(v => -v), 90, [0, 0, 0]); this.snd.bang(20, clamp(h.cal / 260, .3, 1), 110, 1.6); } this.body(p.clone().addScaledVector(d, k * Math.min(70, Math.hypot(...f.v) * (h.kind === 'shell' ? .13 : .8))), d, 20); }
      this.cam(p.clone().addScaledVector(d, r * .9 + this.pt * 2).addScaledVector(side, r * 1.05).add(new V3(0, r * .4, 0)), p.clone().addScaledVector(d, 1 + Math.max(0, k) * 5)); if (this.pt > FIRE) { this.shot = false; this.go('fly'); } }
    else if (this.ph === 'fly' || this.ph === 'bang') { this.focus = me; const f = this.ph === 'fly' ? clamp(this.pt / FLY, 0, 1) : 1, left = u => { const t = u / this.sp; return this.hit.clone().addScaledVector(this.dir, -u).add(new V3(0, h.kind === 'shell' ? -.5 * IW.GRAV * t * t : 0, 0)); }, rem = this.len * Math.pow(1 - f, 1.5), p = left(rem), big = h.kind === 'shell' ? Math.max(.16, h.cal / 1000) * 3.9 : (h.len || 5), back = 3 + big * 2.1, side = new V3().crossVectors(this.dir, UP).normalize(); this.time = h.at - rem / this.sp;
      if (this.ph === 'fly') { this.body(p, this.dir, 6); if (h.kind === 'torpedo') S.foam.add(p.x, p.z, 1, 3, 4, .8); }
      const c = left(Math.max(rem, 9 + big)).addScaledVector(this.dir, -back).addScaledVector(side, 1 + big * .75).add(new V3(0, h.kind === 'torpedo' ? -.4 : .5 + big * .4, 0)); this.cam(c, p.clone().addScaledVector(this.dir, Math.max(4 + big, rem * .7)), h.kind === 'torpedo'); if (this.ph === 'fly' && f >= 1) this.go('bang'); else if (this.ph === 'bang' && this.pt > BANG) this.go('look'); }
    else if (this.pt > LOOK) return this.stop();
  }
  get dark() { return this.on && this.ph === 'look'; }
  stop(quiet) { if (!this.on) return; this.on = false; if (this.mesh) this.mesh.visible = false; if (!this.me.gone && this.me.view) this.heal(); this.back = []; this.shells = this.miss = []; this.shot = false; this.hc.stop(); if (this.st.under) this.st.deep(false); this.el.hidden = true; document.getElementById('hud').classList.remove('rep'); this.st.puffs.clear(); this.st.foam.clear(); const d = this.done; this.done = null; if (!quiet && d) d(); }
}
IW.Replay = Replay;
}
