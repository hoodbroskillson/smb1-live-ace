// The program that lives in NES RAM after the takeover. It draws what is waiting, then reads orders from controller 1:
//   0                     end of this frame's orders
//   n lo hi b1..bn        write n bytes (1 to 254) to an address
//   255 lo hi             call an address once
// It asks for every byte by reading the controller, so nothing depends on exact timing.
import { assemble } from "./asm.js";

export const VBUF = 0x0100, OAM = 0x0200, USER = 0x0300, USER_END = 0x0700, MONITOR = 0x0700;
/** Names that agent programs can use. */
export const NAMES = {
  PAD: 0xf6, FRAME: 0xf7, SEED: 0xf8, CTRL: 0xf9, MASK: 0xfa, SCROLLX: 0xfb, SCROLLY: 0xfc, VLEN: 0xf4, OAM, VBUF,
};
const SOURCE = `
TMP = $F0
PTR = $F1
CNT = $F3
SP = $F5
start: SEI
 CLD
 LDX #$FF
 TXS
 INX
 TXA
zero: STA $00,X
 INX
 BNE zero
 STA VBUF
hide: LDA #$F8
 STA OAM,X
 INX
 BNE hide
 LDA #$10
 STA CTRL
 LDA #$1E
 STA MASK
 STA SEED
 LDA #$40
 STA $4017
 LDA #$0F
 STA $4015
wait: BIT $2002
blank: BIT $2002
 BPL blank
 LDA #>OAM
 STA $4014
 TSX
 STX SP
 LDX #$FF
 TXS
run: PLA            ; waiting tiles: count, address high, low, data
 BEQ drawn
 TAX
 PLA
 STA $2006
 PLA
 STA $2006
copy: PLA
 STA $2007
 DEX
 BNE copy
 BEQ run
drawn: LDX SP
 TXS
 STA VLEN
 STA VBUF
 LDA SCROLLX
 STA $2005
 LDA SCROLLY
 STA $2005
 LDA CTRL
 STA $2000
 LDA MASK
 STA $2001
 INC FRAME
order: JSR get
 BEQ end
 STA CNT
 JSR get
 STA PTR
 JSR get
 STA PTR+1
 LDY #0
 LDA CNT
 CMP #255
 BEQ once
poke: JSR get
 STA (PTR),Y
 INY
 CPY CNT
 BNE poke
 BEQ order
once: JSR far
 JMP order
far: JMP (PTR)
end: JSR hook
 JMP wait
hook: JMP none
none: RTS
get: LDA #1
 STA TMP
 STA $4016
 LSR
 STA $4016
more: LDA $4016
 LSR
 ROL TMP
 BCC more
 LDA TMP
 RTS
settile: STX TMP    ; A = tile, X = column, Y = row; skipped when this frame's room is used up
 LDX VLEN
 CPX #$64
 BCS none
 PHA
 LDA #1
 JSR vput
 TYA
 LSR
 LSR
 LSR
 ORA #$20
 JSR vput
 TYA
 ASL
 ASL
 ASL
 ASL
 ASL
 ORA TMP
 JSR vput
 PLA
vput: LDX VLEN
 STA VBUF,X
 INX
 STX VLEN
 LDA #0
 STA VBUF,X
 RTS
rand: LDA SEED
 ASL
 BCC even
 EOR #$1D
even: STA SEED
 RTS
`;
const built = assemble(SOURCE, MONITOR, NAMES);
if (built.code.length > 256) throw new Error("monitor is too big");
export const CODE = built.code, AT = built.labels;
Object.assign(NAMES, { VPUT: AT.VPUT, SETTILE: AT.SETTILE, RAND: AT.RAND });

/** What the loader from the takeover wants: address - 1, length, the bytes backwards, then "jump". */
export function bootstrap() {
  const out = [];
  for (let i = 0; i < CODE.length; i += 255) {
    const part = CODE.slice(i, i + 255), a = MONITOR + i - 1;
    out.push(a >> 8, a & 255, part.length, ...part.reverse());
  }
  return Uint8Array.from([...out, 0x80, MONITOR >> 8, MONITOR & 255]);
}
