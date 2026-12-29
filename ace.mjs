#!/usr/bin/env node
// Connects an AI agent to the page. No packages needed. AGENTS.md explains how an agent uses this.
//   node ace.mjs                      in a terminal: run the page and open it. From an agent: MCP server on stdin/stdout.
//   node ace.mjs open                 run the page in the background and open it
//   node ace.mjs stop                 stop the page that "open" or "serve" started
//   node ace.mjs serve                run the page, do not open it
//   node ace.mjs call TOOL key=value  one tool call from a shell. "call draw @file.json" reads the arguments from a file.
//   node ace.mjs setup claude         connect Claude Code for good; "setup chatgpt" connects ChatGPT and Codex
import { createServer } from "node:http";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const PORT = +(process.env.ACE_PORT || 8791), URL_ = `http://localhost:${PORT}`;
// npx runs from a cache that can be emptied, so "setup" puts a copy in the home folder for agents to use.
const HERE = fileURLToPath(import.meta.url), CACHED = /[\\/]_npx[\\/]/.test(HERE), HOME = join(homedir(), ".smb1-live-ace");
const SELF = (CACHED ? join(HOME, "ace.mjs") : HERE).replaceAll("\\", "/"), RUN = CACHED ? "npx --allow-git=root github:hoodbroskillson/smb1-live-ace" : `node "${SELF}"`;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", wasm: "application/wasm", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png", gif: "image/gif", ttf: "font/ttf" };

const GUIDE = `You are drawing on a real, unmodified Super Mario Bros. running in an emulated NES. A glitch in World 1-2 let a small
resident program into its RAM. Everything you send arrives through the controller port, about 130 bytes per frame.

WHAT IT CAN SHOW
- One 256x240 picture made of 32x30 tiles of 8x8 pixels, taken from the game's own 256 background tiles. No new tiles can be made.
- One backdrop colour plus four sets of three colours. Every 16x16 area uses one set.
- 64 sprites of 8x8 pixels, at most 8 on a line. A full new picture takes about 10 frames to send (0.17 s).
draw converts SVG to this for you. What works: big bold shapes, flat strong colours, few colours close together, dark outlines
4+ pixels wide, details of 8+ pixels. Shapes on the 8-pixel grid stay clean; in animations, move them 8 pixels at a time.
Up to 24 frames; big changes between frames limit the speed to about 6 per second. The text option counts in tiles, not pixels. Thin lines, gradients and SVG <text> turn to mush: use the text option for words, on a plain background.
The outer 8 pixels are hidden on many TVs. The NES hides sprites past the 8th on a line; two-tile-wide characters count twice.

WHICH TOOL
- A picture or a short looping animation: draw. Look at the image it returns and improve it if it does not read well.
- Something that reacts to the buttons, moves smoothly or runs on its own: run_6502. It keeps the last picture as background.
- Sound: play_music. Notes look like C4:4; the noise track takes only K (kick), S (snare), H (hat) and R (rest), such as K:2 H:2. It keeps playing across draw and run_6502.

run_6502
- Your code is assembled to $0300 and may use $0300-$06FF (1,024 bytes) and zero page $00-$EF, which starts at 0.
- Label "init:" is called once (optional). Label "tick:" is called every frame. End both with RTS. Never loop forever.
- A frame has about 24,000 CPU cycles for you. If tick takes longer, frames are skipped, but nothing breaks.
- Do not write $2000-$2007, $4014 or $4016. Use these names instead:
  JSR SETTILE   A = tile, X = column 0-31, Y = row 0-29. Changes X and A. About 20 per frame, further ones are skipped.
  JSR RAND      A = pseudo-random number. SEED is its state.
  PAD           buttons held: A=1 B=2 Select=4 Start=8 Up=16 Down=32 Left=64 Right=128
  FRAME         goes up by 1 every frame
  OAM           $0200, 64 sprites of 4 bytes: y-1, tile, attributes, x. y=$F8 hides one. Attributes: 0-3 palette, 5 behind, 6 flip x, 7 flip y
  SCROLLX SCROLLY CTRL MASK    copies of the PPU registers, applied every frame. The picture is on page 0; page 1 holds leftovers.
  JSR VPUT      adds A to the drawing list: count, address high, address low, data. At most 100 bytes per frame. For palettes ($3F00) and runs.
- Sound registers $4000-$400F are free to use if play_music is off.
- Syntax: LABEL: OP operand ; comment. NAME = value. $hex %binary 'c' < > + - * / & | << >>. .byte .word .res n .text "HELLO" (font tiles).
- Font tiles: 0-9 = $00-$09, A-Z = $0A-$23, blank = $24, solid colour 1/2/3 = $25/$26/$27, - = $28, x = $29, ! = $2B, . = $AF.
Example, a goomba you can walk around:
  XPOS = $10
  init: LDX #0
  fill: LDA data,X
        STA OAM,X
        INX
        CPX #16
        BNE fill
        LDA #100
        STA XPOS
        RTS
  tick: LDA PAD
        AND #$80
        BEQ left
        INC XPOS
  left: LDA PAD
        AND #$40
        BEQ place
        DEC XPOS
  place: LDA XPOS
        STA OAM+3
        STA OAM+11
        CLC
        ADC #8
        STA OAM+7
        STA OAM+15
        RTS
  data: .byte 159,$70,3,0, 159,$71,3,0, 167,$72,3,0, 167,$73,3,0

If a program crashes, the next call starts again from the moment after the takeover. Check your program with press_buttons and screenshot.`;

