// Things to try without an agent. They use the same tools an agent gets, so everything goes in through the controller port.
const box = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 240">${s}</svg>`;

// ---- Trumpet parade: the Grand March from Verdi's Aida (1871). The harmony, bass and drums are ours. ----
// Letters are the notes of the melody, numbers are lengths in twelfths of a beat.
const NOTE = { E: "D#4", A: "G#4", B: "A#4", C: "C5", D: "C#5", e: "D#5", R: "R" };
const THEME = ["A36 B4 E4 B4", "C12 C12 C12 C4 D4 A4", "C18 B6 A12 R12", "B6 C6 C9 B3 A6 R6 B9 C3"], TURN = "C12 B9 C3 C12 B4 C4 B4", CALL = "B9 E3 E24 A4 E4 A4";
const MARCH = [...THEME, "C12 B9 C3 C12 A9 B3", "B36 E12", ...THEME, TURN, "A36 A4 E4 A4", CALL, CALL, "B9 e3 e21 B3 B12", "B9 E3 E9 E3 E9 E3 E9 E3", ...THEME, TURN, "A36 R12"];
const CHORDS = [..."aaaaeaeaaaeeaaaaeaeaaeaaeeeeeeeeaaaaeaeaaeaa"];
const HIGH = { a: ["C4", "D#4"], e: ["A#3", "C#4"] }, LOW = { a: ["G#2", "D#3"], e: ["D#3", "A#2"] };
const herald = (x, up, step) => box(x + 8, 128, 16, 16, "#a45100") + box(x + 8, 120, 16, 8, "#000") + box(x + 8, 144, 16, 24, "#000") + box(x + 8, 168, 16, 8, "#c4d000")
  + box(x + (step ? 8 : 0), 176, 8, 24, "#a45100") + box(x + (step ? 8 : 16), 176, 8, 24, "#a45100")
  + box(x + 24, up ? 128 : 136, 32, 8, "#c4d000") + box(x + 56, up ? 120 : 128, 8, 24, "#c4d000") + box(x + 32, up ? 136 : 144, 16, 24, "#c83000");
const street = (step) => svg(box(0, 0, 256, 240, "#57bfff") + box(0, 184, 256, 56, "#ffa22a") + '<path d="M128 40L216 128L216 184L40 184L40 128Z" fill="#fce4b0"/>'
  + box(0, 72, 24, 112, "#fce4b0") + box(232, 72, 24, 112, "#fce4b0") + box(0, 64, 32, 8, "#c83000") + box(224, 64, 32, 8, "#c83000")
  + [0, 1, 2].map((i) => herald(16 + i * 80, (i + step) % 2, step)).join("")
  + box(0, 200, 256, 8, "#c83000") + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => box(i * 32 + step * 16, 216, 16, 8, "#c83000")).join(""));
const parade = {
  name: "Trumpet parade", doing: "The Grand March from Verdi's Aida.",
  steps: [["draw", { svg: [street(0), street(1)], fps: 100 / 60, text: [{ text: "AIDA  GRAND MARCH", x: 7, y: 3 }] }], ["play_music", {
    bpm: 300, sustain: true,
    pulse1: "D#4:12 " + MARCH.join(" ").replace(/([A-Ze])(\d+)/g, (_, n, l) => `${NOTE[n]}:${l}`),
    pulse2: "R:12 " + CHORDS.map((c) => HIGH[c].map((n) => n + ":12").join(" ")).join(" "),
    triangle: "R:12 " + CHORDS.map((c) => LOW[c].map((n) => n + ":10 R:2").join(" ")).join(" "),
    noise: "S:4 S:4 S:4 " + "K:12 S:12 K:12 S:4 S:4 S:4 ".repeat(22),
  }]],
};

