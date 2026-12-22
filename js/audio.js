// 効果音と音楽（すべてその場で合成）
let A, out, mus, eng, engF, engG, nb, muted = false, timer, step = 0, nt = 0; export let intense = { v: 0 };
export function initAudio() {
  if (A) { A.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; A = new C(); const cp = A.createDynamicsCompressor(); out = A.createGain(); out.gain.value = muted ? 0 : .7; out.connect(cp).connect(A.destination); mus = A.createGain(); mus.gain.value = .34; mus.connect(out);
  nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = A.createBufferSource(); n.buffer = nb; n.loop = true; engF = A.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 400; engG = A.createGain(); engG.gain.value = 0; n.connect(engF).connect(engG).connect(out); n.start(); eng = A.createOscillator(); eng.type = 'sawtooth'; eng.frequency.value = 60; const g = A.createGain(); g.gain.value = .12; eng.connect(g).connect(engF); eng.start();
  nt = A.currentTime + .1; timer = setInterval(seq, 60);
}
export const setMute = m => { muted = m; if (out) out.gain.value = m ? 0 : .7; };
export const suspend = s => { if (A) s ? A.suspend() : A.resume(); };
export function engine(on, sp, boost) { if (!A) return; const t = A.currentTime; engG.gain.setTargetAtTime(on ? .10 + boost * .13 : 0, t, .15); engF.frequency.setTargetAtTime(260 + sp * 2.2 + boost * 900, t, .15); eng.frequency.setTargetAtTime(45 + sp * .16, t, .15); }
function noise(t, dur, f0, f1, vol, type = 'lowpass', to = out) { const s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); s.buffer = nb; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f).connect(g).connect(to); s.start(t, Math.random()); s.stop(t + dur); }
function tone(t, dur, f0, f1, vol, type = 'square', to = out) { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur); }
const last = {};
export function sfx(n, v = 1) {
  if (!A || muted || v < .03) return; const t = A.currentTime; if (t - (last[n] || 0) < .035) return; last[n] = t;
  ({ gun() { noise(t, .09, 3200, 500, .22 * v); tone(t, .07, 190, 60, .16 * v); }, boom() { noise(t, 1.5, 1500, 50, .95 * v); tone(t, .6, 110, 28, .6 * v, 'sine'); }, big() { noise(t, 2, 2400, 35, 1.3 * v); tone(t, 1.8, 90, 20, 1 * v, 'sine'); }, missile() { noise(t, 1.1, 700, 3800, .32 * v, 'bandpass'); noise(t, .3, 2000, 200, .4 * v); }, hit() { tone(t, .05, 1500, 900, .07 * v, 'triangle'); }, hurt() { noise(t, .3, 900, 100, .6 * v); tone(t, .2, 160, 60, .3 * v); }, lock() { tone(t, .07, 1250, 1250, .06, 'square'); tone(t + .09, .1, 1680, 1680, .06, 'square'); }, warn() { tone(t, .1, 880, 880, .07, 'square'); }, roll() { noise(t, .5, 500, 2600, .3, 'bandpass'); }, wave() { [440, 554, 659, 880].forEach((f, i) => tone(t + i * .09, .4, f, f, .1, 'triangle')); }, ui() { tone(t, .12, 660, 990, .1, 'triangle'); } })[n]?.();
}
const CH = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]], hz = m => 440 * 2 ** ((m - 69) / 12);
function seq() {
  if (!A || A.state !== 'running') return; const d = 60 / 132 / 4; if (nt < A.currentTime) nt = A.currentTime + .05;
  while (nt < A.currentTime + .2) { const s = step % 16, bar = step >> 4, c = CH[(bar >> 1) % 4], hot = intense.v;
    if (s === 0 && bar % 2 === 0) c.forEach(n => { for (const e of [0, .06]) { const o = A.createOscillator(), g = A.createGain(), f = A.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz(n + e); f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0, nt); g.gain.linearRampToValueAtTime(.07, nt + .6); g.gain.linearRampToValueAtTime(0, nt + d * 33); o.connect(f).connect(g).connect(mus); o.start(nt); o.stop(nt + d * 33); } });
    if (s % 2 === 0) tone(nt, d * 1.8, hz(c[0] - 12), hz(c[0] - 12), hot ? .24 : .1, 'triangle', mus);
    if (hot) { if (s % 4 === 0) tone(nt, .16, 150, 42, .75, 'sine', mus); if (s % 8 === 4) noise(nt, .16, 3500, 900, .35, 'highpass', mus); if (s % 2) noise(nt, .04, 8000, 7000, .13, 'highpass', mus); }
    if ([0, 3, 6, 8, 11, 14].includes(s)) { const n = c[(step * 7 >> 1) % 3] + 12 + (s > 7 ? 12 : 0); tone(nt, .22, hz(n), hz(n), hot ? .1 : .06, 'square', mus); }
    step++; nt += d; }
}
