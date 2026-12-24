'use strict';
const $ = id => document.getElementById(id), $app = $('app'), $toast = $('toast'), $cine = $('cine'), $sea = $('sea'), $tale = $('tale');
const KEY = 'fiveports-seat';
let ws, state = null, watching = null, online = false, peek = false, tries = 0, toastTimer, sheet = null, lastKey = '', pending = false;
let endsAt = 0, lastNotice = 0, cine = null, seenResult = null, lastTick = 0, wasHot = false, roundSeen = -1, wake = null;
let seat = load();
const params = new URLSearchParams(location.search), four = k => (params.get(k) || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const roomParam = four('room'), screenParam = four('screen');
if (screenParam) watching = screenParam;

function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function save(s) { seat = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch {} }

// h('div.a', {onclick}, child...) builds elements. Text always goes in as text, so names can't inject HTML.
function h(tag, attrs, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(4)) if (c != null && c !== false) e.append(c);
  return e;
}
const art = (n, alt = '', x = {}) => h('img', { src: `art/${n}`, alt, draggable: 'false', ...x });
const btn = (label, on, cls = '', dis = false) => h('button.btn' + cls, { type: 'button', onclick: on, disabled: dis }, label);
const link = (label, on, x = {}) => h('button.textbtn', { type: 'button', onclick: on, ...x }, label);
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const wait = ms => new Promise(r => setTimeout(r, ms));
const buzz = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch {} };

function toast(m) { $toast.textContent = m; $toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 4200); }
function tx(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else toast('Reconnecting. Try again in a moment.'); }

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); ws.binaryType = 'arraybuffer';
  ws.onopen = () => {
    online = true; tries = 0;
    if (watching) tx({ t: 'watch', code: watching });
    else if (seat && (!roomParam || roomParam === seat.code)) tx({ t: 'resume', ...seat });
    render();
  };
  ws.onmessage = ev => {
    if (typeof ev.data !== 'string') { const n = new Uint8Array(ev.data, 0, 1)[0], v = state && state.voice.find(x => x.n === n); if (v && state.me) Voice.receive(ev.data, v.id); return; }
    const m = JSON.parse(ev.data);
    if (m.t === 'state') take(m.s);
    else if (m.t === 'seat') { save({ code: m.code, token: m.token }); history.replaceState(null, '', '/?room=' + m.code); if (Voice.on) tx({ t: 'voice', on: true }); }
    else if (m.t === 'nudge') ring(m.from);
    else if (m.t === 'nudged') toast(`Notified ${list(m.to.length > 3 ? [...m.to.slice(0, 2), `${m.to.length - 2} more`] : m.to)}.`);
    else if (m.t === 'gone') { stopRing(); Voice.drop(); save(null); state = null; watching = null; sheet = null; history.replaceState(null, '', '/'); render(); }
    else if (m.t === 'oops') { toast(m.msg); if (watching && !state) { watching = null; render(); } }
  };
  ws.onclose = () => { online = false; render(); setTimeout(connect, Math.min(8000, 500 * 2 ** tries++)); };
}
function take(s) {
  s.voice = s.voice || []; s.waiting = s.waiting || []; s.guests = s.guests || []; if (s.phase === 'guess' && !s.strikerId) s.strikerId = (s.players.find(p => p.power === 'saboteur') || {}).id; // right after an update, an older server can still be answering
  const first = !state, was = state && state.phase, old = state; state = s;
  endsAt = s.left == null ? 0 : performance.now() + s.left;
  if (s.notice && s.noticeId !== lastNotice && !first) toast(s.notice);
  lastNotice = s.noticeId;
  Sound.allow(s.opts.sound === 'all' || (s.me ? s.me.id === s.hostId && !s.screens : true));
  if (Voice.on && !canTalk()) { Voice.drop(); toast('The host turned voice chat off.'); }
  if (story && was !== s.phase && s.phase !== 'lobby') closeStory(); if (first && s.opts.roles === 'word') rulesTab = 'word';
  if (s.phase === 'lobby') seenResult = null;
  const id = s.results ? s.results.length : 0;
  if (first) seenResult = id; // joined or came back late: do not replay old missions
  else if (s.phase === 'missionResult' && id > (seenResult || 0)) { seenResult = id; playMission(s); }
  if (s.word) { if (!first && (was !== s.phase || (old.word && old.word.turn !== s.word.turn))) wordCues(s); } else if (!first && was !== s.phase) cues(s, old);
  if (!story) Sound.music(['vote', 'voteResult', 'mission', 'guess', 'spyglass', 'talk', 'caught', 'decode'].includes(s.phase) || (s.phase === 'missionResult' && !cine) ? 'tense' : 'jig');
  render();
}
function cues(s) {
  if (s.phase === 'roles') { Sound.fx('bell', .7); buzz(60); }
  if (s.phase === 'pick' && s.me && s.me.id === s.leaderId) { Sound.fx('bell', .7); buzz([60, 60, 60]); }
  if (s.phase === 'pick' && s.attempt === 1 && s.mission !== roundSeen && !s.opts.minutes && s.total) { // the clock gets shorter
    roundSeen = s.mission; const m = s.total / 60, less = [5, 5, 3, 3, 1][s.mission - 1] !== m; if (s.mission && less) { toast(m === 1 ? 'Final round! Only 1 minute for each step.' : `Round ${s.mission + 1}. Now only ${m} minutes for each step.`); Sound.fx('thunder', .7); buzz([200, 100, 200]); }
  }
  if (s.phase === 'vote') { Sound.fx('swoosh', .6); buzz(50); }
  if (s.phase === 'voteResult') { s.players.forEach((p, i) => Sound.fx('stamp', .5, .15 + i * step())); Sound.fx(s.last.passed ? 'gold' : 'crack', .5, .3 + s.players.length * step()); }
  if (s.phase === 'mission') { Sound.fx('creak', .7); if (s.me && s.team.includes(s.me.id)) buzz([80, 60, 80]); }
  if (s.phase === 'spyglass') { Sound.fx('bell', .6); if (isMe(s.holder)) buzz([60, 60, 60]); }
  if (s.phase === 'guess') Sound.fx('thunder', .7);
  if (s.phase === 'end' && !cine) finale();
}
function finale() { Sound.sting(state.winner === 'loyal' ? 'win' : 'lose'); }

/* ---------- the mission film ---------- */
function fate(s) { // the same ship sails every mission, and it remembers its wounds
  const r = s.results[s.results.length - 1], bad = s.results.filter(x => !x.ok).length, good = s.results.length - bad;
  if (r.ok) return good === 3 ? ['Home at last!', 'Three ports reached. The crew made it.'] : ['The ship sails on', bad ? 'She is damaged, but still sailing.' : 'Not a scratch on her.'];
  return [['The ship is hit!', 'She is damaged. Two more and she explodes.'], ['Heavy damage!', 'One more Sabotage win and she explodes.'], ['The ship exploded!', 'Nothing left but fire.']][Math.min(bad, 3) - 1];
}
async function playMission(s) {
  const r = s.results[s.results.length - 1], n = r.team.length, me = cine = { skip: null }; peek = false; sheet = null;
  const need = s.needs[s.results.length - 1], few = n < 6;
  const cards = [...Array(n - r.fails).fill(true), ...Array(r.fails).fill(false)]; // Help first, Sabotage last: that is the suspense
  const gap = Math.min(.62, 3.7 / n), outAt = 1.9 + n * gap + .75;
  const faces = cards.map(ok => h('div.flip', null, h('div.in', null, h('div.bk', null, art('compass.webp')), h('div.fr' + (ok ? '' : '.bad'), null, art(ok ? 'ship.jpg' : 'wreck.jpg', ok ? 'Help' : 'Sabotage')))));
  const title = h('h2', null, `Mission ${s.results.length}`), sub = h('p', null, (few ? list(r.team.map(i => P(i).name)) : n + ' players') + ` set sail. The pirates need ${sabs(need)}.`);
  const skipped = new Promise(ok => { me.skip = ok; });
  $cine.replaceChildren(h('div.top', null, title, sub), h('div.cards', { style: `--per:${n > 5 ? Math.ceil(n / 2) : n}` }, faces), h('button.skip', { type: 'button', onclick: () => me.skip() }, 'Skip')); $cine.hidden = false; $cine.className = 'on'; document.body.classList.add('film');
  Sound.music('tense');
  const line = (t, p, cls) => { title.textContent = t; sub.textContent = p; sub.className = ''; const top = title.parentNode; top.classList.remove('hit'); void top.offsetWidth; top.classList.add('hit'); $cine.className = 'on ' + cls; };
  const verdict = () => { line(fate(s)[0], tally(r, need), r.ok ? 'win' : 'lose'); Sound.sting(r.ok ? 'win' : 'lose'); buzz(r.ok ? [40, 60, 40, 60, 160] : [300, 80, 500]); };
  let hits = 0;
  const film = (async () => {
    const pictures = Sea.usable && !Sea.reduced ? Sea.mission(r.ok, outAt, { before: s.results.slice(0, -1).filter(x => !x.ok).length, last: s.results.filter(x => x.ok).length === 3 }) : wait((outAt + 3.5) * 1000);
    if (!Sea.usable || Sea.reduced) $cine.classList.add(r.ok ? 'stillwin' : 'stilllose');
    await wait(1900);
    for (const f of faces) { if (cine !== me) return; f.classList.add('open'); Sound.fx('flip', .9); if (!cards[faces.indexOf(f)]) { Sound.fx('stamp', .9, .2); buzz(90); sub.textContent = `Sabotage ${++hits} of ${need} needed`; sub.className = 'hot'; } await wait(gap * 1000); }
    await wait(750 + (s.results.filter(x => !x.ok).length === 3 && !r.ok && Sea.usable && !Sea.reduced ? 1700 : 0)); if (cine !== me) return; verdict(); await pictures;
  })();
  await Promise.race([film, skipped]); if (cine !== me) return;
  $cine.className = 'on bye'; await wait(420); if (cine !== me) return;
  cine = null; $cine.hidden = true; $cine.replaceChildren(); document.body.classList.remove('film'); if (state && state.phase === 'end') finale();
  if (state) Sound.music(state.phase === 'missionResult' || ['vote', 'voteResult', 'mission', 'guess', 'spyglass'].includes(state.phase) ? 'tense' : 'jig'); lastKey = ''; render();
}

