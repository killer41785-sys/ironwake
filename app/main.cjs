/* Ironwake for Windows. The window shows the game at its real web address, but every file comes from this PC (update.cjs keeps them current).
   That way the page is the same as in a browser, and co-op reaches the same code server. Nothing else on the web can be opened in here. */
const { app, BrowserWindow, protocol, session, Menu, dialog } = require('electron'), path = require('path'), fs = require('fs'), U = require('./update.cjs');
const HOST = 'games.tail0b7fff.ts.net', HOME = `https://${HOST}/ironwake/`, test = process.env.IRONWAKE_TEST_SERVER, quiet = !!process.env.IRONWAKE_TEST_HIDDEN /* tests: no window on the screen and no sound */, BASE = /^http:\/\/127\.0\.0\.1:\d+\/$/.test(test || '') ? test : HOME;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', wasm: 'application/wasm', glb: 'model/gltf-binary', txt: 'text/plain; charset=utf-8' };
let win, game;
app.commandLine.appendSwitch('force_high_performance_gpu'); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } }); app.on('window-all-closed', () => app.quit());
  app.on('web-contents-created', (_, w) => { w.setWindowOpenHandler(() => ({ action: 'deny' })); const stay = (e, u) => { if (!u.startsWith(HOME)) e.preventDefault(); }; w.on('will-navigate', stay); w.on('will-attach-webview', e => e.preventDefault()); });
  app.whenReady().then(start).catch(e => { dialog.showErrorBox('Ironwake', 'The game could not start.\n\n' + e.message); app.quit(); });
}
function serve(q) {
  const u = new URL(q.url); let n = ''; try { n = decodeURIComponent(u.pathname); } catch (e) {} n = n.startsWith('/ironwake/') ? n.slice(10) || 'index.html' : '';
  if (u.host !== HOST || !game || !Object.hasOwn(game.files, n)) return new Response('Not found', { status: 404 });
  return new Response(fs.readFileSync(path.join(game.dir, n)), { headers: { 'content-type': TYPES[path.extname(n).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store' } });
}
async function start() {
  Menu.setApplicationMenu(null); protocol.handle('https', serve); const S = session.defaultSession, may = p => ['pointerLock', 'fullscreen', 'clipboard-sanitized-write', 'keyboardLock'].includes(p); S.setPermissionRequestHandler((_, p, ok) => ok(may(p) && (p !== 'pointerLock' || !!win && !win.isDestroyed() && win.isFocused()))); S.setPermissionCheckHandler((_, p) => may(p));
  win = new BrowserWindow({ width: 1440, height: 860, minWidth: 800, minHeight: 540, show: false, backgroundColor: '#eef0ea', title: 'Ironwake', icon: path.join(__dirname, 'icon.ico'), webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false, offscreen: quiet } });
  win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && (k.key === 'F11' || k.key === 'Enter' && k.alt)) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  // the game may hold the mouse only while its window is in front. The page lets go by itself too; this is the second lock on the door
  const free = () => { if (!win.isDestroyed() && !win.webContents.isCrashed()) win.webContents.executeJavaScript('document.pointerLockElement && document.exitPointerLock()').catch(() => {}); }; for (const e of ['blur', 'minimize', 'hide', 'close']) win.on(e, free);
  win.webContents.on('render-process-gone', (_, d) => { if (d.reason === 'clean-exit') return; if (dialog.showMessageBoxSync(win, { type: 'error', title: 'Ironwake', message: 'The game stopped working.', buttons: ['Start it again', 'Close'] }) === 0) win.loadURL(HOME); else app.quit(); });
  // a co-op host with friends aboard is asked first, like a browser does
  win.webContents.on('will-prevent-unload', e => { if (dialog.showMessageBoxSync(win, { type: 'question', title: 'Ironwake', message: 'Friends are in your co-op game. Close it?', buttons: ['Close the game', 'Stay'], defaultId: 1, cancelId: 1 }) === 0) e.preventDefault(); });
  await win.loadFile(path.join(__dirname, 'boot.html')); if (quiet) win.webContents.setAudioMuted(true); else { win.maximize(); win.show(); } const tell = (t, p) => win.isDestroyed() || win.webContents.executeJavaScript(`say(${JSON.stringify(t)},${+p || 0})`).catch(() => {});
  const store = path.join(app.getPath('userData'), 'game'), have = U.installed(store, path.join(__dirname, 'game')); fs.mkdirSync(store, { recursive: true });
  const r = await U.update({ base: BASE, store, have, say: (v, p) => tell(`Getting version ${v}`, p) }); if (win.isDestroyed()) return; if (r.why) console.log(r.state + ': ' + r.why); game = r.game;
  if (!game) { dialog.showErrorBox('Ironwake', 'The game files are damaged and the game server cannot be reached. Unpack the zip again.'); return app.quit(); }
  if (r.state === 'app') dialog.showMessageBoxSync(win, { type: 'info', title: 'Ironwake', message: 'There is a newer Ironwake that needs a new download.', detail: `Get Ironwake.zip again from https://${HOST}/. Your ships stay on this PC. For now you play version ${game.version}.` });
  global.ironwake = { state: r.state, why: r.why, version: game.version, dir: game.dir }; await win.loadURL(HOME);
}
