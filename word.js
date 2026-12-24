// Secret Word: a voice mode. Everybody gets the same word, except the spies. 4 to 10 players.
// Each player speaks for up to a minute, then there is one discussion with a vote. That repeats until every spy is out.
// One of the spies is the Captain Spy. If the captain is voted out, they get one guess at the word, and a right guess wins the game for the spies.
// The functions take the Game (g) that owns the room, the players and the clock. Everything secret stays here, on the server.
const { randomInt } = require('node:crypto');
const WMIN = 4, WMAX = 10, PATIENCE = 3; // after this many votes in a row that remove nobody, the spies win
const spiesFor = n => n >= 9 ? 3 : n >= 6 ? 2 : 1;
const SECS = { secret: 90, turn: 60, talk: 300, caught: 20, decode: 60 };
const TOPICS = {
  'Filipino food': ['Adobo', 'Sinigang', 'Lechon', 'Sisig', 'Kare-kare', 'Pancit', 'Lumpia', 'Tinola', 'Balut', 'Tapsilog', 'Bulalo', 'Dinuguan', 'Longganisa', 'Tocino', 'Isaw', 'Laing'],
  'Snacks and sweets': ['Halo-halo', 'Bibingka', 'Puto bumbong', 'Leche flan', 'Turon', 'Taho', 'Ice cream', 'Donut', 'Popcorn', 'Chocolate', 'Fishball', 'Banana cue', 'Pizza', 'French fries', 'Birthday cake', 'Buko pie'],
  'Animals': ['Carabao', 'Dog', 'Cat', 'Eagle', 'Shark', 'Monkey', 'Snake', 'Elephant', 'Chicken', 'Butterfly', 'Crocodile', 'Horse', 'Rabbit', 'Turtle', 'Giraffe', 'Penguin'],
  'Places': ['Airport', 'Beach', 'Hospital', 'School', 'Church', 'Mall', 'Wet market', 'Cinema', 'Gym', 'Jail', 'Cemetery', 'Zoo', 'Library', 'Bank', 'Fire station', 'Barber shop'],
  'Travel in the Philippines': ['Boracay', 'Baguio', 'Palawan', 'Siargao', 'Intramuros', 'Mayon Volcano', 'Chocolate Hills', 'Taal Lake', 'Vigan', 'Banaue Rice Terraces', 'Tagaytay', 'Mount Apo', 'Luneta Park', 'Batanes', 'Mount Pinatubo', 'Sagada'],
  'Things at home': ['Electric fan', 'Refrigerator', 'Rice cooker', 'Mirror', 'Broom', 'Pillow', 'Television', 'Umbrella', 'Toothbrush', 'Washing machine', 'Sofa', 'Candle', 'Door', 'Clock', 'Bucket', 'Scissors'],
  'Jobs': ['Doctor', 'Teacher', 'Police officer', 'Pilot', 'Farmer', 'Chef', 'Vet', 'Dentist', 'Security guard', 'Singer', 'Fisherman', 'Nurse', 'Photographer', 'Carpenter', 'Lawyer', 'Astronaut'],
  'Sports and games': ['Basketball', 'Volleyball', 'Boxing', 'Pickleball', 'Badminton', 'Swimming', 'Billiards', 'Chess', 'Bowling', 'Football', 'Tennis', 'Patintero', 'Sipa', 'Skateboarding', 'Bingo', 'Hide and seek'],
  'Getting around': ['Jeepney', 'Tricycle', 'Airplane', 'Bicycle', 'Bangka', 'Motorcycle', 'MRT', 'Ambulance', 'Kalesa', 'Bus', 'Helicopter', 'Submarine', 'Taxi', 'Truck', 'Rocket', 'Escalator'],
  'Music and shows': ['Guitar', 'Drums', 'Karaoke', 'Microphone', 'Concert', 'Piano', 'Violin', 'Choir', 'Dance contest', 'Magic show', 'Circus', 'Teleserye', 'Cartoon', 'Horror movie', 'News', 'Radio'],
  'Christmas': ['Parol', 'Santa Claus', 'Simbang Gabi', 'Christmas tree', 'Aguinaldo', 'Noche Buena', 'Exchange gift', 'Caroling', 'Snowman', 'Reindeer', 'Queso de bola', 'Christmas lights', 'Fruit salad', 'Ninong', 'Christmas party', 'Belen'],
  'At sea': ['Pirate', 'Treasure chest', 'Anchor', 'Lighthouse', 'Whale', 'Storm', 'Island', 'Life jacket', 'Compass', 'Mermaid', 'Fishing net', 'Coral reef', 'Captain', 'Jellyfish', 'Surfing', 'Shipwreck'],
  'In your pocket or bag': ['Cellphone', 'Wallet', 'Keys', 'Lipstick', 'Notebook', 'Ballpen', 'Alcohol', 'Face towel', 'Charger', 'Earphones', 'Sunglasses', 'Water bottle', 'Coins', 'Perfume', 'Comb', 'Candy']
};

