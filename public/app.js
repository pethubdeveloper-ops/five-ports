'use strict';
const $app = document.getElementById('app'), $toast = document.getElementById('toast');
const KEY = 'fiveports-seat';
let ws, state = null, watching = null, online = false, peek = false, tries = 0, toastTimer, confirmLobby = false, openLog = false, lastKey = '';
let seat = load();
const params = new URLSearchParams(location.search);
const roomParam = (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const screenParam = (params.get('screen') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
if (screenParam) watching = screenParam;

function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function save(s) { seat = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch {} }

// h('div.a', {onclick}, child...) builds elements. Text always goes in as text, so names can't inject HTML.
function h(tag, attrs, ...kids) {
  const [t, ...cls] = tag.split('.'); const e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c);
  return e;
}
const art = (n, alt = '', x = {}) => h('img', { src: `art/${n}`, alt, draggable: 'false', ...x });
const btn = (label, on, cls = '', dis = false) => h('button.btn' + cls, { type: 'button', onclick: on, disabled: dis }, label);
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

function toast(m) { $toast.textContent = m; $toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 3500); }
function tx(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else toast('Reconnecting. Try again in a moment.'); }

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => {
    online = true; tries = 0;
    if (watching) tx({ t: 'watch', code: watching });
    else if (seat && (!roomParam || roomParam === seat.code)) tx({ t: 'resume', ...seat });
    render();
  };
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'state') { state = m.s; render(); }
    else if (m.t === 'seat') { save({ code: m.code, token: m.token }); history.replaceState(null, '', '/?room=' + m.code); }
    else if (m.t === 'gone') { save(null); state = null; watching = null; history.replaceState(null, '', '/'); render(); }
    else if (m.t === 'oops') { toast(m.msg); if (watching && !state) { watching = null; render(); } }
  };
  ws.onclose = () => { online = false; render(); setTimeout(connect, Math.min(8000, 500 * 2 ** tries++)); };
}
function hideCard() { if (!peek) return; peek = false; pending = false; render(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) hideCard(); });
window.addEventListener('blur', hideCard);
['pointerup', 'pointercancel'].forEach(e => window.addEventListener(e, hideCard));

/* ---------- pieces ---------- */
const P = id => state.players.find(p => p.id === id) || { name: '?' };
const isMe = id => state.me && state.me.id === id;
const nm = id => isMe(id) ? 'you' : P(id).name;
const iLead = () => isMe(state.leaderId), iHost = () => isMe(state.hostId), canGo = () => iLead() || iHost();

function map() {
  return h('section.map', { 'aria-label': 'Mission map' },
    h('ol.ports', null, state.sizes.map((n, i) => {
      const r = state.results[i], now = i === state.mission && !r && state.phase !== 'end';
      const c = r ? (r.ok ? 'Success' : 'Failed') : `Mission ${i + 1}`;
      return h('li.port' + (r ? (r.ok ? '.ok' : '.bad') : now ? '.now' : ''), null,
        h('div.disc', { 'aria-hidden': 'true' }, r ? '' : String(n)),
        h('div.cap', null, c, !r && i === 3 && state.twoFails ? h('div', null, '2 fails') : null,
          h('span', { style: 'position:absolute;clip-path:inset(50%)' }, r ? '' : `, ${n} players`)));
    })),
    h('div.track', null, h('span', null, 'Vote'), [1, 2, 3, 4, 5].map(v =>
      h('span.pip' + (v === 5 ? '.last' : '') + (v === state.attempt ? '.on' : ''), { 'aria-current': v === state.attempt ? 'step' : null }, String(v)))));
}
function crew(opts = {}) {
  return h('ul.crew', null, state.players.map(p => {
    const sel = state.team && state.team.includes(p.id) && state.phase !== 'end';
    const cls = (sel ? '.sel' : '') + (p.online ? '' : '.off');
    const body = [
      p.id === state.leaderId && state.phase !== 'end' ? art('wheel.webp', 'Leader') : null,
      h('span.nm', null, p.name + (isMe(p.id) ? ' (you)' : '')),
      opts.tag ? opts.tag(p) : !p.online ? h('span.tag2.wait', null, 'Offline') : null];
    return h('li', null, opts.pick
      ? h('button.pl' + cls, { type: 'button', 'aria-pressed': String(!!sel), onclick: () => tx({ t: 'toggle', id: p.id }) }, body)
      : h('div.pl' + cls, null, body));
  }));
}
const doneTag = (yes, only) => p => only && !only.includes(p.id) ? null : state.done.includes(p.id) ? h('span.tag2.done', null, yes) : h('span.tag2.wait', null, p.online ? 'Waiting' : 'Offline');

