// node engine/check.mjs ROM : runs web/ace.wasm and compares every frame with web/expected.bin
// node engine/check.mjs --stream FILE : writes the stream that engine/native.exe needs to make web/expected.bin
import { readFileSync, writeFileSync } from "node:fs";
import { bootstrap } from "../web/monitor.js";
const web = new URL("../web/", import.meta.url), get = (f) => readFileSync(new URL(f, web));
const stream = Buffer.concat([bootstrap(), get("check.bin")]);
if (process.argv[2] === "--stream") { writeFileSync(process.argv[3], stream); process.exit(); }
const { instance } = await WebAssembly.instantiate(get("ace.wasm"));
const e = instance.exports;
const put = (b) => { const p = e.alloc(b.length); new Uint8Array(e.memory.buffer, p, b.length).set(b); return p; };
const rom = readFileSync(process.argv[2]), route = get("route.rnm");
const r = put(rom), m = put(route);
if (!e.boot(r, rom.length, m, route.length)) throw new Error("boot failed");
e.push(put(stream), stream.length);
const want = get("expected.bin"), n = want.length / 8, t = performance.now();
let live = 0;
for (let i = 0; i < n; i++) {
  e.frame();
  if (!live && e.live()) live = i;
  const h = BigInt.asUintN(64, e.digest());
  if (h !== want.readBigUInt64LE(i * 8)) { console.log(`FAIL first difference at frame ${i}`); process.exit(1); }
}
const s = (performance.now() - t) / 1000;
console.log(`PASS ${n} frames identical, live from frame ${live}, ${Math.round(n / s)} fps including hashing`);
