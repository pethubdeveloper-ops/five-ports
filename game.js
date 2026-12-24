// Five Ports rules. Everything secret (roles, open votes, mission cards) lives here, on the server.
const { randomInt, randomUUID } = require('node:crypto');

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
// Portraits. Special roles use their own. Everyone else gets a sailor or a raider ('mate'/'raider' reuse a special portrait that is not in play).
const PLAIN = { good: ['cook', 'bosun', 'surgeon', 'deckhand'], bad: ['raider-forger', 'raider-stowaway'] };
const SPARE = { good: { navigator: 'mate-navigator', lookout: 'mate-lookout' }, bad: { forger: 'raider-forger', stowaway: 'raider-stowaway', smuggler: 'raider-smuggler', saboteur: 'raider-saboteur' } };
const MIN = 5, MAX = 20;
const planFor = n => { n = Math.min(MAX, Math.max(MIN, n)); return { n, pirates: PLAN[n][0], sizes: PLAN[n][1], needs: PLAN[n][2] }; };
// Special roles.
//   navigator  crew, knows the pirates           saboteur  the Pirate Captain, one last strike at the Navigator
//   lookout    crew, sees Navigator + Smuggler   smuggler  pirate, looks like the Navigator to the Lookout
//   forger     pirate the Navigator cannot see   stowaway  pirate who works alone: knows nobody, and no pirate knows them
const MODES = {
  simple: [], navigator: ['navigator', 'saboteur'], full: ['navigator', 'saboteur', 'lookout', 'smuggler'],
  shadows: ['navigator', 'saboteur', 'lookout', 'forger', 'smuggler', 'stowaway']
};
const EXTRAS = ['lookout', 'forger', 'smuggler', 'stowaway']; // what the host can switch on in 'custom'
const BAD = ['saboteur', 'forger', 'smuggler', 'stowaway']; // when a small game has too few pirates, the last ones stay home
const CHOICES = { hint: [true, false], laps: [1, 2, 3, 4, 5], roles: [...Object.keys(MODES), 'custom', 'word'], minutes: [0, 1, 2, 3, 5], sound: ['all', 'one'], voice: [true, false], glass: [true, false], ...Object.fromEntries(EXTRAS.map(k => [k, [true, false]])) };
const ROUND_MIN = [5, 5, 3, 3, 1]; // the time gets shorter every round (opts.minutes 0); the host can pick one fixed time instead
const SHORT = { voteResult: 15, missionResult: 40 }; // seconds a result stays up before the game moves on by itself

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
class Oops extends Error {}
const need = (ok, msg) => { if (!ok) throw new Oops(msg); };
const Word = require('./word')(need, shuffle); // the second game: Secret Word
const IDLE = ['lobby', 'end', 'over'];

class Game {
  constructor(code) {
    this.code = code; this.players = []; this.hostId = null; this.phase = 'lobby'; this.log = []; this.kicks = {}; this.guests = []; this.touched = Date.now();
    this.opts = { topic: 'any', hint: true, laps: 1, roles: 'navigator', minutes: 0, sound: 'all', voice: true, glass: false, lookout: true, forger: true, smuggler: false, stowaway: false }; this.deadline = 0; this.notice = null; this.noticeId = 0;
  }
  set(by, k, v) {
    need(by === this.hostId, 'Only the host can change this.');
    need(k === 'topic' ? v === 'any' || Word.TOPICS.includes(v) : Object.hasOwn(CHOICES, k) && CHOICES[k].includes(v), 'That option does not exist.');
    need(this.phase === 'lobby' || k === 'sound' || k === 'voice', 'Change this in the lobby.');
    this.opts[k] = v;
  }
  go(phase) { // every step has a clock, so one idle phone cannot stop the game
    this.phase = phase; const s = SHORT[phase] || (['roles', 'pick', 'vote', 'mission', 'guess', 'spyglass'].includes(phase) ? (this.opts.minutes || ROUND_MIN[Math.min(this.mission || 0, 4)]) * 60 : 0); this.total = s;
    this.deadline = s ? Date.now() + s * 1000 * Game.speed : 0;
  }
  say(text) { this.notice = text; this.noticeId++; }
  static from(data) { const g = new Game(data.code), opts = { ...g.opts, ...data.opts }; return Object.assign(g, data, { opts }); } // a saved game comes back exactly as it was
  find(id) { return this.players.find(p => p.id === id); }
  byToken(t) { return typeof t === 'string' && [...this.players, ...this.guests].find(p => p.token === t); }