function roleCard() {
  const m = state.me;
  const set = v => e => { if (e.type === 'keydown' || e.type === 'keyup') { if (e.key !== ' ' && e.key !== 'Enter') return; } e.preventDefault(); peek = v; el.classList.toggle('open', v); part.style.visibility = v ? 'visible' : 'hidden'; if (!v && pending) { pending = false; render(); } };
  const el = h('button.peek' + (m.spy ? '.spy' : '') + (peek ? '.open' : ''), { type: 'button', 'aria-label': 'Hold to see your secret role', onpointerdown: set(true), onpointerup: set(false), onpointercancel: set(false), onpointerleave: set(false), onkeydown: set(true), onkeyup: set(false), oncontextmenu: e => e.preventDefault() },
    h('span.cover', null, art('wheel.webp'), 'Hold to look'),
    art(m.face + '.jpg', cap(m.face), { class: 'face' }),
    h('span.info', null, cap(m.face), h('strong', null, m.spy ? 'Spy' : 'Loyal')));
  const part = h('p.partners', { style: 'visibility:' + (peek ? 'visible' : 'hidden') },
    m.spy ? `Your fellow spies: ${list(m.partners.map(id => P(id).name))}.` : `There are ${state.spyCount} spies on board. Find them.`);
  return h('div.stack', null, el, part);
}
function logView() {
  if (!state.log.length) return null;
  const d = h('details', { open: openLog, ontoggle: e => { openLog = e.target.open; } }, h('summary', null, 'Past votes'),
    state.log.slice().reverse().map(l => h('div.logrow', null,
      h('b', null, `Mission ${l.mission + 1}, vote ${l.attempt}: ${l.passed ? 'approved' : 'rejected'}`),
      h('div', null, `${P(l.leader).name} picked ${list(l.team.map(i => P(i).name))}`),
      h('div', null, 'Rejected by: ' + (list(Object.keys(l.votes).filter(i => !l.votes[i]).map(i => P(i).name)) || 'nobody')))));
  return d;
}
const waiting = () => h('p.muted.center', null, `Waiting for ${P(state.leaderId).name}${state.leaderId === state.hostId ? '' : ' or ' + P(state.hostId).name} to continue.`);

/* ---------- screens ---------- */
function home() {
  const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'nickname', placeholder: 'e.g. Jerico' });
  const code = h('input.code', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: roomParam });
  const go = () => { if (code.value.trim().length !== 4) return toast('Type the four-letter room code.'); tx({ t: 'join', code: code.value, name: name.value }); };
  [name, code].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter' && code.value) go(); }));
  return h('main.home', null, h('div.wrap.stack', null,
    h('div', null, h('h1', null, 'Five Ports'), h('p.tag', null, 'Somebody on this ship wants it to sink.')),
    h('div', null, h('label', { for: 'name' }, 'Your name'), name),
    h('div.or', null, h('div', null, h('label', { for: 'code' }, 'Room code'), code), btn('Join', go)),
    btn('Create a new room', () => tx({ t: 'create', name: name.value }), '.line'),
    h('button.textbtn', { type: 'button', onclick: () => { if (code.value.trim().length !== 4) return toast('Type the room code first, then open the big screen.'); watching = code.value.toUpperCase(); tx({ t: 'watch', code: watching }); } }, 'Show the map on a TV or laptop')));
}
function lobby() {
  const n = state.players.length, left = state.min - n;
  return [bar(), h('main.wrap.stack', null,
    h('p.center.muted', null, 'Room code'), h('div.bigcode', null, state.code),
    h('img.qr', { src: '/qr.svg?c=' + state.code, alt: 'QR code to join this room' }),
    h('p.center', null, 'Friends scan this, or open the site and type the code.'),
    h('h2', null, `On board (${n} of ${state.max})`),
    crew({ tag: p => p.id === state.hostId ? h('span.tag2.done', null, 'Host') : iHost() ? h('button.textbtn', { type: 'button', style: 'padding:0 4px', 'aria-label': 'Remove ' + p.name, onclick: () => tx({ t: 'kick', id: p.id }) }, 'Remove') : !p.online ? h('span.tag2.wait', null, 'Offline') : null }),
    h('p.muted', null, 'Tip: join in the order you sit, because the leader passes down this list.'),
    iHost() ? btn(left > 0 ? `Need ${left} more player${left > 1 ? 's' : ''}` : 'Start the voyage', () => tx({ t: 'start' }), '', left > 0) : h('p.center', null, `Waiting for ${P(state.hostId).name} to start.`),
    h('button.textbtn', { type: 'button', onclick: () => tx({ t: 'leave' }) }, 'Leave room'))];
}
function bar() { return h('header.bar', null, h('span', null, 'Room ', h('b', null, state.code)), h('span.muted', null, state.me ? state.me.name : 'Big screen')); }