/* ---------- pieces ---------- */
const P = id => state.players.find(p => p.id === id) || state.guests.find(p => p.id === id) || { name: '?' };
const isMe = id => !!state.me && state.me.id === id;
const iLead = () => isMe(state.leaderId), iHost = () => isMe(state.hostId), canGo = () => iLead() || iHost();
const sabs = n => `${n} Sabotage${n > 1 ? 's' : ''}`;
const tally = (r, need) => !r.fails ? 'Every card was Help' : r.ok ? `${sabs(r.fails)}, but the pirates needed ${need}` : `${sabs(r.fails)}. The pirates needed ${need}.`;
const NAMES = { saboteur: 'Pirate Captain' }, face = f => f.startsWith('mate-') ? 'Sailor' : f.startsWith('raider-') ? 'Raider' : NAMES[f] || cap(f);
const pic = (f, x = {}) => { const [a, b] = f.split('-'); return art((b || a) + '.jpg', face(f), { ...x, class: (x.class || '') + (b ? ' flipx' : '') }); };
let rulesTab = 'play';
const WHO = { // what each special role does, for the lobby and the guide
  navigator: { line: 'Crew. Knows who the pirates are.', knows: 'Every pirate, except the Forger.', job: 'Steer the votes so only crew members sail. Win three missions.', care: 'Do not be obvious. If the crew wins, the Pirate Captain gets one guess. If he finds you, the pirates win.', when: 'In every mode except Simple.' },
  lookout: { line: 'Crew. Sees the Navigator, but the Smuggler looks the same.', knows: 'Two names. One is the Navigator and one is the Smuggler, but not which is which.', job: 'Work out who the real Navigator is and follow their hints.', care: 'Act a little like the Navigator yourself, so the Captain guesses wrong.', when: 'In Full crew, Shadows and Custom.' },
  saboteur: { bad: 1, line: 'Pirate. Gets one last strike at the Navigator.', knows: 'The other pirates, except the Stowaway.', job: 'Sink three ships. If the crew wins, name the Navigator. If you are right, the pirates win after all.', care: 'Listen the whole game for the one who knows too much.', when: 'In every mode except Simple.' },
  smuggler: { bad: 1, line: 'Pirate. Looks like the Navigator to the Lookout.', knows: 'The other pirates, except the Stowaway.', job: 'Pretend to be the Navigator, so the Lookout trusts the wrong person.', care: 'The real Navigator knows what you are.', when: 'In Full crew, Shadows and Custom. Needs the Lookout.' },
  forger: { bad: 1, line: 'Pirate. The Navigator cannot see them.', knows: 'The other pirates, except the Stowaway.', job: 'Get picked for missions. To the Navigator, you look like honest crew.', care: 'You are the pirates\' best hidden player. Do not waste it with an early Sabotage.', when: 'In Shadows and Custom.' },
  stowaway: { bad: 1, line: 'Pirate who works alone. The other pirates do not know them.', knows: 'Nobody. You are alone.', job: 'Sabotage missions and work out who your fellow pirates are.', care: 'The Navigator can see you, and the other pirates cannot protect you.', when: 'In Shadows with 10 or more players, and in Custom.' }
};
const POWER = {
  navigator: ['You know who the pirates are.', 'Guide the crew quietly. If you win, the Pirate Captain gets one guess at who you are.'],
  saboteur: ['You strike last.', 'If the crew lands three ships, you can still win by finding the Navigator.'],
  lookout: ['You spotted two people.', 'One is the Navigator. The other is the Smuggler, a pirate.'],
  smuggler: ['You look like the Navigator.', 'The Lookout sees you both and cannot tell which is which.'],
  forger: ['Your papers look perfect.', 'The Navigator knows the other pirates, but not you.'],
  stowaway: ['You work alone.', 'The other pirates do not know you, and you do not know them. The Navigator can see you.']
};
const ROLES = { simple: ['Simple', 'Crew against pirates. Good for first-timers.'], navigator: ['Navigator', 'The Navigator knows the pirates. The Pirate Captain gets one last strike.'], full: ['Full crew', 'Adds the Lookout and the Smuggler. Best with 7 or more.'],
  shadows: ['Shadows', 'Adds the Forger, a pirate even the Navigator cannot see. With 10 or more, a Stowaway hides on board too.'], custom: ['Custom', 'Choose the special roles yourself.'],
  word: ['Secret Word', 'Who is the spy? A voice game for 4 to 10 players. Everyone gets a word, except the spies.'] };