const int = (description, minimum, maximum) => ({ type: "integer", description, minimum, maximum });
const str = (description) => ({ type: "string", description });
const TOOLS = [
  { name: "guide", description: "How to draw, animate, play music and run your own 6502 code on this NES. Read this first.", inputSchema: { type: "object", properties: {} } },
  { name: "status", description: "Is the page open, and has the glitch run happened yet? With wait_seconds it waits until the NES is ready for you.", inputSchema: { type: "object", properties: { wait_seconds: int("Wait at most this long for the NES to be ready.", 0, 50), skip: { type: "boolean", description: "Fast-forward the recorded run to the glitch. Only if the user does not want to watch it." } } } },
  { name: "draw", description: "Show a picture or animation on the NES, live. Give one SVG, or several for a looping animation. Returns what the NES shows; look at it and improve it if needed.", inputSchema: { type: "object", properties: {
    svg: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 24, description: "Complete SVG documents, 256x240. Several are played as animation frames. Embedded data: images work, links to other files do not." },
    fps: { type: "number", minimum: 0.2, maximum: 30, description: "Animation frames per second, default 5. Large changes between frames limit it to about 6; small ones can be faster." },
    text: { type: "array", maxItems: 40, description: "Lines in the game's own font, on top of the picture. Letters, digits, space and - . ! only.", items: { type: "object", properties: { x: int("Column", 0, 31), y: int("Row", 0, 29), text: str("The line") }, required: ["x", "y", "text"] } },
    text_color: int("NES colour number for text (default white or black, whichever is readable)", 0, 63),
    sprites: { type: "array", maxItems: 64, description: "Game sprites on top of the picture.", items: { type: "object", properties: { name: str("mario, big_mario, goomba, koopa, mushroom, flower, star, coin, toad or peach"), tile: int("Or one 8x8 sprite tile, see show_tiles", 0, 255), x: int("Left", 0, 255), y: int("Top", 1, 239), palette: int("0 red/Mario, 1 green, 2 orange, 3 brown", 0, 3), flip_x: { type: "boolean" }, flip_y: { type: "boolean" }, behind: { type: "boolean" } }, required: ["x", "y"] } },
  }, required: ["svg"] } },
  { name: "run_6502", description: "Assemble 6502 code, send it into the NES through the controller port and run it live. For games and anything that moves or reacts to buttons. See guide for the rules. Keeps the current picture as background.", inputSchema: { type: "object", properties: { source: str("Assembly source with a tick: label, called every frame, and an optional init: label") }, required: ["source"] } },
  { name: "play_music", description: "Play music on the NES sound chip. Notes are NOTE+OCTAVE:LENGTH in sixteenths, such as 'C4:4 F#4:2 R:2'. R is a rest. Call with no tracks to stop.", inputSchema: { type: "object", properties: { bpm: int("Beats (4 sixteenths) per minute, default 120", 30, 400), pulse1: str("Lead"), pulse2: str("Harmony"), triangle: str("Bass"), noise: str("Drums: K:4 kick, S:4 snare, H:2 hat"), sustain: { type: "boolean", description: "Hold the pulse notes instead of letting them fade" }, loop: { type: "boolean", description: "Default true" } } } },
  { name: "press_buttons", description: "Hold buttons on the NES pad for a while and return the screen. Use it to test your program.", inputSchema: { type: "object", properties: { buttons: { type: "array", items: { type: "string", enum: ["A", "B", "Select", "Start", "Up", "Down", "Left", "Right"] } }, frames: int("60 is one second", 1, 600) }, required: ["buttons", "frames"] } },
  { name: "screenshot", description: "See what the NES shows now.", inputSchema: { type: "object", properties: {} } },
  { name: "show_tiles", description: "See the game's tiles with their numbers: sprites on the left, background on the right.", inputSchema: { type: "object", properties: {} } },
  { name: "read_memory", description: "Read NES RAM, to debug a program.", inputSchema: { type: "object", properties: { address: int("Start", 0, 2047), length: int("Bytes", 1, 256) }, required: ["address", "length"] } },
  { name: "wait_for_prompt", description: "Wait for somebody to type a prompt into the page, then make it appear on the NES. Returns after at most 50 seconds; call again to keep listening.", inputSchema: { type: "object", properties: {} } },
];