  addPlayer(name) {
    name = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
    need(name, 'Type your name first.');
    const all = [...this.players, ...this.guests]; need(all.length < MAX, 'This room is full (20 players).'); need(this.phase !== 'lobby' || all.length < this.max, `Secret Word is for ${this.min} to ${this.max} players. This room is full.`);
    need(!all.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Someone here already uses that name.');
    const p = { id: randomUUID().slice(0, 8), token: randomUUID(), name };
    if (this.phase !== 'lobby') { this.guests.push(p); this.say(`${name} is watching and plays in the next game.`); return p; } // came late: a spectator until the lobby opens again
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }
  removePlayer(id) {
    if (this.guests.some(p => p.id === id)) { this.guests = this.guests.filter(p => p.id !== id); return; }
    need(this.phase === 'lobby', 'Players can only leave from the lobby.');
    this.players = this.players.filter(p => p.id !== id);
    if (this.hostId === id) this.hostId = this.players[0] ? this.players[0].id : null;
  }
  get min() { return this.opts.roles === 'word' ? Word.WMIN : MIN; }
  get max() { return this.opts.roles === 'word' ? Word.WMAX : MAX; }
  get playing() { return !!this.word && Word.phases.includes(this.phase) || this.phase === 'over'; } // a Secret Word game is on the table
  get n() { return this.players.length; }
  get live() { return this.players.filter(p => !p.out); } // everybody who has not been voted out
  cast(n) { // which special roles sail with n players, and which stay home
    let want = this.opts.roles === 'custom' ? [...MODES.navigator, ...EXTRAS.filter(k => this.opts[k])] : MODES[this.opts.roles];
    const skip = []; if (want.includes('smuggler') && !want.includes('lookout')) skip.push('smuggler'); // nobody to fool
    const bad = BAD.filter(k => want.includes(k) && !skip.includes(k)), room = PLAN[Math.min(MAX, Math.max(MIN, n))][0]; skip.push(...bad.slice(room));
    return { on: want.filter(k => !skip.includes(k)), off: skip };
  }
  sizes() { return PLAN[this.n][1].map(k => Math.min(k, this.live.length)); }
  teamSize() { return this.sizes()[this.mission]; }
  has(power) { return this.players.some(p => p.power === power); }
  failsNeeded(m) { return PLAN[this.n][2][m]; }
  leader() { return this.players[this.leaderIdx]; }

  start(by) {
    need(by === this.hostId, 'Only the host can start.');
    need(this.phase === 'lobby', 'The game is already running.');
    need(this.n >= this.min, `You need at least ${this.min} players.`);
    const slow = this.unready(); need(!slow.length, `${slow.length === 1 ? this.find(slow[0]).name + ' is' : slow.length + ' players are'} not ready yet.`);
    if (this.opts.roles === 'word') return Word.start(this);
    const must = this.cast(this.n).on, order = shuffle(this.players);
    const deck = k => { // pop() deals special roles first, then every spare portrait once, then repeats
      const spare = SPARE[k], own = must.filter(f => f in spare), free = Object.keys(spare).filter(f => !must.includes(f)).map(f => spare[f]);
      const once = k === 'good' ? [...PLAIN.good, ...free] : free.length ? free : PLAIN.bad, base = k === 'good' ? PLAIN.good : once;
      return [...[1, 2, 3, 4, 5, 6, 7].flatMap(() => shuffle(base)), ...shuffle(once), ...shuffle(own)];
    };
    const good = deck('good'), bad = deck('bad');
    order.forEach((p, i) => { p.spy = i < PLAN[this.n][0]; p.face = p.spy ? bad.pop() : good.pop(); p.power = must.includes(p.face) ? p.face : null; p.ready = false; delete p.out; delete p.set; });
    this.kicks = {};
    this.special = must; this.looks = []; this.looked = false;
    Object.assign(this, { mission: 0, attempt: 1, leaderIdx: randomInt(this.n), results: [], log: [], team: [], votes: {}, cards: {}, last: null, winner: null, why: '', struck: null });
    this.holder = this.opts.glass ? this.players[(this.leaderIdx + this.n - 1) % this.n].id : null; // the last player to lead gets the Spyglass first
    this.go('roles');
  }
  unready() { return this.players.filter(p => !p.set && p.id !== this.hostId).map(p => p.id); } // the host is ready when they press start
  aboard(by, on) { need(this.phase === 'lobby', 'The game is already running.'); this.find(by).set = on === true; }
  ready(by) {
    if (this.playing) return Word.ready(this, by);
    need(this.phase === 'roles', 'That step is over.');
    this.find(by).ready = true;
    if (this.live.every(p => p.ready)) this.newPick();
  }
  newPick() { if (this.leader().out) this.pass(); Object.assign(this, { team: [], votes: {}, cards: {} }); this.go('pick'); }

  toggle(by, id) {
    need(this.phase === 'pick', 'The team is already set.');
    need(this.leader().id === by, 'Only the leader picks the team.');
    need(this.find(id) && !this.find(id).out, 'That player is not here.');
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
    need(!this.find(by).out, 'You were voted out of this game.');
    need(typeof yes === 'boolean', 'Choose Approve or Reject.');
    need(!(by in this.votes), 'You already voted.');
    this.votes[by] = yes;
    if (Object.keys(this.votes).length === this.live.length) this.countVotes();
  }
  countVotes() {
    const yesCount = Object.values(this.votes).filter(Boolean).length;
    const passed = yesCount * 2 > this.live.length; // a tie is a rejection
    this.log.push({ mission: this.mission, attempt: this.attempt, leader: this.leader().id, team: this.team.slice(), votes: { ...this.votes }, passed });
    this.last = { passed, yes: yesCount, no: this.live.length - yesCount };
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
  finished(by) { need(this.playing, 'Not yet.'); Word.finished(this, by); }
  mayTalk(id) { return !this.playing || Word.mayTalk(this, id); }
  decode(by, word) { need(this.playing, 'Not yet.'); Word.decode(this, by, word); }
  accuse(by, id) { need(this.playing, 'Not yet.'); Word.accuse(this, by, id); }
  next(by) {
    if (this.playing) return Word.next(this, by);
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
      if (bad === 3) return this.finish('spies', 'Three missions failed and the ship blew up.');
      this.mission++; this.attempt = 1; this.pass();
      if (this.holder && this.results.length >= 2) return this.openGlass();
      this.newPick();
    } else need(false, 'Not yet.');
  }
  openGlass() { // if its holder is gone, the next player who never held it takes over
    Object.assign(this, { looked: false, team: [], votes: {}, cards: {} });
    if (this.find(this.holder).out) { const i = this.players.findIndex(p => p.id === this.holder), next = [...this.players.slice(i + 1), ...this.players.slice(0, i)].find(p => this.canLook(p.id)); if (!next) return this.newPick(); this.holder = next.id; }
    if (!this.players.some(p => this.canLook(p.id))) return this.newPick();
    this.go('spyglass');
  }
  canLook(id) { return !this.find(id).out && id !== this.holder && !this.looks.some(l => l.by === id); } // the Spyglass never goes back
  look(by, id) {
    need(this.phase === 'spyglass', 'Not yet.');
    need(by === this.holder, 'Only the player with the Spyglass can look.');
    need(!this.looked, 'You already looked.');
    need(this.find(id) && this.canLook(id), 'Choose someone who has not held the Spyglass.');
    this.looks.push({ by, id }); this.looked = true;
  }
  handOver(by) {
    need(this.phase === 'spyglass' && this.looked, 'Look at someone first.');
    need(by === this.holder, 'Only the player with the Spyglass can continue.');
    this.holder = this.looks[this.looks.length - 1].id; this.looked = false; this.newPick();
  }
  striker() { const bad = this.live.filter(p => p.spy); return bad.find(p => p.power === 'saboteur') || bad[0]; } // another pirate strikes if the Captain was voted out
  strike(by, id) { // the Saboteur's last chance
    need(this.phase === 'guess', 'Not yet.');
    need(by === this.striker().id, 'Only the Pirate Captain can strike.');
    const t = this.find(id); need(t && !t.spy, 'Choose someone who is not a pirate.');
    this.struck = t.id;
    if (t.power === 'navigator') this.finish('spies', `The Pirate Captain found the Navigator: ${t.name}.`);
    else this.finish('loyal', `The Pirate Captain struck ${t.name}, but the Navigator was ${this.players.find(p => p.power === 'navigator').name}.`);
  }
  // Vote out: only for players who are offline, so nobody can use it to win. More than half of the players who are here must agree.
  voteOut(by, id, online) {
    const t = this.find(id); need(!IDLE.includes(this.phase), 'There is no game running.');
    need(!this.find(by).out, 'You are out of this game.'); need(t && !t.out && id !== by, 'That player is not in the game.'); need(!online(id), `${t.name} is back online.`);
    const v = this.kicks[id] || (this.kicks[id] = []); if (v.includes(by)) { this.kicks[id] = v.filter(x => x !== by); return; }
    v.push(by); if (v.length === 1 && this.kickNeed(online) > 1) this.say(`${this.find(by).name} wants to remove ${t.name}, who is offline.`);
  }
  kickNeed(online) { return Math.floor(this.live.filter(p => online(p.id)).length / 2) + 1; }
  checkKicks(online) { // runs whenever somebody votes, leaves or comes back
    if (IDLE.includes(this.phase)) { this.kicks = {}; return; }
    for (const id of Object.keys(this.kicks || {})) {
      if (online(id) || !this.find(id) || this.find(id).out) { delete this.kicks[id]; continue; }
      if (this.kicks[id].filter(b => online(b) && !this.find(b).out).length >= this.kickNeed(online)) { delete this.kicks[id]; this.putOut(id, online); if (IDLE.includes(this.phase)) return; }
    }
  }
  putOut(id, online = () => true) {
    const p = this.find(id), g = this.phase, led = !this.playing && this.leader().id === id; p.out = true;
    if (this.hostId === id) this.hostId = (this.live.find(x => online(x.id)) || this.live[0] || this.players[0]).id;
    this.say(`${p.name} was voted out. The game goes on.`);
    if (this.playing) return Word.putOut(this, p);
    if (!this.live.some(x => x.spy)) return this.finish('loyal', 'No pirates are left on board.');
    if (!this.live.some(x => !x.spy)) return this.finish('spies', 'Only pirates are left on board.');
    const again = () => this.newPick(); // skips a leader who is gone
    if (g === 'roles') { if (this.live.every(x => x.ready)) this.newPick(); }
    else if (g === 'pick') { if (led) again(); else this.team = this.team.filter(x => x !== id).slice(0, this.teamSize()); }
    else if (g === 'vote') { if (this.team.includes(id)) return again(); delete this.votes[id]; if (Object.keys(this.votes).length === this.live.length) this.countVotes(); }
    else if (g === 'voteResult') { if (this.last.passed && this.team.includes(id)) again(); }
    else if (g === 'mission') { if (this.team.includes(id) && !(id in this.cards)) { this.cards[id] = true; if (Object.keys(this.cards).length === this.team.length) this.countCards(); } } // a missing card counts as Help
    else if (g === 'spyglass') { if (this.holder === id) { if (this.looked) this.handOver(id); else this.openGlass(); } else if (!this.looked && !this.players.some(x => this.canLook(x.id))) this.newPick(); }
    else if (g === 'guess') this.go('guess');
  }
  expire() { // time is up: do the fairest thing and keep sailing
    if (this.playing) return Word.expire(this);
    switch (this.phase) {
      case 'roles': this.players.forEach(p => { p.ready = true; }); this.newPick(); break;
      case 'pick': {
        const rest = shuffle(this.live.map(p => p.id).filter(id => !this.team.includes(id)));
        while (this.team.length < this.teamSize()) this.team.push(rest.pop());
        this.propose(this.leader().id); this.say('Time ran out, so the team was filled at random.'); break;
      }
      case 'vote': this.missed = this.live.filter(p => !(p.id in this.votes)).map(p => p.id); this.missed.forEach(id => { this.votes[id] = true; });
        this.countVotes(); this.say('Time ran out. Missing votes counted as Approve.'); break;
      case 'mission': this.team.forEach(id => { if (!(id in this.cards)) this.cards[id] = true; }); this.countCards(); this.say('Time ran out. Missing cards counted as Help.'); break;
      case 'voteResult': case 'missionResult': this.advance(); break;
      case 'spyglass': if (this.looked) this.handOver(this.holder); else { this.newPick(); this.say('Time ran out, so nobody used the Spyglass.'); } break;
      case 'guess': this.finish('loyal', 'The Pirate Captain ran out of time.'); break;
      default: this.deadline = 0;
    }
  }
  pass() { do this.leaderIdx = (this.leaderIdx + 1) % this.n; while (this.leader().out); }
  finish(winner, why) { Object.assign(this, { winner, why }); this.go('end'); }
  lobby(by) {
    need(by === this.hostId, 'Only the host can do that.');
    this.mission = 0; this.go('lobby'); this.log = []; this.results = []; this.word = null; this.notice = null;
    this.players.forEach(p => { delete p.spy; delete p.face; delete p.power; delete p.ready; delete p.out; delete p.caught; delete p.captain; delete p.set; }); this.kicks = {};
    this.players.push(...this.guests); this.guests = []; // the spectators come aboard
  }
  waiting() { // whose tap the game needs right now
    if (this.playing) return Word.waiting(this);
    const g = this.phase, live = this.live.map(p => p.id), go = () => [...new Set([this.leader().id, this.hostId])];
    const ids = g === 'lobby' ? (this.unready().length ? this.unready() : this.n >= this.min ? [this.hostId] : []) : g === 'end' ? [this.hostId] : g === 'roles' ? this.live.filter(p => !p.ready).map(p => p.id) : g === 'pick' ? [this.leader().id]
      : g === 'vote' ? live.filter(id => !(id in this.votes)) : g === 'mission' ? this.team.filter(id => !(id in this.cards)) : g === 'spyglass' ? [this.holder] : g === 'guess' ? [this.striker().id] : go();
    return ids.filter(id => ['lobby', 'end'].includes(g) || live.includes(id));
  }

  // What one screen is allowed to know. id = null means the shared big screen, which gets no secrets.
  view(id, online) {
    const me = id && this.find(id), guest = id && !me && this.guests.find(p => p.id === id), g = this.phase, end = g === 'end';
    const v = {
      code: this.code, phase: g, hostId: this.hostId, min: this.min, max: this.max,
      players: this.players.map(p => {
        const o = { id: p.id, name: p.name, online: online(p.id) }; if (p.out) o.out = true; if (g === 'lobby') o.ready = p.id === this.hostId || !!p.set;
        if (end) { o.spy = p.spy; o.face = p.face; if (p.power) o.power = p.power; if (this.struck === p.id) o.struck = true; }
        else if (g === 'guess' && p.spy) { o.spy = true; if (p.power === 'saboteur') o.power = 'saboteur'; } // the spies step forward
        return o;
      }),
      me: me ? { id: me.id, name: me.name } : guest ? { id: guest.id, name: guest.name, guest: true, out: true } : null, waiting: this.waiting(),
      guests: this.guests.map(p => ({ id: p.id, name: p.name, online: online(p.id) })), opts: this.opts,
      total: this.total || 0, left: this.deadline ? Math.max(0, this.deadline - Date.now()) : null, notice: this.notice, noticeId: this.noticeId
    };
    v.away = IDLE.includes(g) ? [] : this.live.filter(p => !online(p.id)).map(p => { const k = (this.kicks || {})[p.id] || []; return { id: p.id, votes: k.length, need: this.kickNeed(online), mine: !!me && k.includes(me.id) }; });
    if (this.playing) return Word.view(this, me, v);
    if (g === 'lobby') { if (this.opts.roles === 'word') { const n = Math.min(this.max, Math.max(this.min, this.n)); v.plan = { n, spies: Word.spiesFor(n) }; v.topics = Word.TOPICS; return v; } v.plan = { ...planFor(this.n), ...this.cast(this.n) }; return v; }
    Object.assign(v, {
      sizes: this.sizes(), needs: PLAN[this.n][2], spyCount: PLAN[this.n][0], mission: this.mission, attempt: this.attempt,
      leaderId: this.leader().id, special: this.special, holder: this.holder, looks: this.looks, team: this.team, results: this.results, log: this.log
    });
    if (g === 'guess') v.strikerId = this.striker().id;
    if (me && me.out) v.me.out = true;
    if (me) {
      v.me.spy = me.spy; v.me.face = me.face;
      v.me.power = me.power;
      const seen = me.power === 'navigator' ? p => p.spy && p.power !== 'forger' : me.power === 'lookout' ? p => p.power === 'navigator' || p.power === 'smuggler' : null;
      if (seen) v.me.sees = this.players.filter(seen).map(p => p.id); // always in seating order, so the order gives nothing away
      if (me.spy && me.power !== 'stowaway') v.me.partners = this.players.filter(p => p.spy && p.id !== me.id && p.power !== 'stowaway').map(p => p.id);
      const mine = this.looks.filter(l => l.by === me.id); if (mine.length) v.me.looks = mine.map(l => ({ id: l.id, spy: this.find(l.id).spy })); // only the one who looked ever learns this
    }
    if (g === 'roles') { v.done = this.live.filter(p => p.ready).map(p => p.id); }
    if (g === 'vote') { v.done = Object.keys(this.votes); if (me && me.id in this.votes) v.me.voted = this.votes[me.id]; }
    if (g === 'voteResult') { v.votes = this.votes; v.missed = this.missed; v.last = this.last; }
    if (g === 'spyglass') { v.looked = this.looked; v.canLook = this.players.filter(p => this.canLook(p.id)).map(p => p.id); }
    if (g === 'mission') v.done = Object.keys(this.cards);
    if (end) { v.winner = this.winner; v.why = this.why; }
    return v;
  }
}
Game.speed = 1; // tests make the clocks run faster
module.exports = { Game, Oops, PLAN, MODES };
