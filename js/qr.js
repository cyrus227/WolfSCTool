// Zero-dependency ISO/IEC 18004 QR Code generator (Byte mode, Versions 1–40, ECC Level L).
// Renders crisp inline SVG with quiet zone for reliable mobile camera scanning.

// Total codewords and ECC Level L block layout [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
const ECC_L = [
  null,
  [7, 1, 19, 0, 0],     [10, 1, 34, 0, 0],    [15, 1, 55, 0, 0],    [20, 1, 80, 0, 0],    [26, 1, 108, 0, 0],
  [18, 2, 68, 0, 0],    [20, 2, 78, 0, 0],    [24, 2, 97, 0, 0],    [30, 2, 116, 0, 0],   [18, 2, 68, 2, 69],
  [20, 4, 81, 0, 0],    [24, 2, 92, 2, 93],   [26, 4, 107, 0, 0],   [30, 3, 115, 1, 116], [22, 5, 87, 1, 88],
  [24, 5, 98, 1, 99],   [28, 1, 107, 5, 108], [30, 5, 120, 1, 121], [28, 3, 113, 4, 114], [28, 3, 107, 5, 108],
  [28, 4, 116, 4, 117], [28, 2, 111, 7, 112], [30, 4, 121, 5, 122], [30, 6, 117, 4, 118], [26, 8, 106, 4, 107],
  [28, 10, 114, 2, 115],[30, 8, 122, 4, 123], [30, 3, 117, 10, 118],[30, 7, 116, 7, 117], [30, 5, 115, 10, 116],
  [30, 13, 115, 3, 116],[30, 17, 115, 0, 0],  [30, 17, 115, 1, 116],[30, 13, 115, 6, 116],[30, 12, 121, 7, 122],
  [30, 6, 121, 14, 122],[30, 17, 122, 4, 123],[30, 4, 122, 18, 123],[30, 20, 117, 4, 118],[30, 19, 118, 6, 119]
];

const ALIGN_POS = [
  [], [],
  [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170]
];

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 40; v++) {
    const [, g1b, g1d, g2b, g2d] = ECC_L[v];
    const capBits = (g1b * g1d + g2b * g2d) * 8;
    const countBits = v <= 9 ? 8 : 16;
    if (4 + countBits + byteLen * 8 <= capBits) return v;
  }
  throw new Error("QR payload exceeds Version 40 capacity");
}

function buildCodewords(bytes, version) {
  const [ecLen, g1b, g1d, g2b, g2d] = ECC_L[version];
  const totalData = g1b * g1d + g2b * g2d;
  const countBits = version <= 9 ? 8 : 16;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    data[i] = v;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i++, p ^= 1) data[i] = padBytes[p];

  const blocks = [];
  const eccs = [];
  let off = 0;
  for (let i = 0; i < g1b; i++) {
    const blk = data.subarray(off, off + g1d);
    blocks.push(blk);
    eccs.push(rsComputeEcc(blk, ecLen));
    off += g1d;
  }
  for (let i = 0; i < g2b; i++) {
    const blk = data.subarray(off, off + g2d);
    blocks.push(blk);
    eccs.push(rsComputeEcc(blk, ecLen));
    off += g2d;
  }

  const out = [];
  const maxD = Math.max(g1d, g2d);
  for (let i = 0; i < maxD; i++) {
    for (const blk of blocks) if (i < blk.length) out.push(blk[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const ec of eccs) out.push(ec[i]);
  }
  return out;
}

function drawFunctionPatterns(version, size) {
  const mod = Array.from({ length: size }, () => new Uint8Array(size));
  const fn = Array.from({ length: size }, () => new Uint8Array(size));
  const setFn = (r, c, v) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    mod[r][c] = v ? 1 : 0;
    fn[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inBox && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setFn(r0 + dr, c0 + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns (skip only the 3 corners overlapping the finder patterns;
  // row-6 / col-6 alignment patterns intentionally overlap the timing patterns)
  const pos = ALIGN_POS[version];
  const last = pos.length - 1;
  for (let ri = 0; ri < pos.length; ri++) {
    for (let ci = 0; ci < pos.length; ci++) {
      if ((ri === 0 && ci === 0) || (ri === 0 && ci === last) || (ri === last && ci === 0)) {
        continue;
      }
      const r = pos[ri];
      const c = pos[ci];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i < 9; i++) {
    if (!fn[8][i]) setFn(8, i, 0);
    if (!fn[i][8]) setFn(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    if (!fn[8][size - 1 - i]) setFn(8, size - 1 - i, 0);
    if (!fn[size - 1 - i][8]) setFn(size - 1 - i, 8, 0);
  }
  setFn(size - 8, 8, 1);

  // Version info (version >= 7)
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (bits >>> i) & 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  return { mod, fn };
}

function drawFormatBits(mod, size, mask) {
  // ECC Level L format indicator = 01
  const data = (0b01 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) mod[8][i] = (bits >>> (14 - i)) & 1;
  mod[8][7] = (bits >>> 8) & 1;
  mod[8][8] = (bits >>> 7) & 1;
  mod[7][8] = (bits >>> 6) & 1;
  for (let i = 9; i < 15; i++) mod[14 - i][8] = (bits >>> (14 - i)) & 1;

  for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = (bits >>> i) & 1;
  for (let i = 8; i < 15; i++) mod[size - 15 + i][8] = (bits >>> i) & 1;
}

function placeData(mod, fn, size, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (fn[r][c]) continue;
        const bit = bitIdx < totalBits ? (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1 : 0;
        mod[r][c] = bit;
        bitIdx++;
      }
    }
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return ((r + c) & 1) === 0;
    case 1: return (r & 1) === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (((r >>> 1) + Math.floor(c / 3)) & 1) === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
    case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
    default: return false;
  }
}

function penaltyScore(mod, size) {
  let score = 0;
  // Rule 1: adjacent runs >= 5
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (mod[r][c] === mod[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (mod[r][c] === mod[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = mod[r][c];
      if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
    }
  }
  // Rule 4: dark ratio balance
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += mod[r][c];
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  const version = chooseVersion(bytes.length);
  const size = version * 4 + 17;
  const codewords = buildCodewords(bytes, version);
  const { mod: base, fn } = drawFunctionPatterns(version, size);
  placeData(base, fn, size, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMod = null;
  for (let m = 0; m < 8; m++) {
    const cand = base.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!fn[r][c] && maskBit(m, r, c)) cand[r][c] ^= 1;
      }
    }
    drawFormatBits(cand, size, m);
    const sc = penaltyScore(cand, size);
    if (sc < bestScore) {
      bestScore = sc;
      bestMask = m;
      bestMod = cand;
    }
  }

  return { version, size, mask: bestMask, modules: bestMod };
}

export function renderQrSvg(text, { margin = 4 } = {}) {
  const { version, size, modules } = encodeQrMatrix(text);
  const full = size + margin * 2;
  let d = "";
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!modules[r][c]) { c++; continue; }
      const start = c;
      while (c < size && modules[r][c]) c++;
      d += `M${start + margin},${r + margin}h${c - start}v1h-${c - start}z`;
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img" aria-label="QR Code">` +
    `<rect width="${full}" height="${full}" fill="#ffffff"/>` +
    `<path d="${d}" fill="#000000"/>` +
    `</svg>`;
  return { svg, version, size };
}