function clock() { return h('div.clock', { role: 'timer', hidden: !endsAt, 'aria-label': 'Time left' }, h('i'), h('b', null, '')); }
function tickClock() {
  const el = document.querySelector('.clock'); if (!el || !state) { Sound.thrill(0); document.body.classList.remove('lastmin', 'lastten'); return; } const left = endsAt ? Math.max(0, (endsAt - performance.now()) / 1000) : 0; el.hidden = !endsAt || !!cine;
  const s = Math.ceil(left), total = { voteResult: 15, missionResult: 40 }[state.phase] || state.total || state.opts.minutes * 60 || 300;
  const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (el.lastChild.textContent !== txt) el.lastChild.textContent = txt;
  el.style.setProperty('--k', Math.min(1, left / total)); const live = !!endsAt && !cine && !story && (total > 40 || inWord()), hot = live && left <= (inWord() ? HOT[state.phase] || 0 : 60) && left > 0; el.classList.toggle('hot', hot); document.body.classList.toggle('lastmin', hot); document.body.classList.toggle('lastten', hot && left <= 10);
  Sound.thrill(hot ? endsAt : 0); if (live && left < 100) Sound.load('thrill');
  if (hot && !wasHot && s > 50 && total > 60) { toast('Last minute!'); buzz([120, 80, 120]); } wasHot = hot;
  if (hot && s <= 10 && s > 0 && s !== lastTick) { lastTick = s; Sound.fx('tick', .8); }
}
setInterval(tickClock, 200);
/* ---------- voice and volume ---------- */
const canTalk = () => !!(state && state.me && state.opts.voice && state.opts.sound === 'all');
const MIC = 'M12 3.500a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7', NOMIC = MIC + 'M4 3l16 18';
Voice.wire(b => { if (ws && ws.readyState === 1 && ws.bufferedAmount < 60000) ws.send(b); }, () => { tx({ t: 'voice', on: false }); toast('Your mic was turned off by the phone.'); render(); });
Sound.keepWhen(() => Voice.on);
async function flipMic() {
  if (Voice.busy) return;
  if (Voice.on) { Voice.mute(); tx({ t: 'voice', on: false }); render(); return; }
  try { await Voice.start(); if (!canTalk()) { Voice.drop(); return render(); } tx({ t: 'voice', on: true }); toast('Your mic is on. Everyone in this room can hear you.'); }
  catch (e) { toast(e.message === 'secure' ? 'Voice chat needs the internet link that starts with https.' : e.name === 'NotAllowedError' ? 'The mic is blocked. Allow the microphone for this site in your browser settings.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The mic could not start. Close other apps that use it and try again.'); }
  render();
}
const micBtn = () => !canTalk() ? null : h('button.ic.mic' + (Voice.on ? '.live' : ''), { type: 'button', 'aria-label': Voice.on ? 'Turn my mic off' : 'Turn my mic on', 'aria-pressed': String(Voice.on), onclick: flipMic }, svg(Voice.on ? MIC : NOMIC));
function slider(k, name, hint) {
  const out = h('output', null, Sound.level(k) + '%'), id = 'vol-' + k;
  const el = h('input', { type: 'range', id, min: 0, max: 100, step: 1, value: Sound.level(k), style: `--v:${Sound.level(k)}%`, oninput: () => { Sound.setLevel(k, +el.value); out.textContent = el.value + '%'; el.style.setProperty('--v', el.value + '%'); }, onchange: () => { if (k === 'fx') Sound.fx('bell', .6); } });
  return h('div.vol', null, h('label', { for: id }, name), out, el, hint ? h('p.muted', null, hint) : null);
}
function voiceBox() { // the part of the settings that changes while people come and go
  if (!state || !state.me) return h('div.vbox', null, h('p.muted', null, 'Voice chat starts inside a room.'));
  if (!canTalk()) return h('div.vbox', null, h('p.muted', null, state.opts.voice ? 'Voice chat is off while sound plays on one device only.' : 'The host turned voice chat off.'));
  const others = state.voice.filter(v => v.id !== state.me.id && P(v.id));
  return h('div.vbox', null, btn(Voice.on ? 'Turn my mic off' : 'Turn my mic on', flipMic, Voice.on ? '.line' : ''), Voice.on ? h('div.meter', { 'aria-hidden': 'true' }, h('i')) : null,
    others.length ? h('ul.mics', null, others.map(v => h('li', null, h('span', null, P(v.id).name), h('button.textbtn', { type: 'button', onclick: () => { Voice.silence(v.id); render(); } }, Voice.silenced(v.id) ? 'Hear again' : 'Silence')))) : h('p.muted', null, 'Nobody else has a mic on.'));
}
function openSound() { sheet = 'sound'; redrawSheet(); }
setInterval(() => { // glow around whoever is talking
  const me = state && state.me && state.me.id, t = me ? Voice.talking() : []; if (Voice.speaking) t.push(me);
  let shown = 0; document.querySelectorAll('[data-p]').forEach(e => { const on = t.includes(e.dataset.p); e.classList.toggle('talk', on); if (on) shown++; });
  Sound.duck(t.some(i => i !== me)); const hide = sheet || (!cine && !story && shown), names = t.filter(i => i !== me && state && P(i)).map(i => P(i).name), k = $('talk');
  k.textContent = names.length && !hide ? list(names.slice(0, 3)) : ''; k.className = k.textContent ? 'show' : '';
  const b = document.querySelector('.ic.mic'); if (b) b.style.setProperty('--l', Voice.level.toFixed(2)); const m = document.querySelector('.meter i'); if (m) m.style.transform = `scaleX(${Math.max(.02, Voice.level)})`;
}, 110);
const spk = () => h('button.ic', { type: 'button', 'aria-label': 'Sound and voice settings', onclick: openSound }, svg(Sound.muted || !Sound.allowed ? 'M4 9v6h4l5 4V5L8 9zM16.500 9.500l5 5M21.500 9.500l-5 5' : 'M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12'));
function svg(d) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; }
function bar() { return h('header.bar', null, h('span.rm', null, h('b', null, state.code), h('span.who', null, state.me ? state.me.name : 'Big screen')), clock(), h('span.ics', null, micBtn(), spk())); }

function map() {
  const s = state, over = s.phase === 'end' || s.phase === 'guess', shown = cine ? s.results.length - 1 : s.results.length, at = Math.min(4, over ? s.results.length - 1 : s.mission);
  return h('section.map', { 'aria-label': 'Mission map' },
    h('ol.ports', null, s.sizes.map((n, i) => {
      const r = i < shown ? s.results[i] : null, now = i === s.mission && !r && !over;
      return h('li.port' + (r ? (r.ok ? '.ok' : '.bad') : now ? '.now' : ''), null, h('div.disc', { 'aria-hidden': 'true' }, r ? '' : [String(n), svg(MAN)]),
        h('div.cap' + (r ? '' : '.sab'), null, r ? (r.ok ? 'Safe' : ['Hit', 'Wrecked', 'Blown up'][s.results.slice(0, i + 1).filter(x => !x.ok).length - 1]) : `${s.needs[i]} sabotage${s.needs[i] > 1 ? 's' : ''}`, h('span.sr', null, ` Mission ${i + 1}, ${n} players`)));
    })), h('div.boat', { style: `left:${10 + at * 20}%`, 'aria-hidden': 'true' }, art('shipmini.webp')),
    over || ['missionResult', 'spyglass'].includes(s.phase) ? null : needLine(),
    h('div.track', null, h('span', null, 'Vote'), [1, 2, 3, 4, 5].map(x => h('span.pip' + (x === 5 ? '.last' : '') + (x === s.attempt ? '.on' : ''), { 'aria-current': x === s.attempt ? 'step' : null }, String(x)))));
}
const MAN = 'M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4 21c0-5 3.500-7.500 8-7.500s8 2.500 8 7.500z';
function needLine() { const n = state.needs[state.mission]; return h('p.need', null, 'Pirates need ', h('b', null, sabs(n)), ' to win this round'); }
const tag = (cls, long, short, x = {}) => h('span.tag2' + cls, x, h('span.lg', null, long), h('span.sm', { 'aria-hidden': 'true' }, short));
function crew(o = {}) {
  return h('ul.crew' + (o.big ? '.big' : ''), { style: `--rows:${Math.ceil(state.players.length / 2)};--rows3:${Math.ceil(state.players.length / 3)};--rows4:${Math.ceil(state.players.length / 4)}` }, state.players.map((p, i) => {
    const sel = 'sel' in o ? o.sel === p.id : state.team && state.team.includes(p.id) && !['end', 'guess', 'roles'].includes(state.phase);
    const seen = state.me && state.me.sees && o.eyes !== false && peek && state.me.sees.includes(p.id);
    const cls = (o.aboard && p.ready ? '.rdy' : '') + (state.voice.some(v => v.id === p.id) ? '.hasmic' : '') + (sel ? '.sel' : '') + (p.online && !p.out ? '' : '.off') + (p.out ? '.gone' : '') + (seen ? '.seen' : '') + (state.phase === 'guess' && p.spy ? '.pir' : ''), can = o.pick && !p.out && (!o.can || o.can(p));
    const body = [o.aboard && p.ready ? h('span.ck', { role: 'img', 'aria-label': 'Ready' }, '✓') : null, p.id === state.leaderId && !['end', 'guess', 'roles', 'lobby'].includes(state.phase) ? art('wheel.webp', 'Leader') : null, h('span.nm', null, p.name + (isMe(p.id) ? ' (you)' : '')), p.out ? tag('.wait', 'Out', 'out') : o.tag ? o.tag(p, i) : !p.online ? tag('.wait', 'Offline', 'off') : null];
    return h('li', null, can ? h('button.pl' + cls, { type: 'button', 'data-p': p.id, 'aria-pressed': String(!!sel), onclick: () => o.pick(p.id) }, body) : h('div.pl' + cls, { 'data-p': p.id }, body));
  }));
}
const doneTag = (yes, only) => p => only && !only.includes(p.id) ? null : state.done.includes(p.id) ? tag('.done', yes, '✓') : tag('.wait', p.online ? 'Waiting' : 'Offline', p.online ? '…' : 'off');
const live = () => state.players.filter(p => !p.out).length;
const step = () => Math.min(.11, 1.3 / state.players.length);
const voteTag = (p, i) => tag('.stamp.' + (state.votes[p.id] ? 'yes' : 'no'), state.votes[p.id] ? 'Approve' : 'Reject', state.votes[p.id] ? '✓' : '✗', { style: `animation-delay:${.15 + i * step()}s` });