const STOPS = ["serve", "start"].includes(process.argv[2]) || (!process.argv[2] && process.stdin.isTTY); // an agent's own connector is not stopped from outside
let page = null, last = null, heard = 0, agent = "", owner = false, seen = Infinity; // seen: when an agent in another process was last heard from
const pending = new Map();
const say = (type, data = {}) => page?.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
const words = (text, isError = false) => ({ content: [{ type: "text", text }], ...(isError && { isError }) });

/** Tells the page who is connected, or who was here last. */
const tell = () => { if (agent) last = { name: agent }; if (last) last.at = heard; say("agent", { name: agent, last }); };

/** Runs a tool in the page and waits for its answer. */
async function ask(name, args, who) {
  if (who) agent = who;
  heard = Date.now();
  for (let i = 0; !page && i < 32; i++) await new Promise((r) => setTimeout(r, 250)); // the browser may still be opening it
  if (!page) return words(`The page is not open. Ask the user to open ${URL_} and drop their own Super Mario Bros. (World) .nes file on it.`, true);
  tell();
  const id = randomUUID();
  return new Promise((done) => {
    const timer = setTimeout(() => { pending.delete(id); done(words("The page did not answer within 90 seconds. Is it still open?", true)); }, 90000);
    pending.set(id, (r) => { clearTimeout(timer); pending.delete(id); done(r); });
    say("call", { id, name, args });
  });
}

