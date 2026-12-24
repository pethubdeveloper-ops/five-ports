// Rooms and messages, shared by server.js (your laptop) and worker.js (Cloudflare).
// A socket here is any object with raw(text) to send and shut() to close.
const { randomInt } = require('node:crypto');
const { Game, Oops } = require('./game');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, easier to read out
const VOICE_BYTES = 484, VOICE_PACKETS = 400; // 60 ms each, so 20 seconds of talking is 334
const MAX_ROOMS = 500, IDLE_MS = 3 * 60 * 60 * 1000, EMPTY_LOBBY_MS = 20 * 60 * 1000;

class Rooms {
  constructor({ budget = 80, changed = () => {}, gone = () => {} } = {}) { Object.assign(this, { budget, changed, gone }); this.rooms = new Map(); this.socks = new Set(); }
  send(ws, m) { ws.raw(JSON.stringify(m)); }

  open(ws) { ws.budget = this.budget; ws.vbudget = VOICE_PACKETS; ws.heard = Date.now(); this.socks.add(ws); }
  close(ws) { this.socks.delete(ws); this.detach(ws); }
  message(ws, text) {
    ws.heard = Date.now(); if (--ws.budget < 0) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    try { this.act(ws, m); } catch (e) {
      if (e instanceof Oops) this.send(ws, { t: 'oops', msg: e.message }); else { console.error(e); this.send(ws, { t: 'oops', msg: 'Something went wrong. Try again.' }); }
    }
  }
  refill() { for (const ws of this.socks) { ws.budget = this.budget; ws.vbudget = VOICE_PACKETS; } }
  // Voice: passed to the other players in the same room straight away, never kept.
  canTalk(room) { return room.game.opts.voice && room.game.opts.sound === 'all'; }
  voice(ws, data) {
    ws.heard = Date.now(); const room = ws.room;
    if (!room || !ws.pid || !ws.mic || data.length !== VOICE_BYTES || !this.canTalk(room) || --ws.vbudget < 0 || !room.game.mayTalk(ws.pid)) return;
    const out = new Uint8Array(data.length + 1); out[0] = ws.vn; out.set(data, 1);
    for (const s of room.socks) if (s.pid && s.pid !== ws.pid) s.sound(out);
  }

