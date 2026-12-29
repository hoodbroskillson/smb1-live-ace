// Turns pictures into what the cartridge can show: its own 256 background tiles and four sets of three colours.
const USABLE = []; // the NES colours without duplicates of black and the out-of-range black
for (let i = 0; i < 64; i++) if ((i & 15) < 13 || i === 0x0f) USABLE.push(i);

/** Pictures are RGBA, 256x240. Text rows are { x, y, tiles } on the 32x30 grid. */
export function encode(pictures, chr, rgb, text = [], textColor) {
  const D = new Float32Array(4096); // distance between NES colours, weighted for the eye
  const far = (r, g, b, c) => { const m = (r + rgb[c * 3]) / 512; r -= rgb[c * 3]; g -= rgb[c * 3 + 1]; b -= rgb[c * 3 + 2]; return (2 + m) * r * r + 4 * g * g + (3 - m) * b * b; };
  for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) D[a * 64 + b] = far(rgb[a * 3], rgb[a * 3 + 1], rgb[a * 3 + 2], b);
  const memo = new Int8Array(32768).fill(-1);
  const near = (r, g, b) => {
    const k = r >> 3 << 10 | g >> 3 << 5 | b >> 3;
    if (memo[k] < 0) memo[k] = USABLE.reduce((p, c) => far(r, g, b, c) < far(r, g, b, p) ? c : p);
    return memo[k];
  };
  const maps = pictures.map((d) => { const m = new Uint8Array(61440); for (let i = 0; i < 61440; i++) m[i] = near(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); return m; });

  // Colour counts for every 16x16 area of every picture.
  const areas = [], common = new Float64Array(64);
  for (const m of maps) for (let y = 0; y < 15; y++) for (let x = 0; x < 16; x++) {
    const h = new Float32Array(64);
    // Only colours that fill at least 2x2 pixels count. The rest is edge smoothing, which would waste palette places.
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const o = (y * 16 + j) * 256 + x * 16 + i, dx = i < 15 ? 1 : -1, dy = j < 15 ? 256 : -256, c = m[o];
      if ((m[o + dx] === c || m[o - dx] === c && i % 15) && (m[o + dy] === c || m[o - dy] === c && j % 15)) h[c]++;
    }
    areas.push(h);
    for (let c = 0; c < 64; c++) common[c] += Math.sqrt(h[c]); // favours colours that turn up in many areas
  }
  const back = USABLE.reduce((p, c) => common[c] > common[p] ? c : p);
  const cost = (h, set) => { let s = 0; for (let c = 0; c < 64; c++) if (h[c]) { let d = 1e9; for (const k of set) d = Math.min(d, D[c * 64 + k]); s += h[c] * d; } return s; };
  const pick = (h) => { // the best three colours beside the backdrop
    const set = [back], seen = USABLE.filter((c) => h[c] && c !== back);
    while (set.length < 4) {
      let best = -1, low = cost(h, set) - 1e-6;
      for (const c of seen) { const v = cost(h, [...set, c]); if (v < low) { low = v; best = c; } }
      if (best < 0) break;
      set.push(best);
    }
    return set;
  };
  const K = text.length ? 3 : 4, kinds = [];
  let worst = areas.map((h) => cost(h, [back]));
  for (let k = 0; k < K; k++) { // start from the areas served worst so far
    const set = pick(areas[worst.indexOf(Math.max(...worst))]);
    kinds.push(set);
    worst = worst.map((v, i) => Math.min(v, cost(areas[i], set)));
  }
  for (let round = 0; round < 6; round++) {
    const sums = kinds.map(() => new Float32Array(64));
    for (const h of areas) {
      let b = 0, low = Infinity;
      kinds.forEach((s, k) => { const v = cost(h, s); if (v < low) { low = v; b = k; } });
      for (let c = 0; c < 64; c++) sums[b][c] += h[c];
    }
    sums.forEach((h, k) => { if (h.some(Boolean)) kinds[k] = pick(h); });
  }
  for (const s of kinds) while (s.length < 4) s.push(s.at(-1) === back ? 0x30 : s.at(-1));
  if (text.length) {
    const light = rgb[back * 3] * 0.3 + rgb[back * 3 + 1] * 0.59 + rgb[back * 3 + 2] * 0.11 > 110;
    kinds.push([back, textColor ?? (light ? 0x0f : 0x30), ...kinds[0].slice(2, 4)]);
  }

  // Background tiles, as colour numbers and as counts.
  const tiles = new Uint8Array(16384), counts = new Uint8Array(1024);
  for (let t = 0; t < 256; t++) for (let i = 0; i < 64; i++) {
    const at = 4096 + t * 16 + (i >> 3), bit = 7 - (i & 7), v = chr[at] >> bit & 1 | (chr[at + 8] >> bit & 1) << 1;
    tiles[t * 64 + i] = v; counts[t * 4 + v]++;
  }
  const letters = new Set(text.map((r) => `${r.x >> 1},${r.y >> 1}`).concat(text.flatMap((r) => r.tiles.map((_, i) => `${r.x + i >> 1},${r.y >> 1}`))));
  const err = new Float32Array(256);
  const pages = pictures.map((d) => {
    const nt = new Uint8Array(1024);
    for (let ay = 0; ay < 15; ay++) for (let ax = 0; ax < 16; ax++) {
      let low = Infinity, attr = 0, found = null;
      for (let k = 0; k < 4; k++) {
        if (text.length && (k === 3) !== letters.has(`${ax},${ay}`)) continue;
        const set = kinds[k], four = [];
        let sum = 0;
        for (let q = 0; q < 4; q++) {
          const ox = ax * 16 + (q & 1) * 8, oy = ay * 16 + (q >> 1) * 8, mean = [0, 0, 0];
          for (let i = 0; i < 64; i++) {
            const o = ((oy + (i >> 3)) * 256 + ox + (i & 7)) * 4;
            for (let c = 0; c < 4; c++) err[i * 4 + c] = far(d[o], d[o + 1], d[o + 2], set[c]);
            mean[0] += d[o] / 64; mean[1] += d[o + 1] / 64; mean[2] += d[o + 2] / 64;
          }
          let best = 0x24, least = Infinity;
          for (let t = 0x24; t < 256; t++) { // the tiles before $24 are digits and letters, which look like typos in a picture
            // How far the tile's average colour is off, then how far each pixel is off.
            let r = 0, g = 0, b = 0;
            for (let c = 0; c < 4; c++) { const n = counts[t * 4 + c] / 64, p = set[c] * 3; r += n * rgb[p]; g += n * rgb[p + 1]; b += n * rgb[p + 2]; }
            r -= mean[0]; g -= mean[1]; b -= mean[2];
            let e = 24 * (2.5 * r * r + 4 * g * g + 2.5 * b * b);
            for (let i = 0; i < 64 && e < least; i++) e += err[i * 4 + tiles[t * 64 + i]];
            if (e < least) { least = e; best = t; }
          }
          four.push(best); sum += least;
        }
        if (sum < low) { low = sum; attr = k; found = four; }
      }
      const at = ay * 64 + ax * 2;
      nt[at] = found[0]; nt[at + 1] = found[1]; nt[at + 32] = found[2]; nt[at + 33] = found[3];
      nt[960 + (ay >> 1) * 8 + (ax >> 1)] |= attr << ((ax & 1) * 2 + (ay & 1) * 4);
    }
    for (const r of text) r.tiles.forEach((t, i) => { nt[r.y * 32 + r.x + i] = t; });
    return nt;
  });
  return { pages, pal: Uint8Array.from(kinds.flat()) };
}

