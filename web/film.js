// Shows: real sound and moving pictures at the same time, through the one controller port.
// A small player takes over the NES. Its loop takes exactly as long as a video frame, so it needs no timers: it sets the
// sound output 226 times per frame (13.6 kHz, 7 bits) and in between reads the 198 bytes that change the next picture.
import { assemble } from "./asm.js";
import { MONITOR, USER } from "./monitor.js";
import { talk, DRAWS as FEWER, MOUTH, CHIP } from "./talker.js";

const UNIT = 132, SHORT = 80, DATA = 198, DRAWS = 24, RUN = 6, SAMPLES = DATA + DRAWS + 4;
const CPU = 39375000 / 22;
export const FPS = 39375000 / 655171;

// X = $40 and Y = 1 throughout. CPX $4016 puts the button into the carry, upside down, in 4 cycles.
const byte = "STY $4016\nSTX $4016\n" + "CPX $4016\nROL A\n".repeat(8);  // 56 cycles
const sample = byte + "STA $4011\n";                                     // 60 cycles
const pad = (n) => { let s = ""; while (n >= 12 && n !== 13) { s += "JSR idle\n"; n -= 12; } if (n & 1) { s += "BIT $11\n"; n -= 3; } return s + "NOP\n".repeat(n / 2); };
const LOOP = "DEC $10\n"; // with a taken branch 8 cycles, without 7
const SOURCE = `
play: LDX #$FF
 TXS
 LDA #0
 STA $4015
 LDX #$40
 LDY #1
 BIT $2002
sync: BIT $2002
 BPL sync
 LDA #138            ; from the start of vertical blank to line 260
 STA $10
one: DEC $10
 BNE one
 LDA #138
 STA $10
two: DEC $10
 BNE two
 LDA #${DATA}
 STA $10
data: ${sample}${byte} PHA
${pad(UNIT - 60 - 59 - 8)}${LOOP} BNE data
${sample}${pad(SHORT - 60 + 1)}
${sample} LDA #0     ; line 230: picture off, so that drawing can start early
 STA $2001
 LDA #${DRAWS}
 STA $10
${pad(UNIT - 60 - 11)}
draw: ${sample} PLA
 STA $2006
 PLA
 STA $2006
${" PLA\n STA $2007\n".repeat(RUN)}${LOOP} BNE draw
${sample} PLA
 STA $2005
 PLA
 STA $2005
 PLA
 STA $2000
 PLA
 STA $2001
${pad(UNIT - 60 - 32 + 1)}
${sample} PLA        ; spare
 PLA                 ; bit 7: the show is over. Bit 0: this frame is one cycle longer.
 BMI over
 LSR
 BCS late
late: LDA #${DATA}
 STA $10
${pad(UNIT - 60 - 19 - 3)} JMP data
over: JMP ${MONITOR}
idle: RTS
`;
/** The player, moved so that none of its timed branches crosses a page (that would cost a cycle). */
export const PLAYER = (() => {
  for (let gap = 0; gap < 256; gap++) {
    const { code, labels } = assemble(`.res ${gap}, $EA\n${SOURCE}`, USER, {});
    let good = true;
    for (let i = labels.PLAY - USER; i < code.length;) { // walk the code; sizes of the instructions that it uses
      const op = code[i], size = [0xd0, 0x10, 0x30, 0xb0].includes(op) ? 2 : [0xa9, 0xa2, 0xa0, 0x85, 0xc6, 0x24].includes(op) ? 2 : [0x8c, 0x8e, 0xec, 0x8d, 0x2c, 0x20, 0x4c].includes(op) ? 3 : 1;
      if ([0xd0, 0xb0].includes(op)) { const next = USER + i + 2, to = next + (code[i + 1] << 24 >> 24); if (next >> 8 !== to >> 8) good = false; }
      i += size;
    }
    if (good) return { code, init: labels.PLAY };
  }
  throw new Error("The player does not fit.");
})();

// The NES's sound output is not a straight line: this is its curve, and the way back.
const CURVE = Float64Array.from({ length: 128 }, (_, d) => d / (22638 + 100 * d)), TOP = CURVE[127];
const code7 = (v) => { const y = Math.max(0, Math.min(1, v)) * TOP; return Math.max(0, Math.min(127, Math.round(22638 * y / (1 - 100 * y)))); };
const INK = [[0x3f, 0x00, 0], [0x3f, 0x06, 6], [0x3f, 0x0a, 10]];

/** Writes that turn tile map `have` into `goal`, six bytes at a time. */
function changes(have, goal) {
  const out = [];
  for (let i = 0; i < 1024; i++) if (have[i] !== goal[i]) { const at = Math.min(i, 1024 - RUN); out.push(at); i = at + RUN - 1; }
  return out;
}

export class Film {
  /** cues: [{ frame, page, pal, cut, shake }] in order. sound: Float32Array of -1..1 at `rate`. frames: length.
   *  talk: instead of a sound, what the NES needs to make its own voice and music (speech.js). */
  constructor({ cues, sound, rate, frames, talk }, known) {
    Object.assign(this, { cues, sound, rate, frames, talk, draws: talk ? FEWER : DRAWS });
    this.nt = known ? known.nt.map((p) => Int16Array.from(p)) : [0, 1].map(() => new Int16Array(1024).fill(-1)); // -1: not known
    this.shown = known?.shown ?? 0;
    this.n = 0; this.cur = -1; this.job = null; this.error = 0; this.ink = null; this.jolt = 0;
    this.over = false; this.ending = Infinity; this.clock = 0; this.late = []; this.skipped = 0;
  }
  stop() { this.ending = Math.min(this.ending, this.n + 8); }
  cost(i, page) { return Math.ceil((changes(this.nt[page], this.cues[i].page).length + 3) / this.draws); }

