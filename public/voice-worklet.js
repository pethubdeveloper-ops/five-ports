// Runs on the audio thread. 'mic' turns the microphone into 16 kHz pieces of 60 ms. 'mix' plays everybody else.
const RATE = 16000, SIZE = 960;
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(SIZE); this.n = 0; this.at = 0; this.last = 0; }
  process([input]) {
    const x = input && input[0]; if (!x) return true;
    const step = sampleRate / RATE; // read the input at 16 kHz, smoothly between two samples
    while (this.at < x.length) {
      const i = Math.floor(this.at), f = this.at - i, a = i ? x[i - 1] : this.last;
      this.buf[this.n++] = a + (x[i] - a) * f;
      if (this.n === SIZE) { this.port.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(SIZE); this.n = 0; }
      this.at += step;
    }
    this.at -= x.length; this.last = x[x.length - 1]; return true;
  }
}
class Mix extends AudioWorkletProcessor {
  constructor() {
    super(); this.who = new Map();
    this.port.onmessage = ({ data: m }) => {
      let w = this.who.get(m.n); if (m.gone) { this.who.delete(m.n); return; }
      if (!w) this.who.set(m.n, w = { q: [], left: 0, i: 0, f: 0, a: 0, b: 0, on: false, waited: 0, env: 0 });
      w.q.push(m.pcm); w.left += m.pcm.length;
      while (w.left > RATE * .7) { w.left -= w.q[0].length - w.i; w.q.shift(); w.i = 0; } // too far behind: skip ahead
    };
  }
  next(w) { // the next 16 kHz sample of one person, or nothing
    while (w.q.length && w.i >= w.q[0].length) { w.q.shift(); w.i = 0; }
    if (!w.q.length) return null; w.left--; return w.q[0][w.i++];
  }
  process(_, [out]) {
    const y = out[0], step = RATE / sampleRate;
    for (const w of this.who.values()) {
      if (!w.on) { if (!w.left) continue; w.waited += y.length / sampleRate; if (w.left < RATE * .14 && w.waited < .16) continue; w.on = true; w.waited = 0; w.a = w.b = 0; w.f = 0; } // a short wait hides uneven internet
      for (let k = 0; k < y.length; k++) {
        w.f += step;
        while (w.f >= 1) { w.f -= 1; const v = this.next(w); w.a = w.b; if (v === null) { w.b *= .6; w.dry = (w.dry || 0) + 1; } else { w.b = v; w.dry = 0; } }
        y[k] += w.a + (w.b - w.a) * w.f;
      }
      if (w.dry > 40) { w.on = false; w.dry = 0; }
    }
    for (let c = 1; c < out.length; c++) out[c].set(y);
    return true;
  }
}
registerProcessor('mic', Mic); registerProcessor('mix', Mix);
