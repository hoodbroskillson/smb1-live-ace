// Decides what goes down the controller cable each frame: pictures, sprites, sound, buttons and programs.
import { VBUF, OAM, USER, USER_END, NAMES, AT } from "./monitor.js";
import { Film, PLAYER } from "./film.js";
import { TALKER } from "./talker.js";

const ROOM = 135;         // stream bytes per frame that the NES can read in time
const BLANK_TIME = 1580;  // CPU cycles of drawing that fit in vertical blank next to the sprite copy
const RUN = 33, TILE = 13; // measured from the monitor's code: cycles per run and per byte

export class Feeder {
  constructor() { this.then = []; this.forget(); this.scene = null; this.music = null; this.program = null; this.pad = 0; }

  /** Nothing is known about what the NES shows: send everything again. */
  forget() {
    this.nt = [new Int16Array(1024).fill(-1), new Int16Array(1024).fill(-1)];
    this.pal = new Int16Array(32).fill(-1);
    this.oam = new Int16Array(256).fill(-1);
    this.film = null; this.shown = 0; this.sentPad = -1; this.fresh = true; this.quiet = true;
  }
  /** pages: tile maps of 1,024 bytes, shown in turn for `hold` frames each. */
  show(scene) {
    if (this.film) return this.after(() => this.show(scene));
    const { pages, pal, oam, hold = 0 } = scene;
    this.stop();
    this.scene = { pages, pal, oam, hold, at: 0, wait: 0, laps: 0 };
  }
  stop() { if (this.program?.sent && !this.film) this.forget(); this.program = null; }
  /** A show with sound. Its player is a program that takes over the whole console until the end. */
  screen(film) { if (this.film) return this.after(() => this.screen(film)); this.stop(); this.music = null; this.quiet = true; this.scene = null; this.program = { ...(film.talk ? TALKER : PLAYER), film, step: 0, sent: false }; }
  /** Bytes that should be waiting: a show must never run dry, everything else is sent when the NES asks. */
  get ahead() { return this.film ? 900 : 0; }
  /** Lets a running show fade out first. */
  after(work) { this.film.stop(); this.then.push(work); }
  run(program) { if (this.film) return this.after(() => this.run(program)); this.stop(); this.program = { ...program, step: 0, sent: false }; }
  play(music) { if (this.film) return this.after(() => this.play(music)); this.music = music && { ...music, t: 0, at: music.tracks.map(() => ({ i: 0, end: 0, off: 0 })) }; this.quiet = true; }

  /** Everything asked for is on screen (an animation has gone round once), or the program is running. */
  get settled() { return this.film ? !this.then.length && this.film.n > 20 : this.program ? this.program.step === 3 : !this.scene || this.scene.laps > 0; }

  packet() {
    if (this.film) {
      const f = this.film, bytes = f.packet();
      if (f.over) { // back to the resident program, which starts from nothing; leave the last picture up
        const c = f.cues[Math.max(0, f.cur)];
        this.film = null; this.program = null; this.forget();
        this.scene = { pages: [c.page], pal: Uint8Array.from([...c.pal, ...c.pal]), oam: new Uint8Array(256).fill(248), hold: 0, at: 0, wait: 0, laps: 0 };
        for (const work of this.then.splice(0)) work();
      }
      return bytes;
    }
    const out = [], runs = [];
    let time = BLANK_TIME;
    const poke = (a, d) => out.push(d.length, a & 255, a >> 8, ...d);
    const draw = (a, d) => { runs.push(d.length, a >> 8, a & 255, ...d); time -= RUN + TILE * d.length; };
    const left = () => ROOM - out.length - runs.length - 5;

    if (this.fresh) { // a known state: no program hook, normal screen settings
      poke(AT.HOOK + 1, [AT.NONE & 255, AT.NONE >> 8]);
      poke(NAMES.CTRL, [0x10, 0x1e, 0, 0]);
      this.fresh = false;
    }
    if (this.pad !== this.sentPad) { poke(NAMES.PAD, [this.pad]); this.sentPad = this.pad; }
    this.sound(poke);
    const p = this.program;
    if (p && p.step) this.upload(p, poke, out);
    else if (this.scene) this.picture(draw, poke, left, () => time);
    else if (p) p.step = 1;
    if (p?.film && p.step === 3) { this.film = new Film(p.film, this); return Uint8Array.from(out); } // the player reads what follows
    if (runs.length) poke(VBUF, [...runs, 0]);
    // A running program adds its own tiles behind ours.
    if (runs.length && p?.sent) poke(NAMES.VLEN, [runs.length]);
    out.push(0);
    return Uint8Array.from(out);
  }

