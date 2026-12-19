// LAN server: serves the game files + relays WebSocket messages between players. No npm needed.
// Many games at once: each game = room (named by its host). Messages go only to PCs in the same room.
// Run on host PC:  node server.js [port]   (default 8731). Others open http://<host-ip>:8731
// https: put cert.pem + key.pem next to this file (e.g. from mkcert) = server speaks https + wss, else plain http
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os'), zlib = require('zlib');
const root = __dirname, port = +process.argv[2] || 8731, MAXPC = +process.env.PW_MAX || 32; // PCs per game (PW_MAX=100: stress tests)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const pem = f => path.join(root, f), tls = fs.existsSync(pem('cert.pem')) && fs.existsSync(pem('key.pem'));
const srv = (tls ? https.createServer.bind(null, { cert: fs.readFileSync(pem('cert.pem')), key: fs.readFileSync(pem('key.pem')) }) : http.createServer)((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const f = path.join(root, u);
  if (!(u === '/index.html' || /^\/src\/[\w.-]+\.js$/.test(u)) || !f.startsWith(root + path.sep)) { r.writeHead(403); return r.end(); } // game files only
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)], 'Cache-Control': 'no-store' });
    r.end(d);
  });
});

// ---- tiny WebSocket: handshake, read frames, write text frames ----
const socks = new Set(), rooms = new Map(); // room name -> { host, socks, game }
let nextId = 0; // every PC gets own id
// log only big changes (game opened / joined / started / closed), with time
const log = t => console.log(new Date().toTimeString().slice(0, 8) + '  ' + t);
const pcs = rm => rm.socks.size + ' PC' + (rm.socks.size > 1 ? 's' : '');
const send = (s, o) => s.write(frame(Buffer.from(JSON.stringify(o)), 1));
// permessage-deflate (browser built in): big msgs packed once, same bytes to every PC that asked for it. No shared window = each msg alone
const TAIL = Buffer.from([0, 0, 255, 255]);
const zip = m => { const z = zlib.deflateRawSync(m, { level: 3, finishFlush: zlib.constants.Z_SYNC_FLUSH }); return z.slice(0, z.length - 4); };
const unzip = m => zlib.inflateRawSync(Buffer.concat([m, TAIL]), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
const stat = { b: 0, raw: 0, n: 0, t: Date.now() }; // PW_STATS=1: log bytes sent every 10 s
if (process.env.PW_STATS) setInterval(() => { const s = (Date.now() - stat.t) / 1000; log(`sent ${(stat.b * 8 / s / 1e6).toFixed(2)} Mbit/s (unpacked ${(stat.raw * 8 / s / 1e6).toFixed(2)}), ${(stat.n / s) | 0} msg/s, ${[...socks].filter(q => q.zip).length}/${socks.size} PCs packed`); stat.b = stat.raw = stat.n = 0; stat.t = Date.now(); }, 10000);
srv.on('upgrade', (q, sock) => {
  const key = q.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.zip = /permessage-deflate/.test(q.headers['sec-websocket-extensions'] || '');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n'
    + (sock.zip ? 'Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n' : '') + '\r\n');
  sock.setNoDelay(true);
  let buf = Buffer.alloc(0), part = [], zin = false; // zin: msg being read came packed
  sock.id = ++nextId;
  socks.add(sock);
  sock.room = null;
  send(sock, { t: 'hello', id: sock.id });
  send(sock, roomList());
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) { // whole frames only
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80, rsv1 = buf[0] & 0x40;
      let len = buf[1] & 127, o = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); o = 10; }
      const mk = masked ? buf.slice(o, o + 4) : null; if (masked) o += 4;
      if (buf.length < o + len) return;
      const pl = Buffer.from(buf.slice(o, o + len)); buf = buf.slice(o + len);
      if (mk) for (let i = 0; i < pl.length; i++) pl[i] ^= mk[i & 3];
      if (op === 8) return sock.end();
      if (op === 9) { sock.write(frame(pl, 10)); continue; } // ping -> pong
      if (op === 1 || op === 0) {
        if (op === 1) zin = !!rsv1;
        part.push(pl);
        if (!fin) continue;
        let msg = Buffer.concat(part); part = [];
        if (zin) { try { msg = unzip(msg); } catch (e) { continue; } }
        const rm = sock.room && rooms.get(sock.room);
        if (!rm) { let m; try { m = JSON.parse(msg); } catch (e) { continue; } if (m.t === 'room') enter(sock, m); continue; } // not in a game yet: only 'room' msgs
        if (sock === rm.host && msg.toString('utf8', 0, 14).startsWith('{"t":"rename"')) { try { rename(rm, sock.room, JSON.parse(msg).name); } catch (e) { } continue; }
        if (sock === rm.host) { const h = msg.toString('utf8', 0, 14); if (h.startsWith('{"t":"start"')) { if (!rm.game) log('game "' + sock.room + '" started, ' + pcs(rm)); rm.game = true; rooms_(); } else if (h.startsWith('{"t":"menu"')) { if (rm.game) log('game "' + sock.room + '" back in lobby'); rm.game = false; rooms_(); }
          else if (h.startsWith('{"t":"lobby"')) { try { const nm = JSON.parse(msg).lobby.map(p => String(p.name).slice(0, 12)); if (nm.join() !== (rm.names || []).join()) { rm.names = nm; rooms_(); } } catch (e) { } } } // player names for join list
        let f = null, fz = null; // plain / packed frame, each made once
        for (const s of rm.socks) if (s !== sock) {
          const z = s.zip && msg.length > 200;
          const out = z ? fz || (fz = frame(zip(msg), 1, true)) : f || (f = frame(msg, 1));
          s.write(out); stat.b += out.length; stat.raw += msg.length; stat.n++;
        } // relay to the others in this game
      }
    }
  });
  const bye = () => {
    if (!socks.delete(sock)) return;
    const rm = sock.room && rooms.get(sock.room);
    if (rm) {
      rm.socks.delete(sock);
      if (sock === rm.host) { log('game "' + sock.room + '" closed: host left' + (rm.socks.size ? ', ' + pcs(rm) + ' sent back to game list' : '')); rooms.delete(sock.room); for (const s of rm.socks) { s.room = null; send(s, { t: 'gone' }); } } // host left: game over for all
      else { log('PC left game "' + sock.room + '", ' + pcs(rm) + ' now'); peers(rm); }
    }
    rooms_();
  };
  sock.on('close', bye); sock.on('error', bye);
});