function hideCard() { if (!peek) return; peek = false; pending = false; render(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) hideCard(); else keepAwake(); });
addEventListener('blur', hideCard); ['pointerup', 'pointercancel'].forEach(e => addEventListener(e, hideCard));
function roleCard() {
  const m = state.me;
  const set = v => e => { if (e.type.startsWith('key') && e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); if (peek === v) return; peek = v; if (v) Sound.fx('flip', .4); el.classList.toggle('open', v); part.classList.toggle('show', v); if (!v && pending) { pending = false; render(); } };
  const el = h('button.peek' + (m.spy ? '.spy' : '') + (peek ? '.open' : ''), { type: 'button', 'aria-label': 'Hold to see your secret role', onpointerdown: set(true), onpointerup: set(false), onpointercancel: set(false), onpointerleave: set(false), onkeydown: set(true), onkeyup: set(false), oncontextmenu: e => e.preventDefault() },
    h('span.turn', null, h('span.cover', null, art('wheel.webp'), 'Hold to look'), h('span.facein', null, pic(m.face, { class: 'face' }), h('span.info', null, face(m.face), h('strong', null, m.spy ? 'Pirate' : 'Crew')))));
  const lines = [];
  const on = state.special;
  if (m.power === 'lookout' && m.sees.length === 1) lines.push(h('b', null, 'You know the Navigator.'), ' Protect them, and never say how you know.');
  else if (m.power) lines.push(h('b', null, m.power === 'navigator' && on.includes('forger') ? 'You know every pirate except the Forger.' : POWER[m.power][0]), ' ' + POWER[m.power][1]);
  if (m.sees) lines.push(h('p.names', null, m.power === 'navigator' ? 'Pirates: ' : m.sees.length === 1 ? 'Navigator: ' : 'Navigator or Smuggler: ', list(m.sees.map(i => P(i).name))));
  if (m.partners) lines.push(h('p.names', null, m.partners.length ? ['Fellow pirates: ', list(m.partners.map(i => P(i).name))] : 'You know no other pirate.', on.includes('stowaway') ? '. A Stowaway is also hiding.' : null));
  if (m.looks) lines.push(h('p.names', null, 'Spyglass: ', list(m.looks.map(l => `${P(l.id).name} is ${l.spy ? 'Pirate' : 'Crew'}`))));
  if (!m.power && !m.spy) lines.push(`${state.spyCount} pirates are on board. Find them, and always play Help.`);
  const part = h('div.partners' + (peek ? '.show' : ''), null, lines);
  return h('div.rolebox', null, el, part);
}
const choice = (img, label, neg, on) => h('button.choice' + (neg ? '.neg' : ''), { type: 'button', onclick: on }, art(img), h('span', null, label));

/* ---------- sheets ---------- */
function sheets() {
  if (!sheet) return null; const close = () => { sheet = null; render(); };
  const body = {
    role: () => [h('h2', null, 'Your secret role'), roleCard()], myword: () => [h('h2', null, 'Your secret word'), secretCard()],
    votes: () => [h('h2', null, 'Past votes'), h('div.log', null, state.log && state.log.length ? state.log.slice().reverse().map(l => h('div.logrow', null, h('b', null, `Mission ${l.mission + 1}, vote ${l.attempt}: ${l.passed ? 'approved' : 'rejected'}`), h('div', null, `${P(l.leader).name} picked ${list(l.team.map(i => P(i).name))}`), h('div', null, 'Rejected by: ' + (list(Object.keys(l.votes).filter(i => !l.votes[i]).map(i => P(i).name)) || 'nobody')))) : h('p.muted', null, 'No votes yet.'))],
    sound: () => [h('h2', null, 'Sound and voice'), slider('music', 'Background music'), slider('fx', 'Sound effects'), slider('voice', 'Other players\' voices'), slider('mic', 'My mic', 'How loud the others hear you.'),
      h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(!Sound.muted), onclick: e => { const m = Sound.toggle(); e.currentTarget.setAttribute('aria-checked', String(!m)); if (!m && !Sound.allowed) toast('The host set sound to play on one device only.'); render(); } }, h('span', null, h('b', null, 'Game sound'), 'Music and effects. Voices stay on.'), h('i')),
      h('h2', null, 'Voice chat'), voiceBox(), h('p.muted', null, 'Earphones stop echo. In the same room, keep your mics off. Voices are not recorded.')],
    away: () => [h('h2', null, 'Go on without them?'), h('p', null, 'If more than half of the players here agree, the offline player is out of this game. If they come back first, the vote is cancelled.'),
      state.away && state.away.length ? h('ul.mics', null, state.away.map(a => h('li.awayrow', null, h('span', null, h('b', null, P(a.id).name), `${a.votes} of ${a.need} votes`), btn(a.mine ? 'Take back my vote' : 'Vote out', () => tx({ t: 'voteout', id: a.id }), a.mine ? '.line' : '')))) : h('p.muted', null, 'Nobody is offline now.'), state.phase === 'mission' ? h('p.muted', null, 'If they are on the ship, their missing card counts as Help.') : null],
    menu: () => [h('h2', null, 'Menu'), state.guests.length ? h('p', null, h('b', null, 'Watching: '), list(state.guests.map(p => p.name)), '. They play in the next game.') : null, btn('Sound and voice', openSound, '.line'), iHost() ? pick('Voice chat', 'voice', [[true, 'On'], [false, 'Off']]) : null, iHost() ? pick('Sound plays on', 'sound', [['all', 'Every phone'], ['one', 'One device']]) : null, btn('How to play', () => { sheet = 'rules'; render(); }, '.line'), btn('Read the story', openStory, '.line'), iHost() && !['lobby', 'end', 'over'].includes(state.phase) ? btn('Stop this game', () => { sheet = 'stop'; render(); }, '.line') : null],
    stop: () => [h('h2', null, 'Stop this game?'), h('p', null, 'Everyone goes back to the lobby and this game is thrown away.'), btn('Yes, stop the game', () => { sheet = null; tx({ t: 'lobby' }); }, '.line')],
    rules: () => [h('div.seg.tabsw', null, h('div', { role: 'tablist' }, [['play', 'Five Ports'], ['roles', 'Its roles'], ['word', 'Secret Word']].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(rulesTab === k), 'aria-pressed': String(rulesTab === k), onclick: () => { rulesTab = k; Sound.fx('flip', .5); redrawSheet(); } }, t)))),
      rulesTab === 'word' ? h('ol.rules', null, WORD_RULES.map(([a, b]) => h('li', null, h('b', null, a + '. '), b))) : rulesTab === 'roles' ? h('ul.folk', null, Object.entries(WHO).map(([k, w]) => h('li' + (w.bad ? '.bad' : ''), null, art(k + '.jpg', ''), h('div', null, h('h3', null, face(k), h('span.side', null, w.bad ? 'Pirate' : 'Crew')), h('p', null, h('b', null, 'Knows: '), w.knows), h('p', null, h('b', null, 'Your job: '), w.job), h('p', null, h('b', null, 'Careful: '), w.care), h('p.muted', null, w.when))))) : h('ol.rules', null, [['Roles', 'Everyone gets a secret card. Pirates know each other. The crew only knows how many there are.'], ['Team', 'The leader picks who sails. Talk it over: who do you trust?'], ['Vote', 'Everyone votes at the same time. A tie is a rejection. If five teams in a row are rejected, the pirates win.'], ['Mission', 'The team plays Help or Sabotage in secret. The crew must play Help. The map shows how many Sabotages the pirates need. The first failure damages the ship, the second nearly breaks her, and the third blows her up.'], ['Spyglass', 'If the host turned it on: after rounds 2, 3 and 4, its holder secretly sees if one player is Crew or Pirate. That player holds it next.'], ['Late', 'Friends who join after the start can watch. They play in the next game.'], ['Notify', 'If someone forgets to tap, press Notify. Their phone rings and shows what to do.'], ['Offline', 'If a player loses connection, the others can vote them out so the game goes on. They are back in the next game.'], ['Win', 'Three safe missions and the crew wins. Three failed missions and the pirates win.'], ['Time', 'Rounds 1 and 2: 5 minutes for each step. Rounds 3 and 4: 3 minutes. Round 5: only 1 minute. The host can choose another time.'], ['Last strike', 'If the Navigator is on board and the crew wins, the Pirate Captain gets one guess at who it is. A right guess steals the win.']].map(([a, b]) => h('li', null, h('b', null, a + '. '), b)))]
  }[sheet]();
  return h('div.sheet', { 'data-kind': sheet, onclick: e => { if (e.target === e.currentTarget) close(); } }, h('div.panel', { role: 'dialog', 'aria-modal': 'true' }, h('div.pbody', null, body), btn(sheet === 'stop' ? 'Keep playing' : 'Close', close)));
}
function pick(label, k, opts) { return h('fieldset.seg', null, h('legend', null, label), h('div', null, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(state.opts[k] === v), onclick: () => tx({ t: 'set', k, v }) }, t)))); }

