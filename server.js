// Static file server + room relay for First Light. No dependencies: `node server.js`.
// The relay only passes messages between a room's host and its guests; the host's browser runs the hunt.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = process.env.PORT || 8080;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const PUBLIC = /^\/(index\.html|style\.css|sw\.js|manifest\.webmanifest|js\/[\w-]+\.js|icons\/[\w-]+\.png)$/;

const server = http.createServer((req, res) => {
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  if (!PUBLIC.test(p)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(ROOT, p), (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(data);
  });
});

const rooms = new Map(); let nextId = 1;
const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]; if (!rooms.has(c)) return c; } };
const cleanName = n => String(n || 'Hunter').replace(/[^\w .'-]/g, '').slice(0, 12) || 'Hunter';

function frame(str) {
  const b = Buffer.from(str), n = b.length;
  const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })();
  return Buffer.concat([h, b]);
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'], origin = req.headers.origin;
  let sameOrigin = true; try { sameOrigin = !origin || new URL(origin).host === req.headers.host; } catch { sameOrigin = false; }
  if (req.url !== '/ws' || !key || !sameOrigin) return sock.destroy();
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
    crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  const c = { id: 'p' + nextId++, sock, room: null, host: false, name: '', alive: true };
  c.send = o => { if (!sock.destroyed) sock.write(frame(JSON.stringify(o))); };
  let buf = Buffer.alloc(0), parts = [];
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80; let len = buf[1] & 127, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (!masked || len > 262144) return sock.destroy();
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4), data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      if (op === 8) return sock.destroy();
      if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, data.length]), data.subarray(0, 125)])); continue; }
      if (op === 10) { c.alive = true; continue; }
      parts.push(data);
      if (fin) { const text = Buffer.concat(parts).toString(); parts = []; let m; try { m = JSON.parse(text); } catch { continue; } onMessage(c, m); }
    }
  });
  const gone = () => { if (c.gone) return; c.gone = true; leave(c); };
  sock.on('close', gone); sock.on('error', gone);
  c.ping = setInterval(() => { if (!c.alive) return sock.destroy(); c.alive = false; if (!sock.destroyed) sock.write(Buffer.from([0x89, 0])); }, 25000);
});

function onMessage(c, m) {
  const room = c.room && rooms.get(c.room);
  if (m.t === 'create' && !c.room) {
    c.name = cleanName(m.name); c.host = true; c.room = newCode(); rooms.set(c.room, { host: c, peers: new Map() });
    c.send({ t: 'created', code: c.room, id: c.id });
  } else if (m.t === 'join' && !c.room) {
    const r = rooms.get(String(m.code || '').toUpperCase());
    if (!r) return c.send({ t: 'err', m: 'No room with that code.' });
    if (r.peers.size >= 3) return c.send({ t: 'err', m: 'That blind is full (4 hunters).' });
    c.name = cleanName(m.name); c.room = String(m.code).toUpperCase(); r.peers.set(c.id, c);
    c.send({ t: 'joined', code: c.room, id: c.id }); r.host.send({ t: 'peer', id: c.id, name: c.name });
  } else if (!room) return;
  else if (m.t === 'host' && !c.host) room.host.send({ t: 'msg', from: c.id, d: m.d });
  else if (m.t === 'all' && c.host) { const f = frame(JSON.stringify({ t: 'msg', from: c.id, d: m.d })); for (const p of room.peers.values()) if (!p.sock.destroyed) p.sock.write(f); }
  else if (m.t === 'to' && c.host) { const p = room.peers.get(m.id); if (p) p.send({ t: 'msg', from: c.id, d: m.d }); }
}

function leave(c) {
  clearInterval(c.ping);
  const room = c.room && rooms.get(c.room); if (!room) return;
  if (c.host) { for (const p of room.peers.values()) { p.send({ t: 'closed' }); p.room = null; } rooms.delete(c.room); }
  else { room.peers.delete(c.id); room.host.send({ t: 'left', id: c.id }); }
}

server.listen(PORT, () => console.log(`First Light running at http://localhost:${PORT}`));