// ChatGPT invented and drew this robot and wrote its tune, live through the connector. Five characters per block: x, y, width, height in tiles, colour.
const INK = ["#2038a8", "#5ce4e4", "#fcbc20", "#fcfcfc", "#000000", "#00989c"];
const blocks = (s) => svg(s.match(/.{5}/g).map((b) => { const [x, y, w, h, c] = [...b].map((v) => parseInt(v, 36)); return box(x * 8, y * 8, w * 8, h * 8, INK[c]); }).join(""));
const robot = {
  name: "Waving robot", doing: "A robot invented by ChatGPT, with its own tune.",
  steps: [["draw", { svg: ["00wu033411p34113613227312k5133j6313so131rp3111i113mr1125se147o4448p2257q4346r6147r411do444ep225dq434cr614dr4115j4544k6345k4254l4445l2314n3443o5244o322gja44fkc24hk921kk124nk124ph354oi534pi331oe564pf341ph315n9764p8324mb334nd624oe524oa142q9142sa142oc522pe312nc112nd212u8123t61138i8847ja648j8658j8519l614am414bn2149k212dk2129l612am412bn212b6234b5234a6414b52223b2542c4343c232jb254ic434jc23259e944ag7468cb469c955ae7569c815ae616gc117aa746bc548b233eb2337e212fe212ae113de113bf213", "00wu033411p34113613327313k5132j6312so133rp3131i113mr1125se147o4448p2257q4346r6147r411do444ep225dq434cr614dr4115j4544k6345k4254l4445l2314n3443o5244o322gja44fkc24hk921kk124nk124ph554oi734pi531qe564rf341rh315pb764ra324od334pf624qg524qc142sb142uc142qe522rg312pe112pf212mb123na1138i8847ja648j8658j8519l614am414bn2149k212dk2129l612am412bn212b6234b5234a6414b52223b2542c4343c232jb254ic434jc23259e944ag7468cb469c955ae7569c815ae616gc117aa746bc548b233eb2337e212fe212ae113de113bf213"].map(blocks), fps: 2.5, text: [{"text": "HI FROM CHATGPT", "x": 8, "y": 3}], text_color: 48 }], ["play_music", {"bpm": 150, "loop": true, "sustain": false, "pulse1": "F#5:2 R:1 A5:1 E5:2 D5:3 R:1 A4:2 B4:2 R:2 G5:2 R:1 B5:1 F#5:2 D5:3 R:1 E5:2 B4:2 R:2 C#5:2 E5:1 R:1 A5:3 R:1 C#6:2 B5:2 A5:2 E5:2 G5:3 F#5:1 E5:2 R:2 B4:2 C#5:2 D5:3 R:1", "pulse2": "R:4 F#4:2 A4:2 R:4 D5:2 F#5:2 R:4 G4:2 B4:2 R:4 D5:2 G5:2 R:2 A4:2 R:2 E5:2 R:2 G4:2 A4:2 R:2 R:4 C#5:2 A4:2 G4:2 E4:2 F#4:2 A4:2", "triangle": "D3:3 R:1 A2:2 R:2 B2:3 R:1 F#3:2 A2:2 G2:3 R:1 D3:2 R:2 E3:3 R:1 B2:2 G2:2 A2:3 R:1 E3:2 R:2 C#3:3 R:1 E3:2 C#3:2 A2:3 R:1 E3:2 A2:2 G2:2 A2:2 D3:3 R:1", "noise": "K:2 H:2 S:2 H:2 R:2 K:2 S:2 H:2 K:2 H:2 S:2 H:2 R:2 K:2 S:2 H:2 K:2 H:2 S:2 H:2 R:2 K:2 S:2 H:2 K:2 H:2 S:2 H:2 R:2 K:2 S:2 H:2"}]],
};

// ---- Firefly Jar: a small game that runs on the NES itself. ----
const star = (x, y) => box(x, y, 8, 8, "#fff");
const night = svg(box(0, 0, 256, 240, "#001080") + box(200, 40, 24, 24, "#fff") + box(192, 48, 40, 8, "#fff") + star(40, 56) + star(88, 40) + star(152, 64) + star(24, 104) + star(120, 96) + star(232, 112)
  + '<path d="M0 176L64 144L128 176L192 136L256 168L256 240L0 240Z" fill="#005000"/>' + box(0, 216, 256, 24, "#00a800"));
