// The talking player: like the one in film.js, but no sound comes in from outside. The NES makes the voice itself.
// Three oscillators, one for each resonance (formant) of a mouth, start again at every pulse of the vocal cords. Every 264
// cycles the program adds them up and sets the sound output: 6.8 kHz. The controller only brings 11 numbers per frame that say
// how the mouth is shaped, next to the changes for the picture and the notes for the sound chip.
import { assemble } from "./asm.js";
import { MONITOR, OAM, USER, USER_END } from "./monitor.js";

export const DRAWS = 20, DATA = 198, MOUTH = 11, CHIP = 8, HITS = 3, FILL = 8;
const TABLE = OAM; // sprites are off during a show, so their page is free
const pad = (n) => { let s = ""; if (n < 0 || n === 1) throw new Error("bad padding"); while (n >= 12 && n !== 13) { s += "JSR idle\n"; n -= 12; } if (n & 1) { s += "BIT $11\n"; n -= 3; } return s + "NOP\n".repeat(n / 2); };
const read = "STY $4016\nSTX $4016\n" + "CPX $4016\nROL A\n".repeat(8) + "PHA\n"; // 59 cycles; needs X = $40, Y = 1 and an even A
const zp = (...names) => names.map((n) => `PLA\nSTA ${n}\n`).join(""); // 7 cycles each, 8 for the registers above page 0
const move = (from, to) => [1, 2, 3].map((i) => `LDA ${from}${i}\nSTA ${to}${i}\n`).join("");
const step = (i) => `LDA AT${i}\nADC FQ${i}\nSTA AT${i}\nAND #$F8\nORA NOW${i}\n`;
// First half, 60 cycles: move the oscillators on and add up two of them.
const first = (end) => `${step(1)}TAX\n${step(2)}TAY\nCLC\nLDA TABLE,X\nADC TABLE,Y\nSTA SUM\nLDA AT3\nADC FQ3\nSTA AT3\nLDX #$40\nLDY #1\n${end}\n`;
// Second half, 66 cycles on each of its three ways: add the third, set the output, then the vocal cords. In the first part of
// a pulse the formants have the strengths UP, in the second part DOWN.
const second = (n) => `LDA AT3
 AND #$F8
 ORA NOW3
 TAX
 LDA SUM
 ADC TABLE,X
 STA $4011
 LDX #$40
 DEC LEFT
 BEQ pulse${n}
 LDA LEFT
 CMP HALF
 BNE same${n}
${move("DOWN", "NOW")}${pad(7)} JMP done${n}
same${n}: ${pad(24)} JMP done${n}
pulse${n}: LDA PERIOD
 STA LEFT
 LDA #0
 STA AT1
 STA AT2
 STA AT3
${move("UP", "NOW")}done${n}:
`;
const SOURCE = `
AT1 = $12
AT2 = $13
AT3 = $14
FQ1 = $15
FQ2 = $16
FQ3 = $17
NOW1 = $18
NOW2 = $19
NOW3 = $1A
UP1 = $1B
UP2 = $1C
UP3 = $1D
DOWN1 = $1E
DOWN2 = $1F
DOWN3 = $20
PERIOD = $21
HALF = $22
LEFT = $23
SUM = $24
TABLE = ${TABLE}
play: LDX #$FF
 TXS
 LDX #$40
 LDY #1
 BIT $2002
sync: BIT $2002
 BPL sync
 LDA #138
 STA $10
one: DEC $10
 BNE one
 LDA #138
 STA $10
two: DEC $10
 BNE two
 LDA #${DATA / 2}
 STA $10
data: ${first("LDA #0")}${read}${pad(8)}${second("a")}LDA #0
${read} DEC $10
 BEQ off
 JMP data
off: JSR half1          ; line 230: picture off, so that drawing can start early
${zp("FQ1", "FQ2", "FQ3", "UP1", "UP2")}${pad(15)} JSR half2
 LDA #0
 STA $2001
 LDA #${DRAWS / 2}
 STA $10
${pad(3)}
draw: ${first("CLC")}${zp("$2006", "$2006", ...Array(6).fill("$2007"))}${second("b")}${zp("$2006", "$2006", ...Array(6).fill("$2007"))} DEC $10
 BEQ on
 JMP draw
on: JSR half1
${zp("$2005", "$2005", "$2000", "$2001", "UP3", "DOWN1")}${pad(4)} JSR half2
${zp("DOWN2", "DOWN3", "PERIOD", "HALF", "$4000", "$4002", "$4004")}${pad(14)} JSR half1
${zp("$4006", "$4008", "$400A", "$400C", "$400E")}${pad(8)} JSR half2
${"PLA\nTAX\nPLA\nSTA $4000,X\n".repeat(HITS)}${pad(21)} JSR half1
${"PLA\n".repeat(FILL)}${pad(16)} JSR half2
 PLA                 ; bit 7: the show is over. Bit 0: this frame is one cycle longer.
 BMI over
 LSR
 BCS late
late: LDA #${DATA / 2}
 STA $10
${pad(48)} JMP data
over: JMP ${MONITOR}
half1: ${first("CLC")} RTS
half2: ${second("c")} RTS
idle: RTS
`;
/** 32 steps of a sine wave in 8 strengths, 3 dB apart (0 is silent). Three of them add up to at most 126. */
const WAVES = Uint8Array.from({ length: 256 }, (_, i) => Math.round(21 + 21 * ((i & 7) && 2 ** (((i & 7) - 7) / 2)) * Math.sin((i >> 3) * Math.PI / 16)));
const BRANCH = [0x10, 0x30, 0x50, 0x70, 0x90, 0xb0, 0xd0, 0xf0];
const size = (op) => op === 0x20 ? 3 : op === 0x60 || (op & 0x0f) === 0x08 || (op & 0x0f) === 0x0a ? 1 : (op & 0x1f) === 0x19 || (op & 0x0f) >= 0x0c ? 3 : 2;

export const TALKER = (() => {
  for (let gap = 0; gap < 256; gap++) { // move it until no timed branch crosses a page, which would cost a cycle
    const { code, labels } = assemble(`.res ${gap}, $EA\n${SOURCE}`, USER, {});
    if (code.length > USER_END - USER) break;
    let good = true;
    for (let i = labels.PLAY - USER; i < code.length; i += size(code[i])) if (BRANCH.includes(code[i])) {
      const next = USER + i + 2, to = next + (code[i + 1] << 24 >> 24);
      if (next >> 8 !== to >> 8) good = false;
    }
    if (!good) continue;
    return { code, init: labels.PLAY, labels, table: { at: TABLE, bytes: WAVES } };
  }
  throw new Error("The talking player does not fit.");
})();

/** The bytes of one frame in the order in which the player takes them: q is what Film.picture() made. */
export function talk(q, mouth, chip, hits, flags) {
  const n = DRAWS * 8, notes = [];
  for (let i = 0; i < HITS; i++) notes.push(...(hits[i] || [9, 0])); // $4009 does nothing
  return [...mouth.subarray(0, 5), ...q.slice(0, n), ...q.slice(n, n + 4), ...mouth.subarray(5, MOUTH), ...chip, ...notes, ...Array(FILL).fill(0), flags];
}
