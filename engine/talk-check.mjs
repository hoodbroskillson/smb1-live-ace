// node engine/talk-check.mjs : counts the cycles of the talking player (web/talker.js) on a tiny 6502, with every way through it.
import { TALKER, DATA } from "../web/talker.js";
import { USER, MONITOR } from "../web/monitor.js";
const m = new Uint8Array(0x10000); m.set(TALKER.code, USER); m.set(TALKER.table.bytes, TALKER.table.at);
let pc = TALKER.init, a = 0, x = 0, y = 0, sp = 255, c = 0, z = 0, n = 0, cyc = 0, v = false, reads = 0, bits = 0, pushed = 0, pulled = 0, long = 0;
const outs = [], tops = [], shown = [];
const nz = (r) => { z = +!r; n = r >> 7; return r; };
let frame = [], bit = 0;
const next = () => { // pictures do not matter here; the voice changes all the time
  const r = (k) => Math.floor(Math.random() * k), q = Array.from({ length: DATA }, () => r(256));
  const up = [r(8), r(8), r(8)], down = [r(8), r(8), r(8)], per = 20 + r(80);
  q.splice(0, 5, r(128), r(128), r(128), up[0], up[1]);
  const at = 5 + 160 + 4; q.splice(at, 6, up[2], down[0], down[1], down[2], per, r(per));
  for (const i of [at + 14, at + 16, at + 18]) q[i] = 9;
  q[DATA - 1] = long = tops.length & 1; frame = q.reverse(); bit = 0;
};
next();
const rd = (p) => {
  if (p === 0x2002) { v = !v; return v ? 0 : 0x80; }
  if (p === 0x4016) { reads++; const i = bit++; if (i >= DATA * 8) throw new Error("reads too much"); return 0x40 | (~frame[i >> 3] >> 7 - (i & 7) & 1); }
  return m[p];
};
const wr = (p, d) => { if (p === 0x4011) { outs.push([cyc, d]); if (d > 126) throw new Error("output out of range"); } if (p === 0x2001) shown.push(cyc); m[p] = d; };
const at = {};
const op = { // opcode: [cycles, work(low byte, word)]
  a9: [2, (l) => { a = nz(l); }], a5: [3, (l) => { a = nz(m[l]); }], bd: [4, (l, w) => { if ((w & 255) + x > 255) cyc++; a = nz(rd(w + x)); }], a2: [2, (l) => { x = nz(l); }], a0: [2, (l) => { y = nz(l); }],
  "85": [3, (l) => { m[l] = a; }], "8d": [4, (l, w) => wr(w, a)], "8e": [4, (l, w) => wr(w, x)], "8c": [4, (l, w) => wr(w, y)], "9d": [5, (l, w) => wr(w + x, a)],
  "65": [3, (l) => add(m[l])], "7d": [4, (l, w) => { if ((w & 255) + x > 255) cyc++; add(m[w + x]); }], "79": [4, (l, w) => { if ((w & 255) + y > 255) cyc++; add(m[w + y]); }],
  "29": [2, (l) => { a = nz(a & l); }], "05": [3, (l) => { a = nz(a | m[l]); }], c5: [3, (l) => { c = +(a >= m[l]); nz(a - m[l] & 255); }], ec: [4, (l, w) => { const d = rd(w); c = +(x >= d); nz(x - d & 255); }],
  c6: [5, (l) => { m[l] = nz(m[l] - 1 & 255); }], "2a": [2, () => { const o = a >> 7; a = nz((a << 1 | c) & 255); c = o; }], "4a": [2, () => { c = a & 1; a = nz(a >> 1); }], "24": [3, () => {}], "2c": [4, (l, w) => { const d = rd(w); n = d >> 7; }],
  aa: [2, () => { x = nz(a); }], a8: [2, () => { y = nz(a); }], "9a": [2, () => { sp = x; }], "48": [3, () => { m[256 + sp] = a; sp = sp - 1 & 255; pushed++; }], "68": [4, () => { sp = sp + 1 & 255; a = nz(m[256 + sp]); pulled++; }],
  "18": [2, () => { c = 0; }], ea: [2, () => {}], "4c": [3, (l, w) => { pc = w; }], "60": [6, () => { pc = m[256 + (sp + 1 & 255)] | m[256 + (sp + 2 & 255)] << 8; sp = sp + 2 & 255; pc++; }],
  "20": [6, (l, w) => { m[256 + sp] = pc - 1 >> 8; m[256 + (sp - 1 & 255)] = pc - 1 & 255; sp = sp - 2 & 255; pc = w; }],
  d0: [2, (l) => go(!z, l)], f0: [2, (l) => go(z, l)], "10": [2, (l) => go(!n, l)], "30": [2, (l) => go(n, l)], b0: [2, (l) => go(c, l)],
};
function add(d) { const s = a + d + c; c = +(s > 255); a = nz(s & 255); }
function go(yes, l) { if (!yes) return; const to = pc + (l << 24 >> 24); cyc += to >> 8 === pc >> 8 ? 1 : 2; pc = to; }
const LEN = { 20: 3, 60: 1 }, size = (o) => o === 0x20 ? 3 : o === 0x60 || [8, 10].includes(o & 15) ? 1 : (o & 31) === 25 || (o & 15) >= 12 ? 3 : 2;
for (let i = 0; tops.length < 400; i++) {
  if (pc === TALKER.labels.DATA && m[0x10] === DATA / 2) { if (tops.length && (pushed !== DATA || pulled !== DATA)) throw new Error(`frame took ${pushed} and used ${pulled} bytes`); if (tops.length) next(); tops.push([cyc, long]); pushed = pulled = 0; }
  const o = m[pc], h = o.toString(16).padStart(2, "0"), l = m[pc + 1], w = l | m[pc + 2] << 8, k = op[h];
  if (!k) throw new Error(`opcode ${h} at ${pc.toString(16)}`);
  pc += size(o); const t = cyc; cyc += k[0]; k[1](l, w);
}
const frames = tops.slice(1).map((t, i) => t[0] - tops[i][0]), want = tops.slice(1).map((t) => 29780 + t[1]);
const gaps = {}; for (let i = 1; i < outs.length; i++) { const g = outs[i][0] - outs[i - 1][0]; gaps[g] = (gaps[g] || 0) + 1; }
const lengths = [...new Set(frames)].sort();
const ok = lengths.join() === "29780,29781" && Object.keys(gaps).every((g) => Math.abs(g - 264) < 8 || Math.abs(g - 212) < 8);
console.log(ok ? "PASS" : "FAIL", `${TALKER.code.length} bytes of code, frames of ${lengths.join(" or ")} cycles, output every`, gaps);
process.exit(ok ? 0 : 1);
