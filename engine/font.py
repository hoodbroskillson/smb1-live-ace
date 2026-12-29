"""Draws the page's pixel font and writes web/pixel.ttf and web/pixel-bold.ttf. No packages needed: python engine/font.py

Eight dots are one em, so text is sharp at 8, 16, 24... pixels. Rows run from the top of the capitals; rows 8 and 9 hang
below the line. "3|" in front of a glyph skips three rows. Bold is the same drawing, one dot wider, as on old consoles.
"""
import struct
from pathlib import Path

GLYPHS = r"""
A .###. #...# #...# ##### #...# #...# #...#
B ####. #...# #...# ####. #...# #...# ####.
C .###. #...# #.... #.... #.... #...# .###.
D ####. #...# #...# #...# #...# #...# ####.
E ##### #.... #.... ####. #.... #.... #####
F ##### #.... #.... ####. #.... #.... #....
G .###. #...# #.... #.### #...# #...# .###.
H #...# #...# #...# ##### #...# #...# #...#
I ### .#. .#. .#. .#. .#. ###
J ..### ...#. ...#. ...#. ...#. #..#. .##..
K #...# #..#. #.#.. ##... #.#.. #..#. #...#
L #.... #.... #.... #.... #.... #.... #####
M #...# ##.## #.#.# #.#.# #...# #...# #...#
N #...# ##..# ##..# #.#.# #..## #..## #...#
O .###. #...# #...# #...# #...# #...# .###.
P ####. #...# #...# ####. #.... #.... #....
Q .###. #...# #...# #...# #...# #..#. .##.#
R ####. #...# #...# ####. #.#.. #..#. #...#
S .###. #...# #.... .###. ....# #...# .###.
T ##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..
U #...# #...# #...# #...# #...# #...# .###.
V #...# #...# #...# #...# #...# .#.#. ..#..
W #...# #...# #...# #.#.# #.#.# ##.## #...#
X #...# #...# .#.#. ..#.. .#.#. #...# #...#
Y #...# #...# .#.#. ..#.. ..#.. ..#.. ..#..
Z ##### ....# ...#. ..#.. .#... #.... #####
0 .##.. #..#. #..#. #..#. #..#. #..#. .##..
1 ..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.
2 .###. #...# ....# ..##. .#... #.... #####
3 .###. #...# ....# ..##. ....# #...# .###.
4 ...#. ..##. .#.#. #..#. ##### ...#. ...#.
5 ##### #.... ####. ....# ....# #...# .###.
6 .###. #.... #.... ####. #...# #...# .###.
7 ##### ....# ...#. ..#.. ..#.. ..#.. ..#..
8 .###. #...# #...# .###. #...# #...# .###.
9 .###. #...# #...# .#### ....# ....# .###.
a 2| .##. ...# .### #..# .###
b #... #... ###. #..# #..# #..# ###.
c 2| .### #... #... #... .###
d ...# ...# .### #..# #..# #..# .###
e 2| .##. #..# #### #... .###
f .## .#. ### .#. .#. .#. .#.
g 2| .### #..# #..# #..# .### ...# .##.
h #... #... ###. #..# #..# #..# #..#
i # . # # # # #
j .# .. .# .# .# .# .# .# #.
k #... #... #..# #.#. ##.. #.#. #..#
l #. #. #. #. #. #. .#
m 2| ####. #.#.# #.#.# #.#.# #.#.#
n 2| ###. #..# #..# #..# #..#
o 2| .##. #..# #..# #..# .##.
p 2| ###. #..# #..# #..# ###. #... #...
q 2| .### #..# #..# #..# .### ...# ...#
r 2| #.# ##. #.. #.. #..
s 2| .### #... .##. ...# ###.
t .#. .#. ### .#. .#. .#. .##
u 2| #..# #..# #..# #..# .###
v 2| #...# #...# .#.#. .#.#. ..#..
w 2| #.#.# #.#.# #.#.# #.#.# .#.#.
x 2| #..# #..# .##. #..# #..#
y 2| #..# #..# #..# #..# .### ...# .##.
z 2| #### ...# .##. #... ####
. 6| #
, 6| .# #.
: 3| # . . #
; 3| .# .. .. .# #.
! # # # # # . #
? .###. #...# ....# ..##. ..#.. ..... ..#..
' # #
" #.# #.#
( .# #. #. #. #. #. .#
) #. .# .# .# .# .# #.
[ ## #. #. #. #. #. ##
] ## .# .# .# .# .# ##
/ ....# ...#. ...#. ..#.. .#... .#... #....
\ #.... .#... .#... ..#.. ...#. ...#. ....#
- 3| ###
_ 7| ####
+ 1| ..#.. ..#.. ##### ..#.. ..#..
= 2| #### .... ####
@ .###. #...# #.### #.#.# #.##. #.... .###.
# .#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.
$ ..#.. .#### #.#.. .###. ..#.# ####. ..#..
% ##..# ##..# ...#. ..#.. .#... #..## #..##
& .##.. #..#. #..#. .##.. #..## #..#. .##.#
* 1| #.#.# .###. ##### .###. #.#.#
< ...# ..#. .#.. #... .#.. ..#. ...#
> #... .#.. ..#. ...# ..#. .#.. #...
| # # # # # # #
… 6| #.#.#
– 3| #####
✓ 1| ....# ...#. #.#.. .#...
✗ 1| #...# .#.#. ..#.. .#.#. #...#
▶ #... ##.. ###. #### ###. ##.. #...
◀ ...# ..## .### #### .### ..## ...#
▲ 1| ...#... ..###.. .#####. #######
▼ 2| #######  .#####. ..###.. ...#...
"""
BOLD = r"""
G .#####. ##...## ##..... ##.#### ##...## ##...## .#####.
m 2| ######. ##.#.## ##.#.## ##.#.## ##.#.##
w 2| ##.#.## ##.#.## ##.#.## ##.#.## .#####.
M ##...## ###.### ####### ##.#.## ##...## ##...## ##...##
N ##...## ###..## ####.## ##.#### ##..### ##...## ##...##
W ##...## ##...## ##...## ##.#.## ####### ###.### ##...##
. 5| ## ##
, 5| .## .## ##.
▶ #... ##.. ###. #### ###. ##.. #...
◀ ...# ..## .### #### .### ..## ...#
▲ 1| ...#... ..###.. .#####. #######
▼ 2| #######  .#####. ..###.. ...#...
"""
SAME = {"“": '"', "”": '"', "‘": "'", "’": "'", "—": "–"}
DOT = 128

