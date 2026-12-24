// Plays many full games over real connections and checks the rules, the clocks, and that no screen is ever sent a secret it should not have.
const assert = require('assert'), { spawn } = require('child_process'), path = require('path'), WebSocket = require('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms)), rnd = n => Math.floor(Math.random() * n);
const { PLAN } = require('../game');
for (const [n, [bad, sizes, needs]] of Object.entries(PLAN)) sizes.forEach((k, i) => { assert(bad * 2 < n, 'crew outnumbers pirates'); assert(k <= n - bad, 'an all-crew team is possible'); assert(needs[i] <= bad && needs[i] < k); });
let URL_;
class C {
  constructor() { this.oops = []; this.raw = []; }
  open() { return new Promise((ok, no) => { this.ws = new WebSocket(URL_); this.ws.on('open', ok); this.ws.on('error', no); this.ws.on('message', (b, bin) => { if (bin) return; const m = JSON.parse(b); if (m.t === 'state') { this.s = m.s; this.raw.push(m.s); } if (m.t === 'seat') this.seat = m; if (m.t === 'oops') this.oops.push(m.msg); if (m.t === 'gone') this.gone = true; }); }); }
  tx(m) { this.ws.send(JSON.stringify(m)); }
}
async function until(f, why, ms = 6000) { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return; await sleep(4); } throw new Error('timed out: ' + why); }
async function serve(port, env, body) {
  URL_ = `ws://127.0.0.1:${port}/ws`; const W = process.env.WRANGLER; // set it to a wrangler program to test the Cloudflare version
  const srv = W ? spawn(W, ['dev', '--port', port, '--ip', '127.0.0.1', '--persist-to', `/tmp/fp-${port}-${Date.now()}`, '--var', 'MSG_BUDGET:1000000', ...Object.entries(env).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: path.join(__dirname, '..'), stdio: 'ignore', detached: true }) : spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: port, MSG_BUDGET: 1e6, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  try { await sleep(W ? 12000 : 700); await body(); } finally { if (W) process.kill(-srv.pid); else srv.kill(); }
}
const aboard = async cs => { cs.slice(1).forEach(c => c.tx({ t: 'aboard', on: true })); await until(() => cs[0].s.players.every(p => p.ready), 'all ready'); };
async function crew(n, roles) {
  const cs = []; for (let i = 0; i < n; i++) { const c = new C(); await c.open(); cs.push(c); }
  cs[0].tx({ t: 'create', name: 'P0' }); await until(() => cs[0].s, 'create'); const code = cs[0].s.code;
  for (let i = 1; i < n; i++) { cs[i].tx({ t: 'join', code: code.toLowerCase(), name: 'P' + i }); await until(() => cs[i].s, 'join'); }
  const tv = new C(); await tv.open(); tv.tx({ t: 'watch', code }); await until(() => tv.s, 'watch');
  cs[0].tx({ t: 'start' }); await until(() => cs[0].oops.length, 'nobody is ready yet'); cs[0].oops.length = 0; await aboard(cs);
  cs[1].tx({ t: 'set', k: 'roles', v: 'simple' }); await until(() => cs[1].oops.length, 'only the host changes options');
  cs[0].tx({ t: 'set', k: 'roles', v: roles }); await until(() => tv.s.opts.roles === roles, 'options');
  return { cs, tv, code };
}
function secrets(cs, tv, real) { // look at every message every screen ever got
  for (const c of [...cs, tv]) for (const s of c.raw) if (s.phase !== 'end') {
    const id = s.me && s.me.id, me = id && real[id];
    for (const p of s.players) { assert(!('token' in p) && !('face' in p), 'face leaked'); if (s.phase !== 'guess') assert(!('spy' in p) && !('power' in p), 'role leaked'); else assert(!('spy' in p) || real[p.id].spy, 'wrong reveal'); }
    if (s.phase === 'guess') assert(!s.players.some(p => p.power === 'navigator'), 'navigator leaked');
    assert(!('cards' in s), 'mission cards leaked'); if (s.phase === 'vote') assert(!('votes' in s), 'open votes leaked');
    if (!id) { const t = JSON.stringify(s.me || ''); assert.equal(t, '""'); }
    if (me && s.phase !== 'lobby' && s.me.face) {
      if (!me.spy || me.power === 'stowaway') assert(!('partners' in s.me), 'pirates leaked'); else assert.deepEqual(new Set(s.me.partners), new Set(Object.values(real).filter(p => p.spy && p.id !== id && p.power !== 'stowaway').map(p => p.id)));
      for (const l of s.me.looks || []) { assert(s.looks.some(x => x.by === id && x.id === l.id), 'saw without looking'); assert.equal(l.spy, real[l.id].spy); }
      if (me.power !== 'navigator' && me.power !== 'lookout') assert(!('sees' in s.me), 'sight leaked');
      if (me.power === 'navigator') assert.deepEqual(new Set(s.me.sees), new Set(Object.values(real).filter(p => p.spy && p.power !== 'forger').map(p => p.id)));
      if (me.power === 'lookout') assert.deepEqual(new Set(s.me.sees), new Set(Object.values(real).filter(p => ['navigator', 'smuggler'].includes(p.power)).map(p => p.id)));
    }
  }
}
// Vote out, played directly on the rules: random games where random people drop off at any moment must always reach an end.
const outs = (() => {
  const { Game, MODES } = require('../game'); let kicked = 0; const seen = {}, ends = {};
  for (let k = 0; k < 6000; k++) {
    const g = new Game('TEST'), n = 5 + k % 16; for (let i = 0; i < n; i++) g.addPlayer('P' + i);
    g.opts.roles = Object.keys(MODES)[k % 4]; g.opts.glass = k % 3 === 0; assert.throws(() => g.start(g.hostId), /not ready/); g.players.forEach(p => g.aboard(p.id, true)); g.start(g.hostId); const off = new Set(), on = id => !off.has(id), pick = a => a[rnd(a.length)]; let guard = 0;
    while (g.phase !== 'end' && ++guard < 3000) {
      if (Math.random() < .06 && off.size < n - 2) off.add(pick(g.players).id); if (Math.random() < .02) off.clear(); g.checkKicks(on);
      const here = g.live.filter(p => on(p.id)), gone = g.live.filter(p => !on(p.id)), phase = g.phase;
      if (gone.length && here.length && Math.random() < .5) { const t = pick(gone); for (const p of here) { if (t.out || g.phase === 'end') break; if (!((g.kicks[t.id] || []).includes(p.id))) g.voteOut(p.id, t.id, on); g.checkKicks(on); } if (t.out) { kicked++; seen[phase] = (seen[phase] || 0) + 1; } }
      if (g.phase === 'end') break; assert(!['pick', 'guess'].includes(g.phase) || !g.leader().out || g.phase === 'guess'); assert(!g.find(g.hostId).out, 'the host is somebody who still plays');
      for (const p of g.players) { const v = g.view(p.id, on); assert.equal(v.me.id, p.id); if (v.phase === 'guess') assert(!g.find(v.strikerId).out && g.find(v.strikerId).spy); else if (v.phase !== 'end') assert(!v.players.some(x => 'spy' in x)); } g.view(null, on);
      const act = f => { try { f(); } catch (e) { if (!/^(You|That|Voting|The |Pick|Only|Not yet|Look)/.test(e.message)) throw e; } };
      if (g.phase === 'roles') here.forEach(p => act(() => g.ready(p.id)));
      else if (g.phase === 'pick') { const L = g.leader().id; if (on(L)) { while (g.phase === 'pick' && g.team.length < g.teamSize()) { const id = pick(g.live).id; if (!g.team.includes(id)) g.toggle(L, id); } g.propose(L); assert(!g.team.some(id => g.find(id).out)); } }
      else if (g.phase === 'vote') here.forEach(p => act(() => g.vote(p.id, Math.random() < .7)));
      else if (g.phase === 'mission') here.forEach(p => act(() => g.play(p.id, !p.spy || Math.random() < .4)));
      else if (g.phase === 'spyglass') act(() => { assert(!g.find(g.holder).out); if (on(g.holder)) { if (!g.looked) g.look(g.holder, pick(g.live.filter(p => g.canLook(p.id))).id); if (Math.random() < .8) g.handOver(g.holder); } });
      else if (g.phase === 'guess') act(() => g.strike(g.striker().id, pick(g.live.filter(p => !p.spy)).id));
      else act(() => g.next(g.hostId));
      if (Math.random() < .03) g.expire();
      if (k % 50 === 0) { const back = Game.from(JSON.parse(JSON.stringify(g))); assert.equal(back.phase, g.phase); }
    }
    assert.equal(g.phase, 'end', 'stuck in ' + g.phase); ends[g.why.replace(/P\d+/g, 'X')] = 1; g.hostId && g.lobby(g.hostId); assert(!g.players.some(p => p.out), 'everybody is back in the next game');
  }
  for (const p of ['roles', 'pick', 'vote', 'voteResult', 'mission', 'missionResult', 'spyglass', 'guess']) assert(seen[p] > 5, 'never tested: ' + p);
  return kicked;
})();
(async () => {
  let looks = 0, games = 0, strikes = 0, stolen = 0; const wins = { loyal: 0, spies: 0 };
  await serve(5099, {}, async () => {
    for (const roles of ['simple', 'navigator', 'full', 'shadows', 'custom']) for (const n of [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) {
      const { cs, tv, code } = await crew(n, roles); const glass = ['full', 'custom'].includes(roles); if (glass) cs[0].tx({ t: 'set', k: 'glass', v: true }); if (roles === 'custom') { cs[0].tx({ t: 'set', k: 'lookout', v: false }); cs[0].tx({ t: 'set', k: 'smuggler', v: true }); cs[0].tx({ t: 'set', k: 'stowaway', v: true }); cs[0].tx({ t: 'set', k: 'roles', v: 'boss' }); await until(() => tv.s.opts.stowaway, 'custom'); } const by = id => cs.find(c => c.s.me.id === id);
      cs[1].tx({ t: 'start' }); cs[0].tx({ t: 'start' }); await until(() => cs.every(c => c.s.phase === 'roles'), 'roles');
      const real = {}; cs.forEach(c => { real[c.s.me.id] = { ...c.s.me }; }); const spies = cs.filter(c => c.s.me.spy), powers = cs.map(c => c.s.me.power).filter(Boolean).sort();
      assert.equal(spies.length, PLAN[n][0]); for (const c of cs) assert.equal(c.s.me.power || null, ['navigator', 'saboteur', 'lookout', 'smuggler', 'forger', 'stowaway'].includes(c.s.me.face) ? c.s.me.face : null, 'special portrait means special role');
      assert.deepEqual(powers, { simple: [], navigator: ['navigator', 'saboteur'], full: ['lookout', 'navigator', 'saboteur', 'smuggler'], shadows: ['navigator', 'lookout', ...['saboteur', 'forger', 'smuggler', 'stowaway'].slice(0, PLAN[n][0])].sort(), custom: ['navigator', ...['saboteur', 'forger', 'stowaway'].slice(0, PLAN[n][0])].sort() }[roles]);
      assert(cs[0].s.left > 290000 && cs[0].s.left <= 300000, 'five minute clock');
      cs.forEach(c => c.tx({ t: 'ready' })); await until(() => cs.every(c => c.s.phase === 'pick'), 'pick'); let dropped = false;
      for (let guard = 0; guard < 60 && !['end', 'guess'].includes(cs[0].s.phase); guard++) {
        const s = cs[0].s, lead = by(s.leaderId), size = s.sizes[s.mission], other = cs.find(c => c !== lead); other.tx({ t: 'toggle', id: s.players[0].id });
        const team = s.players.map(p => p.id).sort(() => Math.random() - .5).slice(0, size); team.forEach(id => lead.tx({ t: 'toggle', id })); await until(() => cs[0].s.team.length === size, 'team');
        lead.tx({ t: 'propose' }); await until(() => cs.every(c => c.s.phase === 'vote'), 'vote'); cs.forEach(c => c.tx({ t: 'vote', yes: Math.random() < .72 })); await until(() => cs.every(c => c.s.phase === 'voteResult'), 'all voted: moves on at once');
        const passed = cs[0].s.last.passed; assert.equal(passed, cs[0].s.last.yes * 2 > n); cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase !== 'voteResult'), 'after vote'); if (!passed) continue;
        if (!dropped) { dropped = true; const c = cs[2], was = JSON.stringify(c.s.me), seat = c.seat; c.ws.close(); await until(() => tv.s.players.some(p => !p.online), 'offline shown'); await c.open(); c.s = null; c.tx({ t: 'resume', code: seat.code, token: seat.token }); await until(() => c.s, 'resume'); assert.equal(JSON.stringify(c.s.me), was); }
        const m = cs[0].s.mission, on = team.map(by); let fails = 0; const loyal = on.find(c => !c.s.me.spy); if (loyal) { const k = loyal.oops.length; loyal.tx({ t: 'play', success: false }); await until(() => loyal.oops.length > k, 'loyal fail refused'); }
        on.forEach(c => { const f = c.s.me.spy && Math.random() < .5; if (f) fails++; c.tx({ t: 'play', success: !f }); }); await until(() => cs.every(c => c.s.phase === 'missionResult'), 'mission result'); const r = cs[0].s.results[m];
        assert.equal(r.fails, fails); assert.equal(r.ok, fails < PLAN[n][2][m]); cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase !== 'missionResult'), 'next mission');
        if (cs[0].s.phase === 'spyglass') { looks++; assert(glass && m >= 1); const s2 = cs[0].s, h = by(s2.holder), no = cs.find(c => c !== h), k = no.oops.length; no.tx({ t: 'look', id: s2.canLook[0] }); await until(() => no.oops.length > k, 'only the holder looks'); assert(!s2.canLook.includes(s2.holder)); const t2 = s2.canLook[rnd(s2.canLook.length)]; h.tx({ t: 'look', id: t2 }); await until(() => cs.every(c => c.s.looked), 'looked'); assert.equal(h.s.me.looks.at(-1).spy, real[t2].spy); h.tx({ t: 'handover' }); await until(() => cs.every(c => c.s.phase === 'pick'), 'glass handed over'); assert.equal(cs[0].s.holder, t2); }
        else if (glass && m >= 1) assert(['end', 'guess'].includes(cs[0].s.phase), 'spyglass skipped');
      }
      if (cs[0].s.phase === 'guess') {
        strikes++; assert.notEqual(roles, 'simple'); const sab = cs.find(c => c.s.me.power === 'saboteur'), wrong = cs.find(c => c !== sab), k = wrong.oops.length; wrong.tx({ t: 'strike', id: sab.s.me.id }); await until(() => wrong.oops.length > k, 'only the saboteur strikes');
        const pool = cs.filter(c => !c.s.me.spy), t = pool[rnd(pool.length)]; sab.tx({ t: 'strike', id: t.s.me.id }); await until(() => cs.every(c => c.s.phase === 'end'), 'strike lands'); const hit = real[t.s.me.id].power === 'navigator'; if (hit) stolen++; assert.equal(cs[0].s.winner, hit ? 'spies' : 'loyal');
      }
      await until(() => cs.every(c => c.s.phase === 'end') && tv.s.phase === 'end', 'end'); wins[cs[0].s.winner]++; games++; secrets(cs, tv, real);
      cs[0].tx({ t: 'lobby' }); await until(() => cs.every(c => c.s.phase === 'lobby'), 'lobby again'); const thief = new C(); await thief.open(); thief.tx({ t: 'resume', code, token: cs[1].s.me.id }); await until(() => thief.gone, 'fake seat refused'); [...cs, tv, thief].forEach(c => c.ws.close());
    }
  });
  // nobody touches anything: the clocks must carry the game to an end by themselves (5 minutes pass in 0.3 s)
  { const { Game } = require('../game.js'); const g = new Game('TIME'); for (let i = 0; i < 5; i++) g.addPlayer('T' + i); g.players.forEach(p => g.aboard(p.id, true)); g.start(g.hostId); assert.deepEqual([0, 1, 2, 3, 4].map(m => { g.mission = m; g.go('vote'); return g.total; }), [300, 300, 180, 180, 60]); g.go('missionResult'); assert.equal(g.total, 40); g.opts.minutes = 3; g.go('pick'); assert.equal(g.total, 180); }
  let idle = 0;
  await serve(5098, { CLOCK_SPEED: .001 }, async () => {
    for (const n of [5, 12, 20]) for (const roles of ['simple', 'shadows']) {
      const { cs, tv } = await crew(n, roles); cs[0].tx({ t: 'set', k: 'glass', v: true }); cs[0].tx({ t: 'start' }); await until(() => cs[0].s.phase !== 'lobby' && cs[0].s.me.face, 'started'); await until(() => cs.every(c => c.s.phase === 'end'), 'idle game ends', 30000);
      assert.equal(cs[0].s.winner, 'loyal'); assert.equal(cs[0].s.results.length, 3); assert(cs[0].raw.some(s => /filled at random/.test(s.notice || ''))); idle++; [...cs, tv].forEach(c => c.ws.close());
    }
  });
  // vote out over real connections, just like the stuck game: one card is missing because its player is offline
  await serve(5096, {}, async () => {
    const { cs } = await crew(7, 'navigator'); cs[0].tx({ t: 'start' }); await until(() => cs.every(c => c.s.phase === 'roles'), 'roles'); cs.forEach(c => c.tx({ t: 'ready' })); await until(() => cs.every(c => c.s.phase === 'pick'), 'pick');
    const s = cs[0].s, by = id => cs.find(c => c.s.me.id === id), lead = by(s.leaderId), team = s.players.slice(0, s.sizes[0]).map(p => p.id); team.forEach(id => lead.tx({ t: 'toggle', id })); await until(() => lead.s.team.length === team.length, 'team'); lead.tx({ t: 'propose' }); await until(() => cs.every(c => c.s.phase === 'vote'), 'vote'); cs.forEach(c => c.tx({ t: 'vote', yes: true })); await until(() => cs.every(c => c.s.phase === 'voteResult'), 'voted'); cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase === 'mission'), 'mission');
    const lost = by(team[1]), seat = lost.seat, id = lost.s.me.id, rest = cs.filter(c => c !== lost); team.filter(x => x !== id).forEach(x => by(x).tx({ t: 'play', success: true }));
    rest[1].tx({ t: 'voteout', id }); await until(() => rest[1].oops.some(m => /back online/.test(m)), 'online players are safe'); lost.ws.close(); await until(() => rest[0].s.away.length === 1, 'offline shown'); assert.equal(rest[0].s.away[0].need, 4);
    rest.slice(0, 3).forEach(c => c.tx({ t: 'voteout', id })); await until(() => rest[0].s.away[0].votes === 3, 'three votes'); assert.equal(rest[0].s.phase, 'mission'); await lost.open(); lost.tx({ t: 'resume', code: seat.code, token: seat.token }); await until(() => !rest[0].s.away.length, 'came back'); lost.ws.close(); await until(() => rest[0].s.away.length === 1, 'gone again'); assert.equal(rest[0].s.away[0].votes, 0, 'coming back cancels the vote');
    rest.slice(0, 4).forEach(c => c.tx({ t: 'voteout', id })); await until(() => rest.every(c => c.s.phase === 'missionResult'), 'the game goes on'); assert(rest[0].s.players.find(p => p.id === id).out); await lost.open(); lost.tx({ t: 'resume', code: seat.code, token: seat.token }); await until(() => lost.s.me && lost.s.me.out, 'can watch'); cs.forEach(c => c.ws.close());
  });
  // late friends watch, know no secrets, cannot act, and play in the next game; anybody can ring whoever is holding things up
  await serve(5095, {}, async () => {
    const { cs, code } = await crew(5, 'navigator'); const join = async name => { const c = new C(); await c.open(); c.tx({ t: 'join', code, name }); await until(() => c.s || c.oops.length, 'late join'); return c; }; const bells = c => { c.bell = []; c.ws.on('message', (d, bin) => { if (!bin) { const m = JSON.parse(d); if (m.t === 'nudge' || m.t === 'nudged') c.bell.push(m); } }); }; cs.forEach(bells);
    cs[1].tx({ t: 'nudge' }); await until(() => cs[0].bell.length === 1, 'the host is called to start'); assert.equal(cs[0].bell[0].from, 'P1'); assert.deepEqual(cs[1].bell[0].to, ['P0']);
    cs[0].tx({ t: 'start' }); await until(() => cs.every(c => c.s.phase === 'roles'), 'roles');
    const late = await join('Late'); bells(late); assert(late.s.me.guest); assert.deepEqual(Object.keys(late.s.me).sort(), ['guest', 'id', 'name', 'out']); assert.equal(late.s.players.length, 5); assert.equal(late.s.guests.length, 1);
    const twin = await join('p1'); assert(twin.oops.length, 'names stay unique'); for (const m of [{ t: 'ready' }, { t: 'vote', yes: true }, { t: 'voteout', id: cs[1].s.me.id }, { t: 'lobby' }]) { const k = late.oops.length; late.tx(m); await until(() => late.oops.length > k, 'spectators cannot ' + m.t); }
    cs.slice(0, 4).forEach(c => c.tx({ t: 'ready' })); await until(() => cs[0].s.waiting.length === 1, 'one left'); cs.forEach(c => { c.bell = []; }); late.tx({ t: 'nudge' }); await until(() => cs[4].bell.length === 1, 'rings the right phone'); assert.equal(cs[4].bell[0].from, 'Late'); assert(cs.slice(0, 4).every(c => !c.bell.length)); const k = late.oops.length; late.tx({ t: 'nudge' }); await until(() => late.oops.length > k, 'no spamming');
    cs[4].tx({ t: 'ready' }); await until(() => cs[0].s.phase === 'pick', 'pick'); assert.deepEqual(cs[0].s.waiting, [cs[0].s.leaderId]); assert(late.raw.every(s => !('spy' in (s.me || {})) && !('face' in (s.me || {}))), 'spectators know no secrets');
    const seat = late.seat; late.ws.close(); await until(() => !cs[0].s.guests[0].online, 'spectator offline'); assert.equal(cs[0].s.away.length, 0); await late.open(); late.s = null; late.tx({ t: 'resume', code: seat.code, token: seat.token }); await until(() => late.s && late.s.me.guest, 'spectator back');
    const two = await join('Two'); two.tx({ t: 'leave' }); await until(() => cs[0].s.guests.length === 1, 'spectators may leave'); cs[0].tx({ t: 'lobby' }); await until(() => late.s.phase === 'lobby', 'lobby'); assert.equal(late.s.players.length, 6); assert(!late.s.me.guest); assert(late.s.waiting.includes(late.s.me.id)); await aboard([...cs, late]); cs[0].tx({ t: 'start' }); await until(() => late.s.phase === 'roles' && late.s.me.face, 'the late friend plays now'); [...cs, late, twin, two].forEach(c => c.ws.close());
  });
  // Secret Word: every size, random play, idle clocks and offline players. A spy's screen never holds the word.
  { const { Game } = require('../game'), R = n => Math.floor(Math.random() * n); let wins = 0, all = 0, guesses = 0, wentOn = 0, timed = false;
    for (let t = 0; t < 2800; t++) {
      let g = new Game('WORD'); const n = 4 + t % 7; g.addPlayer('p0'); g.set(g.hostId, 'roles', 'word'); g.set(g.hostId, 'hint', t % 2 === 0); const laps = 1 + R(5); g.set(g.hostId, 'laps', laps); let spoke = {}, roundOf = 0; timed = false; for (let i = 1; i < n; i++) g.addPlayer('p' + i); if (n === 10) assert.throws(() => g.addPlayer('late'), /4 to 10/); assert.throws(() => g.start(g.hostId), /not ready/);
      g.players.forEach(p => g.aboard(p.id, true)); g.start(g.hostId); const word = JSON.stringify(g.word.word), topic = JSON.stringify(g.word.topic), gone = new Set(), on = id => !gone.has(id), sharp = t % 4 === 1; assert.equal(g.players.filter(p => p.spy).length, n < 6 ? 1 : n < 9 ? 2 : 3); assert.equal(g.players.filter(p => p.captain).length, 1); assert(g.players.find(p => p.captain).spy);
      for (let k = 0; g.phase !== 'over'; k++) {
        assert(k < 2500, 'Secret Word is stuck in ' + g.phase); if (k % 9 === 0) g = Game.from(JSON.parse(JSON.stringify(g)));
        for (const p of g.players) { const v = g.view(p.id, on), s = JSON.stringify(v); if (p.spy) { assert(!('word' in v.me)); if (g.phase !== 'decode' || !p.out) assert(!s.includes(word), 'a spy can see the word'); assert.equal(v.me.captain, !!p.captain); if (!g.opts.hint) assert(!('topic' in v.word)); } else { assert(!v.players.some(q => q.captain && !q.caught) && !('chief' in v.me), 'the captain is given away'); assert.equal(JSON.stringify(v.me.word), word); assert(v.players.every(q => !('spy' in q) || q.caught), 'a spy is given away'); } if (p.out && !(g.phase === 'decode' && g.word.last.id === p.id)) assert(!g.mayTalk(p.id)); }
        if (g.phase === 'decode') assert(g.find(g.word.last.id).captain); if (g.phase !== 'decode' || g.live.some(p => p.spy)) assert(!JSON.stringify(g.view(null, on)).includes(word)); const q = g.waiting(), id = q[R(q.length)]; assert(id && g.find(id)); if (g.phase === 'turn') assert.deepEqual(g.players.filter(p => g.mayTalk(p.id)).map(p => p.id), q);
        if (t % 3 === 0 && R(14) === 0) { const x = g.live[R(g.live.length)]; gone.add(x.id); for (const p of g.live.slice()) if (on(p.id) && !x.out && g.phase !== 'over') { g.voteOut(p.id, x.id, on); g.checkKicks(on); } continue; }
        if (R(laps > 2 ? 30 : 9) === 0) { if (g.phase === 'turn') { if (g.word.round !== roundOf) { roundOf = g.word.round; spoke = {}; } timed = true; } g.expire(); } else if (g.phase === 'secret') g.ready(id); else if (g.phase === 'turn') { const other = g.players.find(p => p.id !== id); assert.throws(() => g.finished(other.id), /not your turn/); if (g.word.round !== roundOf) { roundOf = g.word.round; spoke = {}; timed = false; } spoke[id] = (spoke[id] || 0) + 1; g.finished(id); if (g.phase === 'talk') { assert.equal(g.word.lap, laps); assert(Object.values(spoke).every(c => c <= laps)); if (!gone.size && !timed) assert(g.live.every(p => spoke[p.id] === laps), 'everybody gets every turn'); } }
        else if (g.phase === 'decode') { const right = R(3) === 0, opt = g.word.options; assert.equal(opt.length, 12); g.decode(id, right ? g.word.word : opt.find(x => x !== g.word.word)); if (right) assert.equal(g.winner, 'spies'); else if (!g.live.some(p => p.spy)) assert.equal(g.winner, 'loyal'); else if (g.phase !== 'over') { assert.equal(g.phase, 'turn'); wentOn++; } guesses++; } else if (g.phase === 'talk') { const o = g.live.filter(x => x.id !== id), s = o.filter(x => x.spy); g.accuse(id, (sharp && s.length ? s[0] : o[R(o.length)]).id); } else g.next(g.hostId);
      }
      if (g.winner === 'loyal') assert(!g.live.some(p => p.spy)); all++; if (g.winner === 'loyal') wins++; g.lobby(g.hostId); assert(g.players.every(p => !('spy' in p) && !p.caught && !p.out)); g.set(g.hostId, 'roles', 'full'); if (n > 4) { g.players.forEach(p => g.aboard(p.id, true)); g.start(g.hostId); assert(!g.view(g.hostId, on).word); }
    } assert(wins > 50 && wins < all - 50); console.log(`Secret Word: ${all} games finished (${wins} crew wins), ${guesses} captain guesses, ${wentOn} games went on after a wrong one, no word shown to a spy.`); }
  { const { Game } = require('../game'); let again = 0, total = 0; const share = [0, 0, 0, 0]; // the spy moves around, but nobody is ever ruled out
    for (let r = 0; r < 400; r++) { const g = new Game('FAIR'); g.addPlayer('p0'); g.set(g.hostId, 'roles', 'word'); for (let i = 1; i < 4; i++) g.addPlayer('p' + i); let last = -1; for (let k = 0; k < 10; k++) { g.players.forEach(p => g.aboard(p.id, true)); g.start(g.hostId); const i = g.players.findIndex(p => p.spy); share[i]++; total++; if (i === last) again++; last = i; g.phase = 'over'; g.lobby(g.hostId); } }
    assert(share.every(x => Math.abs(x / total - .25) < .03), 'every seat is the spy equally often'); assert(again > 0 && again / total < .08, 'the same spy twice in a row is rare'); }
  await serve(5096, {}, async () => {
    const { cs } = await crew(5, 'word'); assert.equal(cs[0].s.phase, 'lobby'); await aboard(cs); cs.forEach(c => { c.heard = []; c.ws.on('message', (d, bin) => { if (bin) c.heard.push(d[0]); }); c.tx({ t: 'voice', on: true }); }); cs[0].tx({ t: 'start' }); await until(() => cs.every(c => c.s.phase === 'secret'), 'words are out');
    const spy = cs.find(c => c.s.me.spy), word = cs.find(c => !c.s.me.spy).s.me.word, sid = spy.s.me.id; assert(word && !JSON.stringify(spy.raw).includes(JSON.stringify(word))); cs.forEach(c => c.tx({ t: 'ready' }));
    for (let i = 0; i < 5; i++) { await until(() => cs.every(c => c.s.phase === 'turn' && c.s.word.order.length === 5 - i), 'turn ' + i); const c = cs.find(x => x.s.me.id === cs[0].s.word.turn), o = cs.find(x => x !== c), third = cs.find(x => x !== c && x !== o); third.heard.length = 0; o.ws.send(Buffer.alloc(484, 1)); c.ws.send(Buffer.alloc(484, 1)); await until(() => third.heard.length, 'the speaker is heard'); await new Promise(r => setTimeout(r, 60)); assert.deepEqual(third.heard, [cs[0].s.voice.find(v => v.id === c.s.me.id).n], 'only the speaker is heard'); if (i === 1) { o.bell = 0; c.ws.on('message', (d, bin) => { if (!bin && JSON.parse(d).t === 'nudge') c.rang = true; }); o.tx({ t: 'nudge' }); await until(() => c.rang, 'an idle speaker can be called'); } c.tx({ t: 'finished' }); }
    await until(() => cs.every(c => c.s.phase === 'talk'), 'discussion'); assert.equal(cs[0].s.total, 300); const good = cs.filter(c => c !== spy); good[0].tx({ t: 'accuse', id: good[1].s.me.id }); await until(() => good[0].s.me.voted === good[1].s.me.id, 'voted'); good[0].tx({ t: 'accuse', id: sid }); await until(() => good[0].s.me.voted === sid, 'changed the vote'); good.slice(1).forEach(c => c.tx({ t: 'accuse', id: sid })); spy.tx({ t: 'accuse', id: good[0].s.me.id });
    await until(() => cs[0].s.phase === 'caught', 'out'); assert(cs[0].s.word.last.spy && cs[0].s.word.last.id === sid); cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase === 'decode'), 'the only spy may guess'); const k = good[0].oops.length; good[0].tx({ t: 'decode', word }); await until(() => good[0].oops.length > k, 'only the spy guesses'); spy.tx({ t: 'decode', word }); await until(() => cs[0].s.phase === 'over', 'over'); assert.equal(cs[0].s.winner, 'spies'); assert.equal(cs[0].s.word.word, word); cs.forEach(c => c.ws.close());
  });
  // voice: only players in the same room hear it, only while the mic is on, and floods are dropped
  await serve(5097, {}, async () => {
    const WS = require('ws'), room = async n => { const r = []; for (let i = 0; i < n; i++) { const c = new C(); await c.open(); c.tx(i ? { t: 'join', code: r[0].s.code, name: 'P' + i } : { t: 'create', name: 'P0' }); await until(() => c.s, 'in'); r.push(c); } return r; };
    const A = await room(3), B = await room(2), tv = new C(); await tv.open(); tv.tx({ t: 'watch', code: A[0].s.code }); await until(() => tv.s, 'tv');
    const all = [...A, ...B, tv]; all.forEach(c => { c.v = []; c.ws.on('message', (b, bin) => { if (bin) c.v.push(b); }); }); const say = (c, n = 484) => c.ws.send(Buffer.alloc(n, 7)), count = () => all.map(c => c.v.length).join();
    say(A[0]); await sleep(300); assert.equal(count(), '0,0,0,0,0,0', 'mic is off until turned on');
    A[0].tx({ t: 'voice', on: true }); await until(() => A[1].s.voice.length === 1, 'mic on'); assert.equal(A[1].s.voice[0].id, A[0].s.me.id); assert.equal(B[0].s.voice.length, 0);
    say(A[0]); say(A[0], 100); await sleep(300); assert.equal(count(), '0,1,1,0,0,0', 'only the same room hears'); assert.equal(A[1].v[0][0], A[1].s.voice[0].n); assert.equal(A[1].v[0].length, 485);
    for (let i = 0; i < 900; i++) say(A[0]); await sleep(900); assert(A[1].v.length < 820, 'floods are dropped');
    A[0].tx({ t: 'set', k: 'voice', v: false }); await until(() => !A[1].s.voice.length, 'host turns it off'); const n = A[1].v.length; say(A[0]); A[0].tx({ t: 'voice', on: true }); await sleep(300); assert.equal(A[1].v.length, n); assert(!A[1].s.voice.length);
    A[0].tx({ t: 'set', k: 'voice', v: true }); await until(() => A[1].s.opts.voice, 'voice back on'); A[1].tx({ t: 'voice', on: true }); await until(() => A[0].s.voice.length === 1, 'other mic'); A[0].tx({ t: 'kick', id: A[1].s.me.id }); await sleep(300); const k = A[2].v.length; say(A[1]); await sleep(300); assert.equal(A[2].v.length, k, 'removed players cannot talk'); all.forEach(c => c.ws.close());
  });
  console.log(`PASS: ${games} full games (${wins.loyal} crew wins, ${wins.spies} pirate wins, ${stolen} of ${strikes} last strikes hit, ${looks} Spyglass looks), ${idle} idle games finished by the clock, no secrets leaked, voices stay in their room, ${outs} offline players voted out without a stuck game.`);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