function action() {
  const s = state, size = s.sizes[s.mission], me = s.me;
  switch (s.phase) {
    case 'roles': {
      const ok = s.done.includes(me.id);
      return [h('h2.center', null, 'Your secret role'), h('p.center.muted', null, 'Shield your phone, then press and hold the card.'), roleCard(),
        ok ? h('p.center', null, `Waiting for ${s.players.length - s.done.length} more.`) : btn("I've seen my role", () => tx({ t: 'ready' })), crew({ tag: doneTag('Ready') })];
    }
    case 'pick': return iLead()
      ? [h('h2', null, `You lead. Pick ${size} players.`), h('p.muted', null, `${s.team.length} of ${size} chosen. You can pick yourself.`), crew({ pick: true }), btn('Ask for a vote', () => tx({ t: 'propose' }), '', s.team.length !== size)]
      : [h('h2', null, `${P(s.leaderId).name} is picking a team`), h('p.muted', null, `${size} players go on mission ${s.mission + 1}. Say who you trust.`), crew()];
    case 'vote': {
      const team = h('p', null, 'Team: ', h('b', null, list(s.team.map(i => P(i).name))));
      if ('voted' in me) return [h('h2', null, 'Vote locked in'), team, h('p.muted', null, `You chose ${me.voted ? 'Approve' : 'Reject'}. Votes show when everyone is done.`), crew({ tag: doneTag('Voted') })];
      return [h('h2', null, 'Send this team?'), team, h('div.choices', null,
        h('button.choice', { type: 'button', onclick: () => tx({ t: 'vote', yes: true }) }, art('yes.jpg'), h('span', null, 'Approve')),
        h('button.choice.neg', { type: 'button', onclick: () => tx({ t: 'vote', yes: false }) }, art('no.jpg'), h('span', null, 'Reject'))),
        s.attempt === 5 ? h('p.center', null, 'Last vote. If this is rejected, the spies win.') : null];
    }
    case 'voteResult': return [
      h('div.result', null, art(s.last.passed ? 'yes.jpg' : 'no.jpg'), h('div', null, h('h2', null, s.last.passed ? 'Team approved' : 'Team rejected'), h('p', null, `${s.last.yes} approve, ${s.last.no} reject`), !s.last.passed ? h('p.muted', null, s.attempt === 5 ? 'That was the last vote.' : 'The next leader picks a new team.') : null)),
      crew({ tag: p => h('span.tag2.' + (s.votes[p.id] ? 'yes' : 'no'), null, s.votes[p.id] ? 'Approve' : 'Reject') }),
      canGo() ? btn(s.last.passed ? 'Set sail' : 'Continue', () => tx({ t: 'next' })) : waiting()];
    case 'mission': {
      const on = s.team.includes(me.id);
      if (!on || s.done.includes(me.id)) return [h('h2', null, on ? 'Card played' : 'The ship has sailed'), h('p.muted', null, `${s.done.length} of ${s.team.length} cards are in.`), crew({ tag: doneTag('Played', s.team) })];
      const good = h('button.choice', { type: 'button', onclick: () => tx({ t: 'play', success: true }) }, art('ship.jpg'), h('span', null, 'Success'));
      const bad = h('button.choice.neg', { type: 'button', onclick: () => me.spy ? tx({ t: 'play', success: false }) : toast('Loyal crew must play Success.') }, art('wreck.jpg'), h('span', null, 'Fail'));
      const flip = (parseInt(me.id, 16) + s.mission) % 2; // sides differ per player, so thumbs give nothing away
      return [h('h2', null, 'Play your card in secret'), h('p.muted', null, 'Shield your phone. Nobody will know which card was yours.'), h('div.choices', null, flip ? [bad, good] : [good, bad])];
    }
    case 'missionResult': {
      const r = s.results[s.results.length - 1];
      return [h('div.result', null, art(r.ok ? 'ship.jpg' : 'wreck.jpg'), h('div', null, h('h2', null, r.ok ? 'Safe landing' : 'The ship went down'), h('p', null, r.fails === 0 ? 'No Fail cards.' : `${r.fails} Fail card${r.fails > 1 ? 's' : ''}${r.ok ? ', but this mission needed two' : ''}.`), h('p.muted', null, 'Crew: ' + list(r.team.map(i => P(i).name))))),
        canGo() ? btn('Continue', () => tx({ t: 'next' })) : waiting()];
    }
    case 'end': return [endTitle(), endCrew(), iHost() ? btn('Play again', () => tx({ t: 'lobby' })) : h('p.center.muted', null, `${P(s.hostId).name} can start another game.`)];
  }
}
const endTitle = () => h('div.center', null, h('h2', { style: 'font-size:34px' }, state.winner === 'loyal' ? 'The loyal crew wins' : 'The spies win'), h('p.muted', null, state.why));
const endCrew = () => h('ul.ends', null, state.players.map(p => h('li' + (p.spy ? '.spy' : ''), null, art(p.face + '.jpg', cap(p.face)), h('b', null, p.name), h('span.r', null, p.spy ? 'Spy' : 'Loyal'))));

