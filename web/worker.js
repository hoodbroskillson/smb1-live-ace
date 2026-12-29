// Runs the console and feeds its controller port. The ROM stays in this worker's memory.
import { Feeder } from "./feeder.js";
import { bootstrap } from "./monitor.js";
import { recall, remember } from "./store.js";
const FRAME = 655171 / 39375; // milliseconds
let moment, key, e, rom, route, feed = new Feeder(), playing = false, skip = false, ready = false, clock = 0;
let stuck = 0, hung = false, lastReads = 0, last = [], sent = 0, waits = [];
const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`Could not load ${f} (${r.status}).`); return new Uint8Array(await r.arrayBuffer()); };
const put = (b) => { const p = e.alloc(b.length); new Uint8Array(e.memory.buffer, p, b.length).set(b); return p; };
let scratch;
const push = (b) => { new Uint8Array(e.memory.buffer, scratch, b.length).set(b); e.push(scratch, b.length); sent += b.length; };
const state = () => ({ frame: e ? e.frames() : 0, live: ready, hung, sent, pc: e ? e.pc() : 0, film: feed.film?.n || 0 });

async function load() {
  route ||= await get("route.rnm");
  const code = await get("ace.wasm");
  // A kept moment only fits the exact emulator, route and resident program that made it.
  key ||= new Uint8Array(await crypto.subtle.digest("SHA-256", await new Blob([code, route, bootstrap()]).arrayBuffer())).join();
  e = (await WebAssembly.instantiate(code)).instance.exports;
  scratch = e.alloc(1024);
  const r = put(rom), m = put(route);
  if (!e.boot(r, rom.length, m, route.length)) throw new Error("The emulator could not start this ROM.");
}
/** The console just after the takeover, from an earlier visit: the emulator's whole memory. */
function resume() {
  const more = moment.memory.length - e.memory.buffer.byteLength;
  if (more > 0) e.memory.grow(more / 65536);
  new Uint8Array(e.memory.buffer).set(moment.memory);
  ({ scratch, sent } = moment);
  ready = true; skip = false; lastReads = e.reads();
}
async function boot(fresh) {
  await load();
  moment ||= await recall("moment");
  if (moment?.key !== key) moment = undefined;
  push(bootstrap());
  ready = hung = skip = false; stuck = 0;
  feed = new Feeder();
  if (moment && !fresh) resume();
  playing = true; clock = performance.now();
}
/** Puts back the console as it was just after the takeover. */
function recover() {
  if (!e.back()) return false;
  const { music } = feed;
  feed = new Feeder(); if (music) feed.play(music);
  hung = false; stuck = 0;
  return true;
}
function step() {
  while (e.live() && e.waiting() <= feed.ahead && !hung) {
    if (!ready) {
      ready = true; e.keep();
      if (!moment) { moment = { key, scratch, sent, memory: new Uint8Array(e.memory.buffer).slice() }; remember("moment", moment); }
    }
    last = feed.packet(); push(last);
    if (!feed.ahead) break;
  }
  e.frame();
  // The NES asks for orders every frame. Silence for a second means that its program crashed.
  if (ready) { const r = e.reads(); stuck = r === lastReads ? stuck + 1 : 0; lastReads = r; if (stuck > 60 && !hung) { hung = true; postMessage({ type: "hung" }); } }
  waits = waits.filter((w) => {
    if (!(hung || (w.settle ? feed.settled && ++w.done > w.extra : --w.frames <= 0) || --w.limit <= 0)) return true;
    postMessage({ type: "done", id: w.id, ...state() });
  });
}
function show(audio) {
  const pixels = new Uint8Array(e.memory.buffer, e.pixels(), 61440).slice();
  const ram = new Uint8Array(e.memory.buffer, e.ram(), 2048).slice();
  postMessage({ type: "frame", pixels, ram, audio, packet: last, ...state() }, [pixels.buffer, ram.buffer, audio.buffer]);
  last = [];
}
setInterval(() => {
  if (!playing) return;
  try {
    const now = performance.now();
    if (skip) {
      while (skip && performance.now() < now + 40) { step(); if (e.sent() > 0) skip = false; }
      clock = performance.now();
      return show(new Float32Array(0));
    }
    if (now - clock > 250) clock = now - 50; // after a pause, do not race to catch up
    while (clock <= now) {
      step(); clock += FRAME;
      show(Float32Array.from(new Int16Array(e.memory.buffer, e.audio(), e.audio_len()), (v) => v / 32768));
    }
  } catch (x) { playing = false; postMessage({ type: "error", text: x.message }); }
}, 5);

async function check() {
  await load();
  push(bootstrap());
  const stream = await get("check.bin");
  for (let i = 0; i < stream.length; i += 1024) push(stream.subarray(i, i + 1024));
  const b = await get("expected.bin"), want = new DataView(b.buffer), n = b.length / 8, t = performance.now();
  for (let i = 0; i < n; i++) {
    e.frame();
    if (BigInt.asUintN(64, e.digest()) !== want.getBigUint64(i * 8, true)) return postMessage({ type: "checked", ok: false, frame: i });
    if (i % 100 === 0) postMessage({ type: "checking", frame: i, n });
  }
  postMessage({ type: "checked", ok: true, n, fps: Math.round(n / (performance.now() - t) * 1000) });
}
let line = Promise.resolve();
onmessage = ({ data: d }) => {
  line = line.then(async () => {
    if (d.type === "boot") { rom = d.rom; await boot(d.fresh); postMessage({ type: "ready" }); }
    if (d.type === "check") { rom = d.rom; await check(); }
    if (d.type === "play") { playing = d.on; clock = performance.now(); }
    if (d.type === "skip" && !ready) { if (moment) { resume(); clock = performance.now(); } else skip = e.sent() === 0; }
    if (d.type === "nudge") clock -= Math.max(-3, Math.min(3, (0.08 - d.ahead) * 40)); // follow the sound card's clock
    if (d.type === "pad") feed.pad = d.pad;
    if (d.type === "recover") recover();
    if (d.type === "show") feed.show(d.scene);
    if (d.type === "run") feed.run(d.program);
    if (d.type === "music") feed.play(d.music);
    if (d.type === "film") feed.screen(d.film);
    if (d.type === "wait") waits.push({ frames: 1, extra: 3, limit: 1200, done: 0, ...d });
  }).catch((x) => postMessage({ type: "error", text: x.message }));
};
