import { assemble, font } from "./asm.js";
import { NAMES, USER } from "./monitor.js";
import { compose, HOLD, LIMIT } from "./feeder.js";
import { render, sheet } from "./encode.js";
import { FPS, rehearse } from "./film.js";
import { speak } from "./speech.js";
import { load, master, measure, mouth, describe } from "./sound.js";
import { EXAMPLES } from "./examples.js";
import { recall, remember, forget } from "./store.js";
const $ = (id) => document.getElementById(id);
const SITE = "https://hoodbroskillson.github.io/smb1-live-ace/";
// On a website there is no connector, because agents run on people's own computers.
const ONLINE = !["localhost", "127.0.0.1"].includes(location.hostname);
// SHA-256 of the program and graphics, without the 16-byte file header, which differs between dumps.
const GAME = "fcb6a0ef3a20c19b356005fbb21dc8009563b1cb5a9aaebc8e9386b4a8c5912e";
const HEADER = [0x4e, 0x45, 0x53, 0x1a, 2, 1, 1, 8, 0, 0, 0, 0, 2, 0, 0, 1];
const KEYS = { KeyX: 1, KeyZ: 2, ShiftRight: 4, Enter: 8, ArrowUp: 16, ArrowDown: 32, ArrowLeft: 64, ArrowRight: 128 };
const BUTTONS = { A: 1, B: 2, Select: 4, Start: 8, Up: 16, Down: 32, Left: 64, Right: 128 };
const INKS = [[0x16, 0x27, 0x18], [0x1a, 0x30, 0x27], [0x16, 0x30, 0x27], [0x0f, 0x36, 0x17]];
// The game's own characters: tiles row by row, two across. A minus sign mirrors a tile, adding 256 turns it upside down.
const CAST = {
  mario: [0, [0x3a, 0x37, 0x4f, -0x4f]], big_mario: [0, [0x00, 0x01, 0x4c, 0x4d, 0x4a, -0x4a, 0x4b, -0x4b]],
  goomba: [3, [0x70, 0x71, 0x72, 0x73]], koopa: [1, [0xfc, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4]],
  mushroom: [2, [0x76, 0x77, 0x78, 0x79]], flower: [1, [0xd6, -0xd6, 0xd9, -0xd9]], star: [2, [0x8d, -0x8d, 0xe4, -0xe4]],
  coin: [2, [0x60, null, 0x160, null]], toad: [2, [0xcd, -0xcd, 0xce, -0xce, 0xcf, -0xcf]], peach: [2, [0x7a, 0x7b, 0xda, 0xdb, 0xd8, -0xd8]],
};
const screen = $("screen").getContext("2d"), image = screen.createImageData(256, 240), dots = new Uint32Array(image.data.buffer);
let worker, encoder, rom, chr, rgb, colors, now = { frame: 0, live: false, hung: false, sent: 0, pc: 0 }, ram = new Uint8Array(2048);
let audio, gain, soundEnd = 0, held = 0, forced = 0, playing = false, tape = null, asked = "", shown = "", jobs = 0, prompts = [], listeners = [], busy = Promise.resolve();
const waits = new Map(), encodes = new Map();

const say = (text, bad) => { if ($("status").textContent !== text) $("status").textContent = text; $("status").classList.toggle("bad", !!bad); };
const post = (m, move) => worker.postMessage(m, move || []);
const fit = (v, lo, hi, d = lo) => Number.isFinite(+v) && v !== null && v !== undefined ? Math.max(lo, Math.min(hi, Math.round(+v))) : d;