/** What the NES will show for a tile map, as RGBA. */
export function render(page, pal, chr, rgb) {
  const d = new Uint8ClampedArray(245760);
  for (let y = 0; y < 240; y++) for (let x = 0; x < 256; x++) {
    const t = page[(y >> 3) * 32 + (x >> 3)], at = 4096 + t * 16 + (y & 7), bit = 7 - (x & 7), v = chr[at] >> bit & 1 | (chr[at + 8] >> bit & 1) << 1;
    const k = page[960 + (y >> 5) * 8 + (x >> 5)] >> ((x >> 4 & 1) * 2 + (y >> 4 & 1) * 4) & 3, c = pal[v ? k * 4 + v : 0] * 3, o = (y * 256 + x) * 4;
    d[o] = rgb[c]; d[o + 1] = rgb[c + 1]; d[o + 2] = rgb[c + 2]; d[o + 3] = 255;
  }
  return d;
}

/** A 16x16-grid sheet of both tile tables as RGBA, for show_tiles. */
export function sheet(chr) {
  const w = 256, h = 128, d = new Uint8ClampedArray(w * h * 4), ink = [[0, 0, 0], [255, 90, 70], [255, 255, 255], [90, 170, 255]];
  for (let t = 0; t < 512; t++) for (let i = 0; i < 64; i++) {
    const at = t * 16 + (i >> 3), bit = 7 - (i & 7), v = chr[at] >> bit & 1 | (chr[at + 8] >> bit & 1) << 1;
    const o = (((t & 255) >> 4) * 8 + (i >> 3)) * w + (t >> 8) * 128 + (t & 15) * 8 + (i & 7);
    d.set([...ink[v], 255], o * 4);
  }
  return { data: d, width: w, height: h };
}
