// Five Ports rules. Everything secret (roles, open votes, mission cards) lives here, on the server.
const { randomInt, randomUUID } = require('crypto');

// In this file "spy" means pirate and "loyal" means crew. Players only ever see Pirate and Crew.
// One line per player count: how many pirates, how many sail on each mission, how many Sabotages sink it.
const PLAN = {
  5: [2, [2, 3, 2, 3, 3], [1, 1, 1, 1, 1]], 6: [2, [2, 3, 4, 3, 4], [1, 1, 1, 1, 1]], 7: [3, [2, 3, 3, 4, 4], [1, 1, 1, 2, 1]],
  8: [3, [3, 4, 4, 5, 5], [1, 1, 1, 2, 1]], 9: [3, [3, 4, 4, 5, 5], [1, 1, 1, 2, 1]], 10: [4, [3, 4, 4, 5, 5], [1, 1, 1, 2, 1]],
  11: [4, [4, 5, 5, 6, 6], [1, 1, 2, 2, 2]], 12: [5, [4, 5, 5, 6, 6], [1, 1, 2, 2, 2]], 13: [5, [4, 5, 6, 6, 7], [1, 1, 2, 2, 2]],
  14: [5, [4, 5, 6, 7, 7], [1, 1, 2, 2, 2]], 15: [6, [5, 6, 6, 7, 8], [1, 2, 2, 3, 3]], 16: [6, [5, 6, 7, 8, 9], [1, 2, 2, 3, 3]],
  17: [6, [5, 6, 7, 8, 9], [1, 2, 2, 3, 3]], 18: [7, [5, 6, 7, 8, 9], [1, 2, 2, 3, 3]], 19: [7, [5, 6, 7, 8, 9], [1, 2, 2, 3, 3]],
  20: [8, [5, 6, 7, 8, 9], [1, 2, 2, 3, 3]]
};
const LOYAL_FACES = ['navigator', 'cook', 'bosun', 'lookout', 'surgeon', 'deckhand'];
const SPY_FACES = ['smuggler', 'forger', 'stowaway', 'saboteur'];
const PLAIN = { good: ['cook', 'bosun', 'surgeon', 'deckhand'], bad: ['forger', 'stowaway'] }; // portraits that may repeat in big games
const MIN = 5, MAX = 20;
const planFor = n => { n = Math.min(MAX, Math.max(MIN, n)); return { n, pirates: PLAN[n][0], sizes: PLAN[n][1], needs: PLAN[n][2] }; };
// Special roles. 'navigator': one crew member knows the pirates, but the Captain (id 'saboteur') gets one last strike at them.
// 'full' adds the Lookout, who sees the Navigator and the Smuggler without knowing which is which.
const POWERS = { simple: [], navigator: ['navigator', 'saboteur'], full: ['navigator', 'saboteur', 'lookout', 'smuggler'] };
const CHOICES = { roles: Object.keys(POWERS), minutes: [1, 2, 3, 5], sound: ['all', 'one'] };
const SHORT = { voteResult: 15, missionResult: 40 }; // seconds a result stays up before the game moves on by itself

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
class Oops extends Error {}
const need = (ok, msg) => { if (!ok) throw new Oops(msg); };

class Game {
  constructor(code) {
    this.code = code; this.players = []; this.hostId = null; this.phase = 'lobby'; this.log = []; this.touched = Date.now();
    this.opts = { roles: 'navigator', minutes: 5, sound: 'all' }; this.deadline = 0; this.notice = null; this.noticeId = 0;
  }
  set(by, k, v) {
    need(by === this.hostId, 'Only the host can change this.');
    need(Object.hasOwn(CHOICES, k) && CHOICES[k].includes(v), 'That option does not exist.');
    need(this.phase === 'lobby' || k === 'sound', 'Change this in the lobby.');
    this.opts[k] = v;
  }
  go(phase) { // every step has a clock, so one idle phone cannot stop the game
    this.phase = phase; const s = SHORT[phase] || (['roles', 'pick', 'vote', 'mission', 'guess'].includes(phase) ? this.opts.minutes * 60 : 0);
    this.deadline = s ? Date.now() + s * 1000 * Game.speed : 0;
  }
  say(text) { this.notice = text; this.noticeId++; }
  find(id) { return this.players.find(p => p.id === id); }
  byToken(t) { return typeof t === 'string' && this.players.find(p => p.token === t); }

