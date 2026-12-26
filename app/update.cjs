/* Keeps the installed game up to date. The game server lists every file with its SHA-256 (files.json). A new version is put together in its own folder, checked, and only then used,
   so a lost connection or a half finished upload never breaks the copy that is already here. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = 1, NAME = /^(?!.*\.\.)[A-Za-z0-9_][\w.-]*(\/[A-Za-z0-9_][\w.-]*)*$/, HEX = /^[0-9a-f]{64}$/, MOST = 60e6, sha = b => crypto.createHash('sha256').update(b).digest('hex');
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function parse(text) {
  const m = JSON.parse(text), L = Object.entries(m.files || {}); let sum = 0;
  if (!/^\d+(\.\d+){1,3}$/.test(m.version) || !Number.isInteger(m.app) || !L.length || L.length > 2000 || !m.files['index.html']) throw new Error('The list of files is not right');
  for (const [n, f] of L) { if (!NAME.test(n) || !Array.isArray(f) || !Number.isInteger(f[0]) || f[0] < 0 || !HEX.test(f[1])) throw new Error('The list of files has a bad line'); sum += f[0]; }
  if (sum > MOST) throw new Error('The game is too big'); return { version: m.version, app: m.app, files: m.files, id: sha(JSON.stringify(L.sort((a, b) => a[0] < b[0] ? -1 : 1))).slice(0, 16) };
}
const good = (dir, n, f) => { try { const b = fs.readFileSync(path.join(dir, n)); return b.length === f[0] && sha(b) === f[1] ? b : null; } catch (e) { return null; } };
function open(dir) { try { const m = parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8')); return Object.entries(m.files).every(([n, f]) => good(dir, n, f)) ? { dir, ...m } : null; } catch (e) { return null; } }
// the copy to play: the last one downloaded, or the one that came in the zip when that is newer or the other is damaged
function installed(store, bundled) { let a = null; try { const id = JSON.parse(fs.readFileSync(path.join(store, 'current.json'), 'utf8')).id; if (/^[0-9a-f]{16}$/.test(id)) a = open(path.join(store, id)); } catch (e) {} const b = open(bundled); return !a ? b : b && newer(b.version, a.version) ? b : a; }
async function get(url, ms, most) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal, cache: 'no-store', redirect: 'error' }); if (!r.ok) throw new Error('The server answered ' + r.status); const L = []; let n = 0; for await (const p of r.body) { n += p.length; if (n > most) throw new Error('A file is too big'); L.push(p); } return Buffer.concat(L); } finally { clearTimeout(t); } }
/* gives { game, state }: state = 'same', 'updated', 'offline' (the server cannot be reached), 'app' (the new version needs a newer download) or 'failed' */
async function update({ base, store, have, say = () => {}, wait = 5000 }) {
  let m; try { m = parse((await get(base + 'files.json', wait, 1e6)).toString()); } catch (e) { return { game: have, state: 'offline', why: e.message }; }
  if (have && m.id === have.id) return { game: have, state: 'same' }; if (m.app > APP) return { game: have, state: 'app' };
  const dir = path.join(store, m.id), tmp = dir + '.part', L = Object.entries(m.files);
  try {
    fs.mkdirSync(tmp, { recursive: true }); const need = L.filter(([n, f]) => { const b = good(tmp, n, f) || have && good(have.dir, n, f); if (!b) return true; put(tmp, n, b); return false; }), all = need.reduce((a, [, f]) => a + f[0], 0) || 1; let done = 0; say(m.version, 0);
    const one = async () => { for (let q; q = need.shift();) { const [n, f] = q, b = await get(base + n + '?v=' + f[1].slice(0, 12), 60000, f[0]); if (b.length !== f[0] || sha(b) !== f[1]) throw new Error(n + ' did not arrive whole'); put(tmp, n, b); done += f[0]; say(m.version, done / all); } }; await Promise.all([one(), one(), one(), one()]);
    put(tmp, 'files.json', JSON.stringify({ version: m.version, app: m.app, files: m.files })); if (!open(tmp)) throw new Error('The new version did not pass its check'); fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(tmp, dir);
    fs.writeFileSync(path.join(store, 'current.new'), JSON.stringify({ id: m.id })); fs.renameSync(path.join(store, 'current.new'), path.join(store, 'current.json'));
    for (const d of fs.readdirSync(store)) if (/^[0-9a-f]{16}(\.part)?$/.test(d) && d !== m.id && !(have && path.join(store, d) === have.dir)) try { fs.rmSync(path.join(store, d), { recursive: true, force: true }); } catch (e) {}
    return { game: open(dir), state: 'updated' };
  } catch (e) { return { game: have, state: 'failed', why: e.message }; }
}
function put(dir, n, b) { const f = path.join(dir, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }
module.exports = { APP, parse, open, installed, update, newer };
