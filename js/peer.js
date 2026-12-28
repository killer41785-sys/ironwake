/* Co-op connections, computer to computer (WebRTC). The host's computer runs the game; the server only introduces the players by code (server/rooms.cjs), and Google's public STUN server tells each computer its own address.
   When a router blocks the direct way, the messages go through that server instead (Pipe), by themselves.
   Host and Guest look the same to js/coop.js: send(message), close(), onmsg(message), onclose(why). */
{
const IW = globalThis.IW, ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }, PART = 12000, DIRECT = 9000, MOST = 9e6, ROOMS = () => new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ironwake-coop');
// wait until this computer knows its own addresses, so one message says everything
const ready = pc => new Promise(r => { const f = () => { clearTimeout(t); r(pc.localDescription.sdp); }, t = setTimeout(f, 3000); if (pc.iceGatheringState === 'complete') return f(); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') f(); }); });
class Pipe { // looks like a data channel, but goes through the server
  constructor(ws, head, off) { Object.assign(this, { ws, head, off, readyState: 'open' }); }
  get bufferedAmount() { return this.ws.bufferedAmount; }
  send(t) { if (this.ws.readyState === 1) this.ws.send(this.head + t); }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; this.off(); }
}
class Line { // one connection. Long messages go in parts. What a stranger sends can never become part of the page: < > & are taken out before it is read
  constructor(pc, onmsg, onclose) { Object.assign(this, { pc, onmsg, onclose, ch: null, buf: '', up: false, gone: false }); let t; if (pc) pc.onconnectionstatechange = () => { clearTimeout(t); const s = pc.connectionState; if (s === 'failed' || s === 'closed') this.end(); else if (s === 'disconnected') t = setTimeout(() => this.end(), 5000); }; }
  use(ch) { this.ch = ch; ch.onopen = () => { this.up = true; this.onopen && this.onopen(); }; ch.onclose = () => this.end(); ch.onmessage = e => { const d = e.data; if (typeof d !== 'string' || this.buf.length > MOST) return this.end(); this.buf += d.slice(1); if (d[0] === '+') return; const t = this.buf.replace(/[<>&]|\\u00(3c|3e|26)/gi, ''); this.buf = ''; let m; try { m = JSON.parse(t); } catch (x) { return; } if (m && typeof m === 'object') this.onmsg(m); }; }
  text(t) { const c = this.ch; if (!c || c.readyState !== 'open') return; if (c.bufferedAmount > 12e6) return this.end(); if (c.bufferedAmount > 3e5 && t.startsWith('{"t":"me"')) return; try { for (let i = 0; i < t.length; i += PART) c.send((i + PART < t.length ? '+' : '.') + t.slice(i, i + PART)); } catch (e) { this.end(); } }
  end() { if (this.gone) return; this.gone = true; this.up = false; try { this.pc ? this.pc.close() : this.ch.close(); } catch (e) {} this.onclose(); }
}
let VIA = false; // the direct way failed before: go through the server at once
class Host {
  constructor(hi) { this.at = new Map(); this.ref = new Map(); this.asks = new Map(); this.piped = new Map(); this.n = 0; this.id = 0; this.code = ''; this.shut = false; this.W = null; this.hi = hi; this.dial();
    this.warn = e => { if (this.at.size) e.preventDefault(); }; addEventListener('beforeunload', this.warn); }
  dial() { const ws = this.ws = ROOMS(); ws.onopen = () => ws.send(JSON.stringify(this.code ? { t: 'host', code: this.code, key: this.pass } : { t: 'host' })); ws.onmessage = e => { let m; if (e.data[0] === '~') { const i = e.data.indexOf('~', 1), L = this.piped.get(+e.data.slice(1, i)); if (L && ws === this.ws) L.ch.onmessage({ data: e.data.slice(i + 1) }); return; } try { m = JSON.parse(e.data); } catch (x) { return; } if (ws === this.ws) this.sign(m); };
    ws.onclose = () => { if (ws === this.ws) for (const L of [...this.piped.values()]) L.end(); if (this.shut || ws !== this.ws) return; if (!this.code) return this.close('The code server does not answer right now, so friends could not join.'); setTimeout(() => { if (!this.shut) this.dial(); }, 5000); }; } // a running game goes on without it; only new friends need it
  sign(m) { if (m.t === 'room') { this.pass = m.key; if (!this.code) { this.code = m.code; this.run(); } else if (m.code !== this.code) this.code = m.code; } else if (m.t === 'ask') this.ask(m.id); else if (m.t === 'relay') this.pipe(m.id); else if (m.t === 'gone') { const L = this.piped.get(m.id); if (L) L.end(); } else if (m.t === 'answer') { const L = this.asks.get(m.id); if (L && L.pc) L.pc.setRemoteDescription({ type: 'answer', sdp: m.d }).catch(() => L.end()); } }
  run() { const W = this.W = new Worker('js/host.js'); W.onerror = e => this.close('The game stopped: ' + e.message); W.onmessage = e => { const m = e.data; if (Array.isArray(m)) { if (m[0] === this.id) this.onmsg(JSON.parse(m[1])); else { const L = this.at.get(m[0]); if (L) L.text(m[1]); } return; }
      const L = this.ref.get(m.ref); this.ref.delete(m.ref); if (L === 'me') { this.id = m.id; return; } if (!L || L.gone) { if (m.id) W.postMessage({ k: 'leave', id: m.id }); return; } if (m.no) return this.refuse(L, m.no); const old = this.at.get(m.id); L.pid = m.id; this.at.set(m.id, L); if (old && old !== L) this.refuse(old, 'You came in from another window.'); };
    W.postMessage({ k: 'open', code: this.code }); this.ref.set(++this.n, 'me'); W.postMessage({ k: 'join', ref: this.n, key: this.hi.key, name: this.hi.name }); }
  refuse(L, m) { L.text(JSON.stringify({ t: 'bye', m })); setTimeout(() => L.end(), 400); }
  async ask(id) { if (this.asks.size > 7) return this.tell({ t: 'full', id }); const pc = new RTCPeerConnection(ICE), L = this.line(id, pc); L.use(pc.createDataChannel('ironwake', { ordered: true }));
    try { await pc.setLocalDescription(await pc.createOffer()); this.tell({ t: 'offer', id, d: await ready(pc) }); } catch (e) { L.end(); } }
  line(id, pc) { const L = new Line(pc, m => this.heard(L, m), () => { clearTimeout(late); if (this.asks.get(id) === L) this.asks.delete(id); if (this.piped.get(id) === L) this.piped.delete(id); if (this.W && L.pid && this.at.get(L.pid) === L) { this.at.delete(L.pid); this.W.postMessage({ k: 'leave', id: L.pid }); } }), late = setTimeout(() => { if (!L.pid) L.end(); }, 25000); this.asks.set(id, L); L.since = 0; L.c = 0; return L; }
  pipe(id) { const old = this.asks.get(id); if (old) { if (!old.pc) return; old.end(); } if (this.asks.size > 7) return this.tell({ t: 'drop', id }); const L = this.line(id, null); this.piped.set(id, L); L.use(new Pipe(this.ws, '~' + id + '~', () => this.tell({ t: 'drop', id }))); L.up = true; }
  heard(L, m) { if (this.shut || !this.W) return; const t = performance.now(); if (t - L.since > 1000) { L.since = t; L.c = 0; } if (++L.c > 90) return L.end(); if (L.pid) { this.W.postMessage({ k: 'msg', id: L.pid, m }); return; }
    if (L.hi || m.t !== 'hi' || typeof m.key !== 'string' || !/^[0-9a-f]{32}$/.test(m.key)) return; L.hi = true; if (m.v !== IW.VERSION) return this.refuse(L, 'The host plays version ' + IW.VERSION + ' and you have another one. Reload the page on both sides.'); if (m.key === this.hi.key) return this.refuse(L, 'You are already hosting this game.'); this.ref.set(++this.n, L); this.W.postMessage({ k: 'join', ref: this.n, key: m.key, name: String(m.name || '').slice(0, 60) }); }
  tell(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(m) { if (this.W && this.id) this.W.postMessage({ k: 'msg', id: this.id, m }); }
  close(why) { if (this.shut) return; this.shut = true; removeEventListener('beforeunload', this.warn); for (const L of this.asks.values()) this.refuse(L, 'The host has closed the game.'); if (this.W) this.W.terminate(); this.W = null; const ws = this.ws; if (ws) setTimeout(() => ws.close(), 500); /* after the goodbyes */ if (why && this.onclose) this.onclose(why); }
}
class Guest {
  constructor(code, hi) { this.L = null; this.shut = false; addEventListener('pagehide', () => this.close()); /* so the host knows at once, and you can join again */ const ws = this.ws = ROOMS(); let why = '', try1 = 0; const hello = () => { clearTimeout(this.late); this.L.text(JSON.stringify({ t: 'hi', ...hi })); };
    const relay = () => { clearTimeout(try1); if (this.shut || this.relay || this.L && this.L.up) return; this.relay = true; const L = this.L; if (L) { L.gone = true; try { L.pc.close(); } catch (e) {} } if (ws.readyState !== 1) return this.lost(''); ws.send(JSON.stringify({ t: 'relay' })); }; ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code })); this.late = setTimeout(() => this.lost('Could not reach the host. Try again, or let the other one host.'), 25000);
    ws.onmessage = async e => { let m; if (e.data[0] === '~') { if (this.relay && this.L.ch) this.L.ch.onmessage({ data: e.data.slice(1) }); return; } try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'err') { why = String(m.msg || ''); return this.lost(why); } if (m.t === 'relay' && this.relay) { VIA = true; this.L = new Line(null, m => this.onmsg && this.onmsg(m), () => this.lost('')); this.L.use(new Pipe(ws, '~', () => ws.close())); this.L.up = true; return hello(); } if (m.t !== 'offer' || this.L || this.shut) return; if (VIA) return relay(); try1 = setTimeout(relay, DIRECT); const pc = new RTCPeerConnection(ICE), L = this.L = new Line(pc, m => this.onmsg && this.onmsg(m), () => L.was ? this.lost('') : relay()); pc.ondatachannel = e => { L.use(e.channel); const go = () => { if (this.relay) return; clearTimeout(try1); L.was = true; hello(); ws.close(); }; if (e.channel.readyState === 'open') go(); else L.onopen = go; };
      try { await pc.setRemoteDescription({ type: 'offer', sdp: m.d }); await pc.setLocalDescription(await pc.createAnswer()); const d = await ready(pc); if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'answer', d })); } catch (x) { L.end(); } };
    ws.onclose = () => { if (this.relay) this.lost(''); else if (!this.L) this.lost('The code server does not answer right now.'); }; }
  lost(why) { if (this.shut) return; this.close(); this.onclose && this.onclose(why); }
  send(m) { if (this.L) this.L.text(JSON.stringify(m)); }
  close() { if (this.shut) return; this.shut = true; clearTimeout(this.late); this.ws.close(); if (this.L) this.L.end(); }
}
Object.assign(IW, { Host, Guest });
}
