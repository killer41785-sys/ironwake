/* The host's background worker: it runs the co-op game (js/room.js), so drawing never slows it down and it goes on while the host looks at another tab. */
importScripts('sim.js', 'bombs.js', 'mines.js', 'arms.js', 'laser.js', 'land.js', 'air.js', 'fleet.js', 'designs.js', 'factions.js', 'survival.js', 'encounters.js', 'isles.js', 'dock.js', 'campaign.js', 'unbroken.js', 'trade.js', 'room.js');
let room = null, last = performance.now();
onmessage = e => { const m = e.data; if (m.k === 'open') { room = new IW.Room(m.code, (id, text) => postMessage([id, text])); return; } if (!room) return;
  if (m.k === 'join') { const r = room.join(m.key, m.name); postMessage({ k: 'in', ref: m.ref, id: r.p ? r.p.id : 0, no: r.no }); if (r.p) { room.lobby(); if (room.W) room.full(r.p); } } else if (m.k === 'leave') room.leave(m.id); else if (m.k === 'msg') room.hear(m.id, m.m); };
setInterval(() => { const t = performance.now(); if (room) room.tick(Math.min(.12, (t - last) / 1000)); last = t; }, 8);
