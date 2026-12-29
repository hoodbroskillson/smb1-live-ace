// A small 6502 assembler: all official opcodes, labels, NAME = expr, .byte .word .res .text, ; comments.
const MODES = ["imm", "zp", "zpx", "zpy", "abs", "abx", "aby", "inx", "iny", "ind", "acc", "imp", "rel"];
const SIZE = { imm: 2, zp: 2, zpx: 2, zpy: 2, abs: 3, abx: 3, aby: 3, inx: 2, iny: 2, ind: 3, acc: 1, imp: 1, rel: 2 };
const OPS = {};
for (const l of `ADC 69 65 75 - 6D 7D 79 61 71
AND 29 25 35 - 2D 3D 39 21 31
ASL - 06 16 - 0E 1E - - - - 0A
BIT - 24 - - 2C
CMP C9 C5 D5 - CD DD D9 C1 D1
CPX E0 E4 - - EC
CPY C0 C4 - - CC
DEC - C6 D6 - CE DE
EOR 49 45 55 - 4D 5D 59 41 51
INC - E6 F6 - EE FE
JMP - - - - 4C - - - - 6C
JSR - - - - 20
LDA A9 A5 B5 - AD BD B9 A1 B1
LDX A2 A6 - B6 AE - BE
LDY A0 A4 B4 - AC BC
LSR - 46 56 - 4E 5E - - - - 4A
ORA 09 05 15 - 0D 1D 19 01 11
ROL - 26 36 - 2E 3E - - - - 2A
ROR - 66 76 - 6E 7E - - - - 6A
SBC E9 E5 F5 - ED FD F9 E1 F1
STA - 85 95 - 8D 9D 99 81 91
STX - 86 - 96 8E
STY - 84 94 - 8C`.split("\n")) {
  const [op, ...c] = l.trim().split(" ");
  OPS[op] = {};
  c.forEach((x, i) => { if (x !== "-") OPS[op][MODES[i]] = parseInt(x, 16); });
}
const plain = (kind, text) => { const t = text.split(" "); for (let i = 0; i < t.length; i += 2) OPS[t[i]] = { [kind]: parseInt(t[i + 1], 16) }; };
plain("imp", "BRK 00 CLC 18 CLD D8 CLI 58 CLV B8 DEX CA DEY 88 INX E8 INY C8 NOP EA PHA 48 PHP 08 PLA 68 PLP 28 RTI 40 RTS 60 SEC 38 SED F8 SEI 78 TAX AA TAY A8 TSX BA TXA 8A TXS 9A TYA 98");
plain("rel", "BCC 90 BCS B0 BEQ F0 BMI 30 BNE D0 BPL 10 BVC 50 BVS 70");

/** The cartridge's own letters: tile numbers for a line of text. */
export function font(text) {
  return [...text.toUpperCase()].map((c) => {
    if (/[0-9A-Z]/.test(c)) return parseInt(c, 36);
    return { "-": 0x28, "!": 0x2b, ".": 0xaf, "X": 0x29, "×": 0x29, "*": 0x29 }[c] ?? 0x24;
  });
}