async function openRom(file) {
  if (!file) return;
  try {
    const all = new Uint8Array(await file.arrayBuffer()), body = all.length === 40976 ? all.slice(16) : all;
    const sum = body.length === 40960 && [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (sum !== GAME) return say("That file is not the right version. This needs an unmodified copy of Super Mario Bros. (World), and not in a zip.", true);
    const clean = new Uint8Array(40976); clean.set(HEADER); clean.set(body, 16);
    await begin(clean);
    remember("rom", clean);
  } catch (x) { say(x.message, true); }
}
async function begin(data) {
    rom = data; chr = rom.slice(32784);
    if (!colors) {
      const res = await fetch("palette.bin");
      if (!res.ok) throw new Error("Could not load the colour table.");
      rgb = new Uint8Array(await res.arrayBuffer());
      colors = Uint32Array.from({ length: 64 }, (_, i) => (0xff000000 | rgb[i * 3 + 2] << 16 | rgb[i * 3 + 1] << 8 | rgb[i * 3]) >>> 0);
      encoder = new Worker("encoder.js", { type: "module" });
      encoder.onmessage = ({ data }) => { const [ok, bad] = encodes.get(data.id); encodes.delete(data.id); data.error ? bad(new Error(data.error)) : ok(data); };
    }
    if (!audio) {
      audio = new AudioContext({ sampleRate: 48000 });
      const cut = new BiquadFilterNode(audio, { type: "highpass", frequency: 40 });
      gain = new GainNode(audio, { gain: 1.6 });
      cut.connect(gain).connect(audio.destination); audio.input = cut;
      // Recordings get the sound even when the page is muted.
      audio.tape = new MediaStreamAudioDestinationNode(audio, { channelCount: 1 });
      cut.connect(new GainNode(audio, { gain: 1.6 })).connect(audio.tape);
    }
    audio.resume();
    document.body.classList.add("loaded");
    audio.onstatechange = sound; sound();
    for (const b of document.querySelectorAll(".bar button, #check")) b.disabled = false;
    start();
}
/** Browsers keep a page silent until somebody clicks or types in it. */
const sound = () => { $("mute").textContent = audio.state !== "running" ? "Turn on sound" : gain.gain.value > 0 ? "Mute" : "Sound on"; };
function start(fresh) {
  worker?.terminate();
  for (const w of waits.values()) w();
  waits.clear();
  now = { frame: 0, live: false, hung: false, sent: 0, pc: 0 };
  worker = new Worker("worker.js", { type: "module" });
  worker.onerror = () => say("The emulator stopped. This page needs a recent browser with WebAssembly SIMD.", true);
  worker.onmessage = ({ data: d }) => {
    if (d.type === "error") say(d.text, true);
    if (d.type === "frame") draw(d);
    if (d.type === "done") { now = { ...now, hung: d.hung }; waits.get(d.id)?.(); waits.delete(d.id); }
    if (d.type === "ready") greet();
  };
  soundEnd = 0; setPlaying(true, true);
  $("skip").disabled = false; $("skip").textContent = "Skip to the glitch";
  say("Starting the console…");
  post({ type: "boot", rom, fresh });
}
const greet = async () => {
  const blank = new Uint8Array(1024).fill(0x24, 0, 960), put = (y, s) => blank.set(font(s), y * 32 + (32 - s.length >> 1));
  put(11, "GLITCHED!"); put(14, "THE NES IS LISTENING"); put(17, "WHAT SHOULD APPEAR");
  post({ type: "show", scene: { pages: [blank], pal: palette([0x0f, 0x30, 0x27, 0x16, 0x0f, 0x30, 0x27, 0x16, 0x0f, 0x30, 0x27, 0x16, 0x0f, 0x30, 0x27, 0x16]), oam: new Uint8Array(256).fill(248), hold: 0 } });
};
const palette = (bg) => Uint8Array.from([...bg, ...INKS.flatMap((i) => [bg[0], ...i])]);
function setPlaying(on, quiet) { playing = on; $("play").textContent = on ? "Pause" : "Play"; if (!quiet) post({ type: "play", on }); }

function draw(d) {
  now = { frame: d.frame, live: d.live, hung: d.hung, sent: d.sent, pc: d.pc, film: d.film }; ram = d.ram;
  for (let i = 0; i < dots.length; i++) dots[i] = colors[d.pixels[i]];
  screen.putImageData(image, 0, 0);
  if (tape) tape.drawImage($("screen"), 0, 0, tape.canvas.width, tape.canvas.height);
  if (d.audio.length && audio.state === "running") {
    const b = audio.createBuffer(1, d.audio.length, 48000);
    b.copyToChannel(d.audio, 0);
    const s = new AudioBufferSourceNode(audio, { buffer: b });
    s.connect(audio.input);
    const ahead = soundEnd - audio.currentTime;
    if (ahead < 0 || ahead > 0.4) soundEnd = audio.currentTime + 0.06;
    s.start(soundEnd); soundEnd += b.duration;
    if (d.frame % 10 === 0) post({ type: "nudge", ahead: soundEnd - audio.currentTime });
  }
  document.body.classList.toggle("live", d.live);
  if (d.frame > 3496) { $("skip").disabled = true; $("skip").textContent = "Skip to the glitch"; }
  $("done").style.width = `${Math.min(100, d.live ? 100 : d.frame / 35.4)}%`;
  if (d.packet.length > 1) {
    $("bytes").textContent = [...d.packet].map((b) => b.toString(16).padStart(2, "0")).join(" ");
    $("sent").textContent = String(d.sent).padStart(6, "0");
  }
  $("pc").textContent = `$${d.pc.toString(16).toUpperCase().padStart(4, "0")}`;
  $("who").textContent = d.pc < 0x2000 ? "Our code" : "The game";
  $("world").textContent = d.live ? "1-2" : `${ram[0x75f] + 1}-${ram[0x75c] + 1}`;
  if (d.hung) say("The program crashed. The next request starts it fresh.", true);
  else if (d.film) say("Show time. Sound and pictures go in through the controller port.");
  else say(d.live ? ONLINE ? "Glitched. The game now runs our code. Try an example." : "Glitched. Ask your agent for anything, or try an example." : d.frame > 3440 ? "Glitch triggered. Sending code in through the controller." : "Playing a recorded run to the glitch in World 1-2.");
}
const setPad = () => worker && post({ type: "pad", pad: now.live ? held | forced : 0 });

// ---- What the agent can do ----
const text = (t, isError) => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) });
const wait = (o) => new Promise((ok) => { const id = Math.random(); waits.set(id, ok); post({ type: "wait", id, ...o }); });
function picture(canvas) { return { type: "image", mimeType: "image/png", data: canvas.toDataURL("image/png").split(",")[1] }; }
function shot(note, isError) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 480;
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage($("screen"), 0, 0, 512, 480);
  return { content: [{ type: "text", text: note }, picture(c)], ...(isError && { isError: true }) };
}
const CRASH = "Your program crashed: the NES stopped asking for input. The next call starts again from just after the takeover. Check for endless loops, a missing RTS, or writes outside your memory.";
function paint(source) {
  const doc = new DOMParser().parseFromString(source, "image/svg+xml"), svg = doc.documentElement;
  if (doc.querySelector("parsererror") || svg.localName !== "svg") throw new Error("The SVG is not valid XML: " + (doc.querySelector("parsererror")?.textContent || "it has no <svg> root").slice(0, 200));
  if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", `0 0 ${parseFloat(svg.getAttribute("width")) || 256} ${parseFloat(svg.getAttribute("height")) || 240}`);
  if (!svg.getAttribute("shape-rendering")) svg.setAttribute("shape-rendering", "crispEdges"); // no in-between colours at edges
  svg.setAttribute("width", 256); svg.setAttribute("height", 240);
  if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" }));
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = 256; c.height = 240;
      const g = c.getContext("2d"); g.fillRect(0, 0, 256, 240); g.drawImage(img, 0, 0, 256, 240);
      ok(g.getImageData(0, 0, 256, 240).data);
    };
    img.onerror = () => bad(new Error("The browser could not draw this SVG."));
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}
function sprites(list) {
  const oam = new Uint8Array(256).fill(248);
  let n = 0;
  for (const s of list) {
    let parts = [[s.tile, 0, 0]], ink = 0;
    if (s.name) {
      const c = CAST[String(s.name).toLowerCase()];
      if (!c) throw new Error(`There is no sprite called "${s.name}". Use one of: ${Object.keys(CAST).join(", ")}.`);
      ink = c[0];
      parts = c[1].map((t, i) => [t, (i & 1) * 8, (i >> 1) * 8]).filter((p) => p[0] !== null);
    } else if (!Number.isInteger(s.tile)) throw new Error("Every sprite needs a name or a tile.");
    for (const [t, dx, dy] of parts) {
      if (n === 64) throw new Error("That is more than 64 sprite tiles.");
      const x = fit(s.x, 0, 255) + (s.flip_x && parts.length > 1 ? 8 - dx : dx), y = fit(s.y, 1, 239) + dy;
      if (x < 256 && y < 240) oam.set([y - 1, Math.abs(t) & 255, fit(s.palette, 0, 3, ink) | (s.behind ? 32 : 0) | (!!s.flip_x !== t < 0 ? 64 : 0) | (!!s.flip_y !== Math.abs(t) > 255 ? 128 : 0), x], n++ * 4);
    }
  }
  return oam;
}
const convert = (pictures, lines, color) => new Promise((ok, bad) => { const id = Math.random(); encodes.set(id, [ok, bad]); encoder.postMessage({ id, pictures, chr, rgb, text: lines, textColor: color === undefined ? undefined : fit(color, 0, 63) }); });
const rows = (list) => (list || []).map((t) => ({ x: fit(t.x, 0, 31), y: fit(t.y, 0, 29), tiles: font(String(t.text)).slice(0, 32 - fit(t.x, 0, 31)) }));
const CAPTION = 26; // the row for captions
/** Turns a show from an agent into tile maps with times. */
async function plan(a) {
  const named = Object.entries(a.pictures || {}).map(([name, p]) => ({ name, ...(typeof p === "string" ? { svg: p } : p) })), list = a.timeline;
  if (!named.length || named.length > 96) throw new Error("Give 1 to 96 pictures.");
  if (!Array.isArray(list) || !list.length || list.length > 1000) throw new Error("The timeline needs 1 to 1,000 entries.");
  const beat = 60 / fit(a.bpm * 1000, 30000, 400000, 120000) * 1000, zero = +a.first_beat || 0;
  const steps = list.map((e, i) => {
    const at = e.beat !== undefined ? zero + e.beat * beat : e.at ?? (i ? NaN : 0);
    if (!Number.isFinite(+at)) throw new Error(`Timeline entry ${i + 1} needs "at" (seconds) or "beat".`);
    return { ...e, at: Math.max(0, +at) };
  }).sort((p, q) => p.at - q.at);
  steps[0].at = 0;
  const lines = a.voice || [];
  if (!Array.isArray(lines) || lines.length > 200) throw new Error("voice needs a list of up to 200 lines.");
  if (a.audio && (lines.length || a.music)) throw new Error("A show has either a recording (audio) or the NES's own voice and music (voice, music), not both: a recording takes up the whole controller port.");
  const own = lines.length || a.music ? speak(lines.map((l, i) => {
    const at = l.beat !== undefined ? zero + l.beat * beat : l.at;
    if (!Number.isFinite(+at) || at < 0) throw new Error(`Voice line ${i + 1} needs "at" (seconds) or "beat".`);
    return { ...l, at: +at };
  }).sort((p, q) => p.at - q.at), a.music && { bpm: a.bpm, ...a.music }, Math.min(300, +a.seconds || 0), steps.at(-1).at + (lines.length ? 1 : 4)) : null;
  const heard = a.audio ? await load(a.audio) : null, m = own ? own.heard : heard && await measure(heard);
  const seconds = own ? own.frames / FPS : Math.min(300, +a.seconds || (m ? m.seconds : steps.at(-1).at + 4));
  const captions = steps.some((s) => s.caption), groups = new Map();
  for (const p of named) { // pictures of one scene share their colours, so little has to be sent between them
    const key = JSON.stringify([p.scene ?? p.name, p.text, p.text_color]);
    groups.set(key, [...groups.get(key) || [], p]);
  }
  const drawn = {};
  for (const group of groups.values()) {
    const pictures = [];
    for (const p of group) try { pictures.push(await paint(String(p.svg))); } catch (x) { throw new Error(`Picture "${p.name}": ${x.message}`); }
    const r = await convert(pictures, [...rows(group[0].text), ...(captions ? [{ x: 0, y: CAPTION, tiles: Array(32).fill(0x24) }] : [])], group[0].text_color);
    group.forEach((p, i) => { drawn[p.name] = { page: r.pages[i], pal: r.pal, with: new Map() }; });
  }
  const look = (name, caption) => {
    const d = drawn[name];
    if (!d) throw new Error(`The timeline shows "${name}", but there is no picture with that name.`);
    if (!caption) return d;
    if (!d.with.has(caption)) { const page = d.page.slice(), t = font(caption).slice(0, 32); page.set(t, CAPTION * 32 + (32 - t.length >> 1)); d.with.set(caption, { page, pal: d.pal }); }
    return d.with.get(caption);
  };
  const cues = [];
  let names = [], by = "";
  steps.forEach((s, i) => {
    if (s.show !== undefined) { names = [s.show].flat().map(String); by = s.by || (names.length > 1 ? "beat" : ""); }
    if (!names.length) throw new Error("The first timeline entry needs a picture in show.");
    const caption = String(s.caption || "").trim(), end = Math.min(seconds, steps[i + 1]?.at ?? seconds);
    const pick = (t) => names[by === "voice" && m ? mouth(m, t, names.length) : names.length > 1 ? ((Math.floor((t - zero) / beat * (+s.per_beat || 1) + 1e-6) % names.length) + names.length) % names.length : 0];
    let was = pick(s.at);
    cues.push({ frame: Math.round(s.at * FPS), ...look(was, caption), cut: true, shake: !!s.shake, at: s.at });
    if (names.length > 1) for (let f = Math.round(s.at * FPS) + 1; f < end * FPS; f++) {
      const n = pick(f / FPS);
      if (n !== was && (by !== "voice" || f - cues.at(-1).frame >= 4)) { cues.push({ frame: f, ...look(n, caption) }); was = n; }
    }
  });
  const ready = heard ? await master(heard) : { sound: new Float32Array(1), rate: 24000 };
  return { cues: cues.map(({ frame, page, pal, cut, shake, at }) => ({ frame, page, pal, cut, shake, at })), ...ready, frames: Math.round(seconds * FPS), talk: own?.talk, notes: own?.notes || [] };
}
/** Every picture of a show on one sheet, with the time when it first appears. */
function storyboard(film) {
  const seen = new Set(), cuts = film.cues.filter((c) => !seen.has(c.page) && seen.add(c.page)), n = Math.min(48, cuts.length), some = Array.from({ length: n }, (_, i) => cuts[Math.floor(i * cuts.length / n)]);
  const c = document.createElement("canvas"), wide = Math.min(4, n), g = c.getContext("2d"), one = document.createElement("canvas"); one.width = 256; one.height = 240;
  c.width = wide * 264; c.height = Math.ceil(n / wide) * 262; g.fillStyle = "#223"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#fff"; g.font = "13px monospace";
  some.forEach((s, i) => { const x = i % wide * 264 + 4, y = Math.floor(i / wide) * 262; one.getContext("2d").putImageData(new ImageData(render(s.page, s.pal, chr, rgb), 256, 240), 0, 0); g.drawImage(one, x, y + 18); g.fillText(`${(s.frame / FPS).toFixed(2)} s`, x, y + 13); });
  return picture(c);
}
let film = null; // the last show, to record it
const TOOLS = {
  async hear(a) { return text(describe(await measure(await load(a.audio)))); },
  async play_show(a) {
    const f = await plan(a), r = rehearse(f);
    if (!a.preview) { film = f; post({ type: "film", film: f }); await wait({ settle: true, limit: 900 }); }
    const notes = [`${(f.frames / FPS).toFixed(1)} seconds, ${r.cuts} cuts.`, r.late > 2 ? `Some cuts arrive up to ${r.late} frames late: leave more time between them, or make the pictures more alike.` : "Every cut is on time.", r.skipped + r.missed ? `${r.skipped + r.missed} small changes were left out to keep up.` : "", ...f.notes];
    return { content: [{ type: "text", text: `${a.preview ? "Not played yet. " : "Playing on the NES now, with sound. "}${notes.filter(Boolean).join(" ")} The sheet shows the pictures, up to 48, exactly as the NES draws them.` }, storyboard(f)] };
  },
  async draw(a) {
    const list = [a.svg].flat();
    if (!list.length || list.length > 24) throw new Error("Give 1 to 24 SVGs.");
    const lines = rows(a.text);
    const oam = sprites(a.sprites || []), pictures = [];
    for (const s of list) pictures.push(await paint(String(s)));
    const r = await convert(pictures, lines, a.text_color);
    post({ type: "show", scene: { pages: r.pages, pal: palette(r.pal), oam, hold: HOLD(Math.max(0.2, Math.min(30, +a.fps || 5))) } });
    await wait({ settle: true });
    return shot(list.length > 1 ? `The ${list.length}-frame animation is playing. This is one frame of it.` : "This is on the NES now.");
  },
  async run_6502(a) {
    const { code, labels } = assemble(String(a.source), USER, NAMES);
    if (code.length > LIMIT) throw new Error(`The program is ${code.length} bytes. The limit is ${LIMIT}.`);
    if (labels.TICK === undefined && labels.INIT === undefined) throw new Error("The program needs a tick: label (called every frame) or an init: label (called once).");
    post({ type: "run", program: { code, init: labels.INIT, tick: labels.TICK } });
    await wait({ settle: true, extra: 90 });
    return now.hung ? shot(CRASH, true) : shot(`Running: ${code.length} of ${LIMIT} bytes used. This is the screen after about 1.5 seconds.`);
  },
  async play_music(a) {
    const on = ["pulse1", "pulse2", "triangle", "noise"].some((k) => a[k]);
    post({ type: "music", music: on ? compose(a) : null });
    return text(on ? "Playing." : "Music stopped.");
  },
  async press_buttons(a) {
    forced = [a.buttons].flat().reduce((v, b) => { if (!BUTTONS[b]) throw new Error(`Unknown button "${b}".`); return v | BUTTONS[b]; }, 0);
    setPad();
    await wait({ frames: fit(a.frames, 1, 600), limit: 700 });
    const s = shot(now.hung ? CRASH : "The screen at the end of the press.", now.hung);
    forced = 0; setPad();
    return s;
  },
  async screenshot() { return shot(now.hung ? CRASH : `Frame ${now.frame}.`, now.hung); },
  async read_memory(a) {
    const at = fit(a.address, 0, 2047), d = [...ram.slice(at, at + fit(a.length, 1, 256))], rows = [];
    for (let i = 0; i < d.length; i += 16) rows.push(`$${(at + i).toString(16).padStart(4, "0")}: ${d.slice(i, i + 16).map((b) => b.toString(16).padStart(2, "0")).join(" ")}`);
    return text(rows.join("\n"));
  },
  async show_tiles() {
    const s = sheet(chr), small = document.createElement("canvas"); small.width = s.width; small.height = s.height;
    small.getContext("2d").putImageData(new ImageData(s.data, s.width, s.height), 0, 0);
    const c = document.createElement("canvas"); c.width = 1000; c.height = 500;
    const g = c.getContext("2d"); g.fillStyle = "#223"; g.fillRect(0, 0, 1000, 500); g.imageSmoothingEnabled = false; g.font = "13px monospace"; g.fillStyle = "#fff";
    for (let t = 0; t < 512; t++) g.drawImage(small, (t >> 8) * 128 + (t & 15) * 8, (t >> 4 & 15) * 8, 8, 8, 28 + (t >> 8) * 496 + (t & 15) * 29, 24 + (t >> 4 & 15) * 29, 26, 26);
    for (let p = 0; p < 2; p++) for (let i = 0; i < 16; i++) { const h = i.toString(16).toUpperCase(); g.fillText(h, 37 + p * 496 + i * 29, 16); g.fillText(h, 10 + p * 496, 42 + i * 29); }
    return { content: [{ type: "text", text: "Tile number = row then column, in hex. Left: sprite tiles. Right: background tiles." }, picture(c)] };
  },
};
async function status(a) {
  await opened; // a ROM kept from an earlier visit may still be loading
  if (a.skip && rom && !now.live) post({ type: "skip" });
  for (const end = Date.now() + fit(a.wait_seconds, 0, 50, 0) * 1000; !now.live && Date.now() < end;) await new Promise((r) => setTimeout(r, 200));
  if (!rom) return text("The page is open, but the user still has to drop their own Super Mario Bros. (World) .nes file on it.");
  if (!playing) return text("The user has paused the console.");
  if (!now.live) return text(`The recorded run is on its way to the glitch, about ${Math.ceil((3540 - now.frame) / 60)} seconds to go. Call status with wait_seconds.`);
  return text(now.hung ? CRASH : "Ready. The takeover has happened and the NES is listening.", now.hung);
}
/** Runs one tool at a time, so that two requests cannot mix. */
function use(name, args) {
  const turn = busy.then(() => { if (now.hung && name !== "read_memory" && name !== "screenshot") { post({ type: "recover" }); now.hung = false; } return TOOLS[name](args); });
  busy = turn.catch(() => {});
  return turn;
}
async function handle({ id, name, args }) {
  let result;
  jobs++; document.body.classList.add("working");
  const entry = note(name, args);
  try {
    if (name === "status") result = await status(args);
    else if (name === "wait_for_prompt") result = await listen();
    else if (!TOOLS[name]) result = text(`This page has no tool called ${name}.`, true);
    else {
      const ready = await status({});
      if (!now.live || !playing) result = { ...ready, isError: true };
      else {
        result = await use(name, args);
        if (["draw", "run_6502", "play_show"].includes(name) && !args.preview) { shown = ""; pick(); if (name !== "play_show") film = null; }
      }
    }
  } catch (x) { result = text(x.message, true); }
  entry.classList.add(result.isError ? "failed" : "finished");
  if (!--jobs) document.body.classList.remove("working");
  await fetch("/result", { method: "POST", headers: { "x-ace": "1" }, body: JSON.stringify({ id, result }) }).catch(() => {});
}
const DOES = { hear: () => "Listening to a recording", play_show: (a) => a.preview ? "Preparing a show" : "Playing a show with sound", draw: (a) => [a.svg].flat().length > 1 ? `Drawing ${a.svg.length} animation frames` : "Drawing a picture", run_6502: () => "Sending in its own 6502 program", play_music: () => "Playing music", press_buttons: (a) => `Pressing ${[a.buttons].flat().join(" + ")}`, screenshot: () => "Looking at the screen", show_tiles: () => "Looking through the cartridge's tiles", read_memory: () => "Reading memory", wait_for_prompt: () => "Listening for prompts from this page", status: () => "Checking in" };
function note(name, args) {
  const li = document.createElement("li");
  li.textContent = DOES[name]?.(args) || name;
  if (name === "status" || name === "wait_for_prompt") { const top = $("log").firstChild; if (top?.textContent === li.textContent) return top; }
  $("log").prepend(li);
  while ($("log").children.length > 6) $("log").lastChild.remove();
  return li;
}
function listen() {
  if (prompts.length) return Promise.resolve(text(prompts.shift()));
  return new Promise((ok) => {
    const mine = (p) => { clearTimeout(t); listeners = listeners.filter((l) => l !== mine); hint(); ok(text(p)); };
    const t = setTimeout(() => mine("Nobody has typed a prompt yet. Call wait_for_prompt again to keep listening."), 50000);
    listeners.push(mine); hint();
  });
}
const hint = () => { $("hint").textContent = listeners.length ? "Your agent is listening." : prompts.length ? "Waiting for your agent to pick this up." : "Tell your agent: “listen for prompts from the page”. Or just prompt it where you normally do."; };
$("ask").onsubmit = (ev) => {
  ev.preventDefault();
  const p = $("prompt").value.trim();
  if (!p) return;
  $("prompt").value = ""; asked = p;
  listeners.length ? listeners[0](p) : prompts.push(p);
  hint();
};