function frame(pl, op, packed) {
  const b0 = 0x80 | (packed ? 0x40 : 0) | op, n = pl.length, h = n < 126 ? Buffer.from([b0, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  if (n >= 126 && n < 65536) { h[0] = b0; h[1] = 126; h.writeUInt16BE(n, 2); }
  else if (n >= 65536) { h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, pl]);
}

// host opens a room (name made unique), others enter one that is open and not full. Playing = they watch, or take back their team (host decides)
function enter(sock, m) {
  let rm;
  if (m.host) {
    const name = free(m.name);
    rm = { host: sock, socks: new Set([sock]), game: false }; rooms.set(name, rm); sock.room = name; log('game "' + name + '" opened (' + rooms.size + ' game' + (rooms.size > 1 ? 's' : '') + ' on server)');
  } else {
    rm = rooms.get(m.name);
    const why = !rm ? 'that game is gone' : rm.socks.size >= MAXPC ? 'that game is full' : '';
    if (why) return send(sock, { t: 'err', why });
    rm.socks.add(sock); sock.room = m.name; log('PC joined game "' + m.name + '", ' + pcs(rm) + ' now');
  }
  send(sock, { t: 'in', room: sock.room });
  peers(rm); rooms_();
}
// unique game name (taken -> 'name 2', 'name 3'...)
function free(want) {
  const base = String(want || '').trim().slice(0, 20) || 'game';
  let name = base; for (let k = 2; rooms.has(name); k++) name = base + ' ' + k;
  return name;
}
// host renames its game: everybody in it learns the new name
function rename(rm, old, want) {
  if (String(want || '').trim().slice(0, 20) === old) return;
  rooms.delete(old);
  const name = free(want);
  rooms.set(name, rm);
  for (const s of rm.socks) { s.room = name; send(s, { t: 'in', room: name }); }
  log('game "' + old + '" renamed to "' + name + '"');
  rooms_();
}
// PCs in a room learn who is in it
function peers(rm) { for (const s of rm.socks) send(s, { t: 'peers', n: rm.socks.size, ids: [...rm.socks].map(q => q.id) }); }
// PCs not in a game see the open games
function roomList() { return { t: 'rooms', list: [...rooms].map(([name, r]) => ({ name, n: r.socks.size, game: r.game, names: r.names || [] })) }; }
function rooms_() { const l = roomList(); for (const s of socks) if (!s.room) send(s, l); }

srv.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log('Port ' + port + ' is busy (server already running?). Stop it, or use other port: node server.js 8732');
  process.exit(1);
});
srv.listen(port, '0.0.0.0', () => {
  console.log('PlanetWar server on port ' + port + (tls ? ' (https)' : ''));
  for (const l of Object.values(os.networkInterfaces()).flat())
    if (l.family === 'IPv4' && !l.internal) console.log('  other PC opens: http' + (tls ? 's' : '') + '://' + l.address + ':' + port);
});
