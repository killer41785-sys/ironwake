'use strict';
// Room codes for co-op: this only introduces two browsers to each other. It passes the host's connection details to the friend and the friend's back
// (js/peer.js). The game itself runs on the host's computer, and nothing is kept on disk.
//   host:   { t: 'host', code?, key? } -> { t: 'room', code, key }      code + key: the same room back after a dropped connection
//   friend: { t: 'join', code } -> the host gets { t: 'ask', id };  host: { t: 'offer', id, d } -> the friend gets { t: 'offer', d };  friend: { t: 'answer', d } -> the host
const crypto = require('crypto');
const ABC = 'BCDFGHJKMNPQRSTVWXYZ23456789', LEN = 5;          // no vowels (no words), no 0 1 I L O (easy to mix up)
const CODE = new RegExp('^[' + ABC + ']{' + LEN + '}$');
class Rooms {
  constructor(WebSocketServer, log, o = {}) {
    this.max = Object.assign({ rooms: 100, conns: 200, perIp: 12, tries: 40, asks: 8, keep: 60000, wait: 45000 }, o); this.log = log; this.rooms = new Map(); this.tries = new Map();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
    this.t = [setInterval(() => this.tries.clear(), 600000), setInterval(() => { for (const ws of this.wss.clients) { if (!ws.alive) { ws.terminate(); continue } ws.alive = false; ws.ping() } }, 20000)]; for (const t of this.t) t.unref(); }
  tell(ws, m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)) }
  refuse(ws, code, msg) { this.tell(ws, { t: 'err', code, msg }); ws.close() }
  // a new connection (the caller has checked that it comes from our own page)
  up(req, sock, head, ip) {
    if (this.wss.clients.size >= this.max.conns || [...this.wss.clients].filter(w => w.ip === ip).length >= this.max.perIp) { sock.end('HTTP/1.1 503 Busy\r\nConnection: close\r\n\r\n'); return }
    this.wss.handleUpgrade(req, sock, head, ws => {
      Object.assign(ws, { ip, alive: true, room: null, id: 0, since: Date.now(), n: 0 });
      // a friend only needs this for a few seconds, and somebody who never says anything gets no longer either
      ws.late = setTimeout(() => { if (!ws.room || ws.room.host !== ws) ws.close() }, this.max.wait);
      ws.on('pong', () => { ws.alive = true }); ws.on('error', () => {});
      ws.on('message', d => { try { this.hear(ws, d) } catch (e) { this.log('rooms: message failed', e.message) } });
      ws.on('close', () => { clearTimeout(ws.late); const r = ws.room; if (!r) return; if (r.host === ws) { r.host = null; r.gone = setTimeout(() => this.rooms.delete(r.code), this.max.keep); r.gone.unref() } else r.asks.delete(ws.id) }) }) }
  hear(ws, raw) {
    const now = Date.now(); if (now - ws.since > 1000) { ws.since = now; ws.n = 0 } if (++ws.n > 30) { ws.terminate(); return }
    let m; try { m = JSON.parse(raw) } catch (e) { return } if (!m || typeof m !== 'object') return;
    const r = ws.room, d = typeof m.d === 'string' && m.d.length < 8000 ? m.d : null;
    if (!r) { if (m.t === 'host') this.host(ws, m); else if (m.t === 'join') this.join(ws, m); return }
    if (r.host === ws) { if (m.t === 'full') { const f = r.asks.get(m.id); if (f) this.refuse(f, 'full', 'That game is full.') } else if (m.t === 'offer' && d) { const f = r.asks.get(m.id); if (f && !f.offered) { f.offered = true; this.tell(f, { t: 'offer', d }) } } }
    else if (m.t === 'answer' && d && ws.offered && !ws.answered) { ws.answered = true; this.tell(r.host, { t: 'answer', id: ws.id, d }) } }
  host(ws, m) {
    const ask = typeof m.code === 'string' && CODE.test(m.code) && typeof m.key === 'string' && /^[0-9a-f]{32}$/.test(m.key), old = ask ? this.rooms.get(m.code) : null;
    if (old && old.key === m.key) { clearTimeout(old.gone); const o = old.host; old.host = ws; ws.room = old; if (o && o !== ws) { o.room = null; o.close() } return this.tell(ws, { t: 'room', code: old.code, key: old.key }) }
    if (this.rooms.size >= this.max.rooms) return this.refuse(ws, 'busy', 'Too many rooms are open right now.');
    let code = ask && !old ? m.code : null;                    // the server restarted meanwhile: the same code again
    while (!code || this.rooms.has(code)) { code = ''; for (let i = 0; i < LEN; i++) code += ABC[crypto.randomInt(ABC.length)] }
    const r = { code, key: ask && !old ? m.key : crypto.randomBytes(16).toString('hex'), host: ws, asks: new Map(), next: 1, gone: null }; this.rooms.set(code, r); ws.room = r; this.tell(ws, { t: 'room', code, key: r.key }) }
  join(ws, m) {
    const k = this.tries.get(ws.ip) || 0; if (k >= this.max.tries) return this.refuse(ws, 'tries', 'Too many tries. Wait ten minutes and try again.'); this.tries.set(ws.ip, k + 1);
    const r = typeof m.code === 'string' ? this.rooms.get(m.code) : null;
    if (!r || !r.host) return this.refuse(ws, 'none', 'No room has that code. Check the letters, and that your friend is still hosting.');
    if (r.asks.size >= this.max.asks) return this.refuse(ws, 'busy', 'Too many people are joining at once. Try again in a moment.');
    ws.id = r.next++; ws.room = r; r.asks.set(ws.id, ws); this.tell(r.host, { t: 'ask', id: ws.id }) }
}
module.exports = { Rooms, CODE };
