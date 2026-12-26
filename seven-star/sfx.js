// Every sound here is synthesised on the spot, so there is nothing to license.
let ctx = null, out = null, noiseBuf = null, hum = null, on = true;
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || new URLSearchParams(location.search).has("freeze")) return;
  if (!ctx) {
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = on ? 0.8 : 0; out.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
}
export function toggle() { on = !on; if (out) out.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.03); return on; }
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function osc(type, f0, f1, peak, a, d, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.05);
}
function noise(type, f0, f1, q, peak, a, d, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
}
export const charge = (len) => { osc("sawtooth", 42, 150, 0.12, len * 0.92, 0.1); osc("sine", 60, 210, 0.2, len * 0.92, 0.1); noise("lowpass", 120, 1800, 1, 0.22, len * 0.94, 0.08); };
const PENTA = [392, 440, 523, 587, 659, 784, 1047];
export const ball = (n) => { osc("sine", PENTA[n - 1], PENTA[n - 1], 0.16, 0.005, 0.5); osc("triangle", PENTA[n - 1] * 2, PENTA[n - 1] * 2, 0.05, 0.005, 0.3); };
export const burst = (k) => { osc("sine", 170, 32, 0.8 * k, 0.004, 1.1); noise("lowpass", 5200, 160, 0.7, 0.6 * k, 0.004, 0.9); noise("bandpass", 900, 2600, 1.2, 0.14, 0.02, 0.6); };
export const zap = () => { noise("highpass", 3200, 5200, 2, 0.045, 0.002, 0.07); osc("square", 1500 + Math.random() * 900, 180, 0.018, 0.002, 0.06); };
export const climb = (i) => { const f = 196 * Math.pow(2, i / 4); osc("sawtooth", f, f * 1.5, 0.12, 0.01, 0.4); osc("sine", 120, 45, 0.42, 0.004, 0.35); noise("bandpass", 700 + i * 350, 2200 + i * 500, 1, 0.18, 0.01, 0.3); };
export const rise = (len) => { osc("sine", 260, 1040, 0.12, len * 0.9, 0.1); osc("triangle", 130, 520, 0.08, len * 0.9, 0.1); };
export const reveal = (i) => {
  osc("sine", 110, 55, 0.4, 0.004, 0.7);
  [[523, 659], [523, 659, 784], [523, 659, 784, 1047], [466, 587, 698, 932, 1175], [523, 659, 784, 1047, 1319, 1568, 2093]][i].forEach((f, n) => { osc("triangle", f, f, 0.13, 0.006, 0.9 + i * 0.2, n * 0.07); osc("sine", f * 2, f * 2, 0.04, 0.006, 0.7, n * 0.07); });
};
// The aura's steady roar, for as long as it burns.
export function aura(play) {
  if (!ctx) return;
  if (hum) { const h = hum; hum = null; h.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15); h.nodes.forEach((n) => n.stop(ctx.currentTime + 1)); }
  if (!play) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(), b = ctx.createOscillator(), bg = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = "bandpass"; f.frequency.value = 420; f.Q.value = 0.8;
  l.frequency.value = 11; lg.gain.value = 170; l.connect(lg).connect(f.frequency); b.type = "sawtooth"; b.frequency.value = 58; bg.gain.value = 0.18;
  g.gain.value = 0.0001; g.gain.setTargetAtTime(0.13, ctx.currentTime, 0.2);
  s.connect(f).connect(g); b.connect(bg).connect(g); g.connect(out); [s, l, b].forEach((n) => n.start()); hum = { g, nodes: [s, l, b] };
}
