import { game } from '../core/game.js';
import { store } from '../core/util.js';

/* ---------- Sonido ---------- */
export let audioCtx,
  synth = null;
export const music = { on: store.get('music', true), t: 0, n: 0 };
export function initAudio() {
  if (audioCtx) {
    audioCtx.resume();
    return;
  }
  const A = self.AudioContext || self.webkitAudioContext;
  if (!A) return;
  audioCtx = new A();
  const out = audioCtx.createDynamicsCompressor();
  out.connect(audioCtx.destination);
  const G = (v, d = out) => {
      const g = audioCtx.createGain();
      g.gain.value = v;
      g.connect(d);
      return g;
    },
    F = (t, f, d, q = 1) => {
      const b = audioCtx.createBiquadFilter();
      b.type = t;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(d);
      return b;
    },
    O = (t, d) => {
      const o = audioCtx.createOscillator();
      o.type = t;
      o.connect(d);
      o.start();
      return o;
    };
  const nb = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate),
    nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const Nz = (d) => {
    const s = audioCtx.createBufferSource();
    s.buffer = nb;
    s.loop = true;
    s.connect(d);
    s.start();
    return s;
  };
  const eg = G(0),
    ef = F('lowpass', 700, eg, 2),
    sq = G(0),
    si = G(0),
    wi = G(0),
    ni = G(0),
    mu = G(0.3);
  Nz(F('bandpass', 1500, sq, 3));
  Nz(F('lowpass', 500, wi));
  Nz(F('bandpass', 900, ni, 0.8));
  synth = {
    eg,
    ef,
    e: [O('sawtooth', ef), O('square', G(0.45, ef)), O('sawtooth', G(0.6, ef))],
    sq,
    si,
    so: O('triangle', si),
    wi,
    ni,
    mu,
    G,
    F,
    nb,
    out,
  };
}
export const glideTo = (p, v, k = 0.05) => p.setTargetAtTime(v, audioCtx.currentTime, k);
export function thump(f, v, d = 0.25, dest) {
  if (!synth) return;
  const t = audioCtx.currentTime,
    s = audioCtx.createBufferSource(),
    g = synth.G(0, dest || synth.out);
  s.buffer = synth.nb;
  s.connect(synth.F('lowpass', f, g));
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  s.start(t, Math.random());
  s.stop(t + d);
}
export function beep(f, d = 0.15, v = 0.2, t = audioCtx?.currentTime, ty = 'square', dest) {
  if (!synth) return;
  const o = audioCtx.createOscillator(),
    g = synth.G(0, dest || synth.out);
  o.type = ty;
  o.frequency.value = f;
  o.connect(g);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.start(t);
  o.stop(t + d);
  return o;
}
/* base rítmica original generada por código */
export function band() {
  if (!synth) return;
  glideTo(synth.mu.gain, music.on && !game.paused ? 0.3 * (game.timeScale < 0.8 ? 0.3 : 1) : 0, 0.1);
  const q = 60 / 104 / 4;
  if (music.t < audioCtx.currentTime) music.t = audioCtx.currentTime + 0.05;
  while (music.t < audioCtx.currentTime + 0.18) {
    const n = music.n % 64,
      s = n % 16,
      t = music.t;
    if (s % 4 == 0) {
      const o = beep(120, 0.2, 0.9, t, 'sine', synth.mu);
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    }
    if ([3, 6, 11, 14].includes(s)) {
      const b = audioCtx.createBufferSource(),
        g = synth.G(0, synth.mu);
      b.buffer = synth.nb;
      b.connect(synth.F('bandpass', 1900, g, 0.8));
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      b.start(t, 0.1);
      b.stop(t + 0.12);
    }
    const root = [45, 45, 41, 43][(n / 16) | 0],
      m = (x) => 440 * 2 ** ((x - 69) / 12);
    if ([0, 3, 6, 8, 11, 14].includes(s))
      beep(m(root - 12 + (s == 14 ? 7 : 0)), 0.2, 0.42, t, 'triangle', synth.mu);
    if ([2, 5, 10, 13].includes(s))
      for (const k of n < 32 ? [12, 15, 19] : [12, 16, 19])
        beep(m(root + k), 0.1, 0.055, t, 'sawtooth', synth.mu);
    if (music.n % 128 >= 64 && [0, 4, 7, 10, 12].includes(s))
      beep(m(root + 24 + [0, 3, 7, 10, 5][(s * n) % 5]), 0.16, 0.06, t, 'square', synth.mu);
    music.t += q;
    music.n++;
  }
}
