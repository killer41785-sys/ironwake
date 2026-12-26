// Writes files.json: every file of the game with its size and SHA-256. The Windows app reads it to update itself, so run this after every change: node tools/manifest.mjs [--check]
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import { fileURLToPath } from 'url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), all = d => fs.readdirSync(path.join(D, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(d + '/' + e.name) : [d + '/' + e.name]);
const names = ['index.html', 'style.css', ...all('js'), ...all('vendor')].sort(), files = {};
for (const n of names) { const b = fs.readFileSync(path.join(D, n)); files[n] = [b.length, crypto.createHash('sha256').update(b).digest('hex')]; }
const version = /VERSION: '([\d.]+)'/.exec(fs.readFileSync(path.join(D, 'js/sim.js'), 'utf8'))[1], out = JSON.stringify({ version, app: 1, files }, null, 1) + '\n', to = path.join(D, 'files.json');
if (process.argv[2] === '--check') { const same = fs.existsSync(to) && fs.readFileSync(to, 'utf8') === out; console.log(same ? 'files.json is up to date' : 'files.json is old: run node tools/manifest.mjs'); process.exit(same ? 0 : 1); }
fs.writeFileSync(to, out); console.log(`files.json: version ${version}, ${names.length} files, ${Object.values(files).reduce((a, f) => a + f[0], 0) / 1e6 | 0} MB`);