def read(sheet):
    out = {}
    for line in sheet.strip().splitlines():
        ch, *rows = line.split()
        skip = int(rows.pop(0)[:-1]) if rows[0][1:] == "|" and rows[0][0].isdigit() else 0
        out[ch] = [""] * skip + rows
    return out

def outline(rows):
    """Traces the edges of the drawing, clockwise, so that dots that touch become one shape without seams."""
    on = {(x, 7 - y) for y, r in enumerate(rows) for x, c in enumerate(r) if c == "#"}
    go = {}
    for x, y in on: # y is the top of the dot
        for near, a, b in (((x, y + 1), (x, y), (x + 1, y)), ((x + 1, y), (x + 1, y), (x + 1, y - 1)), ((x, y - 1), (x + 1, y - 1), (x, y - 1)), ((x - 1, y), (x, y - 1), (x, y))):
            if near not in on: go.setdefault(a, []).append(b)
    loops = []
    while go:
        at = start = next(iter(go)); way = None; path = []
        while True:
            ends = go[at]
            # Where two dots meet at a corner, turn right to stay on the same dot.
            to = ends[0] if way is None or len(ends) == 1 else next(e for e in ends if (e[0] - at[0], e[1] - at[1]) == (way[1], -way[0]))
            ends.remove(to)
            if not ends: del go[at]
            new = (to[0] - at[0], to[1] - at[1])
            if new != way: path.append(at)
            way, at = new, to
            if at == start: break
        loops.append(path)
    return loops

def glyph(loops):
    if not loops: return b""
    pts = [(x * DOT, y * DOT) for l in loops for x, y in l]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    ends, n = [], -1
    for l in loops: n += len(l); ends.append(n)
    d = struct.pack(">hhhhh", len(loops), min(xs), min(ys), max(xs), max(ys)) + struct.pack(f">{len(ends)}HH", *ends, 0) + b"\1" * len(pts)
    for v in (xs, ys): d += struct.pack(f">{len(v)}h", *(b - a for a, b in zip([0] + v, v)))
    return d + b"\0" * (-len(d) % 4)