  here(room) { return new Set([...room.socks].map(s => s.pid).filter(Boolean)); }
  push(room) {
    room.game.touched = Date.now();
    const on = this.here(room); room.game.checkKicks(id => on.has(id)); const screens = [...room.socks].some(s => !s.pid);
    if (!this.canTalk(room)) for (const s of room.socks) s.mic = false;
    const voice = [...room.socks].filter(s => s.pid && s.mic).map(s => ({ id: s.pid, n: s.vn }));
    for (const s of room.socks) this.send(s, { t: 'state', s: { ...room.game.view(s.pid, id => on.has(id)), screens, voice } });
    this.changed(room.game);
  }
  detach(ws) { const r = ws.room; if (!r) return; r.socks.delete(ws); ws.room = null; ws.pid = null; ws.mic = false; this.push(r); }
  attach(ws, room, player) {
    if (ws.room) this.detach(ws);
    ws.room = room; ws.pid = player ? player.id : null; ws.mic = false;
    const taken = new Set([...room.socks].map(s => s.vn)); ws.vn = 1; while (taken.has(ws.vn) && ws.vn < 255) ws.vn++; // the number that marks this player's voice
    room.socks.add(ws);
    if (player) this.send(ws, { t: 'seat', code: room.game.code, token: player.token });
    this.push(room);
  }
  drop(code) { this.rooms.delete(code); this.gone(code); }
  find(ws, code) {
    const r = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!r) { ws.misses = (ws.misses || 0) + 1; if (ws.misses > 15) ws.shut(); throw new Oops('No room with that code. Check the four letters.'); }
    return r;
  }

  act(ws, m) {
    if (m.t === 'hi') return; // open screens say this now and then, so the server knows they are alive
    if (m.t === 'create') {
      if (this.rooms.size >= MAX_ROOMS) throw new Oops('Too many rooms right now. Try again later.');
      let code; do { code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); } while (this.rooms.has(code));
      const room = { game: new Game(code), socks: new Set() }, p = room.game.addPlayer(m.name);
      this.rooms.set(code, room); return this.attach(ws, room, p);
    }
    if (m.t === 'join') { const r = this.find(ws, m.code); return this.attach(ws, r, r.game.addPlayer(m.name)); }
    if (m.t === 'watch') return this.attach(ws, this.find(ws, m.code), null);
    if (m.t === 'resume') { const r = this.rooms.get(String(m.code || '')), p = r && r.game.byToken(m.token); return p ? this.attach(ws, r, p) : this.send(ws, { t: 'gone' }); }
    const room = ws.room, id = ws.pid; if (!room || !id) throw new Oops('Join a room first.');
    const g = room.game;
    if (!g.find(id) && !['leave', 'voice', 'nudge'].includes(m.t)) throw new Oops('You are watching this game. You play in the next one.');
    if (m.t === 'nudge') { // call whoever the game is waiting for
      const now = Date.now(), on = this.here(room), who = g.waiting().filter(x => x !== id && on.has(x)); if (now - (ws.nudged || 0) < 4000) throw new Oops('Wait a few seconds before you notify again.');
      if (!who.length) throw new Oops('Nobody to notify right now.'); ws.nudged = now; const from = [...g.players, ...g.guests].find(p => p.id === id).name;
      for (const s of room.socks) if (who.includes(s.pid)) this.send(s, { t: 'nudge', from });
      return this.send(ws, { t: 'nudged', to: who.map(x => g.find(x).name) });
    }
    switch (m.t) {
      case 'start': g.start(id); break; case 'ready': g.ready(id); break; case 'aboard': g.aboard(id, m.on); break; case 'propose': g.propose(id); break; case 'next': g.next(id); break;
      case 'lobby': g.lobby(id); break; case 'finished': g.finished(id); break; case 'decode': g.decode(id, m.word); break; case 'accuse': g.accuse(id, m.id); break; case 'handover': g.handOver(id); break; case 'toggle': g.toggle(id, m.id); break; case 'strike': g.strike(id, m.id); break;
      case 'voice': if (m.on && !this.canTalk(room)) throw new Oops('The host turned voice chat off.'); ws.mic = !!m.on; break;
      case 'voteout': { const on = this.here(room); g.voteOut(id, m.id, x => on.has(x)); break; }
      case 'look': g.look(id, m.id); break; case 'set': g.set(id, m.k, m.v); break; case 'vote': g.vote(id, m.yes); break; case 'play': g.play(id, m.success); break;
      case 'leave': case 'kick': {
        const who = m.t === 'leave' ? id : m.id; if (m.t === 'kick' && id !== g.hostId) throw new Oops('Only the host can remove players.');
        g.removePlayer(who);
        for (const s of [...room.socks]) if (s.pid === who) { room.socks.delete(s); s.room = null; s.pid = null; s.mic = false; this.send(s, { t: 'gone' }); }
        if (!g.players.length) { for (const s of room.socks) { s.room = null; this.send(s, { t: 'gone' }); } this.drop(g.code); return; }
        break;
      }
      default: return;
    }
    this.push(room);
  }

  tick() { // the clocks. They wait while nobody is connected.
    const now = Date.now();
    for (const r of this.rooms.values()) {
      if (!r.game.deadline || r.game.deadline > now) continue;
      if (![...r.socks].some(s => s.pid)) { r.game.deadline = now + 20000; continue; }
      try { r.game.expire(); } catch (e) { console.error(e); r.game.deadline = now + 60000; }
      this.push(r);
    }
  }
  sweep() { for (const [c, r] of this.rooms) if (!r.socks.size && Date.now() - r.game.touched > (r.game.phase === 'lobby' ? EMPTY_LOBBY_MS : IDLE_MS)) this.drop(c); }
}
module.exports = { Rooms };