const body = async (req) => { const parts = []; let n = 0; for await (const c of req) { if ((n += c.length) > 32e6) throw new Error("too big"); parts.push(c); } return JSON.parse(Buffer.concat(parts).toString() || "{}"); };
const server = createServer(async (req, res) => {
  const send = (code, data, type = "application/json") => { res.writeHead(code, { "content-type": type, "cache-control": "no-cache", "x-content-type-options": "nosniff" }); res.end(data); };
  try {
    // Only this computer, and no other website: check the name that was asked for and where the request comes from.
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return send(403, "{}");
    const site = req.headers["sec-fetch-site"], path = new URL(req.url, URL_).pathname;
    if (path === "/events") {
      if (site && site !== "same-origin") return send(403, "{}");
      say("replaced"); page?.end();
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      page = res;
      say("path", { path: SELF, run: RUN, manual: join(dirname(HERE), "AGENTS.md").replaceAll("\\", "/") }); // for the setup steps on the page
      tell();
      const beat = setInterval(() => res.write(": \n\n"), 15000);
      return req.on("close", () => { clearInterval(beat); if (page === res) page = null; });
    }
    if (req.method === "POST") {
      if (req.headers["x-ace"] !== "1") return send(403, "{}"); // other sites cannot set this header
      const b = await body(req);
      if (path === "/result") { pending.get(b.id)?.(b.result); return send(200, "{}"); }
      if (path === "/hello") {
        const name = String(b.agent || "").slice(0, 60);
        if (b.beat && agent && agent !== name) return send(200, "{}"); // another agent is at work
        seen = heard = Date.now();
        if (agent !== name) { agent = name; tell(); }
        return send(200, "{}");
      }
      if (path === "/call") { seen = Infinity; const r = await ask(b.name, b.args || {}, b.agent); heard = Date.now(); seen = heard + (b.once ? 110000 : 0); return send(200, JSON.stringify(r)); } // a shell call has no process that says "still here"
      if (path === "/stop") { send(200, JSON.stringify({ stopped: STOPS })); if (STOPS) setTimeout(() => process.exit(0), 200); return; }
      return send(404, "{}");
    }
    const name = path === "/" ? "index.html" : path.slice(1);
    if (!/^[\w-]+(\.[\w-]+)+$/.test(name)) return send(404, "Not found", TYPES.txt);
    send(200, await readFile(new URL(`web/${name}`, import.meta.url)), TYPES[name.split(".").pop()] || "application/octet-stream");
  } catch (x) { if (!res.headersSent) send(x.code === "ENOENT" ? 404 : 400, JSON.stringify({ error: x.message })); }
});
setInterval(() => { if (agent && Date.now() - seen > 10000) { agent = ""; seen = Infinity; tell(); } }, 2000).unref();
/** The first connector on this computer serves the page; later ones pass their calls to it and take over when it ends. */
const listen = () => new Promise((done, fail) => {
  if (owner) return done(true);
  const bad = (x) => { server.off("listening", good); x.code === "EADDRINUSE" ? done(false) : fail(x); };
  const good = () => { server.off("error", bad); owner = true; done(true); };
  server.once("error", bad); server.once("listening", good);
  server.listen(PORT, "127.0.0.1");
});
const post = async (path, data) => {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: "POST", headers: { "x-ace": "1", "content-type": "application/json" }, body: JSON.stringify(data) });
  if (!r.ok) throw new Error(`Port ${PORT} is used by another program. Set ACE_PORT to a free port.`);
  return r.json();
};
async function call(name, args, who) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return words(`There is no tool called ${name}.`, true);
  if (name === "guide") return words(GUIDE);
  const missing = (tool.inputSchema.required || []).filter((k) => args[k] === undefined);
  if (missing.length) return words(`Missing: ${missing.join(", ")}.`, true);
  try { return await listen() ? await ask(name, args, who) : await post("/call", { name, args, agent: who }); }
  catch (x) { return words(x.message, true); }
}

function mcp() {
  let who = "Agent";
  const reply = (id, result, error) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...(error ? { error } : { result }) }) + "\n");
  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (line) => {
    let m;
    try { m = JSON.parse(line); } catch { return reply(null, null, { code: -32700, message: "Not JSON" }); }
    if (m.id === undefined) return;
    if (m.method === "initialize") {
      who = String(m.params?.clientInfo?.title || m.params?.clientInfo?.name || "Agent");
      if (/codex|chatgpt|openai/i.test(who)) who = "ChatGPT";
      reply(m.id, { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "smb1-live-ace", version: "0.1.0" },
        instructions: `Makes whatever the user asks for appear inside a live, glitched Super Mario Bros. The page is ${URL_}. Read the guide tool first, then use status.` });
      if (owner) { agent = who; seen = Infinity; heard = Date.now(); tell(); } else post("/hello", { agent: who }).catch(() => {});
    } else if (m.method === "ping") reply(m.id, {});
    else if (m.method === "tools/list") reply(m.id, { tools: TOOLS });
    else if (m.method === "tools/call") reply(m.id, await call(m.params?.name, m.params?.arguments || {}, who));
    else reply(m.id, null, { code: -32601, message: `Unknown method ${m.method}` });
  });
  lines.on("close", async () => { if (!owner) await post("/hello", { agent: "" }).catch(() => {}); process.exit(0); });
  setInterval(async () => { if (!owner && !await listen().catch(() => true)) post("/hello", { agent: who, beat: true }).catch(() => {}); }, 3000);
}

