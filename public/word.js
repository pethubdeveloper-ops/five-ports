'use strict';
/* Secret Word: the screens of the second game. Uses the helpers in app.js, which loads after this file. */
const inWord = () => !!(state && state.word);
const spyWord = n => n === 1 ? '1 spy' : `${n} spies`;
const WORD_TODO = { secret: 'Look at your word, then tap “I\'ve seen it”.', turn: 'It is your turn to speak. When you finish, tap “Skip”.', talk: 'Vote for who you think is the spy.', caught: 'Tap “Continue”.', decode: 'You have one guess at the secret word.', over: 'Tap “Play again”.' };
const HOT = { turn: 10, talk: 60, decode: 60 }; // when the last-minute music starts, in seconds before the end
const quietNow = () => inWord() && (state.phase === 'turn' ? !isMe(state.word.turn) : state.phase !== 'over' && !!state.me && !!state.me.caught && !(state.phase === 'decode' && isMe(state.word.last.id))); // the server does not pass this player's voice on right now

function wordCues(s) {
  if (s.phase === 'secret') { Sound.fx('bell', .7); buzz(60); }
  if (s.phase === 'turn') { Sound.fx(isMe(s.word.turn) ? 'bell' : 'flip', .7); if (isMe(s.word.turn)) buzz([60, 60, 60]); }
  if (s.phase === 'talk') { Sound.fx('swoosh', .7); buzz(80); }
  if (s.phase === 'caught') { const l = s.word.last; Sound.fx('creak', .8); if (l.id) { Sound.fx('stamp', 1, 1.5); Sound.fx(l.spy ? 'gold' : 'crack', .9, 1.6); buzz(l.spy ? [40, 60, 40, 60, 160] : [300, 80, 500]); } }
  if (s.phase === 'decode') Sound.fx('thunder', .7);
  if (s.phase === 'over') Sound.sting(s.winner === 'loyal' ? 'win' : 'lose');
}
function wordTop() {
  const w = state.word; return h('section.wtop', null, h('div', null, h('small', null, w.topic ? 'Topic' : 'Mode'), h('b', null, w.topic || 'Secret Word')), h('div.wr', null, w.round ? h('b', null, `Round ${w.round}` + (w.laps > 1 ? `, turn ${w.lap} of ${w.laps}` : '')) : null, h('small', null, `${spyWord(w.spies)} in this game`)));
}
function secretCard() { // hold to look, the same rule as the role card
  const m = state.me, set = v => e => { if (e.type.startsWith('key') && e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); if (peek === v) return; peek = v; if (v) Sound.fx('flip', .4); el.classList.toggle('open', v); part.classList.toggle('show', v); if (!v && pending) { pending = false; render(); } };
  const el = h('button.peek' + (m.spy ? '.spy' : '') + (peek ? '.open' : ''), { type: 'button', 'aria-label': 'Hold to see your secret word', onpointerdown: set(true), onpointerup: set(false), onpointercancel: set(false), onpointerleave: set(false), onkeydown: set(true), onkeyup: set(false), oncontextmenu: e => e.preventDefault() },
    h('span.turn', null, h('span.cover', null, art('compass.webp'), 'Hold to look'), h('span.facein', null, art(m.spy ? 'stowaway.jpg' : 'lookout.jpg', '', { class: 'face' }), h('span.info.winfo', null, m.spy ? 'You are the' : 'The secret word is', h('strong', { style: m.spy ? (m.captain ? '--fit:9' : null) : `--fit:${Math.max(...m.word.split(' ').map(x => x.length), 5)}` }, m.spy ? (m.captain ? 'Captain Spy' : 'Spy') : m.word)))));
  const part = h('div.partners' + (peek ? '.show' : ''), null, m.spy ? ['You have no word. ', state.word.topic ? ['The topic is ', h('b', null, state.word.topic), '. '] : null, 'Listen, then speak as if you know it.', m.partners.length ? h('p.names', null, m.partners.length > 1 ? 'The other spies: ' : 'The other spy: ', list(m.partners.map(i => P(i).name + (i === m.chief ? ' (Captain Spy)' : '')))) : null, m.captain ? h('p.names', null, 'Voted out? You get one guess at the word.') : null] : ['Describe it, but never say it, and do not make it easy. ', h('b', null, `${spyWord(state.word.spies)} ${state.word.spies > 1 ? 'do' : 'does'} not have the word.`)]);
  return h('div.rolebox', null, el, part);
}
function spotlight() { // whose minute it is
  const s = state, w = s.word, p = P(w.turn), mine = isMe(w.turn), mic = s.voice.some(v => v.id === w.turn);
  return h('div.spot' + (mine ? '.mine' : ''), { 'data-p': w.turn }, svg(MIC), h('small', null, mine ? 'Your turn' : 'Now speaking'), h('h2', null, p.name), h('p', null, mine ? (s.me.spy ? 'Describe the word as if you know it.' : 'Describe your word. Do not say it.') : !p.online ? 'Offline right now.' : mic || !canTalk() ? 'Listen for what does not fit.' : 'Their mic is off.'));
}
const turnTag = p => { const o = state.word.order, i = o.indexOf(p.id); return i < 0 ? tag('.done', 'Done', '✓') : i === 0 ? tag('.yes', 'Speaking', 'Now') : tag('.wait', i === 1 ? 'Next' : 'Waiting', i === 1 ? 'Next' : '…'); };
function reveal() { // who was caught, turned over like a card
  const l = state.word.last, p = l.id && P(l.id);
  if (!p) return h('div.verdict.no', null, h('h2', null, 'Nobody was caught'), h('p', null, l.top ? 'The vote was a tie.' : 'Nobody voted.'));
  return h('div.reveal' + (l.spy ? '.spy' : ''), null, h('div.rcard', { 'aria-hidden': 'true' }, h('div.in', null, h('div.bk', null, art('compass.webp')), h('div.fr', null, art(l.spy ? 'stowaway.jpg' : 'lookout.jpg'), h('b', null, l.spy ? (p.captain ? 'Captain' : 'Spy') : 'Crew')))),
    h('div', null, h('p', null, `${l.top} ${l.top > 1 ? 'votes' : 'vote'} for`), h('h2', null, p.name), h('div.truth', null, h('h2', null, l.spy ? (p.captain ? 'was the Captain Spy!' : 'was a spy!') : 'was innocent'), h('p', null, l.spy ? (p.captain ? 'The captain gets one guess at the word.' : l.left ? `${l.left > 1 ? 'There are still ' + l.left + ' spies' : 'There is still 1 spy'} on board.` : 'That was the last one.') : l.left > 1 ? 'The spies are still among you.' : 'The spy is still among you.'))));
}
const votesList = () => h('ul.vlist', null, state.players.filter(p => state.word.last.votes[p.id]).map(p => h('li', null, h('span', null, p.name), h('b', null, P(state.word.last.votes[p.id]).name))));
const spiesList = () => list(state.players.filter(p => p.spy).map(p => p.name + (p.captain && state.word.spies > 1 ? ' (Captain)' : '')));
const theEnd = () => { const s = state, w = s.word; return [h('div.center.wend', null, h('h2.huge', null, s.winner === 'loyal' ? 'The crew wins' : w.spies > 1 ? 'The spies win' : 'The spy wins'), h('p', null, s.why), h('p.wordis', null, h('small', null, 'The secret word was'), h('b', null, w.word)), h('p', null, w.spies > 1 ? 'The spies: ' : 'The spy: ', h('b', null, spiesList())))]; };