// ---- Link to the connector ----
let last = null; // the agent that was here before, and when
const connection = (state, who) => {
  if (state === "page" && last) state = "was";
  document.body.dataset.link = state;
  const ago = last && Math.round((Date.now() - last.at) / 60000);
  $("agent").textContent = { online: "Want your own AI to do this?", off: "The connector is not running", page: "Connect your AI agent", agent: `${who} is connected`, was: `${last?.name} was here ${ago < 1 ? "just now" : ago === 1 ? "a minute ago" : ago < 90 ? `${ago} minutes ago` : "earlier"}`, replaced: "This page is open in another tab" }[state];
  const again = state === "was";
  if ($("connect").classList.toggle("again", again) !== !$("connect").open) $("connect").open = !again;
};
if (ONLINE) { document.body.classList.add("isonline"); connection("online"); }
else {
  const link = new EventSource("/events");
  link.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.type === "agent") { last = m.last; connection(m.name ? "agent" : "page", m.name); }
    if (m.type === "path") for (const k of ["run", "manual"]) for (const e of document.querySelectorAll("." + k)) e.textContent = m[k];
    if (m.type === "call") handle(m);
    if (m.type === "replaced") { link.close(); connection("replaced"); }
  };
  link.onerror = () => connection("off");
  setInterval(() => { if (document.body.dataset.link === "was" && !$("connect").open) connection("page"); }, 30000);
}

