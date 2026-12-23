'use strict';
/* Voice chat. The microphone stays off until the player turns it on. Sound goes through the game server to the
   other players in the same room, and is never saved. One packet is 60 ms: [count, step, sample low, sample high, 480 bytes]. */
const Voice = (() => {
  const SIZE = 960, STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
  let on = false, busy = false, stream = null, chain = null, mix = null, loading = null, send = () => {}, changed = () => {};
  let enc = { p: 0, i: 0 }, count = 0, floor = .004, hang = 0, before = [], level = 0; const heard = new Map(), off = new Set(); // off: people this player silenced
  const supported = () => !!(window.isSecureContext && window.AudioWorkletNode && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

  function one(s, code) { // one step of IMA ADPCM, the same on both ends
    const st = STEP[s.i]; let d = st >> 3; if (code & 1) d += st >> 2; if (code & 2) d += st >> 1; if (code & 4) d += st;
    s.p = clamp(code & 8 ? s.p - d : s.p + d, -32768, 32767); s.i = clamp(s.i + IDX[code & 7], 0, 88); return s.p;
  }
  function encode(pcm) {
    const out = new Uint8Array(4 + SIZE / 2); out[0] = count++ & 255; out[1] = enc.i; out[2] = enc.p & 255; out[3] = (enc.p >> 8) & 255;
    for (let k = 0; k < SIZE; k++) {
      const st = STEP[enc.i]; let d = Math.round(pcm[k] * 32767) - enc.p, c = 0; if (d < 0) { c = 8; d = -d; }
      if (d >= st) { c |= 4; d -= st; } if (d >= st >> 1) { c |= 2; d -= st >> 1; } if (d >= st >> 2) c |= 1;
      one(enc, c); out[4 + (k >> 1)] |= k & 1 ? c << 4 : c;
    }
    return out;
  }
  function decode(b) { // b starts after the speaker's number
    const s = { i: clamp(b[1], 0, 88), p: (b[2] | b[3] << 8) << 16 >> 16 }, out = new Float32Array((b.length - 4) * 2);
    for (let k = 0; k < out.length; k++) out[k] = one(s, k & 1 ? b[4 + (k >> 1)] >> 4 : b[4 + (k >> 1)] & 15) / 32768;
    return out;
  }

  const load = ctx => loading || (loading = ctx.audioWorklet.addModule('voice-worklet.js').catch(e => { loading = null; throw e; }));
  const low = ctx => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 7000; return f; };
  async function speaker() {
    const ctx = Sound.ctx; if (!ctx || mix) return; await load(ctx); if (mix) return;
    mix = new AudioWorkletNode(ctx, 'mix', { numberOfInputs: 0, outputChannelCount: [2] }); mix.connect(low(ctx)).connect(Sound.voices);
  }
  function piece(raw) { // 60 ms from the microphone
    if (!on) return; const g = Sound.gain('mic'); let e = 0; for (const x of raw) e += x * x; e = Math.sqrt(e / SIZE);
    floor = e < floor ? floor * .7 + e * .3 : Math.min(.02, floor * 1.004 + .000004); // learns how loud the room is
    const pcm = new Float32Array(SIZE); for (let k = 0; k < SIZE; k++) { const x = raw[k] * g; pcm[k] = Math.abs(x) < .7 ? x : Math.sign(x) * (.7 + .29 * Math.tanh((Math.abs(x) - .7) / .29)); }
    level = Math.max(level * .7, Math.min(1, e * g * 6)); const talking = e * Math.max(1, g) > Math.max(.006, floor * 2.6);
    if (talking) hang = 8; else if (hang) hang--;
    if (talking || hang) { for (const b of before) send(encode(b)); before = []; send(encode(pcm)); me = performance.now(); } // send only while somebody speaks
    else { before.push(pcm); if (before.length > 2) before.shift(); }
  }
  let me = 0;
  async function start() {
    if (on || busy) return false; if (!supported()) throw new Error('secure'); busy = true;
    try {
      Sound.unlock(); const ctx = Sound.ctx; if (!ctx) throw new Error('sound');
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
      if (!stream || !stream.getAudioTracks().some(t => t.readyState === 'live')) stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (ctx.state !== 'running') await ctx.resume(); await load(ctx); await speaker();
      if (!chain) { const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'mic', { outputChannelCount: [1] }), f = low(ctx), hush = ctx.createGain(); hush.gain.value = 0; src.connect(f).connect(node).connect(hush).connect(ctx.destination); node.port.onmessage = e => piece(e.data); chain = { src, node, hush }; }
      const t = stream.getAudioTracks()[0]; t.enabled = true; t.onended = () => { drop(); changed(); };
      on = true; before = []; hang = 0; return true;
    } catch (e) { if (!on) drop(); throw e; } finally { busy = false; }
  }
  function mute() { on = false; level = 0; if (stream) stream.getTracks().forEach(t => { t.enabled = false; }); }
  function drop() { // give the microphone back to the phone
    mute(); if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; if (chain) { chain.src.disconnect(); chain.node.port.onmessage = null; chain.node.disconnect(); chain.hush.disconnect(); chain = null; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {}
  }
  return {
    start, mute, drop, encode, decode,
    receive(buf, who) { // who: the player's id
      const b = new Uint8Array(buf); if (b.length < 6 || !who || off.has(who)) return; heard.set(who, performance.now());
      if (!Sound.ctx || Sound.ctx.state !== 'running' || Sound.gain('voice') === 0 || !supported()) return;
      if (!mix) { speaker().catch(() => {}); return; } const pcm = decode(b.subarray(1)); mix.port.postMessage({ n: b[0], pcm }, [pcm.buffer]);
    },
    talking() { const n = performance.now(), a = []; heard.forEach((t, id) => { if (n - t < 320) a.push(id); }); return a; },
    silence(id) { off.has(id) ? off.delete(id) : off.add(id); heard.delete(id); }, silenced: id => off.has(id),
    wire(s, c) { send = s; changed = c; },
    get on() { return on; }, get busy() { return busy; }, get level() { return on ? level : 0; }, get speaking() { return on && performance.now() - me < 320; }, get supported() { return supported(); }, get debug() { return { mix: !!mix, floor, heard: [...heard.keys()] }; }
  };
})();