function gameScreen() {
  const mid = !['roles', 'end'].includes(state.phase);
  return [bar(), state.phase !== 'roles' ? map() : null, h('main.wrap.stack', null, action(),
    mid ? h('details', null, h('summary', null, 'My secret role'), h('div', { style: 'padding-bottom:14px' }, roleCard())) : null, logView(),
    iHost() && state.phase !== 'end' ? (confirmLobby
      ? h('div.stack', null, h('p', null, 'Stop this game and send everyone to the lobby?'), btn('Yes, stop the game', () => { confirmLobby = false; tx({ t: 'lobby' }); }, '.line'), btn('Keep playing', () => { confirmLobby = false; render(); }))
      : h('button.textbtn', { type: 'button', onclick: () => { confirmLobby = true; render(); } }, 'Stop this game')) : null)];
}
function tv() {
  const s = state;
  if (s.phase === 'lobby') return h('main.tvlobby', null, h('div.stack', null, h('div.bigcode', null, s.code), h('img.qr', { src: '/qr.svg?c=' + s.code, alt: 'QR code to join' })), h('div.stack', null, h('h1', { style: 'font-size:clamp(40px,5vw,84px)' }, 'Five Ports'), h('p', null, 'Scan the code to come aboard.'), h('h2', null, `On board (${s.players.length} of ${s.max})`), crew()));
  const L = P(s.leaderId).name, size = s.sizes[s.mission], T = () => list(s.team.map(i => P(i).name)), r = s.results[s.results.length - 1];
  const say = {
    roles: () => ['Check your secret role', `${s.done.length} of ${s.players.length} ready. ${s.spyCount} spies are on board.`, crew({ tag: doneTag('Ready') })],
    pick: () => [`${L} is picking a team`, `${size} players go on mission ${s.mission + 1}.`, crew()],
    vote: () => ['Send this team?', T(), crew({ tag: doneTag('Voted') })],
    voteResult: () => [s.last.passed ? 'Team approved' : 'Team rejected', `${s.last.yes} approve, ${s.last.no} reject`, crew({ tag: p => h('span.tag2.' + (s.votes[p.id] ? 'yes' : 'no'), null, s.votes[p.id] ? 'Approve' : 'Reject') })],
    mission: () => ['The ship has sailed', `${s.done.length} of ${s.team.length} cards are in.`, crew({ tag: doneTag('Played', s.team) })],
    missionResult: () => [r.ok ? 'Safe landing' : 'The ship went down', r.fails ? `${r.fails} Fail card${r.fails > 1 ? 's' : ''}` : 'No Fail cards', crew()],
    end: () => [s.winner === 'loyal' ? 'The loyal crew wins' : 'The spies win', s.why, endCrew()]
  }[s.phase]();
  return [bar(), map(), h('div.say', null, h('h2', null, say[0]), h('p.muted', null, say[1])), say[2]];
}
let pending = false;
function render() {
  if (peek) { pending = true; return; } // never redraw under a held card, or it could stay open
  const big = !!(watching && state && !state.me);
  const inHome = !state;
  if (inHome && document.querySelector('.home')) { netNote(); return; } // keep what is being typed
  const key = state ? state.phase + state.mission + state.attempt : 'home', y = window.scrollY;
  const roleOpen = !!document.querySelector('details:not([ontoggle]) .peek') && document.querySelector('.peek').closest('details') && document.querySelector('.peek').closest('details').open;
  $app.className = big ? 'tv' : '';
  $app.replaceChildren(...[inHome ? home() : big ? tv() : state.phase === 'lobby' ? lobby() : gameScreen()].flat().filter(Boolean));
  if (key === lastKey && roleOpen) { const p = document.querySelector('.peek'), d = p && p.closest('details'); if (d) d.open = true; }
  if (key !== lastKey) { confirmLobby = false; peek = false; window.scrollTo(0, 0); } else window.scrollTo(0, y);
  lastKey = key; netNote();
}
function netNote() { const old = document.querySelector('.net'); if (old) old.remove(); if (!online && (state || tries > 1)) $app.prepend(h('div.net', { role: 'status' }, 'Connection lost. Reconnecting.')); }
setInterval(() => { if (state && ws && ws.readyState === 1) ws.send('{"t":"hi"}'); }, 4 * 60 * 1000);
render(); connect();