// ---- Copy buttons ----
for (const b of document.querySelectorAll(".copy")) b.onclick = async () => {
  const label = b.dataset.label ||= b.textContent;
  try { await navigator.clipboard.writeText(b.previousElementSibling.textContent); b.textContent = "Copied"; }
  catch { getSelection().selectAllChildren(b.previousElementSibling); b.textContent = "Selected, now press Ctrl+C"; }
  setTimeout(() => { b.textContent = label; }, 2500);
};

// ---- Examples ----
let chosen = null;
const pick = (x) => { for (const b of $("examples").children) b.classList.toggle("on", b.x === x); };
async function example(x) {
  chosen = x;
  pick(x);
  if (!playing) setPlaying(true);
  try {
    if (!now.live) await status({ skip: true, wait_seconds: 50 });
    if (chosen !== x || !now.live) return;
    chosen = null;
    shown = x.name; film = null;
    for (const [name, args] of x.steps) { const r = await use(name, args); if (r.isError) throw new Error(r.content[0].text); }
  } catch (err) { say(err.message, true); }
}
for (const x of EXAMPLES) { const b = document.createElement("button"); b.x = x; b.textContent = x.name; const s = document.createElement("span"); s.textContent = x.doing; b.append(s); b.onclick = () => example(x); $("examples").append(b); }

