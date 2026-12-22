// Runs the game on this computer and opens a free temporary public link with Cloudflare Quick Tunnels.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const { Resolver } = require('dns').promises;
const { openBrowser, PORT } = require('./server');

const places = [process.env.CLOUDFLARED, path.join(__dirname, 'cloudflared.exe'),
  ...['ProgramFiles(x86)', 'ProgramFiles'].map(k => process.env[k] && path.join(process.env[k], 'cloudflared', 'cloudflared.exe')),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe')];
const bin = places.find(p => p && fs.existsSync(p)) || 'cloudflared';
const PATIENCE = Number(process.env.TUNNEL_WAIT) || 25000;
const wait = ms => new Promise(r => setTimeout(r, ms));
let tunnel, closing = false;

async function findable(url) { // the new address needs a few seconds before it can be found
  if (process.env.SKIP_WAIT) return;
  const r = new Resolver(); r.setServers(['1.1.1.1']);
  for (let i = 0; i < 10; i++) { await wait(1500); try { await r.resolve4(new URL(url).hostname); return; } catch {} }
}

// Resolves with the link only once this computer is really connected to Cloudflare. A link alone is not enough (error 1033).
function connect(extra) {
  return new Promise(resolve => {
    let log = '', link = '', up = false, done = false;
    const finish = r => { if (done) return; done = true; clearTimeout(timer); resolve({ log, ...r }); };
    const t = tunnel = spawn(bin, ['tunnel', '--no-autoupdate', ...extra, '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { finish({ why: 'timeout' }); t.kill(); }, PATIENCE);
    const read = b => {
      log = (log + b).slice(-8000);
      const m = !link && log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
      if (m) link = m[0];
      if (/Registered tunnel connection|Connection [0-9a-f-]{36} registered/i.test(log)) up = true;
      if (link && up) finish({ link });
    };
    t.stdout.on('data', read); t.stderr.on('data', read);
    t.on('error', () => finish({ why: 'missing' }));
    t.on('exit', () => {
      if (done && !closing && link && up) { delete process.env.PUBLIC_URL; console.log('\nThe public link stopped. Close this window and start again for a new link.'); }
      finish({ why: 'stopped' });
    });
  });
}

(async () => {
  console.log('Making a public link. This can take up to a minute...');
  let r = await connect([]);
  if (!r.link && r.why !== 'missing') {
    console.log('Still connecting. Trying another way...');
    r = await connect(['--protocol', 'http2']);
  }
  if (r.why === 'missing') return console.log('\nCloudflare Tunnel (cloudflared) is not installed. See "Play online for free" in README.md.\nThe game still works on your own Wi-Fi.');
  if (!r.link) {
    return console.log(`\nCould not connect to Cloudflare. This internet connection probably blocks it.
  1. Connect the laptop to a phone hotspot, close this window and start again.
  2. Turn off any VPN (including Cloudflare WARP) and try again.
The game still works for phones on the same Wi-Fi, using the address above.

Details for troubleshooting:\n${r.log.split(/\r?\n/).filter(l => /ERR|WRN|fail|error/i.test(l)).slice(-6).join('\n') || r.log.slice(-600)}`);
  }
  await findable(r.link);
  process.env.PUBLIC_URL = r.link; // the QR code uses this
  console.log(`\n  ==============================================\n  SEND THIS LINK TO YOUR FRIENDS:\n\n  ${r.link}\n\n  Keep this window open while you play.\n  ==============================================\n`);
  if (process.env.OPEN_BROWSER_ONLINE) openBrowser(r.link);
})();
const stop = () => { closing = true; if (tunnel) tunnel.kill(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', () => { closing = true; if (tunnel) tunnel.kill(); });