function wordAction() { // [what fills the screen, the main button]
  const s = state, w = s.word, me = s.me, n = s.players.filter(p => !p.out).length;
  switch (s.phase) {
    case 'secret': return me.out ? [[h('h2', null, 'Players are looking at their word'), crew({ tag: doneTag('Ready') })], null] : [[h('h2.center', null, 'Your secret word'), h('p.center.muted', null, 'Shield your phone, then press and hold.'), secretCard()], s.done.includes(me.id) ? waitLine('Waiting for the others.') : btn('I\'ve seen it', () => tx({ t: 'ready' }))];
    case 'turn': return [[spotlight(), crew({ tag: turnTag })], isMe(w.turn) ? [canTalk() && !Voice.on ? btn('Turn on my mic', flipMic, '.line') : null, btn('Skip', () => { Sound.fx('stamp', .6); tx({ t: 'finished' }); })] : null];
    case 'talk': { const tagged = p => s.done.includes(p.id) ? tag('.done', 'Voted', '✓') : tag('.wait', p.online ? 'No vote' : 'Offline', p.online ? '…' : 'off');
      if (me.out) return [[h('h2', null, 'Discussion'), h('p.muted', null, `${s.done.length} of ${n} votes are in.`), crew({ tag: tagged })], null];
      const sel = guessId || me.voted, same = sel === me.voted; return [[h('h2', null, 'Discussion: who is the spy?'), h('p.muted', null, me.voted ? `You voted for ${P(me.voted).name}. You can still change it.` : 'Talk it over and vote. When every vote is in, the player with the most is out. A tie removes nobody.'), crew({ sel, pick: id => { if (isMe(id)) return toast('You cannot vote for yourself.'); guessId = id; Sound.fx('stamp', .3); render(); }, tag: tagged })],
        me.voted && same ? waitLine(`${s.done.length} of ${n} votes are in`) : btn(sel ? `${me.voted ? 'Change my vote to' : 'Vote for'} ${P(sel).name}` : 'Choose a player', () => { tx({ t: 'accuse', id: sel }); guessId = null; }, '.danger', !sel)]; }
    case 'caught': return [[reveal(), votesList()], iHost() ? btn('Continue', () => tx({ t: 'next' })) : waitLine(`Waiting for ${P(s.hostId).name}.`)];
    case 'decode': { const mine = isMe(w.last.id); return [[h('h2', null, mine ? 'Guess the secret word' : `${P(w.last.id).name} is guessing the word`), h('p.muted', null, mine ? 'You have one guess. If you are right, the spies win.' : 'The Captain Spy gets one guess. If it is right, the spies win.' + (me.spy ? '' : ' Give nothing away.')), !w.options ? null : h('div.opts', null, w.options.map(o => mine ? h('button' + (guessId === o ? '.sel' : ''), { type: 'button', 'aria-pressed': String(guessId === o), onclick: () => { guessId = o; Sound.fx('stamp', .3); render(); } }, o) : h('div' + (o === me.word ? '.mine' : ''), null, o)))], mine ? btn(guessId ? `Guess ${guessId}` : 'Choose a word', () => { tx({ t: 'decode', word: guessId }); guessId = null; }, '.danger', !guessId) : waitLine('One guess only')]; }
    case 'over': return [theEnd(), iHost() ? btn('Play again', () => tx({ t: 'lobby' })) : waitLine(`${P(s.hostId).name} can start another game.`)];
  }
}
function wordScreen() {
  const [main, foot] = wordAction(), s = state, me = s.me, call = nudgeBar(), idle = !foot || (foot.nodeName === 'P' && foot.classList.contains('muted'));
  return [bar(), s.phase === 'over' ? null : wordTop(), h('main.play.w-' + s.phase, null, main), h('footer.dock', null, awayBar(), call, call && idle ? null : foot, Voice.on && canTalk() && quietNow() ? h('p.hush', null, s.phase === 'turn' ? `Only ${P(s.word.turn).name} can be heard now.` : 'You are out, so the others cannot hear you.') : null,
    s.phase === 'secret' && !me.guest ? null : h('div.tabs', null, me.guest ? link('Leave room', () => tx({ t: 'leave' })) : s.phase === 'over' ? null : link('My word', () => { sheet = 'myword'; render(); }), link('How to play', () => { rulesTab = 'word'; sheet = 'rules'; render(); }), link('Menu', () => { sheet = 'menu'; render(); })))];
}
function wordTv() {
  const s = state, w = s.word, n = s.players.filter(p => !p.out).length;
  const say = {
    secret: () => ['Look at your secret word', `${s.done.length} of ${n} ready. ${spyWord(w.spies)} ${w.spies > 1 ? 'have' : 'has'} no word.`, crew({ big: 1, tag: doneTag('Ready') })], turn: () => ['', '', [spotlight(), crew({ big: 1, tag: turnTag })]],
    talk: () => ['Discussion: who is the spy?', `${s.done.length} of ${n} votes are in.`, crew({ big: 1, tag: doneTag('Voted') })], caught: () => ['The vote is in', '', [reveal(), votesList()]], decode: () => [`${P(w.last.id).name} is guessing the word`, 'The Captain Spy gets one guess. If it is right, the spies win.', h('div.opts', null, (w.options || []).map(o => h('div', null, o)))], over: () => ['', '', theEnd()]
  }[s.phase]();
  return [bar(), s.phase === 'over' ? null : wordTop(), h('main.say.w-' + s.phase, null, say[0] ? h('h2', null, say[0]) : null, say[1] ? h('p.muted', null, say[1]) : null, say[2])];
}
/* lobby pieces */
function wordPlan(n) {
  const p = state.plan; return h('section.plan', null, h('h3', null, `${n < p.n ? 'With' : 'For'} ${p.n} players: ${p.n - p.spies} crew and ${spyWord(p.spies)}`),
    h('ol', null, [['4–5', 1, 5], ['6–8', 2, 8], ['9–10', 3, 10]].map(([t, k]) => h('li.sp' + (k === p.spies ? '.on' : ''), null, h('b', null, String(k)), h('span.cap', null, `${t} players`)))),
    h('p.muted', null, `Everyone gets the same word, except the ${p.spies > 1 ? 'spies' : 'spy'}. ${p.spies > 1 ? 'One of them is the Captain Spy.' : 'That spy is the Captain Spy.'} If the captain is voted out, they get one guess at the word.`));
}
const lapsPick = () => state.opts.laps === undefined ? null : iHost() ? [pick('Turns for each player before voting', 'laps', [1, 2, 3, 4, 5].map(n => [n, String(n)])), h('p.muted.hint', null, `${state.players.length} players: about ${state.players.length * state.opts.laps} minutes of turns at most, then the vote.`)] : h('p.muted.hint', null, `${state.opts.laps} ${state.opts.laps > 1 ? 'turns' : 'turn'} for each player before voting.`);
function topicPick() {
  const s = state, names = [['any', 'Surprise us'], ...s.topics.map(t => [t, t])];
  if (!iHost()) return h('p.muted.hint', null, `Topic: ${s.opts.topic === 'any' ? 'a surprise' : s.opts.topic}.`);
  const el = h('select', { id: 'topic', onchange: () => tx({ t: 'set', k: 'topic', v: el.value }) }, names.map(([v, t]) => h('option', { value: v, selected: s.opts.topic === v }, t))); return h('div', null, h('label', { for: 'topic' }, 'Topic of the words'), el);
}
const WORD_RULES = [['Voice game', 'Play it with your mics on, or together in one room. It is for 4 to 10 players.'], ['Word', 'Everyone gets the same secret word, except the spies. Spies get no word, but they know each other.'], ['Turns', 'One at a time, each player describes the word without saying it. You have 1 minute. Finished early? Tap “Skip”. Only the speaker can be heard. The host chooses how many turns everyone gets before the vote.'], ['Discussion', 'You have 5 minutes to talk and vote. When every vote is in, the player with the most votes is out and shows who they are. A tie removes nobody.'], ['Again', 'If a spy is still in, everyone who is left speaks again, then votes again.'], ['Captain Spy', 'One spy is the Captain Spy. If the captain is voted out, they get one guess at the word, from 12 choices. A right guess wins the game for the spies. A wrong guess, and the game goes on with the spies who are left. With 1 spy, that spy is the captain.'], ['Win', 'The crew wins when every spy is out. The spies win if the captain guesses the word. They also win when there are as many spies as crew, or if three votes in a row remove nobody.'], ['Spies', '4 or 5 players: 1 spy. 6 to 8 players: 2 spies. 9 or 10 players: 3 spies.'], ['Notify', 'If someone is idle, press Notify. Their phone rings and shows what to do.']];