  picture(draw, poke, left, time) {
    const s = this.scene, p = this.program;
    const same = (a, b) => a.every((v, i) => v === b[i]);
    const page = s.pages[s.at], done = same(page, this.nt[this.shown]) && same(s.pal, this.pal) && same(s.oam, this.oam);
    if (done) {
      if (p) { if (this.shown === 0) { p.step = 1; return; } } // programs draw on page 0, so finish there
      else {
        if (s.pages.length === 1) { s.laps = 1; return; }
        if (++s.wait < s.hold) return;
        s.wait = 0;
        if (++s.at === s.pages.length) { s.at = 0; s.laps++; }
        return this.picture(draw, poke, left, time);
      }
    } else if (s.pages.length > 1) s.wait++;
    // Paint the page nobody sees, then turn to it.
    const dest = 1 - this.shown, have = this.nt[dest];
    let clean = true;
    for (let i = 0; i < 1024; i++) {
      if (page[i] === have[i]) continue;
      let room = Math.min(left() - 6, Math.floor((time() - RUN) / TILE), 1024 - i);
      if (room < 1) { clean = false; break; }
      let end = i + 1;
      for (let j = i + 1; j < i + room && j - end < 4; j++) if (page[j] !== have[j]) end = j + 1;
      draw(0x2000 + dest * 0x400 + i, page.subarray(i, end));
      have.set(page.subarray(i, end), i);
      i = end - 1;
    }
    if (!clean) return;
    for (let i = 0; i < 256; i++) {
      if (s.oam[i] === this.oam[i]) continue;
      const room = Math.min(left() - 3, 256 - i, 128);
      if (room < 1) return;
      let end = i + 1;
      for (let j = i + 1; j < i + room && j - end < 4; j++) if (s.oam[j] !== this.oam[j]) end = j + 1;
      poke(OAM + i, s.oam.subarray(i, end));
      this.oam.set(s.oam.subarray(i, end), i);
      i = end - 1;
    }
    const ink = !same(s.pal, this.pal);
    if (left() < (ink ? 45 : 8) || time() < (ink ? RUN + 32 * TILE : 0)) return;
    if (ink) { draw(0x3f00, s.pal); this.pal.set(s.pal); }
    this.shown = dest;
    poke(NAMES.CTRL, [0x10 | dest]);
  }

  upload(p, poke, out) {
    if (p.step === 1) { // clear the program's zero page, then send its code
      p.sent = true;
      p.at ??= -240;
      while (out.length < ROOM - 30) {
        if (p.at < 0) { const n = Math.min(120, -p.at); poke(240 + p.at, new Uint8Array(n)); p.at += n; if (out.length > 100) return; continue; }
        if (p.at >= p.code.length) { p.step = 2; return; }
        const n = Math.min(ROOM - out.length - 4, p.code.length - p.at);
        poke(USER + p.at, p.code.subarray(p.at, p.at + n));
        p.at += n;
      }
    } else if (p.step === 2) {
      if (p.table) { // goes where the sprites were: turn them off first
        const i = p.put ?? -1;
        if (i < 0) { poke(NAMES.MASK, [0x0a]); p.put = 0; return; }
        if (i < p.table.bytes.length) { const n = Math.min(ROOM - out.length - 4, p.table.bytes.length - i); poke(p.table.at + i, p.table.bytes.subarray(i, i + n)); p.put += n; return; }
      }
      if (p.init !== undefined) out.push(255, p.init & 255, p.init >> 8);
      if (p.tick !== undefined) poke(AT.HOOK + 1, [p.tick & 255, p.tick >> 8]);
      p.step = 3;
    }
  }

