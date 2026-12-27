// The locker room's own sounds, all synthesized. The rarity sounds are the
// app's (js/sound.js), played by its reveal.
let ctx = null, out = null, on = true, noiseBuf = null;
function ac() {
  if (!on) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C(); out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
function tone(f, at, len, gain, type = "sine", to = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
}
function tick(f, at, len, gain, q = 3) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; b.type = "bandpass"; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(b).connect(g).connect(out); s.start(t, Math.random() * 0.5, len + 0.05);
}
export const sfx = {
  toggle: () => (on = !on),
  get on() { return on; },
  ratchet() { tick(2300, 0, 0.035, 0.8, 5); tone(170, 0, 0.05, 0.14, "triangle"); },
  rattle() { for (let i = 0; i < 9; i++) tick(900 + Math.random() * 1500, i * 0.045 + Math.random() * 0.03, 0.05, 0.28, 6); },
  drop() { [0, 0.16, 0.26, 0.32].forEach((t, i) => { tone(240 - i * 18, t, 0.09, 0.28 / (i + 1), "triangle", 130); tick(1300, t, 0.04, 0.5 / (i + 1)); }); },
  pop() { tone(210, 0, 0.13, 0.35, "sine", 620); tick(2600, 0, 0.05, 0.9, 2); },
  jingle() { [2637, 3136, 3951, 3322, 4186].forEach((f, i) => tone(f, 0.06 + i * 0.055, 0.35, 0.05)); },
  pass(k) { tick(1700 + k * 900, 0, 0.03, 0.45, 6); },
  land() { tone(784, 0, 0.18, 0.12, "triangle"); tone(1175, 0.09, 0.4, 0.13, "triangle"); },
  insert() { for (let i = 0; i < 4; i++) tick(3200 + i * 260, i * 0.05, 0.025, 0.6, 7); },
  unlock() { tick(1500, 0, 0.05, 1, 4); tone(130, 0, 0.12, 0.4, "triangle", 70); tick(2400, 0.11, 0.05, 0.8, 5); },
  door() { [0, 0.09, 0.17, 0.26, 0.36].forEach((t, i) => tone(330 + i * 26, t, 0.07, 0.025, "sawtooth")); tone(90, 0.5, 0.16, 0.2, "sine", 60); },
  slide() { for (let i = 0; i < 12; i++) tick(420 + Math.random() * 240, i * 0.045, 0.07, 0.3, 1.2); },
};