function setup(kind) {
  if (CACHED) { mkdirSync(HOME, { recursive: true }); for (const f of ["ace.mjs", "AGENTS.md", "LICENSE", "package.json", "web"]) cpSync(join(dirname(HERE), f), join(HOME, f), { recursive: true }); }
  const tool = { claude: "claude", chatgpt: "codex", codex: "codex" }[kind];
  const line = `${tool} mcp add ${tool === "claude" ? "--scope user " : ""}mario -- node "${SELF}"`;
  const r = tool && spawnSync(line, { shell: true, encoding: "utf8" });
  if (r?.status === 0) return console.log(`Connected. Start a new ${tool === "claude" ? "Claude Code" : "ChatGPT or Codex"} session, open ${URL_} and ask for anything.`);
  if (/already exists/i.test(`${r?.stdout}${r?.stderr}`)) return console.log(`An MCP server called "mario" is already set up. To replace it, run "${tool} mcp remove mario" first.`);
  console.log(`${tool ? `The "${tool}" command did not work here, so add it by hand.\n\n` : ""}Add an MCP server to your agent:\n  Name      mario\n  Type      STDIO\n  Command   node\n  Argument  ${SELF}\n
In the ChatGPT desktop app: Settings, MCP servers, Add server, then Restart.`);
}
function browse() {
  const [cmd, ...args] = { win32: ["cmd", "/c", "start", "", URL_], darwin: ["open", URL_] }[process.platform] || ["xdg-open", URL_];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

const [given, name, json] = process.argv.slice(2);
const mode = given || (process.stdin.isTTY ? "start" : ""); // agents talk through a pipe, people through a terminal
if (mode === "setup") { setup(name); process.exit(0); }
if (mode === "call") {
  let args = {};
  try {
    // key=value survives every shell's quoting; JSON and @file are for bigger things.
    for (const a of process.argv.slice(4)) {
      const pair = /^(\w+)=([^]*)$/.exec(a);
      if (pair) { try { args[pair[1]] = JSON.parse(pair[2]); } catch { args[pair[1]] = pair[2]; } }
      else Object.assign(args, JSON.parse(a[0] === "@" ? readFileSync(a.slice(1), "utf8").replace(/^\uFEFF/, "") : a));
    }
  } catch (x) { console.error(`Could not read the arguments: ${x.message}`); process.exit(1); }
  const who = Object.keys(process.env).some((k) => k.startsWith("CODEX_")) ? "ChatGPT" : process.env.CLAUDECODE ? "Claude" : "Your agent";
  const r = name === "guide" ? words(GUIDE) : await post("/call", { name, args, agent: who, once: true }).catch(() => words("The page is not running. Start it with: node ace.mjs open", true));
  for (const c of r.content) {
    if (c.type === "text") { console.log(c.text); continue; }
    const file = join(tmpdir(), "smb1-live-ace.png");
    writeFileSync(file, Buffer.from(c.data, "base64"));
    console.log(`Picture: ${file}`);
  }
  process.exit(r.isError ? 1 : 0);
}
if (mode === "stop") {
  const r = await post("/stop", {}).catch(() => null);
  console.log(!r ? "Nothing was running." : r.stopped ? "Stopped." : "An agent's own connector runs the page. It stops when that agent's session ends.");
  process.exit(0);
}
if (mode === "open") {
  const up = () => fetch(`http://127.0.0.1:${PORT}/ace.wasm`, { method: "GET" }).then((r) => r.ok, () => false);
  const was = await up();
  if (!was) spawn(process.execPath, [HERE, "serve"], { stdio: "ignore", detached: true, windowsHide: true }).unref();
  let ok = was;
  for (let i = 0; !ok && i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); ok = await up(); }
  if (!ok) { console.error(`The page did not start. Port ${PORT} may be used by another program: set ACE_PORT to a free port.`); process.exit(1); }
  browse();
  console.log(`${was ? "Already running" : "Running"} on ${URL_}. If no browser opened, open that address. "node ace.mjs stop" ends it.`);
  await new Promise((r) => setTimeout(r, 300));
  process.exit(0);
}
const first = await listen().catch((x) => { console.error(x.message); process.exit(1); });
if (mode === "start") {
  console.log(`${first ? "Running" : "Already running"} on ${URL_}${first ? ". Press Ctrl+C to stop." : ""}`);
  browse();
} else if (mode === "serve") {
  if (!first) { console.error(`Port ${PORT} is already in use.`); process.exit(1); }
  console.log(`Open ${URL_}`);
} else mcp();
