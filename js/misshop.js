/* The missile customizer: put a missile or torpedo together from half-metre sections and see what it does. */
(function () {
'use strict';
const IW = window.IW, { GUIDE, MPARTS, MRECIPES } = IW, $ = i => document.getElementById(i), { esc, num } = IW, KEY = 'ironwake.missiles';
const mine = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a.slice(0, 40).map(m => IW.misSpec({ ...m, ok: 0 })) : []; } catch (e) { return []; } }, keep = a => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 40))); return true; } catch (e) { return false; } };
const HUE = { he: '#d9822b', ap: '#7a8589', inc: '#c8281b', emp: '#2b78c5', fuel: '#8f9c5a', fin: '#5d666a', arm: '#3a4347', eng: '#4a4238', eye: '#c9a13b' };
/* a cutaway, nose to the right: engine, fuel, fins, skin, warhead, seeker */
function draw(cv, s, room) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, y = 62, n = Math.max(IW.misSize(s), room || 0), u = Math.min(46, (W - 40) / (n + .6)), r = 15 + s.d / 600 * 24, x0 = 16; c.clearRect(0, 0, W, H); c.lineWidth = 2; c.strokeStyle = '#14191a'; c.font = '600 11px "Chakra Petch", sans-serif'; c.textAlign = 'center';
  if (room) { c.fillStyle = '#c3cac3'; c.fillRect(x0 - 6, y - r - 9, u * room + 12, r * 2 + 18); c.strokeRect(x0 - 6, y - r - 9, u * room + 12, r * 2 + 18); }
  const L = ['eng', ...MPARTS.map(p => p.k).reverse().flatMap(k => Array(s[k]).fill(k)).sort((a, b) => ['fuel', 'fin', 'arm', 'he', 'inc', 'emp', 'ap'].indexOf(a) - ['fuel', 'fin', 'arm', 'he', 'inc', 'emp', 'ap'].indexOf(b)), ...(s.g ? ['eye'] : [])]; let x = x0;
  L.forEach((k, i) => { const last = i === L.length - 1; c.fillStyle = HUE[k]; c.beginPath(); if (last) { c.moveTo(x, y - r); c.quadraticCurveTo(x + u * (s.k ? 1.1 : .75), y - r * (s.k ? 1 : .8), x + u, y); c.quadraticCurveTo(x + u * (s.k ? 1.1 : .75), y + r * (s.k ? 1 : .8), x, y + r); c.closePath(); } else c.rect(x, y - r, u, r * 2); c.fill(); c.stroke(); if (k === 'fin') { c.beginPath(); for (const q of [-1, 1]) { c.moveTo(x + 4, y + q * r); c.lineTo(x + u * .3, y + q * (r + 13)); c.lineTo(x + u * .8, y + q * (r + 13)); c.lineTo(x + u - 2, y + q * r); } c.fill(); c.stroke(); } x += u; });
  c.fillStyle = '#c99a45'; c.beginPath(); if (s.k) { c.ellipse(x0 - 3, y - r * .5, 3, r * .5, 0, 0, 7); c.ellipse(x0 - 3, y + r * .5, 3, r * .5, 0, 0, 7); } else { c.moveTo(x0, y - r * .5); c.lineTo(x0 - 8, y - r * .75); c.lineTo(x0 - 8, y + r * .75); c.lineTo(x0, y + r * .5); } c.fill(); c.stroke();
  const seen = [...new Set(L)], name = { eng: s.k ? 'Motor' : 'Rocket motor', eye: GUIDE[s.g].name }; c.textAlign = 'left'; let tx = 12, ty = H - 22; for (const k of seen) { const t = name[k] || MPARTS.find(p => p.k === k).name, w = c.measureText(t).width + 24; if (tx + w > W) { tx = 12; ty += 15; } c.fillStyle = HUE[k]; c.fillRect(tx, ty - 9, 10, 10); c.fillStyle = '#14191a'; c.fillText(t, tx + 14, ty); tx += w; }
}
/* room = how many sections the launcher's tubes hold, 0 = not known yet */
IW.missileShop = (m, room, done) => {
  let s = { ...IW.misSpec(m), ok: 0 }; const now = () => IW.misSpec({ ...s, ok: 0 });
  IW.modal('Missile customizer', `<div class="ws"><section><canvas id="mzPic" width="440" height="150"></canvas>
    <label class="f">Start from<select id="mzFrom"></select></label><label class="f">Name<input id="mzName" maxlength="24"></label><div class="two"><button id="mzSave">Save to my missiles</button><button id="mzDel">Delete from my missiles</button></div>
    <h3>Kind</h3><div class="gp" id="mzKind"><button data-kind="0">Missile</button><button data-kind="1">Torpedo</button></div>
    <h3>Guidance</h3><div class="sh" id="mzGd">${GUIDE.map((g, i) => `<button data-gd="${i}">${g.name}</button>`).join('')}</div><p class="note" id="mzG"></p>
    <label class="sl"><span>Width</span><b id="mzDv"></b><input type="range" id="mzD" min="200" max="600" step="10"></label><label class="sl" id="mzDepL"><span>Running depth</span><b id="mzDepv"></b><input type="range" id="mzDep" min="1" max="10" step="1"></label></section>
    <section><h3>Sections, half a metre each</h3><ol class="mag" id="mzL">${MPARTS.map(p => `<li><span class="nm"><b>${p.name}</b><small>${p.desc}</small></span><button data-less="${p.k}" aria-label="One ${p.name} section fewer">−</button><b id="mzn-${p.k}"></b><button data-more="${p.k}" aria-label="One ${p.name} section more">+</button></li>`).join('')}</ol><p class="note" id="mzFit"></p><h3>What it does</h3><dl id="mzDl"></dl></section></div>`,
    [['Cancel', () => {}], ['Use this ' + 'one', () => done(now()), 1]], () => {}); $('card').classList.add('wide');
  const list = () => { const L = mine(); $('mzFrom').innerHTML = '<option value="">This one</option><optgroup label="Ready-made">' + MRECIPES.map((r, i) => `<option value="r${i}">${r.name}</option>`).join('') + '</optgroup>' + (L.length ? '<optgroup label="My missiles">' + L.map((r, i) => `<option value="m${i}">${esc(IW.misTag(r))}</option>`).join('') + '</optgroup>' : ''); $('mzDel').disabled = true; };
  const show = () => {
    const q = now(), g = IW.misStats(q), w = v => num(v, v < 10 ? 1 : 0) + ' kg'; s = { ...q, ok: 0 }; draw($('mzPic'), q, room); if (document.activeElement !== $('mzName')) $('mzName').value = s.name; $('mzName').placeholder = IW.misTag({ ...q, ok: 0, name: '' });
    for (const b of $('mzKind').children) b.setAttribute('aria-pressed', +b.dataset.kind === s.k); for (const b of $('mzGd').children) { b.setAttribute('aria-pressed', +b.dataset.gd === s.g); b.disabled = s.k === 1 && b.dataset.gd === '3'; } $('mzG').textContent = GUIDE[s.g].desc; $('mzD').value = s.d; $('mzDv').textContent = s.d + ' mm'; $('mzDep').value = s.dep; $('mzDepv').textContent = s.dep + ' m'; $('mzDepL').hidden = !s.k;
    for (const p of MPARTS) { $('mzn-' + p.k).textContent = s[p.k]; $('mzL').querySelector(`[data-less=${p.k}]`).disabled = s[p.k] <= (p.k === 'fuel' ? 1 : 0); $('mzL').querySelector(`[data-more=${p.k}]`).disabled = g.n >= 16; }
    const over = room && g.n > room; $('mzFit').className = 'note' + (over ? ' bad' : ''); $('mzFit').textContent = num(g.len, 1) + ' m long with its motor' + (s.g ? ' and guidance' : '') + '. ' + (room ? over ? 'The tube is only ' + num(room / 2) + ' m: take out ' + (g.n - room) + (g.n - room === 1 ? ' section' : ' sections') + ' or add launch tubes.' : 'The tube has room for ' + num(room - g.n) + ' more.' : 'It needs ' + Math.ceil(g.n / 2) + ' launch tubes in a row.');
    const D = [['Weight', num(g.m) + ' kg'], ['Speed', num(g.sp * 1.944) + ' kn'], ['Range', num(g.range / 1000, 1) + ' km'], ['Time to 1 km', num(1000 / g.sp) + ' s'], ['Turns', num(g.turn) + '° a second'], ['Reload without extra racks', num(g.reload) + ' s'], ['Toughness', num(g.hp)]]; if (g.tnt >= 2) D.push(['Explosive', w(g.tnt)], ['Blast reaches', num(1.75 * Math.cbrt(g.tnt), 1) + ' m']); if (g.jet) D.push(['Goes through', num(g.jet) + ' mm']); if (g.inc) D.push(['Fire filling', w(g.inc)]); if (g.emp) D.push(['EMP filling', w(g.emp)]); D.push(['Ammunition per shot', num(g.kg) + ' kg']);
    $('mzDl').innerHTML = D.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  };
  const root = $('card').querySelector('.ws');
  root.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.kind !== undefined) { s.k = +d.kind; if (s.k && s.g === 3) s.g = 2; if (s.k && s.d < 400) s.d = 500; else if (!s.k && s.d > 450) s.d = 350; } else if (d.gd !== undefined) s.g = +d.gd; else if (d.more) s[d.more]++; else if (d.less) s[d.less]--; else return; show(); };
  root.oninput = e => { const t = e.target; if (t.id === 'mzName') { s.name = t.value; return; } if (t.id === 'mzD') s.d = +t.value; else if (t.id === 'mzDep') s.dep = +t.value; else return; show(); };
  $('mzFrom').onchange = e => { const v = e.target.value; if (!v) return; const q = v[0] === 'r' ? MRECIPES[+v.slice(1)].m : mine()[+v.slice(1)]; if (q) s = { ...IW.misSpec({ ...q, ok: 0 }), ok: 0 }; $('mzDel').disabled = v[0] !== 'm'; show(); };
  $('mzSave').onclick = () => { const q = now(), n = IW.misTag(q), L = mine().filter(k => IW.misTag(k) !== n); L.unshift({ ...q, name: n }); IW.toast(keep(L) ? 'Saved ' + n + '.' : 'Could not save it here.'); list(); };
  $('mzDel').onclick = () => { const v = $('mzFrom').value; if (v[0] !== 'm') return; const L = mine(), q = L.splice(+v.slice(1), 1)[0]; keep(L); IW.toast('Deleted ' + IW.misTag(q) + '.'); list(); };
  list(); show();
};
})();