function evaluate(text, pc, names) {
  const toks = text.match(/\s*(\$[0-9a-f]+|%[01]+|\d+|'.'|[a-z_.@][\w.@]*|<<|>>|[-+*/&|^~()<>])/gi) || [];
  if (toks.join("").length !== text.trimEnd().length) throw new Error(`cannot read "${text.trim()}"`);
  const t = toks.map((x) => x.trim());
  let i = 0, known = true;
  const atom = () => {
    const x = t[i++];
    if (x === undefined) throw new Error("operand is missing or incomplete");
    if (x === "(") { const v = binary(0); if (t[i++] !== ")") throw new Error("missing )"); return v; }
    if (x === "-") return -atom();
    if (x === "~") return ~atom();
    if (x === "<") return atom() & 255;
    if (x === ">") return atom() >> 8 & 255;
    if (x === "*") return pc;
    if (x[0] === "$") return parseInt(x.slice(1), 16);
    if (x[0] === "%") return parseInt(x.slice(1), 2);
    if (x[0] === "'") return x.charCodeAt(1);
    if (/^\d/.test(x)) return parseInt(x, 10);
    if (!/^[a-z_.@]/i.test(x)) throw new Error(`unexpected "${x}"`);
    const v = names.get(x.toUpperCase());
    if (v === undefined) { known = false; return 0x1111; }
    return v;
  };
  const RANK = [["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/"]];
  const DO = { "|": (a, b) => a | b, "^": (a, b) => a ^ b, "&": (a, b) => a & b, "<<": (a, b) => a << b, ">>": (a, b) => a >> b, "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => Math.trunc(a / b) };
  const binary = (r) => {
    if (r === RANK.length) return atom();
    let v = binary(r + 1);
    while (RANK[r].includes(t[i])) { const op = t[i++]; v = DO[op](v, binary(r + 1)); }
    return v;
  };
  const value = binary(0);
  if (i < t.length) throw new Error(`unexpected "${t[i]}"`);
  return { value, known };
}
const split = (s) => s.match(/(?:"[^"]*"|'.'|[^,"'])+/g) || [];

/** Returns { code: Uint8Array, labels: {NAME: address} }. Throws an Error that names the source line. */
export function assemble(source, org, given = {}) {
  const names = new Map(Object.entries(given).map(([k, v]) => [k.toUpperCase(), v])), own = new Set(), chosen = [];
  let out;
  for (const pass of [0, 1]) {
    out = [];
    source.split(/\r?\n/).forEach((raw, n) => {
      try {
        let line = raw.replace(/("[^"]*"|'.')|;.*/g, "$1").trim(), pc = org + out.length;
        const value = (x, must = pass) => { const r = evaluate(x, pc, names); if (must && !r.known) throw new Error(`unknown name in "${x.trim()}"`); return r; };
        const define = (name, v) => {
          const k = name.toUpperCase();
          if (!pass && (own.has(k) || k in given || k in OPS)) throw new Error(`"${name}" is already taken`);
          own.add(k); names.set(k, v);
        };
        let m;
        if (m = line.match(/^([a-z_@][\w.@]*):\s*/i)) { define(m[1], pc); line = line.slice(m[0].length); }
        if (!line) return;
        if (m = line.match(/^([a-z_@][\w.@]*)\s*=\s*(.+)$/i)) return define(m[1], value(m[2], 1).value);
        const [, word, rest] = line.match(/^(\S+)\s*(.*)$/), op = word.toUpperCase();
        const byte = (v) => { if (pass && (v < -128 || v > 255)) throw new Error(`${v} does not fit in a byte`); out.push(v & 255); };
        if (op === ".BYTE" || op === ".DB") { for (const x of split(rest)) byte(value(x).value); return; }
        if (op === ".WORD" || op === ".DW") { for (const x of split(rest)) { const v = value(x).value; out.push(v & 255, v >> 8 & 255); } return; }
        if (op === ".TEXT") { if (!(m = rest.match(/^"([^"]*)"$/))) throw new Error('.text needs "quotes"'); out.push(...font(m[1])); return; }
        if (op === ".RES") { const [a, b = "0"] = split(rest), k = value(a, 1).value; if (k < 0 || k > 2048) throw new Error("bad .res size"); for (let i = 0; i < k; i++) out.push(value(b).value & 255); return; }
        const modes = OPS[op];
        if (!modes) throw new Error(`unknown instruction "${word}"`);
        let mode, expr = rest.trim(), wide = false;
        if (/^z:/i.test(expr)) expr = expr.slice(2);
        if (!expr) mode = modes.acc !== undefined ? "acc" : "imp";
        else if (/^a$/i.test(expr) && modes.acc !== undefined) mode = "acc";
        else if (expr[0] === "#") { mode = "imm"; expr = expr.slice(1); }
        else if (m = expr.match(/^\((.+)\)\s*,\s*y$/i)) { mode = "iny"; expr = m[1]; }
        else if (m = expr.match(/^\((.+),\s*x\s*\)$/i)) { mode = "inx"; expr = m[1]; }
        else if (op === "JMP" && (m = expr.match(/^\((.+)\)$/))) { mode = "ind"; expr = m[1]; }
        else if (m = expr.match(/^(.+?)\s*,\s*([xy])$/i)) { mode = "ab" + m[2].toLowerCase(); expr = m[1]; }
        else mode = modes.rel !== undefined ? "rel" : "abs";
        if (mode === "acc" || mode === "imp") { if (modes[mode] === undefined) throw new Error(`${op} needs an operand`); out.push(modes[mode]); return; }
        const r = value(expr), short = { abs: "zp", abx: "zpx", aby: "zpy" }[mode];
        if (!pass) chosen[n] = short && modes[short] !== undefined && r.known && r.value >= 0 && r.value < 256;
        if (chosen[n]) mode = short;
        else if (modes[mode] === undefined && short && modes[short] !== undefined) mode = short;
        if (modes[mode] === undefined) throw new Error(`${op} cannot be used that way`);
        out.push(modes[mode]);
        if (mode === "rel") { const d = r.value - pc - 2; if (pass && (d < -128 || d > 127)) throw new Error("branch is too far, use JMP"); out.push(d & 255); }
        else if (SIZE[mode] === 3) { if (pass && (r.value < 0 || r.value > 65535)) throw new Error("address is out of range"); out.push(r.value & 255, r.value >> 8 & 255); }
        else byte(r.value);
      } catch (x) { throw new Error(`Line ${n + 1}: ${x.message}\n  ${raw.trim()}`); }
    });
  }
  const labels = {};
  for (const k of own) labels[k] = names.get(k);
  return { code: Uint8Array.from(out), labels };
}
