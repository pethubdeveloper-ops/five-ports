const os = require('os'), http = require('http'), fs = require('fs'), path = require('path');
const { randomInt } = require('crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { Game, Oops } = require('./game');

const PORT = process.env.PORT || 5000;
const PUB = path.join(__dirname, 'public');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, easier to read out
const BUDGET = Number(process.env.MSG_BUDGET) || 80; // messages per connection per 20 seconds
const MAX_ROOMS = 500, IDLE_MS = 3 * 60 * 60 * 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };

// This computer's Wi-Fi addresses, so phones can reach a game that runs on a laptop.
const lan = () => Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map(i => i.address)
  .sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'));
function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { require('child_process').spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {}
}
const rooms = new Map(); // code -> { game, socks:Set }

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  if (url.pathname === '/health') { res.writeHead(200).end('ok'); return; }
  if (url.pathname === '/qr.svg') {
    const c = (url.searchParams.get('c') || '').toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) { res.writeHead(400).end(); return; }
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() === 'https' ? 'https' : 'http';
    let host = String(req.headers.host || '');
    if (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) && lan()[0]) host = lan()[0] + ':' + PORT; // phones cannot open "localhost"
    const base = process.env.PUBLIC_URL || `${proto}://${host}`; // PUBLIC_URL is set by play-online.js
    const svg = await QRCode.toString(`${base}/?room=${c}`, { type: 'svg', margin: 1, color: { dark: '#2B1A10', light: '#F6ECD6' } });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).end(svg); return;
  }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.normalize(path.join(PUB, p === '/' ? 'index.html' : p));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Cache-Control': /\.(jpg|webp|woff2|mp3)$/.test(ext) ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };

function push(room) {
  room.game.touched = Date.now();
  const on = new Set([...room.socks].map(s => s.pid).filter(Boolean));
  const screens = [...room.socks].some(s => !s.pid);
  for (const s of room.socks) send(s, { t: 'state', s: { ...room.game.view(s.pid, id => on.has(id)), screens } });
}
function detach(ws) {
  const r = ws.room; if (!r) return;
  r.socks.delete(ws); ws.room = null; ws.pid = null; push(r);
}
function attach(ws, room, player) {
  if (ws.room) detach(ws);
  ws.room = room; ws.pid = player ? player.id : null; room.socks.add(ws);
  if (player) send(ws, { t: 'seat', code: room.game.code, token: player.token });
  push(room);
}
function getRoom(ws, code) {
  code = String(code || '').toUpperCase().trim();
  const r = rooms.get(code);
  if (!r) { ws.misses = (ws.misses || 0) + 1; if (ws.misses > 15) ws.close(); throw new Oops('No room with that code. Check the four letters.'); }
  return r;
}

const actions = {
  create(ws, m) {
    if (rooms.size >= MAX_ROOMS) throw new Oops('Too many rooms right now. Try again later.');
    let code; do { code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); } while (rooms.has(code));
    const room = { game: new Game(code), socks: new Set() };
    const p = room.game.addPlayer(m.name); rooms.set(code, room); attach(ws, room, p);
  },
  join(ws, m) { const r = getRoom(ws, m.code); attach(ws, r, r.game.addPlayer(m.name)); },
  watch(ws, m) { attach(ws, getRoom(ws, m.code), null); },
  resume(ws, m) {
    const r = rooms.get(String(m.code || '')), p = r && r.game.byToken(m.token);
    if (!p) { send(ws, { t: 'gone' }); return; }
    attach(ws, r, p);
  }
};
const inRoom = {
  start: g => g.start, ready: g => g.ready, propose: g => g.propose, next: g => g.next, lobby: g => g.lobby, handover: g => g.handOver
};
function act(ws, m) {
  if (m.t === 'hi') return; // sent by open screens every few minutes so free hosts do not fall asleep mid-game
  if (Object.hasOwn(actions, m.t)) return actions[m.t](ws, m);
  const room = ws.room, id = ws.pid;
  if (!room || !id) throw new Oops('Join a room first.');
  const g = room.game;
  if (Object.hasOwn(inRoom, m.t)) inRoom[m.t](g).call(g, id);
  else if (m.t === 'toggle') g.toggle(id, m.id);
  else if (m.t === 'strike') g.strike(id, m.id);
  else if (m.t === 'look') g.look(id, m.id);
  else if (m.t === 'set') g.set(id, m.k, m.v);
  else if (m.t === 'vote') g.vote(id, m.yes);
  else if (m.t === 'play') g.play(id, m.success);
  else if (m.t === 'leave' || m.t === 'kick') {
    const who = m.t === 'leave' ? id : m.id;
    if (m.t === 'kick' && id !== g.hostId) throw new Oops('Only the host can remove players.');
    g.removePlayer(who);
    for (const s of [...room.socks]) if (s.pid === who) { room.socks.delete(s); s.room = null; s.pid = null; send(s, { t: 'gone' }); }
    if (!g.players.length) { for (const s of room.socks) { s.room = null; send(s, { t: 'gone' }); } rooms.delete(g.code); return; }
  } else return;
  push(room);
}

wss.on('connection', ws => {
  ws.alive = true; ws.budget = BUDGET;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', buf => {
    if (--ws.budget < 0) return;
    let m; try { m = JSON.parse(buf); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    try { act(ws, m); } catch (e) {
      if (e instanceof Oops) send(ws, { t: 'oops', msg: e.message }); else { console.error(e); send(ws, { t: 'oops', msg: 'Something went wrong. Try again.' }); }
    }
  });
  ws.on('close', () => detach(ws));
});
// The clocks. They wait while nobody is connected.
Game.speed = Number(process.env.CLOCK_SPEED) || 1;
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (!r.game.deadline || r.game.deadline > now) continue;
    if (![...r.socks].some(s => s.pid)) { r.game.deadline = now + 20000; continue; }
    try { r.game.expire(); } catch (e) { console.error(e); r.game.deadline = now + 60000; }
    push(r);
  }
}, 300).unref();
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.budget = BUDGET; ws.ping(); } }, 20000).unref();
setInterval(() => { for (const [c, r] of rooms) if (!r.socks.size && Date.now() - r.game.touched > IDLE_MS) rooms.delete(c); }, 600000).unref();

wss.on('error', () => {}); // startup errors are reported by the server handler below
server.on('error', e => {
  console.log(e.code === 'EADDRINUSE' ? 'Five Ports is already running. Close the other black window first.' : e.message); process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log('Five Ports is running on port ' + PORT);
  if (process.env.OPEN_BROWSER) openBrowser('http://localhost:' + PORT);
  if (!process.env.RENDER) for (const a of lan()) console.log(`On the same Wi-Fi, open:  http://${a}:${PORT}`);
});

module.exports = { openBrowser, PORT };