  sound(poke) {
    const m = this.music;
    if (this.quiet) {
      poke(0x4000, [0x30, 8, 0, 0]); poke(0x4004, [0x30, 8, 0, 0]); poke(0x4008, [0x80]); poke(0x400b, [0]); poke(0x400c, [0x30]);
      poke(0x4015, [0x0f]);
      this.quiet = false;
      return;
    }
    if (!m) return;
    m.tracks.forEach((notes, c) => {
      const a = m.at[c];
      if (a.off && m.t >= a.off) { poke(0x4000 + c * 4, [c === 2 ? 0x80 : 0x30]); if (c === 2) poke(0x400b, [0]); a.off = 0; }
      if (m.t < a.end || !notes.length) return;
      if (a.i >= notes.length) { if (!m.loop) return; a.i = 0; }
      const n = notes[a.i++];
      a.end += n.frames;
      a.off = n.regs ? Math.max(m.t + 1, a.end - (n.hold ? 1 : 0)) : 0;
      if (n.regs) poke(0x4000 + c * 4, n.regs);
    });
    m.t++;
    if (!m.loop && m.at.every((a, c) => (!m.tracks[c].length || a.i >= m.tracks[c].length) && m.t > a.end)) this.play(null);
  }
}

const FPS = 39375000 / 655171, CPU = 39375000 / 22;
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Turns { bpm, pulse1: "C4:4 R:2 ...", ... } into register writes. Lengths are in sixteenth notes. */
export function compose({ bpm = 120, loop = true, pulse1 = "", pulse2 = "", triangle = "", noise = "", sustain = false }) {
  if (!(bpm >= 30 && bpm <= 400)) throw new Error("bpm must be between 30 and 400.");
  const six = FPS * 60 / bpm / 4;
  const track = (text, c) => String(text).split(/[\s|]+/).filter(Boolean).map((tok) => {
    const m = tok.match(/^([A-Ga-g][#b]?\d|[RrKkSsHh]):(\d+(?:\.\d+)?)$/);
    if (!m || !(+m[2] > 0)) throw new Error(`Cannot read the note "${tok}". Write notes as C4:4 or F#5:2, rests as R:4${c === 3 ? ", drums as K:4 S:4 H:2" : ""}.`);
    const frames = m[2] * six, name = m[1].toUpperCase();
    if (name === "R") return { frames };
    const fade = Math.max(1, Math.min(15, Math.round(frames / FPS * 16)));
    if (c === 3) {
      const d = { K: [2, 0x0e], S: [3, 0x06], H: [0, 0x02] }[name];
      if (!d) throw new Error(`The noise track plays K (kick), S (snare), H (hat) and R (rest), not "${tok}".`);
      return { frames, regs: [d[0], 0, d[1], 8] };
    }
    if (name.length < 2) throw new Error(`"${tok}" only works on the noise track.`);
    const semi = STEP[name[0]] + (m[1][1] === "#" ? 1 : m[1][1] === "b" ? -1 : 0) + 12 * +name.at(-1) - 57;
    const period = Math.round(CPU / ((c === 2 ? 32 : 16) * 440 * 2 ** (semi / 12))) - 1;
    if (period > 2047 || period < 8) throw new Error(`"${tok}" is outside this channel's range.`);
    if (c === 2) return { frames, hold: true, regs: [0xff, 0, period & 255, 8 | period >> 8] };
    return { frames, hold: true, regs: [(c ? 0x40 : 0x80) | (sustain ? 0x10 | 9 : fade), 8, period & 255, 8 | period >> 8] };
  });
  return { loop, tracks: [pulse1, pulse2, triangle, noise].map(track) };
}

export const HOLD = (fps) => Math.max(1, Math.round(FPS / fps));
export const LIMIT = USER_END - USER;
