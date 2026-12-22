// Five Ports rules. Everything secret (roles, open votes, mission cards) lives here, on the server.
const { randomInt, randomUUID } = require('crypto');

const TEAMS = { 5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5] };
const SPIES = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };
const LOYAL_FACES = ['navigator', 'cook', 'bosun', 'lookout', 'surgeon', 'deckhand'];
const SPY_FACES = ['smuggler', 'forger', 'stowaway', 'saboteur'];
const MIN = 5, MAX = 10;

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
  }
  find(id) { return this.players.find(p => p.id === id); }
  byToken(t) { return typeof t === 'string' && this.players.find(p => p.token === t); }

  addPlayer(name) {
    name = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
    need(name, 'Type your name first.');
    need(this.phase === 'lobby', 'This game has already started. Ask the host to go back to the lobby.');
    need(this.players.length < MAX, 'This room is full (10 players).');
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
  teamSize() { return TEAMS[this.n][this.mission]; }
  failsNeeded(m) { return m === 3 && this.n >= 7 ? 2 : 1; }
  leader() { return this.players[this.leaderIdx]; }

  start(by) {
    need(by === this.hostId, 'Only the host can start.');
    need(this.phase === 'lobby', 'The game is already running.');
    need(this.n >= MIN, `You need at least ${MIN} players.`);
    const order = shuffle(this.players), good = shuffle(LOYAL_FACES), bad = shuffle(SPY_FACES);
    order.forEach((p, i) => { p.spy = i < SPIES[this.n]; p.face = p.spy ? bad.pop() : good.pop(); p.ready = false; });
    Object.assign(this, { phase: 'roles', mission: 0, attempt: 1, leaderIdx: randomInt(this.n), results: [], log: [], team: [], votes: {}, cards: {}, last: null, winner: null, why: '' });
  }
  ready(by) {
    need(this.phase === 'roles', 'That step is over.');
    this.find(by).ready = true;
    if (this.players.every(p => p.ready)) this.newPick();
  }
  newPick() { Object.assign(this, { phase: 'pick', team: [], votes: {}, cards: {} }); }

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
    this.votes = {}; this.phase = 'vote';
  }
  vote(by, yes) {
    need(this.phase === 'vote', 'Voting is closed.');
    need(typeof yes === 'boolean', 'Choose Approve or Reject.');
    need(!(by in this.votes), 'You already voted.');
    this.votes[by] = yes;
    if (Object.keys(this.votes).length < this.n) return;
    const yesCount = Object.values(this.votes).filter(Boolean).length;
    const passed = yesCount * 2 > this.n; // a tie is a rejection
    this.log.push({ mission: this.mission, attempt: this.attempt, leader: this.leader().id, team: this.team.slice(), votes: { ...this.votes }, passed });
    this.last = { passed, yes: yesCount, no: this.n - yesCount };
    this.phase = 'voteResult';
  }
  play(by, success) {
    need(this.phase === 'mission', 'The mission is over.');
    need(this.team.includes(by), 'You are not on this mission.');
    need(typeof success === 'boolean', 'Choose Success or Fail.');
    need(!(by in this.cards), 'You already played your card.');
    need(success || this.find(by).spy, 'Loyal crew must play Success.');
    this.cards[by] = success;
    if (Object.keys(this.cards).length < this.team.length) return;
    const fails = Object.values(this.cards).filter(c => !c).length;
    const ok = fails < this.failsNeeded(this.mission);
    this.results.push({ ok, fails, team: this.team.slice() });
    this.cards = {}; // nobody, not even the server, keeps who played what
    this.phase = 'missionResult';
  }
  next(by) {
    need(by === this.hostId || by === this.leader().id, 'Only the leader or the host can continue.');
    if (this.phase === 'voteResult') {
      if (this.last.passed) { this.cards = {}; this.phase = 'mission'; return; }
      if (this.attempt === 5) return this.finish('spies', 'Five teams in a row were rejected.');
      this.attempt++; this.pass(); this.newPick();
    } else if (this.phase === 'missionResult') {
      const good = this.results.filter(r => r.ok).length, bad = this.results.length - good;
      if (good === 3) return this.finish('loyal', 'Three missions landed safely.');
      if (bad === 3) return this.finish('spies', 'Three missions were sunk.');
      this.mission++; this.attempt = 1; this.pass(); this.newPick();
    } else need(false, 'Not yet.');
  }
  pass() { this.leaderIdx = (this.leaderIdx + 1) % this.n; }
  finish(winner, why) { Object.assign(this, { phase: 'end', winner, why }); }
  lobby(by) {
    need(by === this.hostId, 'Only the host can do that.');
    this.phase = 'lobby'; this.log = []; this.results = [];
    this.players.forEach(p => { delete p.spy; delete p.face; delete p.ready; });
  }

  // What one screen is allowed to know. id = null means the shared big screen, which gets no secrets.
  view(id, online) {
    const me = id && this.find(id), g = this.phase, end = g === 'end';
    const v = {
      code: this.code, phase: g, hostId: this.hostId, min: MIN, max: MAX,
      players: this.players.map(p => {
        const o = { id: p.id, name: p.name, online: online(p.id) };
        if (end) { o.spy = p.spy; o.face = p.face; }
        return o;
      }),
      me: me ? { id: me.id, name: me.name } : null
    };
    if (g === 'lobby') return v;
    Object.assign(v, {
      sizes: TEAMS[this.n], spyCount: SPIES[this.n], twoFails: this.n >= 7, mission: this.mission, attempt: this.attempt,
      leaderId: this.leader().id, team: this.team, results: this.results, log: this.log
    });
    if (me) {
      v.me.spy = me.spy; v.me.face = me.face;
      if (me.spy) v.me.partners = this.players.filter(p => p.spy && p.id !== me.id).map(p => p.id);
    }
    if (g === 'roles') { v.done = this.players.filter(p => p.ready).map(p => p.id); }
    if (g === 'vote') { v.done = Object.keys(this.votes); if (me && me.id in this.votes) v.me.voted = this.votes[me.id]; }
    if (g === 'voteResult') { v.votes = this.votes; v.last = this.last; }
    if (g === 'mission') v.done = Object.keys(this.cards);
    if (end) { v.winner = this.winner; v.why = this.why; }
    return v;
  }
}
module.exports = { Game, Oops, TEAMS, SPIES };
