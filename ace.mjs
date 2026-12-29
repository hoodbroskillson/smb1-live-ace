#!/usr/bin/env node
// Connects an AI agent to the page. No packages needed. AGENTS.md explains how an agent uses this.
//   node ace.mjs                      in a terminal: run the page and open it. From an agent: MCP server on stdin/stdout.
//   node ace.mjs open                 run the page in the background and open it. --replace: even if another copy runs
//   node ace.mjs stop                 stop the page that "open" or "serve" started
//   node ace.mjs serve                run the page, do not open it
//   node ace.mjs call TOOL key=value  one tool call from a shell. "call draw @file.json" reads the arguments from a file.
//   node ace.mjs setup claude         connect Claude Code for good; "setup chatgpt" connects ChatGPT and Codex
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const PORT = +(process.env.ACE_PORT || 8791), URL_ = `http://localhost:${PORT}`;
// npx runs from a cache that can be emptied, so "setup" puts a copy in the home folder for agents to use.
const HERE = fileURLToPath(import.meta.url), CACHED = /[\\/]_npx[\\/]/.test(HERE), HOME = join(homedir(), ".smb1-live-ace");
const SELF = (CACHED ? join(HOME, "ace.mjs") : HERE).replaceAll("\\", "/"), RUN = CACHED ? "npx --allow-git=root github:hoodbroskillson/smb1-live-ace" : `node "${SELF}"`;
const CODE = createHash("sha256").update(readFileSync(HERE)).digest("hex").slice(0, 12); // which version of this file runs
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", wasm: "application/wasm", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png", gif: "image/gif", ttf: "font/ttf" };

