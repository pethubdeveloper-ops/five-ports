// Plays many full games over real connections and checks that no screen is ever sent a secret it should not have.
const assert = require('assert'), { spawn } = require('child_process'), path = require('path'), WebSocket = require('ws');
const PORT = 5099, U = `ws://127.0.0.1:${PORT}/ws`, sleep = ms => new Promise(r => setTimeout(r, ms));
class C {
  constructor() { this.oops = []; this.raw = []; }
  open() { return new Promise((ok, no) => { this.ws = new WebSocket(U); this.ws.on('open', ok); this.ws.on('error', no); this.ws.on('message', b => { const m = JSON.parse(b); if (m.t === 'state') { this.s = m.s; this.raw.push(m.s); } if (m.t === 'seat') this.seat = m; if (m.t === 'oops') this.oops.push(m.msg); if (m.t === 'gone') this.gone = true; }); }); }
  tx(m) { this.ws.send(JSON.stringify(m)); }
}
async function until(f, why) { for (let i = 0; i < 400; i++) { if (f()) return; await sleep(5); } throw new Error('timed out: ' + why); }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, MSG_BUDGET: 100000 }, stdio: 'inherit' });
  try {
    await sleep(700); let games = 0; const wins = { loyal: 0, spies: 0 };
    for (const n of [5, 6, 7, 8, 9, 10, 10, 5, 7, 10]) {
      const cs = []; for (let i = 0; i < n; i++) { const c = new C(); await c.open(); cs.push(c); }
      cs[0].tx({ t: 'create', name: 'P0' }); await until(() => cs[0].s, 'create'); const code = cs[0].s.code;
      for (let i = 1; i < n; i++) { cs[i].tx({ t: 'join', code: code.toLowerCase(), name: 'P' + i }); await until(() => cs[i].s, 'join'); }
      const tv = new C(); await tv.open(); tv.tx({ t: 'watch', code }); await until(() => tv.s, 'watch');
      cs[1].tx({ t: 'start' }); await until(() => cs[1].oops.length, 'non-host refused');
      cs[0].tx({ t: 'start' }); await until(() => cs.every(c => c.s.phase === 'roles'), 'roles');
      const spies = cs.filter(c => c.s.me.spy); assert.equal(spies.length, { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 }[n]);
      assert.equal(new Set(cs.map(c => c.s.me.face)).size, n);
      spies.forEach(c => assert.deepEqual(new Set([c.s.me.id, ...c.s.me.partners]), new Set(spies.map(x => x.s.me.id))));
      cs.forEach(c => c.tx({ t: 'ready' })); await until(() => cs.every(c => c.s.phase === 'pick'), 'pick');
      let dropped = false;
      for (let guard = 0; guard < 60 && cs[0].s.phase !== 'end'; guard++) {
        const by = id => cs.find(c => c.s.me.id === id), s = cs[0].s, lead = by(s.leaderId), size = s.sizes[s.mission];
        const other = cs.find(c => c !== lead); other.tx({ t: 'toggle', id: s.players[0].id });
        const team = s.players.map(p => p.id).sort(() => Math.random() - .5).slice(0, size);
        team.forEach(id => lead.tx({ t: 'toggle', id })); await until(() => cs[0].s.team.length === size, 'team');
        lead.tx({ t: 'propose' }); await until(() => cs.every(c => c.s.phase === 'vote'), 'vote');
        cs[0].tx({ t: 'vote', yes: true }); await until(() => tv.s.done && tv.s.done.length === 1, 'one vote');
        assert(!('votes' in tv.s) && cs.slice(1).every(c => !('votes' in c.s) && !('voted' in c.s.me)), 'open votes leaked');
        cs.slice(1).forEach(c => c.tx({ t: 'vote', yes: Math.random() < .6 })); await until(() => cs.every(c => c.s.phase === 'voteResult'), 'votes in');
        const passed = cs[0].s.last.passed; assert.equal(passed, cs[0].s.last.yes * 2 > n);
        cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase !== 'voteResult'), 'after vote');
        if (!passed) continue;
        if (!dropped) { // one phone drops mid-game and comes back with the same role
          dropped = true; const c = cs[2], role = [c.s.me.id, c.s.me.face, c.s.me.spy], seat = c.seat; c.ws.close();
          await until(() => tv.s.players.some(p => !p.online), 'offline shown'); await c.open(); c.s = null; c.tx({ t: 'resume', code: seat.code, token: seat.token }); await until(() => c.s, 'resume');
          assert.deepEqual([c.s.me.id, c.s.me.face, c.s.me.spy], role);
        }
        const m = cs[0].s.mission, crew = team.map(by); let fails = 0;
        const loyal = crew.find(c => !c.s.me.spy); if (loyal) { const k = loyal.oops.length; loyal.tx({ t: 'play', success: false }); await until(() => loyal.oops.length > k, 'loyal fail refused'); }
        crew.forEach(c => { const f = c.s.me.spy && Math.random() < .7; if (f) fails++; c.tx({ t: 'play', success: !f }); });
        await until(() => cs.every(c => c.s.phase === 'missionResult'), 'mission result'); const r = cs[0].s.results[m];
        assert.equal(r.fails, fails); assert.equal(r.ok, fails < (m === 3 && n >= 7 ? 2 : 1));
        cs[0].tx({ t: 'next' }); await until(() => cs.every(c => c.s.phase !== 'missionResult'), 'next mission');
      }
      await until(() => cs[0].s.phase === 'end', 'end'); wins[cs[0].s.winner]++; games++;
      // secrecy: look at every message every screen ever got
      for (const c of [...cs, tv]) for (const s of c.raw) if (s.phase !== 'end') {
        assert(s.players.every(p => !('spy' in p) && !('face' in p) && !('token' in p)), 'role leaked');
        if (s.me && s.me.spy === false) assert(!('partners' in s.me), 'spies leaked to loyal');
        assert(!('cards' in s), 'mission cards leaked');
        if (!s.me) assert(!JSON.stringify(s).includes('"spy"'), 'big screen got a secret');
      }
      cs[0].tx({ t: 'lobby' }); await until(() => cs.every(c => c.s.phase === 'lobby'), 'lobby again');
      const thief = new C(); await thief.open(); thief.tx({ t: 'resume', code, token: cs[1].s.me.id }); await until(() => thief.gone, 'fake seat refused');
      [...cs, tv, thief].forEach(c => c.ws.close());
    }
    console.log(`PASS: ${games} full games, ${wins.loyal} loyal wins, ${wins.spies} spy wins, no secrets leaked.`);
  } finally { srv.kill(); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
