/* Settings: sound, mouse and picture. Kept in the browser. */
(function (G) {
'use strict';
const IW = G.IW, $ = id => document.getElementById(id), KEY = 'ironwake.settings', DEF = { all: 1, fx: 1, eng: 1, mouse: 1, flip: 0, shake: 1, shadow: 1, sharp: 2 }, LIM = { all: [0, 1], fx: [0, 1], eng: [0, 1], mouse: [.2, 3], flip: [0, 1], shake: [0, 1], shadow: [0, 1], sharp: [0, 2] }; let S = { ...DEF };
try { const o = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k in DEF) if (Number.isFinite(o[k])) S[k] = Math.max(LIM[k][0], Math.min(LIM[k][1], o[k])); } catch (e) {} IW.set = S;
const SHARP = [['Low, fastest', .6], ['Medium', .8], ['Full', 1]], use = k => {
  const F = IW.fight, st = IW.stage; if (F && F.snd && (!k || 'all fx eng'.includes(k))) F.snd.level({ all: S.all, fx: S.fx, eng: S.eng });
  if (st && (!k || k === 'shadow') && st.sun.castShadow !== !!S.shadow) st.sun.castShadow = !!S.shadow; if (st && (!k || k === 'sharp')) { const q = Math.min(G.devicePixelRatio || 1, 1.75) * SHARP[Math.round(S.sharp)][1]; if (Math.abs(st.r.getPixelRatio() - q) > 1e-3) { st.r.setPixelRatio(q); st.resize(); } } };
IW.useSet = () => use();
const put = (k, v) => { S[k] = v; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} use(k); };
IW.settings = back => { // back = what to show after it, or nothing
  const sl = (k, n, a, b, st, f) => `<label class="sl">${n}<b id="sv-${k}">${f(S[k])}</b><input type="range" id="st-${k}" data-st="${k}" min="${a}" max="${b}" step="${st}" value="${S[k]}"></label>`, pc = v => v <= 0 ? 'off' : Math.round(v * 100) + '%', x = v => v.toFixed(1) + ' ×', F = { all: pc, fx: pc, eng: pc, shake: pc, mouse: x }, ck = (k, n) => `<label class="ck"><input type="checkbox" id="st-${k}" data-st="${k}"${S[k] ? ' checked' : ''}> ${n}</label>`, hc = IW.fight && IW.fight.hc;
  const shut = () => { if (back) back(); };
  IW.modal('Settings', `<div class="sets"><section><h3>Sound</h3>${sl('all', 'Volume', 0, 1, .05, pc)}${sl('fx', 'Guns and explosions', 0, 1, .05, pc)}${sl('eng', 'Engine', 0, 1, .05, pc)}<div class="gp"><button data-try="1">Try it</button></div></section><section><h3>Mouse in battle</h3>${sl('mouse', 'Speed', .2, 3, .1, x)}${ck('flip', 'Up and down swapped')}<h3>Picture</h3>${sl('shake', 'Shaking from explosions', 0, 1, .05, pc)}<label class="f">Sharpness<select id="st-sharp" data-st="sharp">${SHARP.map((q, i) => `<option value="${i}"${i === S.sharp ? ' selected' : ''}>${q[0]}</option>`).join('')}</select></label>${ck('shadow', 'Shadows')}${hc ? `<label class="ck"><input type="checkbox" id="st-hc"${hc.on ? ' checked' : ''}> Hit camera</label>` : ''}</section></div>`, [['Back to normal', () => { for (const k in DEF) S[k] = DEF[k]; put('all', 1); use(); IW.settings(back); }], ['Done', shut, 1]], shut);
  const c = $('card'), snd = IW.fight && IW.fight.snd; c.oninput = e => { const k = e.target.dataset.st; if (!k || e.target.type !== 'range') return; put(k, +e.target.value); $('sv-' + k).textContent = F[k](S[k]); };
  c.onchange = e => { const k = e.target.dataset.st; if (e.target.id === 'st-hc') { if (hc.on !== e.target.checked) hc.toggle(); return; } if (k && e.target.type === 'checkbox') put(k, e.target.checked ? 1 : 0); else if (k && e.target.tagName === 'SELECT') put(k, +e.target.value); else if (snd && 'all fx'.includes(k)) test(); };
  const test = () => { if (snd) { snd.start(); snd.bang(20, .5, 260, .9); } }; c.onclick = e => { if (e.target.dataset.try) test(); }; };
})(window);
