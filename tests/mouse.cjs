// Playwright for the page tests, with a pretend mouse capture. A real one, even in a browser without a window, makes Windows confine the PC's own cursor to 1280 x 720, and it can stay confined after the test has ended
const pw = require(process.env.PLAYWRIGHT || 'playwright');
const pretend = () => { let el = null; const tell = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
  Element.prototype.requestPointerLock = function () { const me = this; return new Promise(r => setTimeout(() => { el = me; tell(); r(); }, 15)); }; Document.prototype.exitPointerLock = () => { if (el) { el = null; tell(); } }; };
const launch = async o => { const b = await pw.chromium.launch(o), make = b.newContext.bind(b); b.newContext = async c => { const x = await make(c); await x.addInitScript(pretend); return x; }; b.newPage = async c => { const x = await b.newContext(c), p = await x.newPage(), end = p.close.bind(p); p.close = async q => { await end(q); await x.close(); }; return p; }; return b; };
module.exports = { _electron: pw._electron, chromium: { launch } };
