const os = require('os'), http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { Game } = require('./game');
const { Rooms } = require('./rooms');

const PORT = process.env.PORT || 5000;
const PUB = path.join(__dirname, 'public');
const BUDGET = Number(process.env.MSG_BUDGET) || 80; // messages per connection per 20 seconds
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };

// This computer's Wi-Fi addresses, so phones can reach a game that runs on a laptop.
const lan = () => Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map(i => i.address)
  .sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'));
function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { require('child_process').spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {}
}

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
const rooms = new Rooms({ budget: BUDGET });
wss.on('connection', ws => {
  const s = { raw: t => { if (ws.readyState === 1) ws.send(t); }, sound: b => { if (ws.readyState === 1 && ws.bufferedAmount < 60000) ws.send(b); }, shut: () => ws.close() };
  ws.alive = true; rooms.open(s);
  ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  ws.on('message', (buf, binary) => binary ? rooms.voice(s, buf) : rooms.message(s, buf)); ws.on('close', () => rooms.close(s));
});
Game.speed = Number(process.env.CLOCK_SPEED) || 1;
setInterval(() => rooms.tick(), 300).unref();
setInterval(() => { rooms.refill(); for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 20000).unref();
setInterval(() => rooms.sweep(), 600000).unref();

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
