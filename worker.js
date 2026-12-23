// The internet version. Runs on Cloudflare's free plan with no laptop. Same rules and rooms as server.js.
import { DurableObject } from 'cloudflare:workers';
import QRCode from 'qrcode';
import gameCode from './game.js';
import roomCode from './rooms.js';
const { Game } = gameCode, { Rooms } = roomCode;
const SILENT_MS = 90 * 1000; // open screens speak every 25 seconds, so a silent one is gone

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/qr.svg') {
      const c = (url.searchParams.get('c') || '').toUpperCase();
      if (!/^[A-Z]{4}$/.test(c)) return new Response('Bad code', { status: 400 });
      const svg = await QRCode.toString(`${url.origin}/?room=${c}`, { type: 'svg', margin: 1, color: { dark: '#2B1A10', light: '#F6ECD6' } });
      return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.HARBOUR.get(env.HARBOUR.idFromName('harbour'), { locationHint: 'apac' }).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};

// One harbour holds every room. It stays within the free plan even if somebody plays all day.
export class Harbour extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.dirty = new Set(); this.saving = null; this.clocks = null; Game.speed = Number(env.CLOCK_SPEED) || 1; // both settings are only used by tests
    this.rooms = new Rooms({ budget: Number(env.MSG_BUDGET) || 80, changed: g => { this.dirty.add(g.code); this.saveSoon(); }, gone: c => { this.dirty.delete(c); ctx.storage.delete('room:' + c); } });
    ctx.blockConcurrencyWhile(async () => { // games survive a nap or an update
      for (const [, data] of await ctx.storage.list({ prefix: 'room:' })) this.rooms.rooms.set(data.code, { game: Game.from(data), socks: new Set() });
      this.rooms.sweep();
    });
  }
  saveSoon() { if (!this.saving) this.saving = setTimeout(() => this.save(), 1500); }
  save() {
    clearTimeout(this.saving); this.saving = null;
    for (const c of this.dirty) { const r = this.rooms.rooms.get(c); if (r) this.ctx.storage.put('room:' + c, { ...r.game }); }
    this.dirty.clear();
  }
  wake() {
    if (this.clocks) return;
    this.clocks = [setInterval(() => this.rooms.tick(), 300), setInterval(() => this.rooms.refill(), 20000), setInterval(() => {
      const now = Date.now(); for (const s of [...this.rooms.socks]) if (now - s.heard > SILENT_MS) s.shut();
      this.rooms.sweep();
    }, 30000)];
  }
  rest() { if (!this.clocks || this.rooms.socks.size) return; this.clocks.forEach(clearInterval); this.clocks = null; this.save(); }
  fetch() {
    if (this.rooms.socks.size >= 2000) return new Response('Full', { status: 503 });
    const [client, ws] = Object.values(new WebSocketPair()); ws.binaryType = 'arraybuffer'; ws.accept();
    let over = false; const end = () => { if (over) return; over = true; this.rooms.close(s); this.rest(); };
    const s = { raw: t => { if (!over) try { ws.send(t); } catch { /* it is closing */ } }, sound: b => { if (!over) try { ws.send(b); } catch { /* it is closing */ } }, shut: () => { try { ws.close(1000, 'bye'); } catch { /* already closed */ } end(); } };
    this.rooms.open(s); this.wake();
    ws.addEventListener('message', e => { if (typeof e.data !== 'string') { if (e.data.byteLength <= 600) this.rooms.voice(s, new Uint8Array(e.data)); } else if (e.data.length <= 2048) this.rooms.message(s, e.data); });
    ws.addEventListener('close', () => { try { ws.close(); } catch { /* already closed */ } end(); }); ws.addEventListener('error', end);
    return new Response(null, { status: 101, webSocket: client });
  }
}