/* ---------- the story ---------- */
const STORY = [ // scene, picture for phones that cannot play the film, title, words
  ['towns', 'board.jpg', 'Five towns in the dark', 'That year, the rain did not stop. The roads washed away, and a fever came to five port towns. Every night, fewer windows were lit.'],
  ['sail', 'ship.jpg', 'The Amihan', 'Captain Isidro had one good ship, the Amihan, and medicine for all five towns. His daughter Luna lived in the last one. He promised to be there in nine days.'],
  ['luna', 'board.jpg', 'A light on the pier', 'Every night, Luna carried a lantern to the end of the pier, so her father could find the way home.'],
  ['hollow', 'wreck.jpg', 'The Hollow Sea', 'The only way was through the Hollow Sea, where waves stand taller than a mast. The crew tied themselves to the ropes and kept sailing. By the seventh night, they could almost smell the land.'],
  ['hold', 'saboteur.jpg', 'Below the deck', 'But some of the crew were pirates. They had eaten at the captain\'s table and laughed at his stories. That night they met around one small lamp, and opened the door to the gunpowder.'],
  ['blast', 'wreck.jpg', 'The seventh night', 'There was one flash. Then there was no deck left to stand on.'],
  ['down', 'wreck.jpg', 'The last boat', 'There was room for one more in the last boat. Isidro put his young Navigator in it and cut the rope. He went down with the Amihan, the medicine, and forty-one of his crew.'],
  ['dark', 'board.jpg', 'The tenth night', 'Luna waited on the eighth night, with a cough she told nobody about. She waited on the ninth. On the tenth night, the pier was dark.'],
  ['shore', 'navigator.jpg', 'What the sea gave back', 'Weeks later, a small boat drifted ashore. The Navigator was alive, and had seen every pirate\'s face. But the pirates had reached land too. If the Navigator speaks up, their Captain will finish what he started.'],
  ['fleet', 'ship.jpg', 'Five more ships', 'The towns were still waiting. So the people built five new ships, and hung Luna\'s lantern on every mast. They asked for sailors, and many came. So did the pirates.'],
  ['eve', 'ship.jpg', 'One of them is beside you', 'Tonight the ships leave again. Look around the table. Some of you came to Help. And some of you were on the Amihan that night, holding the match.']
];
let story = null;
function redrawSheet() { const old = document.querySelector('.sheet'); if (old) old.remove(); if (sheet) $app.append(sheets()); }
function openStory() { sheet = null; redrawSheet(); story = { at: 0, paused: false }; document.body.classList.add('film'); $tale.hidden = false; Sound.music('lament'); tellPage(); }
function closeStory() {
  if (!story) return; story = null; Sea.stop(); $tale.hidden = true; $tale.replaceChildren(); document.body.classList.remove('film');
  Sound.music(state && ['vote', 'voteResult', 'mission', 'guess', 'spyglass', 'missionResult', 'talk', 'caught', 'decode'].includes(state.phase) ? 'tense' : 'jig'); lastKey = ''; render();
}
function turnStory(d) { if (!story) return; const n = story.at + d; if (n < 0) return; if (n >= STORY.length) return closeStory(); story.at = n; story.paused = false; tellPage(); }
function pauseStory(on) { if (!story) return; story.paused = on; Sea.pause(on); $tale.classList.toggle('paused', on); const b = $tale.querySelector('.hold'); if (b) b.textContent = on ? 'Play' : 'Pause'; }
function tellPage() {
  const [scene, picture, title, text] = STORY[story.at], last = story.at === STORY.length - 1, film = Sea.usable && !Sea.reduced, secs = Math.max(11, 4 + text.length * .062);
  if (film) Sea.tale(scene); $tale.className = film ? '' : 'still'; $tale.style.backgroundImage = film ? '' : `url(art/${picture})`;
  const words = text.split(/(?<=[.!?]) /);
  $tale.replaceChildren(
    h('div.ttop', null, h('div.segs', { role: 'img', 'aria-label': `Part ${story.at + 1} of ${STORY.length}` }, STORY.map((_, i) => h('i' + (i < story.at ? '.full' : i === story.at ? '.now' : ''), null, i === story.at ? h('u', { style: `animation-duration:${secs}s`, onanimationend: () => { if (!last) turnStory(1); } }) : null))),
      h('button.skip', { type: 'button', onclick: closeStory }, 'Close')),
    h('div.tbottom', null, h('h2', null, title), h('p', { 'aria-live': 'polite' }, words.map((w, i) => h('span', { style: `animation-delay:${.9 + words.slice(0, i).join(' ').length * .045}s` }, w + ' '))),
      h('div.turns', null, btn('Back', () => turnStory(-1), '.line', !story.at), film ? h('button.btn.line.hold', { type: 'button', onclick: () => pauseStory(!story.paused) }, 'Pause') : null, btn(last ? (state ? 'Back to the ship' : 'Come aboard') : 'Next', () => turnStory(1)))));
}
document.addEventListener('visibilitychange', () => { if (story && document.hidden) pauseStory(true); });