module.exports = (need, shuffle) => {
  const go = (g, phase) => { g.phase = phase; g.total = SECS[phase] || 0; g.deadline = g.total ? Date.now() + g.total * 1000 * g.constructor.speed : 0; };
  const over = (g, winner, why) => { Object.assign(g, { winner, why }); go(g, 'over'); };
  const spies = g => g.live.filter(p => p.spy), crew = g => g.live.filter(p => !p.spy), ids = a => a.map(p => p.id);
  const settled = g => { // has somebody won because of who is left?
    if (!spies(g).length) over(g, 'loyal', g.word.spies > 1 ? 'Every spy is out.' : 'The spy is out.'); else if (spies(g).length >= crew(g).length) over(g, 'spies', 'There are not enough crew left to outvote them.'); return g.phase === 'over';
  };
  const round = g => { // everybody still in speaks once; each round starts one seat further
    const w = g.word; w.round++; w.first = (w.first + 1) % g.n; const seats = [...g.players.slice(w.first), ...g.players.slice(0, w.first)].filter(p => !p.out); Object.assign(w, { order: ids(seats), at: 0, lap: 1, laps: g.opts.laps || 1, votes: {}, last: null }); go(g, 'turn');
  };
  const nextTurn = g => { const w = g.word; do w.at++; while (w.at < w.order.length && g.find(w.order[w.at]).out); if (w.at >= w.order.length && w.lap < w.laps) { w.lap++; w.order = w.order.filter(id => !g.find(id).out); w.at = 0; } go(g, w.at >= w.order.length ? 'talk' : 'turn'); }; // the host chooses how many turns everybody gets before the vote
  const count = g => {
    const w = g.word, tally = {}; for (const id of Object.values(w.votes)) tally[id] = (tally[id] || 0) + 1;
    const top = Math.max(0, ...Object.values(tally)), most = Object.keys(tally).filter(id => tally[id] === top), id = most.length === 1 ? most[0] : null;
    w.last = { id, votes: { ...w.votes }, top }; if (id) { const p = g.find(id); p.out = true; p.caught = true; w.last.spy = p.spy; w.idle = 0; } else w.idle++; go(g, 'caught');
  };
  const pickSpies = (g, k) => { // chance, with a memory: each recent turn as the spy makes the next one much less likely, but never impossible, or everybody could rule that player out
    const left = shuffle(g.players), bad = []; const weight = p => Math.max(1, Math.round(100000 * 0.12 ** (p.spied || 0)));
    while (bad.length < k) { let r = randomInt(left.reduce((a, p) => a + weight(p), 0)), i = 0; while ((r -= weight(left[i])) >= 0) i++; bad.push(left.splice(i, 1)[0].id); }
    g.players.forEach(p => { p.spied = (p.spied || 0) * 0.6 + (bad.includes(p.id) ? 1 : 0); }); return bad;
  };
  const full = g => g.live.every(p => p.id in g.word.votes);
  const W = {
    WMIN, WMAX, TOPICS: Object.keys(TOPICS), spiesFor, phases: Object.keys(SECS),
    start(g) {
      need(g.n <= WMAX, `Secret Word is for ${WMIN} to ${WMAX} players.`);
      const topic = TOPICS[g.opts.topic] ? g.opts.topic : Object.keys(TOPICS)[randomInt(Object.keys(TOPICS).length)]; g.used = g.used || [];
      let free = TOPICS[topic].filter(x => !g.used.includes(x)); if (!free.length) { g.used = g.used.filter(x => !TOPICS[topic].includes(x)); free = TOPICS[topic]; } // no repeats until a topic runs dry
      const word = free[randomInt(free.length)], bad = pickSpies(g, spiesFor(g.n)); g.used.push(word);
      g.players.forEach(p => { p.spy = bad.includes(p.id); p.ready = false; delete p.out; delete p.caught; delete p.captain; delete p.set; }); g.find(bad[randomInt(bad.length)]).captain = true; g.kicks = {};
      Object.assign(g, { winner: null, why: '', log: [], results: [] });
      g.word = { topic, word, round: 0, spies: bad.length, first: randomInt(g.n), order: [], at: 0, votes: {}, idle: 0, last: null, guess: null, options: shuffle([word, ...shuffle(TOPICS[topic].filter(x => x !== word)).slice(0, 11)]) }; go(g, 'secret');
    },
    ready(g, by) { const p = g.find(by); need(g.phase === 'secret' && !p.out, 'That step is over.'); p.ready = true; if (g.live.every(x => x.ready)) round(g); },
    finished(g, by) { const w = g.word; need(g.phase === 'turn' && w.order[w.at] === by, 'It is not your turn.'); nextTurn(g); }, // "I'm done speaking"
    accuse(g, by, id) { // a vote can be changed until the last one is in
      const w = g.word, t = g.find(id); need(g.phase === 'talk', 'Voting is closed.'); need(!g.find(by).out, 'You are out of this game.'); need(t && !t.out && id !== by, 'Choose another player.'); w.votes[by] = id; if (full(g)) count(g);
    },
    decode(g, by, word) {
      const w = g.word; need(g.phase === 'decode' && w.last.id === by, 'Only the spy can guess.'); need(w.options.includes(word), 'Choose one of the words.'); w.guess = word; const n = g.find(by).name;
      if (word === w.word) over(g, 'spies', `${n}, the Captain Spy, was voted out but guessed the word.`); else W.missed(g, `${n} guessed ${word}, and that was wrong.`);
    },
    missed(g, text) { if (!spies(g).length) return over(g, 'loyal', `${text} ${g.word.spies > 1 ? 'Every spy is' : 'The spy is'} out.`); if (settled(g)) return; g.say(text + ' The game goes on.'); round(g); }, // the other spies play on
    next(g, by) { need(by === g.hostId, 'Only the host can continue.'); need(g.phase === 'caught', 'Not yet.'); W.advance(g); },
    advance(g) { const w = g.word; if (w.last.spy && g.find(w.last.id).captain) return go(g, 'decode'); if (settled(g)) return; if (w.idle >= PATIENCE) return over(g, 'spies', `${PATIENCE} votes in a row caught nobody.`); round(g); },
    expire(g) { if (g.phase === 'secret') round(g); else if (g.phase === 'turn') nextTurn(g); else if (g.phase === 'talk') count(g); else if (g.phase === 'caught') W.advance(g); else if (g.phase === 'decode') W.missed(g, 'The Captain Spy ran out of time to guess.'); else g.deadline = 0; },
    putOut(g, p) { // an offline player was voted out
      const w = g.word, ph = g.phase; if (ph === 'over' || ph === 'caught' || ph === 'decode' || settled(g)) return; // after a vote, the next step checks who is left
      if (ph === 'secret') { if (g.live.every(x => x.ready)) round(g); }
      else if (ph === 'turn') { if (w.order[w.at] === p.id) nextTurn(g); }
      else { delete w.votes[p.id]; for (const k of Object.keys(w.votes)) if (w.votes[k] === p.id) delete w.votes[k]; if (full(g)) count(g); }
    },
    waiting(g) { const w = g.word; return g.phase === 'secret' ? g.live.filter(p => !p.ready).map(p => p.id) : g.phase === 'turn' ? [w.order[w.at]] : g.phase === 'talk' ? ids(g.live).filter(id => !(id in w.votes)) : g.phase === 'decode' ? [w.last.id] : [g.hostId]; },
    mayTalk(g, id) { const p = g.find(id); return g.phase === 'turn' ? g.word.order[g.word.at] === id : g.phase === 'over' || (g.phase === 'decode' && g.word.last.id === id) || !(p && p.out); }, // one voice at a time in the turns; players who are out only listen
    view(g, me, v) { // v already holds the players, the room and the clock
      const w = g.word, ph = g.phase, end = ph === 'over';
      v.players.forEach(o => { const p = g.find(o.id); if (p.caught) o.caught = true; if (end || p.caught) { o.spy = p.spy; if (p.captain) o.captain = true; } });
      v.word = { round: w.round, spies: w.spies }; if (g.opts.hint || end || (me && !me.spy)) v.word.topic = w.topic;
      if (ph === 'turn') Object.assign(v.word, { turn: w.order[w.at], order: w.order.slice(w.at), lap: w.lap || 1, laps: w.laps || 1 });
      if (ph === 'secret') v.done = g.live.filter(p => p.ready).map(p => p.id); if (ph === 'talk') v.done = Object.keys(w.votes); // who voted, not for whom
      if (ph === 'caught' || ph === 'decode') v.word.last = { ...w.last, left: spies(g).length }; if (ph === 'decode' && (!spies(g).length || (me && (!me.spy || me.id === w.last.id)))) v.word.options = w.options; // spies who are still playing must not see the list
      if (end) { v.word.word = w.word; v.winner = g.winner; v.why = g.why; }
      if (!me) return v; if (me.out) v.me.out = true; if (me.caught) v.me.caught = true; v.me.spy = me.spy;
      if (me.spy) { v.me.captain = !!me.captain; v.me.partners = g.players.filter(p => p.spy && p.id !== me.id).map(p => p.id); v.me.chief = g.players.filter(p => p.captain).map(p => p.id)[0]; } else v.me.word = w.word; // a spy is only told that they have no word
      if (ph === 'talk' && me.id in w.votes) v.me.voted = w.votes[me.id];
      return v;
    }
  };
  return W;
};