const GUIDE = `You are drawing on a real, unmodified Super Mario Bros. running in an emulated NES. A glitch in World 1-2 let a small
resident program into its RAM. Everything you send arrives through the controller port.

THE GOAL
Make something people stop scrolling for: a tiny music video, a scene, a joke with a punchline. It should look and sound far better than
anyone expects from a 1985 cartridge. A static picture with beeps is a first test, never the result. Unless the user asked for a game or a
quick picture, make a show with play_show: characters who speak, chip music, big expressive faces, and cuts on the beat.

WHAT THE NES CAN SHOW
- One 256x240 picture made of 32x30 tiles of 8x8 pixels, taken from the game's own 256 background tiles. No new tiles can be made.
- One backdrop colour plus four sets of three colours. Every 16x16 area uses one set (three sets when there is text or a caption).
- play_show and draw convert SVG to this. Every picture of a show may use other colours.

HOW TO DRAW FOR IT
- One subject, HUGE: a face or bust 160 to 200 pixels high. Eyes 24+ pixels, mouths 32+ pixels wide. Tiny figures read as noise.
- Three tones per material: shadow, base, light. Skin with a darker cheek and nose side, a cap with a bright shine, a lighter rim on one side.
  That is what makes it look three-dimensional. Use the SVG as you would for pixel art: filled shapes, no thin lines, no gradients.
- Use exact NES colours, or they are moved to the nearest one:
  #626262 #001fb2 #2404c8 #5200b2 #730076 #800024 #730b00 #522800 #244400 #005700 #005c00 #005324 #003c76 #000000 #ababab #0d57ff
  #4b30ff #8a13ff #bc08d6 #d2126a #c72e00 #9d5400 #687a00 #1a9600 #00a200 #009e35 #007cbd #ffffff #55bfff #948bff #d365ff #ff4fff
  #ff53c6 #ff735a #fca02a #c6cc00 #5ef800 #2deb46 #00e4a4 #00ccff #bee8ff #d4d4ff #e8c8ff #fbc4ff #fcc4e9 #fcd4c4 #fce4b2 #efeca8
  #c4f8b8 #b4f8c8 #a2f8e2 #a2f8fc
  Strong contrast
  between the subject and a dark or flat background. Never place four colours in one 16x16 area.
- Put edges on multiples of 8, and changes of colour set on multiples of 16. Build round shapes from steps of 8 pixels: that looks
  cleaner than SVG circles and spikes, which come out ragged.
- Give it a place: ground, sky, stars, clouds, a stage, a window. Leave the outer 8 pixels empty of anything important.
- With captions, keep the picture above y = 200. Rows 26 and 27 belong to the caption. Text in SVG turns to mush: use text or caption.
  Big titles: build the letters from 8 or 16 pixel blocks.
- Write a script (Python or Node) that composes the SVGs from parts: head(angle, mouth, eyes), body(pose), background(time). Then 30 pictures
  cost little more than three, and the character stays the same person in every shot.

HOW TO DIRECT IT
- Hook in the first second: a face looking at the viewer, a line that makes people ask what is going on. No slow title card.
- A new shot every 2 to 4 beats, and something moving on every beat: a bob, a blink, a pointing arm, a bouncing meter.
- Vary the framing: close-up, wide, two characters, extreme close-up, a title slam. Change colours when the music changes.
- Mouths: draw closed, half open, open and wide open in one scene, and list them with by "voice". They follow the voice by themselves,
  but loud music moves them too: keep it at about a tenth of the voice while somebody speaks.
- Captions with the words, at most 32 characters, changing with the line. The font has only A-Z, 0-9, space and - . ! x, so no question marks,
  commas or apostrophes: write lines that do not need them. Shake on the biggest hits only.
- Save the best visual idea for the drop. End on an image or a joke, not a fade.
- Avoid flashing the whole screen more than three times a second. It can cause seizures.

VOICES: ALWAYS MADE BY THE NES
- Whenever somebody speaks, use "voice" in play_show. A 6502 speech synthesizer in the NES's memory makes the voice: no recording is sent.
  Never use the computer's speech voice, an online voice, or a recording that you made for this. The point is that the glitched game talks.
- Write each line in ARPAbet, with 1 behind the stressed vowel and 0 behind weak ones, and . , ? ! for the melody:
  "HH AH0 L OW1 , W ER1 L D ." is "Hello, world." Write what is said, not what is spelled: "DH AH0 L AY1 T" for "the light".
- It sounds like a talking toy from the eighties. Short lines of 2 to 7 common words work best. Always show the words as a caption too.
- Give every character a voice: pitch in Hz (60 to 320; deep 80, normal 115, high 200), size (0.8 giant to 1.4 tiny), speed (0.5 to 2).
- One mouth: lines must not overlap. The answer says when every line starts and ends. Time the pictures and captions by it.
- "music" in play_show takes the same tracks as play_music and gets quieter by itself while somebody speaks. S, SH, T and K use the noise channel.
- Lip sync with by "voice" works with these lines.

RECORDINGS
- Only for a song or a sound that the user supplies. A show has either "audio" or "voice" and "music", not both.
- play_show plays any recording at 13.6 kHz, 7 bits, mono, like a small radio. Voices, drums and full songs come through. Loudness is evened out for you.
- Without one, use voice and music. For a show without words you may also write a script that renders a WAV with several layers (drums with
  punch, bass, chords, a lead with vibrato, effects). Very deep bass and very high sounds are lost, so give the bass some overtones.
- Do not download songs or copy an artist's recording unless the user supplies the file.
- You cannot listen. Call hear with the file: it returns tempo, first beat, the big changes, and loudness and voice over time. Time everything by it.

WHICH TOOL
- play_show: the default. Animation about 6 to 20 pictures per second, depending on how much changes; cuts land on the exact frame.
- run_6502: games, and anything that reacts to the buttons. It keeps the last picture as background.
- draw: a quick picture or short loop, about 6 pictures per second. 64 sprites of 8x8 pixels can be added, at most 8 on a line.
- play_music: chip music under a game. Notes look like C4:4; the noise track takes only K (kick), S (snare), H (hat) and R (rest), such as K:2 H:2.

play_show, as JSON (with a recording: "audio": "/path/song.wav" and "first_beat" instead of voice and music):
  { "bpm": 128, "music": { "pulse1": "C5:4 E5:4 G5:8", "triangle": "C3:8 G3:8", "noise": "K:4 H:4 S:4 H:4" },
    "voice": [ { "at": 0.3, "phonemes": "IH1 Z DH IH1 S TH IH1 NG AA1 N ?", "pitch": 120 }, { "beat": 13, "phonemes": "L EH1 T S D AE1 N S !", "pitch": 120 } ],
    "pictures": { "shut": { "scene": "face", "svg": "<svg ...>" }, "half": { "scene": "face", "svg": "..." }, "open": { "scene": "face", "svg": "..." },
                  "title": "<svg ...>", "dance1": { "scene": "dance", "svg": "..." }, "dance2": { "scene": "dance", "svg": "..." } },
    "timeline": [ { "at": 0, "show": ["shut", "half", "open"], "by": "voice", "caption": "IS THIS THING ON!" },
                  { "beat": 8, "show": "title", "shake": true }, { "beat": 12, "show": ["dance1", "dance2"], "per_beat": 2, "caption": "" } ] }

BEFORE YOU SAY IT IS DONE
1. Call play_show with preview true and look at the storyboard, one picture at a time. Would a stranger know in half a second what each shot shows?
2. Redraw the three weakest shots. Muddy faces, stray specks and wrong colours mean too much detail or too many colours in one area.
3. Check the reported timing, play it, take two or three screenshots during the show, and fix what is off. Do at least two such rounds.
4. Tell the user it is playing, and that Share on X, then "Save the whole show", saves it as a video.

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
  { name: "hear", description: "Measure a sound file, since you cannot listen to it: length, tempo, first beat, where the music changes, and loudness and voice over time. Use the result to time a show.", inputSchema: { type: "object", properties: { audio: str("Path of a WAV, MP3, OGG, FLAC or M4A file on this computer") }, required: ["audio"] } },
  { name: "play_show", description: "The best option: characters who speak with a voice that the NES itself makes, chip music or the user's own recording, and animated pictures cut to the beat, with lip sync and captions. Returns a storyboard of what the NES draws. Read the guide first.", inputSchema: { type: "object", properties: {
    voice: { type: "array", maxItems: 200, description: "Spoken lines. The NES makes the voice itself with a speech synthesizer in its memory. Use this for everything that is spoken.", items: { type: "object", properties: { at: { type: "number", description: "Seconds" }, beat: { type: "number", description: "Or the beat number" }, phonemes: str("The line in ARPAbet with stress and punctuation, such as 'HH AH0 L OW1 , W ER1 L D .'"), pitch: { type: "number", minimum: 60, maximum: 320, description: "Hz, default 115" }, speed: { type: "number", minimum: 0.5, maximum: 2 }, size: { type: "number", minimum: 0.8, maximum: 1.4, description: "Size of the voice: 0.8 giant, 1 man, 1.15 woman, 1.3 child or tiny creature" } }, required: ["phonemes"] } },
    music: { type: "object", description: "Chip music under the voice: pulse1, pulse2, triangle, noise, sustain, loop, as in play_music", additionalProperties: true },
    audio: str("Path of a recording that the user supplied, on this computer, instead of voice and music. Never a computer voice."),
    pictures: { type: "object", description: "Up to 96 pictures by name. Each is an SVG string, or { svg, scene, text, text_color }. Pictures with the same scene name share colours, which makes switching between them fast.", additionalProperties: true },
    timeline: { type: "array", maxItems: 1000, description: "What to show from when on, in order", items: { type: "object", properties: { at: { type: "number", description: "Seconds" }, beat: { type: "number", description: "Or the beat number, counted from first_beat" }, show: { description: "A picture name, or a list of names to switch between. Left out: keep the last." }, by: { type: "string", enum: ["beat", "voice"], description: "How a list switches: with the beat, or with the voice (list the mouth from closed to wide open)" }, per_beat: { type: "number", description: "Switches per beat, default 1" }, caption: str("Up to 32 characters, in the game's font on row 26"), shake: { type: "boolean", description: "A short jolt, for hits" } } } },
    bpm: { type: "number" }, first_beat: { type: "number", description: "Seconds" }, seconds: { type: "number", description: "Length. Default: the length of the sound", maximum: 300 },
    preview: { type: "boolean", description: "Only return the storyboard, without playing" },
  }, required: ["pictures", "timeline"] } },
  { name: "press_buttons", description: "Hold buttons on the NES pad for a while and return the screen. Use it to test your program.", inputSchema: { type: "object", properties: { buttons: { type: "array", items: { type: "string", enum: ["A", "B", "Select", "Start", "Up", "Down", "Left", "Right"] } }, frames: int("60 is one second", 1, 600) }, required: ["buttons", "frames"] } },
  { name: "screenshot", description: "See what the NES shows now.", inputSchema: { type: "object", properties: {} } },
  { name: "show_tiles", description: "See the game's tiles with their numbers: sprites on the left, background on the right.", inputSchema: { type: "object", properties: {} } },
  { name: "read_memory", description: "Read NES RAM, to debug a program.", inputSchema: { type: "object", properties: { address: int("Start", 0, 2047), length: int("Bytes", 1, 256) }, required: ["address", "length"] } },
];

const STOPS = ["serve", "start"].includes(process.argv[2]) || (!process.argv[2] && process.stdin.isTTY); // an agent's own connector is not stopped from outside
let page = null, own = false, last = null, heard = 0, agent = "", owner = false, seen = Infinity; // seen: when an agent in another process was last heard from
const pending = new Map();
const say = (type, data = {}) => page?.write(`id: 1\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
const words = (text, isError = false) => ({ content: [{ type: "text", text }], ...(isError && { isError }) });