/* ---------- screens ---------- */
function home() {
  const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'nickname', placeholder: 'e.g. Jerico' });
  const code = h('input.code', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: roomParam });
  const go = () => { if (code.value.trim().length !== 4) return toast('Type the four-letter room code.'); tx({ t: 'join', code: code.value, name: name.value }); };
  [name, code].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter' && code.value) go(); }));
  return h('main.home', null, h('div.hero', null, h('h1', null, 'Five Ports'), h('p.tag', null, 'Somebody on this ship wants it to sink.'), h('button.storybtn', { type: 'button', onclick: openStory }, 'Read the story')),
    h('div.form', null, h('div', null, h('label', { for: 'name' }, 'Your name'), name),
      h('div.or', null, h('div', null, h('label', { for: 'code' }, 'Room code'), code), btn('Join', go)),
      btn('Create a new room', () => tx({ t: 'create', name: name.value }), '.line'),
      h('div.two', null, link('How to play', () => { sheet = 'rules'; $app.append(sheets()); }), link('Sound', openSound), link('Show on a TV', () => { if (code.value.trim().length !== 4) return toast('Type the room code first, then open the big screen.'); watching = code.value.toUpperCase(); tx({ t: 'watch', code: watching }); }))));
}
const flick = (k, name, text) => h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(state.opts[k]), onclick: () => tx({ t: 'set', k, v: !state.opts[k] }) }, h('span', null, h('b', null, name), text), h('i'));
function planCard(p, n) {
  return h('section.plan', null, h('h3', null, `${n < p.n ? 'With' : 'For'} ${p.n} players: ${p.n - p.pirates} crew and ${p.pirates} pirates`),
    h('ol', null, p.sizes.map((k, i) => h('li', null, h('b', null, String(k), svg(MAN)), h('span.cap.sab', null, `${p.needs[i]} sabotage${p.needs[i] > 1 ? 's' : ''}`), h('span.sr', null, ` Mission ${i + 1}: ${k} players sail`)))),
    h('p.muted', null, 'Players who sail in each round, and the Sabotages the pirates need to win it.'),
    p.on.length ? h('p.cast', null, h('b', null, 'Special roles: '), list(p.on.map(face)) + (state.opts.glass ? ', with the Spyglass' : '')) : state.opts.glass ? h('p.cast', null, h('b', null, 'Extra: '), 'the Spyglass') : null,
    p.off.length ? h('p.muted', null, p.off.includes('smuggler') && !p.on.includes('lookout') ? 'The Smuggler needs the Lookout.' : `${list(p.off.map(face))} will join when there are more players.`) : null);
}
const modeList = () => h('fieldset.modes', null, h('legend', null, 'Game mode'), Object.entries(ROLES).filter(([k]) => k !== 'word' || state.opts.hint !== undefined).map(([k, r]) => h('button', { type: 'button', 'aria-pressed': String(state.opts.roles === k), onclick: () => tx({ t: 'set', k: 'roles', v: k }) }, h('b', null, r[0]), h('span', null, r[1]))));
function lobby() {
  const s = state, n = s.players.length, left = s.min - n, slow = s.players.filter(p => p.ready === false).length, mine = s.me && s.players.find(p => p.id === s.me.id);
  return [bar(), h('main.lobby', null,
    h('div.invite', null, h('img.qr', { src: '/qr.svg?c=' + s.code, alt: 'QR code to join this room' }), h('div', null, h('p.muted', null, 'Room code'), h('div.bigcode', null, s.code), h('p', null, 'Scan, or type the code.'), navigator.share ? link('Share link', () => navigator.share({ title: 'Five Ports', url: `${location.origin}/?room=${s.code}` }).catch(() => {})) : link('Copy link', () => navigator.clipboard ? navigator.clipboard.writeText(`${location.origin}/?room=${s.code}`).then(() => toast('Link copied.'), () => toast(`${location.origin}/?room=${s.code}`)) : toast(`${location.origin}/?room=${s.code}`)))),
    h('div.rowhead', null, h('h2', null, `On board (${n} of ${s.max})`), h('span.muted', null, 'Join in seat order')),
    crew({ aboard: true, tag: p => p.id === s.hostId ? h('span.tag2.done', null, 'Host') : iHost() ? link('Remove', () => tx({ t: 'kick', id: p.id }), { 'aria-label': 'Remove ' + p.name }) : !p.online ? h('span.tag2.wait', null, 'Offline') : p.ready === false ? h('span.tag2.wait', null, 'Not yet') : null }),
    canTalk() ? h('button.talkrow' + (Voice.on ? '.live' : ''), { type: 'button', 'aria-pressed': String(Voice.on), onclick: flipMic }, svg(Voice.on ? MIC : NOMIC), h('span', null, h('b', null, Voice.on ? 'Your mic is on' : 'Turn on my mic'), Voice.on ? 'Tap to turn it off.' : 'Talk to the whole room while you play.')) : null,
    s.opts.roles === 'word' ? [wordPlan(n), iHost() ? [modeList(), lapsPick(), topicPick(), h('div.sws', null, flick('hint', 'Spies see the topic', 'Easier for the spies. Turn it off to make it harder.')), pick('Voice chat', 'voice', [[true, 'On'], [false, 'Off']]), pick('Sound plays on', 'sound', [['all', 'Every phone'], ['one', 'One device']])] : [h('p.muted.hint', null, 'Secret Word mode. ' + ROLES.word[1]), lapsPick(), topicPick()]] : [planCard(s.plan, n),
    iHost() ? [modeList(),
      s.opts.roles === 'custom' ? h('div.sws', null, h('p.muted', null, 'The Navigator and the Pirate Captain are always in.'), ['lookout', 'smuggler', 'forger', 'stowaway'].map(k => flick(k, face(k), WHO[k].line))) : null,
      h('div.sws', null, flick('glass', 'Spyglass', 'After rounds 2, 3 and 4, one player secretly checks if someone is Crew or Pirate. Best with 7 or more.')), pick('Time for each step', 'minutes', [[0, 'Thrill'], ...[1, 3, 5].map(m => [m, m + ' min'])]), s.opts.minutes ? null : h('p.muted.hint', null, 'Thrill: rounds 1 and 2 have 5 minutes, rounds 3 and 4 have 3 minutes, and round 5 has only 1 minute.'), pick('Voice chat', 'voice', [[true, 'On'], [false, 'Off']]), pick('Sound plays on', 'sound', [['all', 'Every phone'], ['one', 'One device']])] : h('p.muted.hint', null, `${ROLES[s.opts.roles][0]} mode, ${s.opts.minutes ? s.opts.minutes + (s.opts.minutes > 1 ? ' minutes' : ' minute') + ' for each step.' : 'less time every round: 5, 5, 3, 3, then 1 minute.'} ${ROLES[s.opts.roles][1]}`)]),
  h('footer.dock', null, iHost() ? [slow && left <= 0 ? nudgeBar() : null, btn(left > 0 ? `Need ${left} more player${left > 1 ? 's' : ''}` : slow ? `${n - slow} of ${n} are ready` : n > s.max ? `Too many players (${s.max} at most)` : 'Start the voyage', () => tx({ t: 'start' }), '', left > 0 || slow > 0 || n > s.max)] : mine && mine.ready === false ? btn('I\'m ready', () => { Sound.fx('stamp', .8); buzz(40); tx({ t: 'aboard', on: true }); }, '.go') : mine && mine.ready ? [nudgeBar() || h('p.center', null, left > 0 ? `You are ready. Waiting for ${left} more player${left > 1 ? 's' : ''}.` : 'You are ready.'), link('I\'m not ready', () => tx({ t: 'aboard', on: false }), { class: 'textbtn unready' })] : h('p.center', null, `Waiting for ${P(s.hostId).name} to start.`),
    h('div.tabs', null, link('How to play', () => { rulesTab = s.opts.roles === 'word' ? 'word' : 'play'; sheet = 'rules'; render(); }), link('Read the story', openStory), link('Leave room', () => tx({ t: 'leave' }))))];
}
function action() { // [what fills the screen, the main button]
  const s = state, size = s.sizes[s.mission], me = s.me, waiting = () => h('p.center.muted', null, `Waiting for ${P(s.leaderId).name}${s.leaderId === s.hostId ? '' : ' or ' + P(s.hostId).name}.`);
  const left = (who, n) => h('p.center.muted', null, n === 1 ? `Waiting for 1 more ${who}.` : `Waiting for ${n} more ${who}s.`);
  switch (s.phase) {
    case 'roles': if (me.out) return [[h('h2', null, 'Players are checking their roles'), crew({ tag: doneTag('Ready') })], null]; { const ok = s.done.includes(me.id); return [[h('h2.center', null, 'Your secret role'), h('p.center.muted', null, 'Shield your phone, then press and hold.'), roleCard()], ok ? left('player', live() - s.done.length) : btn("I've seen my role", () => tx({ t: 'ready' }))]; }
    case 'pick': return iLead() ? [[h('h2', null, `You lead. Pick ${size} players.`), h('p.muted', null, `${s.team.length} of ${size} chosen. You can pick yourself.`), crew({ pick: id => { Sound.fx('stamp', .3); tx({ t: 'toggle', id }); } })], btn('Ask for a vote', () => tx({ t: 'propose' }), '', s.team.length !== size)]
      : [[h('h2', null, `${P(s.leaderId).name} is picking a team`), h('p.muted', null, `${size} players go on mission ${s.mission + 1}. Say who you trust.`), crew()], waitLine(`Vote ${s.attempt} of 5`)];
    case 'vote': { const team = h('p', null, 'Team: ', h('b', null, list(s.team.map(i => P(i).name))));
      if (me.out) return [[h('h2', null, 'The crew is voting'), team, crew({ tag: doneTag('Voted') })], null];
      if ('voted' in me) return [[h('h2', null, `You chose ${me.voted ? 'Approve' : 'Reject'}`), team, crew({ tag: doneTag('Voted') })], left('vote', live() - s.done.length)];
      return [[h('h2', null, 'Send this team?'), team, h('div.choices', null, h('div.pair', null, choice('yes.jpg', 'Approve', 0, () => tx({ t: 'vote', yes: true })), choice('no.jpg', 'Reject', 1, () => tx({ t: 'vote', yes: false }))))], s.attempt === 5 ? h('p.center.warn', null, 'Last vote. If this is rejected, the pirates win.') : waitLine(`${s.done.length} of ${live()} votes are in`)]; }
    case 'voteResult': return [[h('div.verdict.' + (s.last.passed ? 'yes' : 'no'), { style: `animation-delay:${.25 + s.players.length * step()}s` }, h('h2', null, s.last.passed ? 'Team approved' : 'Team rejected'), h('p', null, `${s.last.yes} approve, ${s.last.no} reject`)), crew({ tag: voteTag })], canGo() ? btn(s.last.passed ? 'Set sail' : 'Continue', () => tx({ t: 'next' })) : waiting()];
    case 'mission': { const on = s.team.includes(me.id);
      if (!on || s.done.includes(me.id)) return [[h('h2', null, on ? 'Card played' : 'The ship is loading'), h('p.muted', null, `${s.done.length} of ${s.team.length} cards are in.`), crew({ tag: doneTag('Played', s.team) })], left('card', s.team.length - s.done.length)];
      const good = choice('ship.jpg', 'Help', 0, () => { Sound.fx('flip', .8); tx({ t: 'play', success: true }); }), bad = choice('wreck.jpg', 'Sabotage', 1, () => { if (!me.spy) return toast('You are crew. You must play Help.'); Sound.fx('flip', .8); tx({ t: 'play', success: false }); });
      return [[h('h2', null, 'Play your card in secret'), h('p.muted', null, 'Shield your phone. Nobody will know which was yours.'), h('div.choices', null, h('div.pair', null, good, bad))], waitLine(`${s.done.length} of ${s.team.length} cards are in`)]; }
    case 'missionResult': { const r = s.results[s.results.length - 1], f = fate(s); return [[h('div.result', null, art(r.ok ? 'ship.jpg' : 'wreck.jpg'), h('div', null, h('h2', null, f[0]), h('p', null, f[1]), h('p', null, tally(r, s.needs[s.results.length - 1])), h('p.muted', null, 'On board: ' + list(r.team.map(i => P(i).name)))))], canGo() ? btn('Continue', () => tx({ t: 'next' })) : waiting()]; }
    case 'spyglass': { const who = P(s.holder).name, mine = isMe(s.holder), last = s.looks[s.looks.length - 1];
      if (mine && s.looked) { const r = me.looks[me.looks.length - 1], n = P(r.id).name; return [[h('h2.center', null, 'What you saw'), h('p.center.muted', null, 'Shield your phone, then press and hold.'), glassCard(n, r.spy), h('p.center', null, `${n} gets the Spyglass next. You can tell the truth, or lie.`)], btn('Hand it over', () => tx({ t: 'handover' }))]; }
      if (mine) return [[h('h2', null, 'You have the Spyglass'), h('p.muted', null, 'Choose one player. Only you will see if they are Crew or Pirate.'), crew({ sel: guessId, pick: id => { guessId = id; render(); }, can: p => s.canLook.includes(p.id), tag: p => !s.canLook.includes(p.id) && !isMe(p.id) ? tag('.wait', 'Held it', '–') : null })], btn(guessId ? `Look at ${P(guessId).name}` : 'Choose a player', () => { tx({ t: 'look', id: guessId }); guessId = null; }, '', !guessId)];
      return [[h('h2', null, `${who} has the Spyglass`), h('p.muted', null, s.looked ? `${who} looked at ${P(last.id).name}. Ask what they saw. They may lie.` : `${who} will secretly check one player.`), crew({ sel: s.looked ? last.id : null })], waitLine(s.looked ? 'Waiting for the Spyglass to be handed over' : 'Choosing who to check')]; }
    case 'guess': { const sab = P(s.strikerId), mine = me.id === s.strikerId;
      return [[h('h2', null, mine ? 'Who is the Navigator?' : `${sab.name} is the Pirate Captain`), h('p.muted', null, mine ? 'One strike. Find the Navigator and the pirates steal the win.' : me.spy ? 'Pirates, talk it over. Help your Captain find the Navigator.' : 'Three ships landed safely, but the pirates get one last strike. Give nothing away.'),
        crew({ sel: guessId, pick: mine ? id => { guessId = id; render(); } : null, can: p => !p.spy, tag: p => p.spy ? tag('.no', p.id === s.strikerId ? 'Captain' : 'Pirate', p.id === s.strikerId ? '★' : '') : null })], mine ? btn(guessId ? `Strike ${P(guessId).name}` : 'Choose a player', () => { tx({ t: 'strike', id: guessId }); guessId = null; }, '.danger', !guessId) : waitLine('The Pirate Captain is choosing')]; }
    case 'end': return [[h('div.center', null, h('h2.huge', null, s.winner === 'loyal' ? 'The crew wins' : 'The pirates win'), h('p', null, s.why)), endCrew()], iHost() ? btn('Play again', () => tx({ t: 'lobby' })) : h('p.center.muted', null, `${P(s.hostId).name} can start another game.`)];
  }
}
let guessId = null;
function glassCard(n, spy) { // same hold-to-look rule as the role card
  const set = v => e => { if (e.type.startsWith('key') && e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); if (peek === v) return; peek = v; if (v) Sound.fx('flip', .4); el.classList.toggle('open', v); if (!v && pending) { pending = false; render(); } };
  const el = h('button.lens' + (spy ? '.spy' : ''), { type: 'button', 'aria-label': 'Hold to see what the Spyglass shows', onpointerdown: set(true), onpointerup: set(false), onpointercancel: set(false), onpointerleave: set(false), onkeydown: set(true), onkeyup: set(false), oncontextmenu: e => e.preventDefault() },
    h('span.shut', null, art('compass.webp'), 'Hold to look'), h('span.seen2', null, art(spy ? 'wreck.jpg' : 'ship.jpg'), h('span', null, n, h('strong', null, spy ? 'Pirate' : 'Crew'))));
  return h('div.lensbox', null, el);
}
const waitLine = t => h('p.center.muted', null, t);
const endCrew = () => h('ul.ends', null, state.players.map((p, i) => h('li' + (p.spy ? '.spy' : '') + (p.struck ? '.struck' : ''), { style: `animation-delay:${.2 + i * step()}s` }, pic(p.face), h('b', null, p.name), h('span.r', null, p.power === 'saboteur' ? 'Captain' : p.power ? cap(p.power) : p.spy ? 'Pirate' : 'Crew'))));
/* ---------- calling a player who forgot to tap ---------- */
const BELL = 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.800 2H4.200zM10 21h4M12 3v2';
const myTurn = () => !!(state && state.me && state.waiting.includes(state.me.id));
const TODO = {
  lobby: () => iHost() ? 'Tap the start button.' : 'Tap “I\'m ready”.', roles: () => 'Look at your role, then tap “I\'ve seen my role”.', pick: () => 'Pick your team, then tap “Ask for a vote”.', vote: () => 'Tap Approve or Reject.',
  voteResult: () => state.last.passed ? 'Tap “Set sail”.' : 'Tap “Continue”.', mission: () => 'Play your card in secret.', missionResult: () => 'Tap “Continue”.', spyglass: () => state.looked ? 'Tap “Hand it over”.' : 'Choose a player to check.', guess: () => 'Choose who you think is the Navigator.', end: () => 'Tap “Play again”.'
};
const $ring = $('ring'); let nudgedAt = -1e9, dueKey = '', dueAt = 0, reminded = 0;
function ring(from) {
  if (!myTurn()) return; Sound.fx('bell', 1); Sound.fx('bell', 1, .45); Sound.fx('bell', 1, .9); buzz([250, 120, 250, 120, 500]);
  const ok = btn('OK, I\'m on it', () => { stopRing(); sheet = null; if (cine) cine.skip(); if (story) closeStory(); render(); });
  $ring.replaceChildren(h('div.call', { role: 'alertdialog', 'aria-label': 'Your turn' }, svg(BELL), h('h2', null, 'It\'s your turn!'), h('p', null, `${from} is waiting for you.`), h('p.do', null, inWord() ? WORD_TODO[state.phase] : TODO[state.phase]()), ok)); $ring.hidden = false; ok.focus({ preventScroll: true });
}
function stopRing() { $ring.hidden = true; $ring.replaceChildren(); }
function nudgeBar() { // who the game is waiting for, with a button that rings their phone
  if (!state.me || myTurn()) return null; const who = state.waiting.map(P).filter(p => p.online), n = who.length; if (!n) return null; const sent = performance.now() - nudgedAt < 5000;
  return h('div.nudge', null, h('span', null, 'Waiting for ', h('b', null, n > 2 ? `${who[0].name} and ${n - 1} more` : list(who.map(p => p.name)))),
    h('button.ringbtn', { type: 'button', disabled: sent, onclick: () => { nudgedAt = performance.now(); tx({ t: 'nudge' }); render(); setTimeout(render, 5100); } }, svg(BELL), sent ? 'Sent' : 'Notify'));
}
setInterval(() => { // the player's own reminder: the button glows, then a soft bell
  const k = myTurn() && !cine ? lastKey : '', now = performance.now(); if (k !== dueKey) { dueKey = k; dueAt = now; reminded = 0; }
  const t = (now - dueAt) / 1000, calm = inWord() && (state.phase === 'turn' || (state.phase === 'talk' && endsAt - now > 60000)), on = !!k && !calm && !['lobby', 'end', 'over'].includes(state.phase); document.body.classList.toggle('due', on && t > 8);
  if (on && ((t > 15 && reminded === 0) || (t > 45 && reminded === 1))) { reminded++; Sound.fx('bell', .6); buzz([80, 80, 80]); }
  const title = on ? 'Your turn! Five Ports' : 'Five Ports'; if (document.title !== title) document.title = title;
}, 500);
function awayBar() { // somebody is offline: offer the vote to go on without them
  const s = state; if (s.me.guest) return h('p.outnote', null, ['end', 'over'].includes(s.phase) ? 'You play in the next game.' : 'You are watching. You play in the next game.'); if (s.phase === 'over' && s.me.out) return null; if (s.me.caught) return s.phase === 'decode' && isMe(s.word.last.id) ? null : h('p.outnote', null, 'You are out. Listen, and keep the secret.'); if (s.me.out) return h('p.outnote', null, s.phase === 'end' ? 'You are back in the next game.' : 'You were voted out while you were away. You can watch, and you are back in the next game.');
  if (!s.away || !s.away.length) return null; const a = s.away.slice().sort((x, y) => y.votes - x.votes), one = a[0], n = a.length;
  return h('button.away' + (one.votes && !one.mine ? '.hot' : ''), { type: 'button', onclick: () => { sheet = 'away'; render(); } }, h('span', null, n > 1 ? `${n} players are offline` : `${P(one.id).name} is offline`), h('b', null, one.votes ? `Vote out: ${one.votes} of ${one.need}` : 'Vote out'));
}
function gameScreen() {
  if (inWord()) return wordScreen();
  const [main, foot] = action(), mid = !['roles', 'end'].includes(state.phase), call = nudgeBar(), idle = !foot || (foot.nodeName === 'P' && foot.classList.contains('muted')), me = state.me;
  return [bar(), state.phase !== 'roles' ? map() : null, h('main.play.' + state.phase, null, main), h('footer.dock', null, awayBar(), call, call && idle ? null : foot,
    mid || me.guest ? h('div.tabs', null, me.guest ? link('Leave room', () => tx({ t: 'leave' })) : link('My role', () => { sheet = 'role'; render(); }), link('Past votes', () => { sheet = 'votes'; render(); }), link('Menu', () => { sheet = 'menu'; render(); })) : null)];
}
function tv() {
  const s = state;
  if (s.phase === 'lobby') return [bar(), h('main.tvlobby', null, h('div.center', null, h('img.qr', { src: '/qr.svg?c=' + s.code, alt: 'QR code to join' }), h('div.bigcode', null, s.code)), h('div.stack', null, h('h1', null, 'Five Ports'), h('p', null, 'Scan the code to come aboard.'), h('h2', null, `On board (${s.players.length} of ${s.max})`), crew({ big: 1 })))];
  if (inWord()) return wordTv();
  const L = P(s.leaderId).name, size = s.sizes[s.mission], T = () => list(s.team.map(i => P(i).name)), r = s.results[s.results.length - 1];
  const say = {
    roles: () => ['Check your secret role', `${s.done.length} of ${live()} ready. ${s.spyCount} pirates are on board.`, crew({ big: 1, tag: doneTag('Ready') })],
    pick: () => [`${L} is picking a team`, `${size} players go on mission ${s.mission + 1}.`, crew({ big: 1 })],
    vote: () => ['Send this team?', T(), crew({ big: 1, tag: doneTag('Voted') })],
    voteResult: () => [s.last.passed ? 'Team approved' : 'Team rejected', `${s.last.yes} approve, ${s.last.no} reject`, crew({ big: 1, tag: voteTag })],
    mission: () => ['The ship is loading', `${s.done.length} of ${s.team.length} cards are in.`, crew({ big: 1, tag: doneTag('Played', s.team) })],
    missionResult: () => [fate(s)[0], `${tally(r, s.needs[s.results.length - 1])}. ${fate(s)[1]}`, crew({ big: 1 })],
    spyglass: () => { const w = P(s.holder).name, l = s.looks[s.looks.length - 1]; return [`${w} has the Spyglass`, s.looked ? `${w} looked at ${P(l.id).name}. The truth, or a lie?` : 'One player will be checked in secret.', crew({ big: 1, sel: s.looked ? l.id : null })]; },
    guess: () => ['The Pirate Captain strikes', `${P(s.strikerId).name} is hunting the Navigator.`, crew({ big: 1, tag: p => p.spy ? tag('.no', p.id === s.strikerId ? 'Captain' : 'Pirate', p.id === s.strikerId ? '★' : '') : null })],
    end: () => [s.winner === 'loyal' ? 'The crew wins' : 'The pirates win', s.why, endCrew()]
  }[s.phase]();
  return [bar(), map(), h('main.say.' + s.phase, null, h('h2', null, say[0]), h('p.muted', null, say[1]), say[2])];
}
function render() {
  if (peek) { pending = true; return; } // never redraw under a held card, or it could stay open
  const big = !!(watching && state && !state.me), inHome = !state;
  const key = state ? [state.phase, state.mission, state.attempt, state.log && state.log.length, state.word && state.word.round, state.word && state.word.turn, state.word && state.word.lap].join() : 'home';
  scenery();
  if (inHome && document.querySelector('.home')) { netNote(); return; } // keep what is being typed
  if (key !== lastKey && sheet && !['rules', 'sound'].includes(sheet)) sheet = null; if (key !== lastKey) guessId = null;
  const main = document.querySelector('main'), y = main && key === lastKey ? main.scrollTop : 0;
  $app.className = (big ? 'tv' : 'phone') + (state && state.players.length > 10 ? ' dense' : '') + (state ? ' in-' + (state.phase === 'over' ? 'end' : state.phase) : ' in-home') + (key !== lastKey ? ' fresh' : '');
  const open = ['rules', 'sound'].includes(sheet) && document.querySelector(`.sheet[data-kind=${sheet}]`); // keep an open guide untouched, so nobody loses their place while reading
  const next = [inHome ? home() : big ? tv() : state.phase === 'lobby' ? lobby() : gameScreen(), open ? null : sheets()].flat().filter(Boolean);
  if (open) { [...$app.children].forEach(c => { if (c !== open) c.remove(); }); open.before(...next); const v = open.querySelector('.vbox'); if (v) v.replaceWith(voiceBox()); } else $app.replaceChildren(...next);
  const m2 = document.querySelector('main'); if (m2) m2.scrollTop = y;
  if (key !== lastKey || !myTurn()) stopRing(); // the pop-up never outlives the step it was about
  lastKey = key; tickClock(); netNote(); keepAwake();
}
function scenery() { // the living sea behind the home, lobby and final screens
  if (cine || story) return; const p = !state || state.phase === 'lobby' ? 'calm' : ['end', 'over'].includes(state.phase) ? (state.winner === 'loyal' ? 'loyal' : 'spies') : null;
  $sea.classList.toggle('show', !!p); if (p) Sea.ambient(p, state && state.results ? state.results.filter(x => !x.ok).length : 0); else Sea.stop();
}
function netNote() { const old = document.querySelector('.net'); if (old) old.remove(); if (!online && (state || tries > 1)) $app.append(h('div.net', { role: 'status' }, 'Connection lost. Reconnecting.')); }
async function keepAwake() { try { if (state && !wake && navigator.wakeLock && !document.hidden) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch { wake = null; } }
addEventListener('keydown', e => { if (story && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); turnStory(e.key === 'ArrowRight' ? 1 : -1); return; } if (e.key === 'Escape') { if (story) closeStory(); else if (cine) cine.skip(); else if (sheet) { sheet = null; const s = document.querySelector('.sheet'); if (!state && s) s.remove(); render(); } } });
$app.addEventListener('click', () => { if (!state && !sheet) { const s = document.querySelector('.sheet'); if (s) s.remove(); } });
setInterval(() => { if (state && ws && ws.readyState === 1) ws.send('{"t":"hi"}'); }, 25 * 1000);
Sea.init($sea); Sea.onSfx((n, v) => Sound.fx(n, v)); Sound.music('jig'); render(); connect();
