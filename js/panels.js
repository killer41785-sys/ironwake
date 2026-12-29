/* The panels on the right of the shipyard: drag one by its bar to anywhere, or fold it up. The browser remembers both. */
(function (G) {
'use strict';
const IW = G.IW, $ = id => document.getElementById(id), KEY = 'ironwake.panels'; let S = {}; try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {} if (typeof S !== 'object' || Array.isArray(S)) S = {};
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, fit = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v)), P = [];
class Panel {
  constructor(id, body, name) {
    this.id = id; this.e = $(id); this.body = $(body); this.name = name; const q = S[id]; this.s = S[id] = { x: q && Number.isFinite(q.x) ? q.x : null, y: q && Number.isFinite(q.y) ? q.y : 0, m: q && q.m ? 1 : 0 };
    const b = this.bar = document.createElement('div'); b.className = 'pbar'; b.title = 'Drag to move this panel'; b.innerHTML = '<b></b><button data-p="home" title="Put it back at the side" aria-label="Put it back at the side">↩</button><button data-p="fold"></button>'; this.e.prepend(b);
    b.onclick = e => { const k = e.target.dataset.p; if (k === 'fold') { this.s.m ^= 1; this.show(); keep(); } else if (k === 'home') { this.s.x = null; this.show(); keep(); } }; b.ondblclick = e => { if (!e.target.dataset.p) { this.s.m ^= 1; this.show(); keep(); } };
    let d = null; b.onpointerdown = e => { if (e.button || e.target.dataset.p) return; const r = this.e.getBoundingClientRect(); d = { x: e.clientX - r.left, y: e.clientY - r.top, a: e.clientX, b: e.clientY, on: this.s.x !== null }; b.setPointerCapture(e.pointerId); e.preventDefault(); };
    b.onpointermove = e => { if (!d) return; if (!d.on && Math.hypot(e.clientX - d.a, e.clientY - d.b) < 5) return; d.on = true; this.s.x = e.clientX - d.x; this.s.y = e.clientY - d.y; this.show(); }; b.onpointerup = b.onpointercancel = () => { if (d && d.on) keep(); d = null; };
    new MutationObserver(() => this.title()).observe(this.body, { childList: true }); this.show();
  }
  title() { const h = this.body.querySelector('h2'), t = h ? h.textContent : this.name, b = this.bar.firstChild; if (b.textContent !== t) b.textContent = t; const none = !this.body.firstChild; if (this.e.classList.contains('none') !== none) this.e.classList.toggle('none', none); }
  show() {
    const s = this.s, e = this.e, out = s.x !== null, f = this.bar.lastChild; this.title(); e.classList.toggle('fold', !!s.m); e.classList.toggle('out', out); f.textContent = s.m ? '+' : '−'; f.title = s.m ? 'Open this panel' : 'Fold this panel up'; f.setAttribute('aria-label', f.title); f.setAttribute('aria-expanded', !s.m); this.bar.children[1].hidden = !out;
    if (out) { const w = e.offsetWidth || 262, x = fit(s.x, 0, innerWidth - w), y = fit(s.y, 0, innerHeight - 34); e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.maxHeight = Math.max(34, innerHeight - y - 6) + 'px'; } else e.style.left = e.style.top = e.style.maxHeight = '';
  }
}
IW.panels = () => { P.push(new Panel('pgun', 'gun', 'Gun'), new Panel('pstats', 'stats', 'Report'), new Panel('tbox', 'tboxb', 'This turret')); addEventListener('resize', () => P.forEach(p => p.show())); };
/* Lists in a window that open and close, and stay the way you left them */
const FK = 'ironwake.folds'; let F = {}; try { F = JSON.parse(localStorage.getItem(FK)) || {}; } catch (e) {}
IW.fold = (id, name, html, n) => `<details class="fo" data-fo="${id}"${F[id] ? '' : ' open'}><summary>${name}${n === undefined ? '' : ` <small>${n}</small>`}</summary>${html}</details>`;
document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fo; if (!k) return; const v = e.target.open ? 0 : 1; if ((F[k] || 0) === v) return; F[k] = v; try { localStorage.setItem(FK, JSON.stringify(F)); } catch (x) {} }, true);
})(window);