/** Tells the page who is connected, or who was here last. */
const tell = () => { if (agent) last = { name: agent }; if (last) last.at = heard; say("agent", { name: agent, last }); };

const SOUNDS = /\.(wav|mp3|ogg|opus|flac|m4a|aac|mp4|webm)$/i, media = new Map();
/** Runs a tool in the page and waits for its answer. */
async function ask(name, args, who) {
  if (who) agent = who;
  heard = Date.now();
  for (let i = 0; !page && i < 32; i++) await new Promise((r) => setTimeout(r, 250)); // the browser may still be opening it
  if (!page) return words(`The page is not open. Run "node ace.mjs open", or ask the user to open ${URL_}. The first time they drop their own Super Mario Bros. (World) .nes file on it.`, true);
  tell();
  if (args.audio) { // the page fetches the file from here, under a name nobody can guess
    const file = String(args.audio), key = randomUUID();
    if (!SOUNDS.test(file) || !existsSync(file)) return words(`There is no sound file at ${file}.`, true);
    media.set(key, file); args = { ...args, audio: `/media/${key}` };
  }
  const id = randomUUID();
  return new Promise((done) => {
    const timer = setTimeout(() => { pending.delete(id); done(words("The page did not answer within 3 minutes. Is it still open?", true)); }, 180000);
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
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      // A tab that reconnects by itself, after a restart, must not push out the page that is open now. A new one may.
      if (page && req.headers["last-event-id"]) return res.end(`data: ${JSON.stringify({ type: "replaced" })}\n\n`);
      say("replaced"); page?.end();
      page = res; own = req.url.endsWith("?window");
      say("path", { path: SELF, run: RUN, manual: join(dirname(HERE), "AGENTS.md").replaceAll("\\", "/") }); // for the setup steps on the page
      tell();
      const beat = setInterval(() => res.write(": \n\n"), 15000);
      return req.on("close", () => { clearInterval(beat); if (page === res) page = null; });
    }
    if (path.startsWith("/media/") && req.method === "GET") {
      const file = media.get(path.slice(7));
      if (!file || site && site !== "same-origin") return send(404, "{}");
      return send(200, await readFile(file), "application/octet-stream");
    }
    if (path === "/copy") return send(200, JSON.stringify({ path: SELF, code: CODE, window: !!page && own })); // so that "open" can tell copies apart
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
      if (path === "/go") { if (LINKS.some((l) => String(b.url).startsWith(l))) visit(new URL(b.url).href); return send(200, "{}"); }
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
  if (args.audio) args = { ...args, audio: resolve(String(args.audio)) };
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
const LINKS = ["https://x.com/", "https://open.spotify.com/", "https://github.com/hoodbroskillson/", "https://hoodbroskillson.github.io/"];
function start(cmd, args) { return new Promise((ok) => { const p = spawn(cmd, args, { stdio: "ignore", detached: true }); p.on("error", () => ok(false)); p.on("spawn", () => { p.unref(); ok(true); }); }); }
/** Opens an address in the user's normal browser. */
const visit = (url) => process.platform === "win32" ? start("rundll32", ["url.dll,FileProtocolHandler", url]) : start(process.platform === "darwin" ? "open" : "xdg-open", [url]);
// The window only ever shows this page. Without these, the browser fills its folder with 140 MB of extras.
const SLIM = ["--disable-component-update", "--disable-extensions", "--disable-default-apps", "--disable-background-networking", "--disable-sync", "--disk-cache-size=20000000",
  "--disable-features=OptimizationGuideModelDownloading,OptimizationHintsFetching,OptimizationHints,OptimizationTargetPrediction"];
/** Opens the page in a window of its own, because a normal tab stays silent until somebody clicks on it. */
async function browse() {
  const { env } = process, win = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean);
  const all = process.platform === "win32" ? ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"].flatMap((f) => win.map((d) => join(d, f)))
    : process.platform === "darwin" ? ["Google Chrome", "Microsoft Edge"].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`) : ["google-chrome", "chromium", "microsoft-edge"].map((n) => `/usr/bin/${n}`);
  const app = env.ACE_BROWSER === "default" ? null : all.find(existsSync);
  if (app && await start(app, [`--app=${URL_}/?window`, `--user-data-dir=${join(HOME, "window")}`, "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--no-default-browser-check", "--window-size=1100,900", ...SLIM])) return;
  await visit(URL_);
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
  if (args.audio) args.audio = resolve(String(args.audio));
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
  let was = await up();
  if (was) { // is it this copy, and this version of it?
    const other = await fetch(`http://127.0.0.1:${PORT}/copy`).then((r) => r.ok ? r.json() : null).catch(() => null), same = other?.path === SELF;
    if (!same || other.code !== CODE) {
      const what = same ? "An older version of this copy" : other ? `Another copy, ${other.path},` : "Another or older copy";
      if (!process.argv.includes("--replace")) { console.error(`${what} is already running on ${URL_}, so this one was not opened.\nThis copy: ${SELF}\nTo switch to it, which ends what is on the page now: node ace.mjs open --replace`); process.exit(1); }
      const r = await post("/stop", {}).catch(() => null);
      if (!r?.stopped) { console.error(`${what} is run by an agent's own connector and stops when that agent's session ends. Or set ACE_PORT to a free port.`); process.exit(1); }
      for (let i = 0; was && i < 40; i++) { await new Promise((r) => setTimeout(r, 100)); was = await up(); }
    }
  }
  if (!was) spawn(process.execPath, [HERE, "serve"], { stdio: "ignore", detached: true, windowsHide: true }).unref();
  let ok = was;
  for (let i = 0; !ok && i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); ok = await up(); }
  if (!ok) { console.error(`The page did not start. Port ${PORT} may be used by another program: set ACE_PORT to a free port.`); process.exit(1); }
  if (!(await fetch(`http://127.0.0.1:${PORT}/copy`).then((r) => r.json()).catch(() => ({}))).window) await browse(); // one window is enough
  console.log(`${was ? "Already running" : "Running"} on ${URL_} from ${SELF}. If no browser opened, open that address. "node ace.mjs stop" ends it.`);
  await new Promise((r) => setTimeout(r, 300));
  process.exit(0);
}
const first = await listen().catch((x) => { console.error(x.message); process.exit(1); });
if (mode === "start") {
  console.log(`${first ? "Running" : "Already running"} on ${URL_}${first ? ". Press Ctrl+C to stop." : ""}`);
  await browse();
} else if (mode === "serve") {
  if (!first) { console.error(`Port ${PORT} is already in use.`); process.exit(1); }
  console.log(`Open ${URL_}`);
} else mcp();
