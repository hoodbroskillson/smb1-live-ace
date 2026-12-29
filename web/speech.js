// Turns lines of phonemes and a chip tune into what the talking player (talker.js) wants 60 times a second. The voice itself
// is made inside the NES: from here it only gets the shape of a mouth, the pitch and the loudness.
import { FPS } from "./film.js";
import { MOUTH, CHIP, HITS } from "./talker.js";
import { compose } from "./feeder.js";

const RATE = 39375000 / 22 / 264, HZ = RATE / 256; // output rate, and what one step of an oscillator's speed means
// Formants in Hz and their strengths (0 to 7, 3 dB each), length in frames. "to": where a gliding vowel ends.
const V = (f1, f2, f3, long, to, a = [7, 6, 4]) => ({ f: [f1, f2, f3], a, long, to, vowel: true });
const C = (f1, f2, f3, a, long, more) => ({ f: [f1, f2, f3], a, long, ...more });
const SHUT = [0, 0, 0], HUM = [4, 0, 0];
// noise: [period of the chip's noise, volume]. burst: the same for the moment when a stop opens.
const SOUNDS = {
  IY: V(280, 2250, 2950, 8, 0, [6, 6, 5]), IH: V(400, 1950, 2550, 6), EH: V(550, 1800, 2480, 7), AE: V(690, 1700, 2420, 9), AH: V(640, 1200, 2450, 6), AX: V(500, 1450, 2500, 4, 0, [6, 5, 3]),
  AA: V(740, 1100, 2450, 9, 0, [7, 7, 4]), AO: V(580, 850, 2450, 9, 0, [7, 7, 3]), UH: V(450, 1050, 2300, 6), UW: V(320, 900, 2250, 8, 0, [7, 5, 3]), ER: V(480, 1300, 1650, 8, 0, [7, 6, 6]),
  EY: V(500, 1900, 2500, 10, [330, 2250, 2900]), AY: V(740, 1200, 2500, 11, [380, 2050, 2650]), OY: V(560, 850, 2400, 11, [380, 1950, 2550]), AW: V(740, 1250, 2450, 11, [420, 880, 2300]), OW: V(540, 1000, 2350, 10, [380, 830, 2300]),
  W: C(300, 650, 2200, [6, 5, 2], 5), Y: C(270, 2250, 2950, [6, 5, 4], 4), R: C(330, 1100, 1500, [6, 5, 5], 5), L: C(370, 1050, 2700, [6, 4, 3], 5),
  M: C(260, 950, 2200, [5, 2, 1], 5), N: C(260, 1600, 2550, [5, 3, 2], 5), NG: C(270, 2150, 2650, [5, 3, 2], 6),
  S: C(300, 1700, 2600, SHUT, 7, { noise: [1, 12] }), SH: C(300, 1900, 2500, SHUT, 7, { noise: [4, 15] }), F: C(300, 1000, 2200, SHUT, 6, { noise: [2, 5] }), TH: C(300, 1400, 2500, SHUT, 6, { noise: [2, 3] }),
  Z: C(260, 1700, 2600, [5, 2, 0], 5, { noise: [1, 8] }), ZH: C(280, 1900, 2500, [5, 2, 1], 5, { noise: [4, 10] }), V: C(280, 1000, 2200, [5, 3, 1], 4, { noise: [3, 2] }), DH: C(290, 1400, 2500, [5, 3, 1], 3, { noise: [3, 2] }),
  HH: C(0, 0, 0, SHUT, 4, { noise: [5, 5] }),
  P: C(300, 750, 2200, SHUT, 5, { stop: true, burst: [7, 8], breath: 2 }), T: C(300, 1800, 2650, SHUT, 5, { stop: true, burst: [2, 14], breath: 2 }), K: C(300, 1900, 2250, SHUT, 5, { stop: true, burst: [6, 14], breath: 2 }),
  B: C(250, 750, 2200, HUM, 4, { stop: true, burst: [9, 4], breath: 0 }), D: C(250, 1750, 2650, HUM, 4, { stop: true, burst: [3, 8], breath: 0 }), G: C(250, 1950, 2300, HUM, 4, { stop: true, burst: [7, 8], breath: 0 }),
};
const PARTS = { CH: ["T", "SH"], JH: ["D", "ZH"] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One line: a list of moments { f, a, noise, pitch }, one per frame. */
export function line({ phonemes, pitch = 115, speed = 1, size = 1 }) {
  pitch = clamp(+pitch || 115, 60, 320); speed = clamp(+speed || 1, 0.5, 2); size = clamp(+size || 1, 0.8, 1.4);
  const list = [];
  const words = String(phonemes || "").toUpperCase().replace(/([.,?!|])/g, " $1 ").split(/[\s/]+/).filter(Boolean);
  for (const w of words) {
    if (w === "|") continue;
    if (/^[.,?!]$/.test(w)) { list.push({ pause: w === "," ? 8 : 12, mark: w }); continue; }
    const m = /^([A-Z]+)([012]?)$/.exec(w), all = m && (PARTS[m[1]] || [m[1]]);
    if (!all || !all.every((n) => SOUNDS[n])) throw new Error(`"${w}" is not a phoneme. Write lines in ARPAbet, such as "HH AH0 L OW1 , W ER1 L D ." for "Hello, world." The sounds are ${Object.keys(SOUNDS).filter((n) => n !== "AX").join(" ")} CH JH.`);
    all.forEach((n, i) => list.push({ ...SOUNDS[n === "AH" && m[2] === "0" ? "AX" : n], name: n, stress: m[2] === "" ? 1 : +m[2], tied: i > 0 }));
  }
  while (list.at(-1)?.pause && list.at(-1).mark === ",") list.pop();
  if (!list.some((p) => p.name)) throw new Error('A voice line needs "phonemes" in ARPAbet, such as "HH AH0 L OW1".');
  // Lengths: stressed vowels and the last syllable before a pause are longer, weak vowels are shorter.
  list.forEach((p, i) => {
    if (p.pause) { p.n = Math.round(p.pause / speed); return; }
    let n = p.long;
    if (p.vowel) { n *= p.stress === 1 ? 1.2 : p.stress === 2 ? 1 : 0.8; const rest = list.slice(i + 1), end = rest.findIndex((q) => q.pause), next = rest.findIndex((q) => q.vowel); if (next < 0 || end >= 0 && end < next) n *= 1.35; const after = list[i + 1]; if (after?.stop && after.a === SHUT) n *= 0.85; }
    else n *= 1.2;
    if (p.tied) n *= 0.8;
    p.n = Math.max(p.vowel ? 3 : 2, Math.round(n / speed));
  });
  // A breath has no mouth shape of its own: it takes the one of the sound behind it.
  list.forEach((p, i) => { if (p.name === "HH") p.f = (list.slice(i + 1).find((q) => q.f && q.f[0]) || SOUNDS.AX).f; });
  list.forEach((p, i) => { if (p.name === "K" || p.name === "G") { const v = [list[i + 1], list[i - 1]].find((q) => q?.vowel); if (v) p.f = [p.f[0], clamp(v.f[1] * 1.12, 1000, 2350), 2350]; } });
  const total = list.reduce((s, p) => s + p.n, 0), out = [];
  let t = 0, tone = 1;
  list.forEach((p, i) => {
    const before = list[i - 1], after = list[i + 1], from = before?.f ? before.to || before.f : null;
    const mark = list.slice(i).find((q) => q.pause)?.mark, last = list.slice(i + 1).findIndex((q) => q.vowel), closing = p.vowel && (last < 0 || list.slice(i + 1, i + 1 + last).some((q) => q.pause));
    for (let k = 0; k < p.n; k++, t++) {
      if (p.pause) { out.push({ f: from || [500, 1500, 2500], a: SHUT, pitch }); continue; }
      const u = p.n > 1 ? k / (p.n - 1) : 0;
      let f = p.to ? p.f.map((v, j) => v + (p.to[j] - v) * clamp((u - 0.25) / 0.6, 0, 1)) : p.f, a = p.a, noise = p.noise;
      // The mouth needs about 50 ms from one shape to the next. Vowels bend towards the sounds next to them.
      const move = p.vowel ? 3 : 1;
      if (from && k < move) { const g = (k + 1) / (move + 1); f = f.map((v, j) => from[j] + (v - from[j]) * g); }
      if (p.vowel && after?.f && !after.vowel && p.n - k <= 2) { const g = (3 - (p.n - k)) / 4; f = f.map((v, j) => v + (after.f[j] - v) * g); }
      if (p.stop) { // closed, then a burst, then a little breath before the voice comes back
        const left = p.n - k - (p.breath && after?.vowel && before?.name !== "S" ? 1 : 0);
        if (left === 1) { noise = p.burst; a = SHUT; } else if (left < 1) { noise = [5, 3]; a = SHUT; }
      }
      if (p.vowel) {
        const weak = p.stress ? 0 : 1, fade = !after || after.pause ? (p.n - k <= 2 ? 3 - (p.n - k) : 0) : 0, open = !before || before.pause ? (k ? 0 : 2) : 0;
        a = a.map((v) => clamp(v - weak - fade - open, 0, 7));
      }
      // Melody: it sinks along the line, stressed syllables stand out, the mark at the end decides the last turn.
      let want = 1.1 - 0.18 * t / total;
      if (p.vowel && p.stress === 1) want *= mark === "!" ? 1.2 : 1.12;
      if (closing) want *= mark === "?" ? 1 + 0.45 * u : 1 - (mark === "," ? 0.03 : 0.14) * u;
      tone += (want - tone) * 0.35;
      out.push({ f: f.map((v) => v * size), a, noise, pitch: pitch * tone });
    }
  });
  return out;
}
const bytes = ({ f, a, pitch }, b, at) => {
  const period = clamp(Math.round(RATE / pitch), 12, 120);
  for (let i = 0; i < 3; i++) {
    b[at + i] = clamp(Math.round(f[i] / HZ), 1, 122); // above that the oscillator would fold over
    b[at + 3 + i] = a[i]; b[at + 6 + i] = Math.max(0, a[i] - (i ? 4 : 3)); // the ringing dies down before the next pulse
  }
  b[at + 9] = period; b[at + 10] = Math.round(period * 0.5);
};

/** The notes of play_music as chip registers for every frame, quieter while somebody speaks. */
function band(music, frames, busy) {
  const chip = new Uint8Array(frames * CHIP), hits = Array.from({ length: frames }, () => []);
  const song = music && compose(music), at = [0, 1, 2, 3].map(() => ({ i: 0, end: 0, start: 0, note: null })), high = [-1, -1];
  hits[0].push([0x01, 8], [0x05, 8]); (hits[1] || hits[0]).push([0x0b, 8], [0x0f, 8]);
  let duck = 0;
  for (let t = 0; t < frames; t++) {
    duck += ((busy[t] ? 1 : 0) - duck) * 0.3;
    const r = chip.subarray(t * CHIP, (t + 1) * CHIP); r.set([0x30, 0, 0x30, 0, 0x80, 0, 0x30, 0]);
    for (let c = 0; song && c < 4; c++) {
      const s = at[c], notes = song.tracks[c];
      while (notes.length && t >= s.end && (s.i < notes.length || song.loop)) { if (s.i >= notes.length) s.i = 0; s.note = notes[s.i++]; s.start = Math.round(s.end); s.end += s.note.frames; }
      const n = t < s.end ? s.note?.regs : null, age = t - s.start;
      if (!n || s.note.hold && s.end - t < 1) continue;
      const loud = (n[0] & 0x10 ? n[0] & 15 : Math.max(0, 15 - Math.floor(age * 4 / ((n[0] & 15) + 1)))) * (c === 3 ? 0.8 : 0.7) * (1 - 0.6 * duck);
      if (c < 2) {
        r[c * 2] = n[0] & 0xc0 | 0x30 | Math.round(loud); r[c * 2 + 1] = n[2];
        if (high[c] !== n[3] || !age) { hits[t].push([c * 4 + 3, n[3]]); high[c] = n[3]; }
      } else if (c === 2) { r[4] = 0xff; r[5] = n[2]; if (high[2] !== n[3]) { hits[t].push([0x0b, n[3]]); high[2] = n[3]; } }
      else { r[6] = 0x30 | Math.round(loud); r[7] = n[2]; }
    }
  }
  for (let t = 0; t < frames; t++) if (hits[t].length > HITS) (hits[t + 1] || []).unshift(...hits[t].splice(HITS)); // no room: one frame later
  return { chip, hits };
}

/** lines: [{ at, phonemes, pitch, speed, size }] in order. seconds: length of the show, or nothing: until all is said, but at least `least`. */
export function speak(lines, music, seconds, least = 0) {
  const said = lines.map((l, i) => { try { return { at: Math.round(l.at * FPS), moments: line(l) }; } catch (x) { throw new Error(`Voice line ${i + 1}: ${x.message}`); } });
  const end = Math.max(0, ...said.map((s) => s.at + s.moments.length)), frames = Math.min(Math.round(300 * FPS), Math.max(30, Math.round(seconds ? seconds * FPS : Math.max(end + FPS, least * FPS))));
  const mouth = new Uint8Array(frames * MOUTH), busy = new Uint8Array(frames), noise = Array(frames), loud = new Float32Array(Math.ceil(frames / FPS * 100) + 100), notes = [];
  for (let t = 0; t < frames; t++) bytes({ f: [500, 1500, 2500], a: SHUT, pitch: 115 }, mouth, t * MOUTH);
  said.forEach((s, i) => {
    if (i && s.at < said[i - 1].at + said[i - 1].moments.length) notes.push(`Voice line ${i + 1} starts before line ${i} has ended (${((said[i - 1].at + said[i - 1].moments.length) / FPS).toFixed(2)} s) and cuts it off. The NES has one mouth.`);
    if (s.at + s.moments.length > frames) notes.push(`Voice line ${i + 1} is cut off by the end of the show.`);
    s.moments.forEach((m, k) => { const t = s.at + k; if (t >= frames) return; bytes(m, mouth, t * MOUTH); busy[t] = 1; noise[t] = m.noise; });
    for (let t = s.at + s.moments.length; t < Math.min(frames, said[i + 1]?.at ?? 0); t++) noise[t] = undefined;
  });
  const { chip, hits } = band(music, frames, busy);
  for (let t = 0; t < frames; t++) if (noise[t]) { chip[t * CHIP + 6] = 0x30 | noise[t][1]; chip[t * CHIP + 7] = noise[t][0]; }
  // For the lips: how far the mouth is open.
  for (let i = 0; i < loud.length; i++) { const t = Math.floor(i / 100 * FPS); if (t < frames) loud[i] = mouth[t * MOUTH + 3] ? 2 ** (mouth[t * MOUTH + 3] / 4) * mouth[t * MOUTH] * HZ : 0; }
  const times = said.map((s, i) => `${i + 1}: ${(s.at / FPS).toFixed(2)} to ${((s.at + s.moments.length) / FPS).toFixed(2)} s`);
  return { frames, talk: { mouth, chip, hits }, heard: { voice: loud }, notes: said.length ? [`Voice lines ${times.join(", ")}.`, ...notes] : notes };
}