const jar = {
  name: "Firefly Jar", doing: "A game. Catch the fireflies with left and right (the arrow keys on a keyboard). A miss sets your score back to 0.",
  steps: [["draw", { svg: [night], text: [{ text: "SCORE", x: 3, y: 2 }, { text: "BEST", x: 20, y: 2 }] }], ["run_6502", { source: `
JAR = $10
ONES = $11
TENS = $12
BEST1 = $13
BEST10 = $14
FLYX = $20
FLYY = $24
init: LDA #112
 STA JAR
 LDX #31
copy: LDA things,X
 STA OAM,X
 DEX
 BPL copy
 LDX #3
start: LDA heights,X
 STA FLYY,X
 JSR place
 DEX
 BPL start
 RTS
tick: LDA #$18        ; sprites use the background tiles, for the blocks
 STA CTRL
 LDA PAD
 AND #$80
 BEQ left
 LDA JAR
 CMP #216
 BCS left
 ADC #3
 STA JAR
left: LDA PAD
 AND #$40
 BEQ flies
 LDA JAR
 CMP #11
 BCC flies
 SBC #3
 STA JAR
flies: LDX #3
fly: INC FLYY,X
 LDA FRAME
 AND #1
 BNE height
 TXA                 ; sway, each one at its own moment
 ASL
 ASL
 ASL
 ASL
 ADC FRAME
 AND #$20
 BEQ east
 DEC FLYX,X
 JMP height
east: INC FLYX,X
height: LDA FLYY,X
 CMP #196
 BCC next
 CMP #212
 BCS missed
 LDA FLYX,X
 SEC
 SBC JAR
 CLC
 ADC #7
 CMP #39
 BCS next
 JSR point
 JMP again
missed: LDA #0
 STA ONES
 STA TENS
again: LDA #32
 STA FLYY,X
 JSR place
next: TXA
 ASL
 ASL
 TAY
 LDA FLYY,X
 STA OAM+16,Y
 LDA FLYX,X
 STA OAM+19,Y
 DEX
 BPL fly
 LDX #0
 LDA JAR
side: STA OAM+3,X
 CLC
 ADC #8
 INX
 INX
 INX
 INX
 CPX #16
 BNE side
 LDY #2              ; both scores, on tile row 2
 LDX #9
 LDA TENS
 JSR SETTILE
 LDX #10
 LDA ONES
 JSR SETTILE
 LDX #25
 LDA BEST10
 JSR SETTILE
 LDX #26
 LDA BEST1
 JMP SETTILE
place: JSR RAND
 AND #$7F
 ADC #56
 STA FLYX,X
 RTS
point: INC ONES
 LDA ONES
 CMP #10
 BNE compare
 LDA #0
 STA ONES
 INC TENS
 LDA TENS
 CMP #10
 BNE compare
 LDA #9
 STA TENS
 STA ONES
compare: LDA TENS
 CMP BEST10
 BCC kept
 BNE better
 LDA ONES
 CMP BEST1
 BCC kept
better: LDA TENS
 STA BEST10
 LDA ONES
 STA BEST1
kept: RTS
heights: .byte 40,84,128,172
things: .byte 199,$26,1,0, 199,$26,1,0, 199,$26,1,0, 199,$26,1,0
 .byte 0,$27,1,0, 0,$27,1,0, 0,$27,1,0, 0,$27,1,0
` }], ["play_music", { bpm: 96, pulse1: "E5:2 G5:2 B5:4 A5:2 G5:2 D5:4 C5:2 E5:2 G5:4 F#5:2 D5:2 E5:4 R:4 B4:2 E5:2 G5:4 F#5:4 D5:2 B4:2 C5:4 B4:4 E5:4", triangle: "E3:6 R:2 G3:6 R:2 C3:6 R:2 D3:6 R:2 E3:6 R:2 B2:6 R:2 C3:4 D3:4 E3:6 R:2" }]],
};
// ---- Ask a Cat: a talk show. The NES makes the voices. It is a play_show call, kept in its own file. ----
const cat = { name: "Ask a Cat", doing: "A talk show where dogs call in. The NES makes every voice itself.", steps: [["play_show", "ask-a-cat.json"]] };
export const EXAMPLES = [cat, parade, robot, jar];