  /** Which cue to paint next on the hidden page. Cuts arrive on time; small changes in front of them may be left out. */
  next() {
    const c = this.cues, now = this.n + 1, hidden = 1 - this.shown;
    let i = this.cur + 1;
    if (i >= c.length) return -1;
    while (i + 1 < c.length && c[i + 1].frame <= now) i++;
    for (let k = i + 1; k < c.length && c[k].frame < now + 60; k++) if (c[k].cut) {
      if (!c[i].cut && Math.max(now + this.cost(i, hidden), c[i].frame) + this.cost(k, this.shown) > c[k].frame) i = k;
      break;
    }
    while (!c[i].cut && i + 1 < c.length && now + this.cost(i, hidden) > c[i + 1].frame) i++;
    return i;
  }
  picture() {
    const q = [], hidden = 1 - this.shown, now = this.n + 1;
    if (!this.job) { const i = this.next(); if (i >= 0) this.job = { i, todo: changes(this.nt[hidden], this.cues[i].page) }; }
    const write = (page, at, d) => q.push(0x20 | page << 2 | at >> 8, at & 255, ...d);
    const j = this.job;
    let flip = false;
    if (j) {
      const c = this.cues[j.i], ink = !this.ink || c.pal.some((v, i) => v !== this.ink[i]);
      while (j.todo.length && q.length < this.draws * 8) { const at = j.todo.shift(), d = c.page.subarray(at, at + RUN); write(hidden, at, d); this.nt[hidden].set(d, at); }
      flip = !j.todo.length && now >= c.frame && q.length <= (this.draws - (ink ? 3 : 0)) * 8;
      if (flip) {
        while (ink && q.length < (this.draws - 3) * 8) write(hidden, 0, c.page.subarray(0, RUN)); // colours go last: the picture is off by then
        if (ink) for (const [a, b, i] of INK) q.push(a, b, ...c.pal.subarray(i, i + RUN));
        this.ink = c.pal; this.shown = hidden; this.skipped += j.i - this.cur - 1; this.cur = j.i; this.job = null;
        this.jolt = c.shake ? 12 : 0;
        if (c.cut) this.late.push(now - c.frame);
      }
    }
    const rest = this.nt[1 - this.shown].subarray(0, RUN);
    if (q.length < this.draws * 8 && rest.includes(-1)) rest.fill(0x24);
    while (q.length < this.draws * 8) write(1 - this.shown, 0, rest); // nothing left to change: write the same again
    const drop = this.jolt > 0 ? (this.jolt-- >> 1 & 1) * Math.ceil(this.jolt / 2) : 0;
    q.push(0, drop, 0x10 | this.shown, 0x0a);
    return q;
  }
  level(cycle) {
    const at = cycle / CPU * this.rate, i = Math.floor(at), s = this.sound;
    const v = i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (at - i) : 0;
    const t = this.n + (cycle - this.clock) / 29780, open = Math.max(0, Math.min(1, t / 8, (Math.min(this.ending, this.frames) + 1 - t) / 8));
    const want = (0.5 + 0.49 * v) * open, d = code7(want - 0.5 * this.error);
    this.error = CURVE[d] / TOP - want;
    return d;
  }
  /** One frame for the player: 226 sound samples with 198 bytes for the next picture between them. */
  packet(silent) {
    const q = this.picture(), last = this.n >= Math.min(this.ending, this.frames), long = this.n & 1;
    if (last) this.over = true;
    let out;
    if (this.talk) {
      const { mouth, chip, hits } = this.talk, k = Math.min(this.n, this.frames - 1), open = this.n < Math.min(this.ending, this.frames - 1);
      const shape = mouth.slice(k * MOUTH, (k + 1) * MOUTH), notes = chip.slice(k * CHIP, (k + 1) * CHIP);
      if (!open) { shape.fill(0, 3, 9); notes.set([0x30, 0, 0x30, 0, 0x80, 0, 0x30, 0]); } // the last frames are silent
      if (!silent) out = Uint8Array.from(talk(q, shape, notes, open ? hits[k] : [], last ? 0x80 : long), (b) => ~b).reverse(); // the stack turns the order round
      this.n++;
      return out;
    }
    q.push(0, last ? 0x80 : long);
    if (!silent) {
      out = new Uint8Array(SAMPLES + DATA);
      for (let k = 0, o = 0; k < SAMPLES; k++) {
        out[o++] = ~this.level(this.clock + UNIT * k - (k > DATA ? UNIT - SHORT : 0));
        if (k < DATA) out[o++] = ~q[DATA - 1 - k]; // the stack turns the order round
      }
    }
    this.clock += UNIT * (SAMPLES - 1) + SHORT + long;
    this.n++;
    return out;
  }
}
/** Plays only the pictures, to find out how well they fit into the time. */
export function rehearse(film) {
  const f = new Film({ ...film, sound: new Float32Array(1), rate: 1 }, null);
  while (!f.over) f.packet(true);
  return { late: Math.max(0, ...f.late.slice(1)), cuts: f.late.length, skipped: f.skipped, missed: film.cues.length - 1 - f.cur };
}
