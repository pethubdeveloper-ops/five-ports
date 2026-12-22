'use strict';
/* Music and effects. Browsers only allow sound after the first tap, so everything waits for that. */
const Sound = (() => {
  const LOOPS = { jig: 68.352, tense: 45.714286, sea: 8, lament: 66.206897 }, LEVEL = { jig: .30, tense: .30, sea: .16, lament: .36 };
  const FX = { boom: [.25, 4.2], crack: [4.7, 1.227], thunder: [6.177, 5], splash: [11.427, 2.2], flip: [13.877, .16], stamp: [14.287, .4], tick: [14.937, .08], bell: [15.267, 2.8], gold: [18.317, 1.18], gulls: [19.747, 2.16], cannon: [22.157, 1.6], deep: [24.007, 3.8], creak: [28.057, 1.55], swoosh: [29.857, .9] };
  const DELAY = .026; // mp3 files start with a few silent milliseconds
  let ctx, out, bufs = {}, playing = {}, want = '', allowed = true, sting;
  let muted = (() => { try { return localStorage.getItem('fiveports-mute') === '1'; } catch { return false; } })();
  const quiet = () => muted || !allowed;
  const get = n => bufs[n] || (bufs[n] = fetch(`sound/${n}.mp3`).then(r => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).catch(e => { delete bufs[n]; throw e; }));
  function unlock() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C(); out = ctx.createGain(); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; out.connect(lim); lim.connect(ctx.destination); out.gain.value = quiet() ? 0 : 1; get('fx').catch(() => {}); get('win').catch(() => {}); get('lose').catch(() => {}); }
    if (ctx.state !== 'running') ctx.resume().then(sync, () => {}); else sync();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(e => addEventListener(e, unlock, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume().catch(() => {}); });
  function fade(p, to, s) { const g = p.g.gain, n = ctx.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(to, n + s); }
  function sync() { // start what should be heard, fade out the rest
    if (!ctx) return; const need = quiet() || !want ? [] : [want, 'sea'];
    for (const n in playing) if (!need.includes(n)) { const p = playing[n]; delete playing[n]; fade(p, 0, 1.4); setTimeout(() => { try { p.s.stop(); } catch {} }, 1600); }
    for (const n of need) if (!playing[n]) {
      const p = playing[n] = { g: ctx.createGain(), s: ctx.createBufferSource() }; p.g.gain.value = 0; p.g.connect(out);
      get(n).then(b => { if (playing[n] !== p) return; p.s.buffer = b; p.s.loop = true; p.s.loopStart = .5 + DELAY; p.s.loopEnd = .5 + DELAY + LOOPS[n]; p.s.connect(p.g); p.s.start(0, 1 + DELAY); fade(p, LEVEL[n], 1.8); }).catch(() => { if (playing[n] === p) delete playing[n]; });
    }
  }
  const setOut = () => { if (ctx) { out.gain.setTargetAtTime(quiet() ? 0 : 1, ctx.currentTime, .08); sync(); } };
  return {
    music(n) { if (want === n) return; want = n; sync(); },
    fx(n, vol = 1, wait = 0) { if (!ctx || quiet() || ctx.state !== 'running') return; get('fx').then(b => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(out); s.start(ctx.currentTime + wait, FX[n][0] + DELAY - .01, FX[n][1] + .03); }).catch(() => {}); },
    sting(n) { if (!ctx || quiet() || ctx.state !== 'running') return; for (const k in playing) if (k !== 'sea') { fade(playing[k], .03, .25); setTimeout(() => { if (playing[k]) fade(playing[k], LEVEL[k], 2.5); }, 5200); } get(n).then(b => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = .75; s.connect(g); g.connect(out); s.start(); sting = s; }).catch(() => {}); },
    allow(a) { if (allowed === a) return; allowed = a; setOut(); },
    toggle() { muted = !muted; try { localStorage.setItem('fiveports-mute', muted ? '1' : '0'); } catch {} setOut(); return muted; },
    get muted() { return muted; }, get allowed() { return allowed; }, get waiting() { return !ctx || ctx.state !== 'running'; }, get debug() { return { want, on: Object.keys(playing), state: ctx && ctx.state }; }
  };
})();
