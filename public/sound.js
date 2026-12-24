'use strict';
/* Music and effects. Browsers only allow sound after the first tap, so everything waits for that. */
const Sound = (() => {
  const LOOPS = { jig: 68.352, tense: 45.714286, sea: 8, lament: 66.206897 }, LEVEL = { jig: .30, tense: .30, sea: .16, lament: .36 };
  const FX = { boom: [.25, 4.2], crack: [4.7, 1.227], thunder: [6.177, 5], splash: [11.427, 2.2], flip: [13.877, .16], stamp: [14.287, .4], tick: [14.937, .08], bell: [15.267, 2.8], gold: [18.317, 1.18], gulls: [19.747, 2.16], cannon: [22.157, 1.6], deep: [24.007, 3.8], creak: [28.057, 1.55], swoosh: [29.857, .9] };
  const DELAY = .026; // mp3 files start with a few silent milliseconds
  let hot = null; // the last-minute track, tied to the clock
  let ctx, out, bufs = {}, playing = {}, want = '', allowed = true, sting;
  let muted = (() => { try { return localStorage.getItem('fiveports-mute') === '1'; } catch { return false; } })();
  // Four sliders, 0 to 100. 70 is normal, 100 is about twice as loud.
  const vol = { music: 70, fx: 70, voice: 70, mic: 70 }; try { const v = JSON.parse(localStorage.getItem('fiveports-volume')) || {}; for (const k in vol) if (v[k] >= 0 && v[k] <= 100) vol[k] = v[k]; } catch {}
  const gain = k => (vol[k] / 70) ** 2; let bus = {}, ducked = false;
  const setBus = k => { if (ctx && bus[k]) bus[k].gain.setTargetAtTime(gain(k) * (k === 'music' && ducked ? .45 : 1), ctx.currentTime, k === 'music' ? .15 : .03); };
  const quiet = () => muted || !allowed;
  const get = n => bufs[n] || (bufs[n] = fetch(`sound/${n}.mp3`).then(r => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).catch(e => { delete bufs[n]; throw e; }));
  function unlock() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C(); out = ctx.createGain(); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; out.connect(lim); lim.connect(ctx.destination); out.gain.value = quiet() ? 0 : 1; for (const k of ['music', 'fx', 'voice']) { bus[k] = ctx.createGain(); bus[k].gain.value = gain(k); bus[k].connect(k === 'voice' ? lim : out); } get('fx').catch(() => {}); get('win').catch(() => {}); get('lose').catch(() => {}); }
    if (ctx.state !== 'running') ctx.resume().then(sync, () => {}); else sync();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(e => addEventListener(e, unlock, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) { if (!keep()) ctx.suspend(); } else ctx.resume().catch(() => {}); });
  let keep = () => false; // voice chat keeps going when the player looks at another window
  function fade(p, to, s) { const g = p.g.gain, n = ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(to, n + s); }
  function sync() { // start what should be heard, fade out the rest
    if (!ctx) return; const need = quiet() || !want ? [] : hot ? ['sea'] : [want, 'sea'];
    for (const n in playing) if (!need.includes(n)) { const p = playing[n]; delete playing[n]; fade(p, 0, 1.4); setTimeout(() => { try { p.s.stop(); } catch {} }, 1600); }
    for (const n of need) if (!playing[n]) {
      const p = playing[n] = { g: ctx.createGain(), s: ctx.createBufferSource() }; p.g.gain.value = 0; p.g.connect(bus.music);
      get(n).then(b => { if (playing[n] !== p) return; p.s.buffer = b; p.s.loop = true; p.s.loopStart = .5 + DELAY; p.s.loopEnd = .5 + DELAY + LOOPS[n]; p.s.connect(p.g); p.s.start(0, 1 + DELAY); fade(p, LEVEL[n], 1.8); }).catch(() => { if (playing[n] === p) delete playing[n]; });
    }
  }
  const setOut = () => { if (ctx) { out.gain.setTargetAtTime(quiet() ? 0 : 1, ctx.currentTime, .08); sync(); } };
  return {
    load(n) { if (ctx) get(n).catch(() => {}); },
    thrill(end) { // end = when the time runs out (performance.now), 0 = stop. The track is 60 seconds long and builds up to that moment
      if (!ctx || Math.abs((hot ? hot.end : 0) - end) < 1500) return;
      if (hot) { const p = hot; hot = null; fade(p, 0, .5); setTimeout(() => { try { p.s.stop(); } catch {} }, 700); }
      if (end) { const p = hot = { end, g: ctx.createGain(), s: ctx.createBufferSource() }; p.g.gain.value = 0; p.g.connect(bus.music);
        get('thrill').then(b => { if (hot !== p) return; const at = 60 - (end - performance.now()) / 1000; p.s.buffer = b; p.s.connect(p.g); p.s.start(ctx.currentTime + Math.max(0, -at), DELAY + Math.max(0, at)); fade(p, .55, .6); }).catch(() => {}); }
      sync();
    },
    music(n) { if (want === n) return; want = n; sync(); },
    fx(n, loud = 1, wait = 0) { if (!ctx || quiet() || ctx.state !== 'running') return; get('fx').then(b => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = loud; s.connect(g); g.connect(bus.fx); s.start(ctx.currentTime + wait, FX[n][0] + DELAY - .01, FX[n][1] + .03); }).catch(() => {}); },
    sting(n) { if (!ctx || quiet() || ctx.state !== 'running') return; for (const k in playing) if (k !== 'sea') { fade(playing[k], .03, .25); setTimeout(() => { if (playing[k]) fade(playing[k], LEVEL[k], 2.5); }, 5200); } get(n).then(b => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = .75; s.connect(g); g.connect(bus.music); s.start(); sting = s; }).catch(() => {}); },
    unlock, gain, get ctx() { return ctx; }, get voices() { return bus.voice; }, keepWhen(f) { keep = f; },
    level: k => vol[k], setLevel(k, v) { vol[k] = v; setBus(k); try { localStorage.setItem('fiveports-volume', JSON.stringify(vol)); } catch {} },
    duck(d) { if (d === ducked) return; ducked = d; setBus('music'); }, // the music steps back while somebody talks
    allow(a) { if (allowed === a) return; allowed = a; setOut(); },
    toggle() { muted = !muted; try { localStorage.setItem('fiveports-mute', muted ? '1' : '0'); } catch {} setOut(); return muted; },
    get muted() { return muted; }, get allowed() { return allowed; }, get waiting() { return !ctx || ctx.state !== 'running'; }, get debug() { return { want, hot: !!hot, on: Object.keys(playing), state: ctx && ctx.state }; }
  };
})();
