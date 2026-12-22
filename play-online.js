// Runs the game on this computer and opens a free temporary public link with Cloudflare Quick Tunnels.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), { Resolver } = require('dns').promises;
const { openBrowser, PORT } = require('./server');

const places = [process.env.CLOUDFLARED, path.join(__dirname, 'cloudflared.exe'),
  ...['ProgramFiles(x86)', 'ProgramFiles'].map(k => process.env[k] && path.join(process.env[k], 'cloudflared', 'cloudflared.exe')),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe')];
const bin = places.find(p => p && fs.existsSync(p)) || 'cloudflared';
const wait = ms => new Promise(r => setTimeout(r, ms));

async function ready(url) { // the new address needs a few seconds before it can be found
  const r = new Resolver(); r.setServers(['1.1.1.1']);
  for (let i = 0; i < 15; i++) { await wait(2000); try { await r.resolve4(new URL(url).hostname); return; } catch {} }
}
let link = '', log = '';
console.log('Making a public link. This takes a few seconds...');
const tunnel = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
const read = async b => {
  log = (log + b).slice(-6000);
  const m = !link && log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  link = process.env.PUBLIC_URL = m[0];
  if (!process.env.SKIP_WAIT) await ready(link);
  console.log(`\n  ==============================================\n  SEND THIS LINK TO YOUR FRIENDS:\n\n  ${link}\n\n  Keep this window open while you play.\n  ==============================================\n`);
  if (process.env.OPEN_BROWSER_ONLINE) openBrowser(link);
};
tunnel.stdout.on('data', read); tunnel.stderr.on('data', read);
tunnel.on('error', () => { console.log('\nCloudflare Tunnel (cloudflared) is not installed. See "Play online for free" in README.md.\nThe game still works on your own Wi-Fi.'); });
tunnel.on('exit', c => { if (c !== null) { delete process.env.PUBLIC_URL; console.log(`\nThe public link stopped. Close this window and start again for a new link.${link ? '' : '\nDetails:\n' + log}`); } });
const stop = () => { tunnel.kill(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', () => tunnel.kill());