def font(path, chars, bold):
    names = sorted(chars, key=ord)
    box = ["#####"] + ["#...#"] * 5 + ["#####"]
    shapes = [glyph(outline(box)), b""] + [glyph(outline(chars[c])) for c in names]
    wide = [6, 4 + bold] + [max(map(len, chars[c])) + 1 for c in names]
    gid = {32: 1, 160: 1, **{ord(c): i + 2 for i, c in enumerate(names)}}
    gid.update({ord(k): gid[ord(v)] for k, v in SAME.items()})
    up, down, most = 8 * DOT, 2 * DOT, max(wide) * DOT
    loca = [0]
    for s in shapes: loca.append(loca[-1] + len(s))
    codes = sorted(gid); n = len(codes) + 1; p = 1
    while p * 2 <= n: p *= 2
    seg = codes + [0xffff]
    delta = [(gid[c] - c) & 0xffff for c in codes] + [1]
    sub = struct.pack(">HHHHHHH", 4, 16 + 8 * n, 0, n * 2, p * 2, p.bit_length() - 1, (n - p) * 2) + struct.pack(f">{n}HH{n}H{n}H{n}H", *seg, 0, *seg, *delta, *[0] * n)
    words = {1: "SMB1 Live ACE", 2: "Bold" if bold else "Regular", 4: "SMB1 Live ACE" + " Bold" * bold, 6: "SMB1LiveACE-" + ("Bold" if bold else "Regular")}
    text = b"".join(w.encode("utf-16-be") for w in words.values()); rec = b""; at = 0
    for k, w in words.items(): rec += struct.pack(">HHHHHH", 3, 1, 0x409, k, len(w) * 2, at); at += len(w) * 2
    points = max((struct.unpack(">H", s[10 + 2 * (k - 1):12 + 2 * (k - 1)])[0] + 1 for s in shapes if s for k in [struct.unpack(">h", s[:2])[0]]))
    lines = max(struct.unpack(">h", s[:2])[0] for s in shapes if s)
    tables = {
        "OS/2": struct.pack(">HhHHH10hh10s4L4sHHHhhhHH2LhhHHH", 4, most // 2, 700 if bold else 400, 5, 0, *[512] * 8, 64, 256, 0, bytes(10), 3, 0, 0, 0, b"NONE", 0x20 if bold else 0x40, 32, max(codes), up, -down, 0, up, down, 1, 0, 5 * DOT, 7 * DOT, 0, 32, 1),
        "cmap": struct.pack(">HHHHL", 0, 1, 3, 1, 12) + sub,
        "glyf": b"".join(shapes),
        "head": struct.pack(">LLLLHHQQhhhhHHhhh", 0x10000, 0x10000, 0, 0x5f0f3cf5, 3, 8 * DOT, 0, 0, 0, -down, most, up, bold, 8, 2, 1, 0),
        "hhea": struct.pack(">LhhhHhhhhhhhhhhhH", 0x10000, up, -down, 0, most, 0, 0, most, 1, 0, 0, 0, 0, 0, 0, 0, len(wide)),
        "hmtx": b"".join(struct.pack(">Hh", w * DOT, struct.unpack(">h", s[2:4])[0] if s else 0) for w, s in zip(wide, shapes)),
        "loca": struct.pack(f">{len(loca)}L", *loca),
        "maxp": struct.pack(">LHHHHHHHHHHHHHH", 0x10000, len(shapes), points, lines, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
        "name": struct.pack(">HHH", 0, len(words), 6 + len(rec)) + rec + text,
        "post": struct.pack(">LLhhLLLLL", 0x30000, 0, -DOT, DOT, 0, 0, 0, 0, 0),
    }
    total = lambda b: sum(struct.unpack(f">{len(b) // 4}L", b)) & 0xffffffff
    out = struct.pack(">LHHHH", 0x10000, len(tables), 128, 3, len(tables) * 16 - 128); body = b""; at = 12 + 16 * len(tables)
    for tag, data in tables.items():
        full = data + b"\0" * (-len(data) % 4)
        out += struct.pack(">4sLLL", tag.encode(), total(full), at + len(body), len(data)); body += full
    whole = bytearray(out + body)
    head = at + sum(len(d) + (-len(d) % 4) for t, d in tables.items() if t < "head")
    whole[head + 8:head + 12] = struct.pack(">L", (0xb1b0afba - total(bytes(whole))) & 0xffffffff)
    path.write_bytes(whole)
    print(path.name, len(whole), "bytes")

def widen(rows): return [("".join("#" if c == "#" or (i and r[i - 1] == "#") else "." for i, c in enumerate(r + "."))) if r else r for r in rows]

if __name__ == "__main__":
    web, thin = Path(__file__).parent.parent / "web", read(GLYPHS)
    font(web / "pixel.ttf", thin, 0)
    font(web / "pixel-bold.ttf", {**{c: widen(r) for c, r in thin.items()}, **read(BOLD)}, 1)