// ---- Sharing. X links can only carry text, so the video or picture is saved for the user to attach. ----
const saved = (t) => { $("saved").textContent = t; };
const copy = (canvas) => { canvas.width = 768; canvas.height = 720; const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage($("screen"), 0, 0, 768, 720); return g; };
function save(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// X takes MP4 with H.264 and AAC, and not WebM.
const FILM = ["avc1.4D401F", "avc1.42E01F", "avc1.640028"].map((v) => `video/mp4;codecs=${v},mp4a.40.2`).find((t) => window.MediaRecorder?.isTypeSupported(t));
$("share").onclick = () => {
  const open = $("sharing").hidden; $("sharing").hidden = !open; $("share").setAttribute("aria-expanded", open);
  if (!open) return;
  const what = asked.length > 80 ? asked.slice(0, 79) + "…" : asked;
  $("post").value = `${shown ? `"${shown}" is running` : what ? `I asked my AI agent for "${what}" and it appeared` : ONLINE ? "I'm running new code" : "My AI agent is running its own code"} live inside Super Mario Bros., through the World 1-2 glitch.\n\nBy @LazyChillZone. Try it: ${SITE}`;
  $("clip").textContent = film ? "Save the whole show" : "Save 10-second video";
  if (!FILM) { $("clip").disabled = true; saved("This browser cannot save a video that X accepts. Save a picture, or use a current Chrome or Edge for video. Nothing is posted until you press Post on X."); }
  $("post").focus(); $("post").setSelectionRange(0, 0); $("post").scrollTop = 0;
};
$("tox").onclick = () => { $("tox").href = `https://x.com/intent/post?text=${encodeURIComponent($("post").value)}`; };
$("still").onclick = () => copy(document.createElement("canvas")).canvas.toBlob((b) => { save(b, "smb1-live-ace.png"); saved("Picture saved to your downloads. Open X and add it to your post."); });
$("clip").onclick = async () => {
  const show = film;
  $("clip").disabled = true;
  if (!playing) setPlaying(true);
  let stream;
  try {
    await audio.resume();
    tape = copy(document.createElement("canvas"));
    stream = tape.canvas.captureStream(30);
    const recorder = new MediaRecorder(new MediaStream([...stream.getTracks(), ...audio.tape.stream.getTracks()]), { mimeType: FILM, videoBitsPerSecond: 5e6, audioBitsPerSecond: 128000 });
    const parts = [];
    recorder.ondataavailable = (ev) => parts.push(ev.data);
    const over = new Promise((ok, bad) => { recorder.onstop = ok; recorder.onerror = (ev) => bad(ev.error || new Error("The recorder stopped.")); });
    const seconds = show ? Math.ceil(show.frames / FPS) + 1 : 10;
    if (show) { post({ type: "film", film: show }); await wait({ settle: true, limit: 900 }); }
    recorder.start();
    for (let s = seconds; s && recorder.state === "recording"; s--) { saved(`Recording, ${s} seconds left…`); await Promise.race([new Promise((ok) => setTimeout(ok, 1000)), over]); }
    if (recorder.state === "recording") recorder.stop();
    await over;
    save(new Blob(parts, { type: "video/mp4" }), "smb1-live-ace.mp4");
    saved(`Video saved to your downloads. Open X and add it to your post.${seconds > 140 ? " It is longer than 2:20, the limit for free X accounts." : ""}`);
  } catch (x) { saved(`The video could not be recorded: ${x.message}`); }
  finally { tape = null; stream?.getTracks().forEach((t) => t.stop()); $("clip").disabled = false; }
};

// ---- Controls ----
const typing = (ev) => /^(INPUT|TEXTAREA)$/.test(ev.target.tagName);
addEventListener("keydown", (ev) => {
  const bit = KEYS[ev.code];
  if (!bit || !now.live || typing(ev) || ev.ctrlKey || ev.metaKey || ev.altKey || (ev.code === "Enter" && ev.target.tagName === "BUTTON")) return;
  ev.preventDefault(); held |= bit; setPad();
});
addEventListener("keyup", (ev) => { if (KEYS[ev.code] & held) { held &= ~KEYS[ev.code]; setPad(); } });
addEventListener("blur", () => { held = 0; setPad(); });
for (const b of document.querySelectorAll("[data-pad]")) {
  b.onpointerdown = (ev) => { ev.preventDefault(); held |= +b.dataset.pad; setPad(); };
  b.onpointerup = b.onpointerleave = b.onpointercancel = () => { held &= ~b.dataset.pad; setPad(); };
}
$("rom").onchange = (ev) => { openRom(ev.target.files[0]); ev.target.value = ""; };
addEventListener("dragover", (ev) => { ev.preventDefault(); document.body.classList.add("over"); });
addEventListener("dragleave", (ev) => { if (!ev.relatedTarget) document.body.classList.remove("over"); });
addEventListener("drop", (ev) => { ev.preventDefault(); document.body.classList.remove("over"); openRom(ev.dataTransfer.files[0]); });
$("play").onclick = () => setPlaying(!playing);
$("skip").onclick = () => { setPlaying(true); post({ type: "skip" }); $("skip").disabled = true; $("skip").textContent = "Skipping…"; };
$("again").onclick = () => start(true);
$("forget").onclick = async () => { await forget().catch(() => {}); location.reload(); };
let silent = false;
addEventListener("pointerdown", () => { silent = audio?.state === "suspended"; audio?.resume(); }, true);
addEventListener("keydown", () => { silent = audio?.state === "suspended"; audio?.resume(); }, true);
$("mute").onclick = () => { if (silent) silent = false; else gain.gain.value = gain.gain.value > 0 ? 0 : 1.6; sound(); };
$("check").onclick = () => {
  setPlaying(false); $("check").disabled = true;
  const w = new Worker("worker.js", { type: "module" });
  const end = (t) => { $("result").textContent = t; $("check").disabled = false; w.terminate(); };
  w.onerror = () => end("The check could not run in this browser.");
  w.onmessage = ({ data: d }) => {
    if (d.type === "checking") $("result").textContent = `Checking frame ${d.frame} of ${d.n}…`;
    if (d.type === "error") end(d.text);
    if (d.type === "checked") end(d.ok ? `All ${d.n} frames match the native emulator, at ${d.fps} frames per second. The NES needs 60.` : `First difference at frame ${d.frame}. Please report this with your browser and device.`);
  };
  w.postMessage({ type: "check", rom });
};
hint();
const opened = recall("rom").then((kept) => { if (kept && !rom) return begin(kept); }).catch((x) => say(x.message, true));