  addPlayer(name) {
    name = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
    need(name, 'Type your name first.');
    need(this.phase === 'lobby', 'This game has already started. Ask the host to go back to the lobby.');
    need(this.players.length < MAX, 'This room is full (20 players).');
    need(!this.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Someone here already uses that name.');
    const p = { id: randomUUID().slice(0, 8), token: randomUUID(), name };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }
  removePlayer(id) {
    need(this.phase === 'lobby', 'Players can only leave from the lobby.');
    this.players = this.players.filter(p => p.id !== id);
    if (this.hostId === id) this.hostId = this.players[0] ? this.players[0].id : null;
  }
  get n() { return this.players.length; }
  teamSize() { return PLAN[this.n][1][this.mission]; }
  failsNeeded(m) { return PLAN[this.n][2][m]; }
  leader() { return this.players[this.leaderIdx]; }

  start(by) {
    need(by === this.hostId, 'Only the host can start.');
    need(this.phase === 'lobby', 'The game is already running.');
    need(this.n >= MIN, `You need at least ${MIN} players.`);
    const must = POWERS[this.opts.roles], first = list => { const s = shuffle(list); return [...s.filter(f => !must.includes(f)), ...s.filter(f => must.includes(f))]; }; // pop() deals special roles first
    const more = k => [1, 2, 3].flatMap(() => shuffle(PLAIN[k])); // used only once every portrait is taken
    const order = shuffle(this.players), good = [...more('good'), ...first(LOYAL_FACES)], bad = [...more('bad'), ...first(SPY_FACES)];
    order.forEach((p, i) => { p.spy = i < PLAN[this.n][0]; p.face = p.spy ? bad.pop() : good.pop(); p.power = must.includes(p.face) ? p.face : null; p.ready = false; });
    Object.assign(this, { mission: 0, attempt: 1, leaderIdx: randomInt(this.n), results: [], log: [], team: [], votes: {}, cards: {}, last: null, winner: null, why: '', struck: null });
    this.go('roles');
  }
  ready(by) {
    need(this.phase === 'roles', 'That step is over.');
    this.find(by).ready = true;
    if (this.players.every(p => p.ready)) this.newPick();
  }
  newPick() { Object.assign(this, { team: [], votes: {}, cards: {} }); this.go('pick'); }

  toggle(by, id) {
    need(this.phase === 'pick', 'The team is already set.');
    need(this.leader().id === by, 'Only the leader picks the team.');
    need(this.find(id), 'That player is not here.');
    if (this.team.includes(id)) this.team = this.team.filter(x => x !== id);
    else { need(this.team.length < this.teamSize(), `Only ${this.teamSize()} players go on this mission.`); this.team.push(id); }
  }
  propose(by) {
    need(this.phase === 'pick', 'The team is already set.');
    need(this.leader().id === by, 'Only the leader picks the team.');
    need(this.team.length === this.teamSize(), `Pick ${this.teamSize()} players first.`);
    this.votes = {}; this.missed = []; this.go('vote');
  }
  vote(by, yes) {
    need(this.phase === 'vote', 'Voting is closed.');
    need(typeof yes === 'boolean', 'Choose Approve or Reject.');
    need(!(by in this.votes), 'You already voted.');
    this.votes[by] = yes;
    if (Object.keys(this.votes).length === this.n) this.countVotes();
  }
  countVotes() {
    const yesCount = Object.values(this.votes).filter(Boolean).length;
    const passed = yesCount * 2 > this.n; // a tie is a rejection
    this.log.push({ mission: this.mission, attempt: this.attempt, leader: this.leader().id, team: this.team.slice(), votes: { ...this.votes }, passed });
    this.last = { passed, yes: yesCount, no: this.n - yesCount };
    this.go('voteResult');
  }
  play(by, success) {
    need(this.phase === 'mission', 'The mission is over.');
    need(this.team.includes(by), 'You are not on this mission.');
    need(typeof success === 'boolean', 'Choose Help or Sabotage.');
    need(!(by in this.cards), 'You already played your card.');
    need(success || this.find(by).spy, 'The crew must play Help.');
    this.cards[by] = success;
    if (Object.keys(this.cards).length === this.team.length) this.countCards();
  }
  countCards() {
    const fails = Object.values(this.cards).filter(c => !c).length;
    const ok = fails < this.failsNeeded(this.mission);
    this.results.push({ ok, fails, team: this.team.slice() });
    this.cards = {}; // nobody, not even the server, keeps who played what
    this.go('missionResult');
  }
  next(by) {
    need(by === this.hostId || by === this.leader().id, 'Only the leader or the host can continue.');
    this.advance();
  }
  advance() {
    if (this.phase === 'voteResult') {
      if (this.last.passed) { this.cards = {}; this.go('mission'); return; }
      if (this.attempt === 5) return this.finish('spies', 'Five teams in a row were rejected.');
      this.attempt++; this.pass(); this.newPick();
    } else if (this.phase === 'missionResult') {
      const good = this.results.filter(r => r.ok).length, bad = this.results.length - good;
      if (good === 3) {
        if (this.players.some(p => p.power === 'navigator')) return this.go('guess');
        return this.finish('loyal', 'Three ships landed safely.');
      }
      if (bad === 3) return this.finish('spies', 'Three ships were sunk.');
      this.mission++; this.attempt = 1; this.pass(); this.newPick();
    } else need(false, 'Not yet.');
  }
  strike(by, id) { // the Saboteur's last chance
    need(this.phase === 'guess', 'Not yet.');
    need(this.find(by).power === 'saboteur', 'Only the Pirate Captain can strike.');
    const t = this.find(id); need(t && !t.spy, 'Choose someone who is not a pirate.');
    this.struck = t.id;
    if (t.power === 'navigator') this.finish('spies', `The Pirate Captain found the Navigator: ${t.name}.`);
    else this.finish('loyal', `The Pirate Captain struck ${t.name}, but the Navigator was ${this.players.find(p => p.power === 'navigator').name}.`);
  }
  expire() { // time is up: do the fairest thing and keep sailing
    switch (this.phase) {
      case 'roles': this.players.forEach(p => { p.ready = true; }); this.newPick(); break;
      case 'pick': {
        const rest = shuffle(this.players.map(p => p.id).filter(id => !this.team.includes(id)));
        while (this.team.length < this.teamSize()) this.team.push(rest.pop());
        this.propose(this.leader().id); this.say('Time ran out, so the team was filled at random.'); break;
      }
      case 'vote': this.missed = this.players.filter(p => !(p.id in this.votes)).map(p => p.id); this.missed.forEach(id => { this.votes[id] = true; });
        this.countVotes(); this.say('Time ran out. Missing votes counted as Approve.'); break;
      case 'mission': this.team.forEach(id => { if (!(id in this.cards)) this.cards[id] = true; }); this.countCards(); this.say('Time ran out. Missing cards counted as Help.'); break;
      case 'voteResult': case 'missionResult': this.advance(); break;
      case 'guess': this.finish('loyal', 'The Pirate Captain ran out of time.'); break;
      default: this.deadline = 0;
    }
  }
  pass() { this.leaderIdx = (this.leaderIdx + 1) % this.n; }
  finish(winner, why) { Object.assign(this, { winner, why }); this.go('end'); }
  lobby(by) {
    need(by === this.hostId, 'Only the host can do that.');
    this.go('lobby'); this.log = []; this.results = []; this.notice = null;
    this.players.forEach(p => { delete p.spy; delete p.face; delete p.power; delete p.ready; });
  }

  // What one screen is allowed to know. id = null means the shared big screen, which gets no secrets.
  view(id, online) {
    const me = id && this.find(id), g = this.phase, end = g === 'end';
    const v = {
      code: this.code, phase: g, hostId: this.hostId, min: MIN, max: MAX,
      players: this.players.map(p => {
        const o = { id: p.id, name: p.name, online: online(p.id) };
        if (end) { o.spy = p.spy; o.face = p.face; if (p.power) o.power = p.power; if (this.struck === p.id) o.struck = true; }
        else if (g === 'guess' && p.spy) { o.spy = true; if (p.power === 'saboteur') o.power = 'saboteur'; } // the spies step forward
        return o;
      }),
      me: me ? { id: me.id, name: me.name } : null, opts: this.opts,
      left: this.deadline ? Math.max(0, this.deadline - Date.now()) : null, notice: this.notice, noticeId: this.noticeId
    };
    if (g === 'lobby') { v.plan = planFor(this.n); return v; }
    Object.assign(v, {
      sizes: PLAN[this.n][1], needs: PLAN[this.n][2], spyCount: PLAN[this.n][0], mission: this.mission, attempt: this.attempt,
      leaderId: this.leader().id, team: this.team, results: this.results, log: this.log
    });
    if (me) {
      v.me.spy = me.spy; v.me.face = me.face;
      v.me.power = me.power;
      const seen = me.power === 'navigator' ? p => p.spy : me.power === 'lookout' ? p => p.power === 'navigator' || p.power === 'smuggler' : null;
      if (seen) v.me.sees = this.players.filter(seen).map(p => p.id); // always in seating order, so the order gives nothing away
      if (me.spy) v.me.partners = this.players.filter(p => p.spy && p.id !== me.id).map(p => p.id);
    }
    if (g === 'roles') { v.done = this.players.filter(p => p.ready).map(p => p.id); }
    if (g === 'vote') { v.done = Object.keys(this.votes); if (me && me.id in this.votes) v.me.voted = this.votes[me.id]; }
    if (g === 'voteResult') { v.votes = this.votes; v.missed = this.missed; v.last = this.last; }
    if (g === 'mission') v.done = Object.keys(this.cards);
    if (end) { v.winner = this.winner; v.why = this.why; }
    return v;
  }
}
Game.speed = 1; // tests make the clocks run faster
module.exports = { Game, Oops, PLAN };
