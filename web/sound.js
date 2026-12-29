// Prepares recordings for the NES's 7-bit sound output, and describes them to agents, who cannot listen.
const RATE = 24000, STEP = 240; // measurements every hundredth of a second

export async function load(address) {
  const r = await fetch(address);
  if (!r.ok) throw new Error("The sound file could not be read.");
  try { return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await r.arrayBuffer()); }
  catch { throw new Error("The browser cannot decode this sound file. Use WAV, MP3, OGG, FLAC or M4A."); }
}
/** Runs a sound through filters: [type, frequency, gain], or a compressor. */
async function through(sound, chain) {
  const c = new OfflineAudioContext(1, sound.length, RATE);
  let at = new AudioBufferSourceNode(c, { buffer: sound }); at.start();
  for (const [type, frequency, gain = 0] of chain) at = at.connect(type === "squeeze" ? new DynamicsCompressorNode(c, { threshold: -22, ratio: 3.5, knee: 12, attack: 0.004, release: 0.15 }) : new BiquadFilterNode(c, { type, frequency, gain, Q: 0.7 }));
  at.connect(c.destination);
  return (await c.startRendering()).getChannelData(0);
}
/** Loud, clear and without anything the NES cannot play. Peaks are rounded off instead of cut. */
export async function master(sound) {
  const x = await through(sound, [["highpass", 60], ["highshelf", 2400, 5], ["squeeze", 0], ["lowpass", 6200], ["lowpass", 6200]]);
  const sizes = []; for (let i = 0; i < x.length; i += 7) sizes.push(Math.abs(x[i]));
  const top = Float32Array.from(sizes).sort()[Math.floor(sizes.length * 0.995)];
  if (top > 1e-4) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] / top * 1.25);
  return { sound: x, rate: RATE };
}
const power = (x) => Float32Array.from({ length: Math.ceil(x.length / STEP) }, (_, k) => { let s = 0; for (let i = k * STEP; i < Math.min(x.length, (k + 1) * STEP); i++) s += x[i] * x[i]; return Math.sqrt(s / STEP); });
const smooth = (x, n) => x.map((_, i) => { let s = 0, m = 0; for (let j = Math.max(0, i - n); j <= Math.min(x.length - 1, i + n); j++) { s += x[j]; m++; } return s / m; });
const share = (x, p) => Float32Array.from(x).sort()[Math.floor((x.length - 1) * p)];

/** Loudness, voice range and beat of a sound, in hundredths of a second. */
export async function measure(sound) {
  const all = power(await through(sound, [])), low = power(await through(sound, [["lowpass", 150]])), high = power(await through(sound, [["highpass", 5000]]));
  const voice = smooth(power(await through(sound, [["highpass", 300], ["lowpass", 3000]])), 3);
  const rise = Float32Array.from(all, (_, i) => i ? [all, low, high].reduce((s, b) => s + Math.max(0, Math.log(b[i] + 1e-3) - Math.log(b[i - 1] + 1e-3)), 0) : 0), hits = smooth(rise, 1);
  let bpm = 0, best = 0;
  for (let b = 70; b < 180; b += 0.25) { // how well do the hits line up with themselves one, two and four beats later?
    let s = 0;
    for (const n of [1, 2, 4]) { const lag = 6000 / b * n, l = Math.floor(lag), f = lag - l; let t = 0; for (let i = 0; i + l + 1 < hits.length; i++) t += hits[i] * (hits[i + l] * (1 - f) + hits[i + l + 1] * f); s += t / Math.max(1, hits.length - l); }
    s *= Math.exp(-0.5 * (Math.log2(b / 120) / 0.9) ** 2);
    if (s > best) { best = s; bpm = b; }
  }
  const beat = 6000 / (bpm || 120);
  let start = 0, most = -1;
  for (let o = 0; o < beat; o++) { let s = 0; for (let t = o; t < hits.length; t += beat) s += hits[Math.round(t)] || 0; if (s > most) { most = s; start = o; } }
  return { seconds: sound.length / RATE, bpm, first: start / 100, all, voice, hits };
}
/** 0 (closed) to n - 1 (wide open), following the voice at a moment. */
export const mouth = (m, t, n) => { m.wide ||= share(m.voice, 0.92); const v = (m.voice[Math.round(t * 100)] || 0) / (m.wide || 1); return v < 0.16 ? 0 : Math.min(n - 1, 1 + Math.floor(v * (n - 1))); };

export function describe(m) {
  const digit = (x, top) => Math.min(9, Math.round(9 * x / (top || 1))), a = share(m.all, 0.97), v = share(m.voice, 0.97), rows = [];
  const mean = (x, i, n) => { let s = 0, k = 0; for (let j = i; j < Math.min(x.length, i + n); j++, k++) s += x[j]; return k ? s / k : 0; };
  for (let s = 0; s < m.seconds; s += 5) {
    const line = (x, top) => Array.from({ length: 20 }, (_, i) => s + i / 4 < m.seconds ? digit(mean(x, (s + i / 4) * 100, 25), top) : "").join("").replace(/(.{4})(?=.)/g, "$1 ");
    rows.push(`${String(s).padStart(4)}s  ${line(m.all, a).padEnd(24)}  ${line(m.voice, v)}`);
  }
  // The strongest changes of loudness, which are good places for cuts.
  const jump = Array.from({ length: Math.floor(m.seconds * 4) }, (_, i) => ({ t: i / 4, d: Math.abs(mean(m.all, i * 25, 200) - mean(m.all, Math.max(0, i * 25 - 200), 200)) })).sort((p, q) => q.d - p.d), cuts = [];
  for (const j of jump) if (cuts.length < 12 && j.t > 1 && cuts.every((c) => Math.abs(c - j.t) > 3)) cuts.push(j.t);
  const near = (t) => { let b = t; for (let k = Math.max(0, Math.round(t * 100) - 30), top = -1; k < t * 100 + 30; k++) if (m.hits[k] > top) { top = m.hits[k]; b = k / 100; } return b; };
  return `Length ${m.seconds.toFixed(2)} s. Tempo about ${m.bpm} bpm (it may really be half or double), first beat at ${m.first.toFixed(2)} s. Every beat: ${m.first.toFixed(2)} + n * ${(60 / m.bpm).toFixed(4)} s.
The music changes most at these seconds: ${cuts.map(near).sort((p, q) => p - q).map((t) => t.toFixed(2)).join(", ")}.
Loudness, then the range of the voice, 0 to 9, four digits per second:
${rows.join("\n")}`;
}
