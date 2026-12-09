// Minimal QR Code generator (TypeScript, no dependencies).
// Implements Reed-Solomon error correction and encoding for byte-mode QR codes.
// Based on the QR Code specification (ISO/IEC 18004).
// Supports version 1–10, error correction level M.
// Public domain algorithm reference: Project Nayuki's QR Code generator.

type BitBuffer = { bits: number[]; bitCount: number };

// --- Galois Field arithmetic for Reed-Solomon (GF(256), primitive 0x11D) ---
const EXP: number[] = new Array(512);
const LOG: number[] = new Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    poly = polyMul(poly, [1, EXP[i]]);
  }
  return poly;
}

function polyMul(a: number[], b: number[]): number[] {
  const result = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      result[i + j] ^= gfMul(a[i], b[j]);
    }
  }
  return result;
}

function rsEncode(data: number[], eccLen: number): number[] {
  const gen = rsGeneratorPoly(eccLen);
  const result = data.concat(new Array(eccLen).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = result[i];
    if (coef !== 0) {
      for (let j = 1; j < gen.length; j++) {
        result[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return result.slice(data.length);
}

// --- QR Code data encoding (byte mode, level M) ---
// Version capacity table for byte mode, error correction level M.
// Each entry is the max data bytes for that version.
const BYTE_CAPACITY_M = [
  14,  // v1
  26,  // v2
  42,  // v3
  62,  // v4
  84,  // v5
  106, // v6
  122, // v7
  152, // v8
  180, // v9
  213, // v10
  251, // v11
  287, // v12
  331, // v13
  362, // v14
  412, // v15
  450, // v16
  492, // v17
  546, // v18
  600, // v19
  660, // v20
];

function pickVersion(dataLen: number): number {
  for (let v = 0; v < BYTE_CAPACITY_M.length; v++) {
    if (dataLen + 3 <= BYTE_CAPACITY_M[v]) return v + 1; // +3 for mode + count
  }
  throw new Error("Data too large for QR code (max version 20)");
}

// ECC codewords per block and block layout for versions 1–20, level M.
// Format: [numBlocksGroup1, codewordsPerBlockGroup1, numBlocksGroup2, codewordsPerBlockGroup2]
// Each block has (totalCodewords - eccCodewords) data codewords.
// Simplified: we look up total codewords and ecc codewords per version.
type VersionInfo = {
  totalCodewords: number;
  ecCodewords: number;
  numBlocks: number; // total blocks (all groups combined with same ec per block)
  group1Blocks: number;
  group1Data: number;
  group2Blocks: number;
  group2Data: number;
};

const VERSION_INFO_M: VersionInfo[] = [
  // v1
  { totalCodewords: 26, ecCodewords: 10, numBlocks: 1, group1Blocks: 1, group1Data: 16, group2Blocks: 0, group2Data: 0 },
  // v2
  { totalCodewords: 44, ecCodewords: 16, numBlocks: 1, group1Blocks: 1, group1Data: 28, group2Blocks: 0, group2Data: 0 },
  // v3
  { totalCodewords: 70, ecCodewords: 26, numBlocks: 1, group1Blocks: 1, group1Data: 44, group2Blocks: 0, group2Data: 0 },
  // v4
  { totalCodewords: 100, ecCodewords: 18, numBlocks: 2, group1Blocks: 2, group1Data: 32, group2Blocks: 0, group2Data: 0 },
  // v5
  { totalCodewords: 134, ecCodewords: 24, numBlocks: 2, group1Blocks: 2, group1Data: 43, group2Blocks: 0, group2Data: 0 },
  // v6
  { totalCodewords: 172, ecCodewords: 16, numBlocks: 4, group1Blocks: 4, group1Data: 27, group2Blocks: 0, group2Data: 0 },
  // v7
  { totalCodewords: 196, ecCodewords: 18, numBlocks: 4, group1Blocks: 4, group1Data: 31, group2Blocks: 0, group2Data: 0 },
  // v8
  { totalCodewords: 242, ecCodewords: 22, numBlocks: 4, group1Blocks: 4, group1Data: 38, group2Blocks: 0, group2Data: 0 },
  // v9
  { totalCodewords: 292, ecCodewords: 22, numBlocks: 5, group1Blocks: 5, group1Data: 36, group2Blocks: 0, group2Data: 0 },
  // v10
  { totalCodewords: 346, ecCodewords: 26, numBlocks: 5, group1Blocks: 5, group1Data: 43, group2Blocks: 0, group2Data: 0 },
  // v11
  { totalCodewords: 404, ecCodewords: 30, numBlocks: 5, group1Blocks: 5, group1Data: 50, group2Blocks: 0, group2Data: 0 },
  // v12
  { totalCodewords: 466, ecCodewords: 22, numBlocks: 8, group1Blocks: 7, group1Data: 37, group2Blocks: 1, group2Data: 38 },
  // v13
  { totalCodewords: 532, ecCodewords: 22, numBlocks: 9, group1Blocks: 8, group1Data: 37, group2Blocks: 1, group2Data: 38 },
  // v14
  { totalCodewords: 581, ecCodewords: 24, numBlocks: 10, group1Blocks: 8, group1Data: 40, group2Blocks: 2, group2Data: 41 },
  // v15
  { totalCodewords: 655, ecCodewords: 24, numBlocks: 11, group1Blocks: 9, group1Data: 40, group2Blocks: 2, group2Data: 41 },
  // v16
  { totalCodewords: 733, ecCodewords: 28, numBlocks: 13, group1Blocks: 9, group1Data: 46, group2Blocks: 4, group2Data: 47 },
  // v17
  { totalCodewords: 815, ecCodewords: 28, numBlocks: 14, group1Blocks: 11, group1Data: 46, group2Blocks: 3, group2Data: 47 },
  // v18
  { totalCodewords: 901, ecCodewords: 26, numBlocks: 17, group1Blocks: 13, group1Data: 44, group2Blocks: 4, group2Data: 45 },
  // v19
  { totalCodewords: 991, ecCodewords: 30, numBlocks: 17, group1Blocks: 13, group1Data: 48, group2Blocks: 4, group2Data: 49 },
  // v20
  { totalCodewords: 1085, ecCodewords: 28, numBlocks: 20, group1Blocks: 15, group1Data: 49, group2Blocks: 5, group2Data: 50 },
];

function encodeData(text: string, version: number): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const info = VERSION_INFO_M[version - 1];
  const dataCapacity = info.totalCodewords - info.ecCodewords;

  // Build bit stream
  const bb: BitBuffer = { bits: [], bitCount: 0 };

  function pushBits(val: number, len: number) {
    for (let i = len - 1; i >= 0; i--) {
      bb.bits.push((val >> i) & 1);
      bb.bitCount++;
    }
  }

  // Mode indicator (byte mode = 0100)
  pushBits(0x4, 4);

  // Character count indicator (8 bits for v1–9, 16 bits for v10+)
  if (version <= 9) {
    pushBits(bytes.length, 8);
  } else {
    pushBits(bytes.length, 16);
  }

  // Data
  for (const b of bytes) pushBits(b, 8);

  // Terminator (up to 4 zero bits)
  const remaining = dataCapacity * 8 - bb.bitCount;
  pushBits(0, Math.min(4, remaining));

  // Pad to byte boundary
  while (bb.bitCount % 8 !== 0) {
    bb.bits.push(0);
    bb.bitCount++;
  }

  // Convert to bytes
  const dataCodewords: number[] = [];
  for (let i = 0; i < bb.bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | (bb.bits[i + j] || 0);
    dataCodewords.push(val);
  }

  // Pad with alternating 0xEC, 0x11
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (dataCodewords.length < dataCapacity) {
    dataCodewords.push(padBytes[pi % 2]);
    pi++;
  }

  // Split into blocks and compute ECC
  const blocks: { data: number[]; ecc: number[] }[] = [];
  let pos = 0;
  for (let i = 0; i < info.group1Blocks; i++) {
    const blockData = dataCodewords.slice(pos, pos + info.group1Data);
    pos += info.group1Data;
    const ecc = rsEncode(blockData, info.ecCodewords);
    blocks.push({ data: blockData, ecc });
  }
  for (let i = 0; i < info.group2Blocks; i++) {
    const blockData = dataCodewords.slice(pos, pos + info.group2Data);
    pos += info.group2Data;
    const ecc = rsEncode(blockData, info.ecCodewords);
    blocks.push({ data: blockData, ecc });
  }

  // Interleave data and ECC
  const result: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of blocks) {
      if (i < b.data.length) result.push(b.data[i]);
    }
  }
  for (let i = 0; i < info.ecCodewords; i++) {
    for (const b of blocks) {
      result.push(b.ecc[i]);
    }
  }

  return result;
}

// --- QR Code matrix construction ---
function getModuleSize(version: number): number {
  return 17 + version * 4;
}

function buildMatrix(version: number, codewords: number[]): boolean[][] {
  const size = getModuleSize(version);
  // Matrix: true = dark module
  const matrix: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));

  // Finder patterns (3 corners)
  function placeFinder(r: number, c: number) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        matrix[rr][cc] = border || center;
      }
    }
  }
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Separators are already set by the -1 range above (reserved but not dark)

  // Alignment patterns (for version >= 2)
  if (version >= 2) {
    const alignPositions = getAlignmentPositions(version);
    for (const r of alignPositions) {
      for (const c of alignPositions) {
        // Skip if overlapping finder
        if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const rr = r + dr, cc = c + dc;
            reserved[rr][cc] = true;
            matrix[rr][cc] = dr === 0 || dc === 0 || (Math.abs(dr) === 2 && Math.abs(dc) === 2);
          }
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    matrix[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    matrix[i][6] = i % 2 === 0;
  }

  // Dark module
  reserved[size - 8][8] = true;
  matrix[size - 8][8] = true;

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i !== 6) reserved[8][i] = true; // skip timing
    if (i !== 6) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits (zig-zag from bottom-right)
  let bitIdx = 0;
  const allBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }

  let col = size - 1;
  let goingUp = true;
  while (col > 0) {
    if (col === 6) col--; // skip timing column
    for (let i = 0; i < size; i++) {
      const row = goingUp ? size - 1 - i : i;
      for (let c = 0; c < 2; c++) {
        const cc = col - c;
        if (!reserved[row][cc]) {
          if (bitIdx < allBits.length) {
            matrix[row][cc] = allBits[bitIdx] === 1;
          }
          bitIdx++;
        }
      }
    }
    col -= 2;
    goingUp = !goingUp;
  }

  // Apply format info (level M, mask 0)
  applyFormatInfo(matrix, size);

  return matrix;
}

function getAlignmentPositions(version: number): number[] {
  if (version < 2) return [];
  const numAlign = Math.floor(version / 7) + 2;
  if (version === 32) return [6, 98, 110]; // special case, not needed for v<=20
  const totalSize = 17 + version * 4;
  const lastPos = totalSize - 7;
  const result = [6];
  if (numAlign === 2) {
    result.push(lastPos);
  } else {
    const step = Math.ceil((lastPos - 6) / (numAlign - 2) / 2) * 2;
    const prev = lastPos;
    const positions: number[] = [prev];
    for (let i = 1; i < numAlign - 1; i++) {
      positions.unshift(positions[0] - step);
    }
    result.push(...positions);
  }
  return result;
}

function applyFormatInfo(matrix: boolean[][], size: number) {
  // Format info for level M (01) with mask pattern 0
  // ECC = 10 for (01, 0) = 0x5412
  const formatBits = 0x5412;

  for (let i = 0; i <= 5; i++) {
    matrix[8][i] = ((formatBits >> i) & 1) === 1;
    matrix[size - 1 - i][8] = ((formatBits >> i) & 1) === 1;
  }
  matrix[8][7] = ((formatBits >> 6) & 1) === 1;
  matrix[8][8] = ((formatBits >> 7) & 1) === 1;
  matrix[size - 7][8] = ((formatBits >> 7) & 1) === 1;
  matrix[7][8] = ((formatBits >> 8) & 1) === 1;
  for (let i = 9; i < 15; i++) {
    matrix[14 - i][8] = ((formatBits >> i) & 1) === 1;
    matrix[8][size - 15 + i] = ((formatBits >> i) & 1) === 1;
  }
}

// --- Public API: generate QR as SVG path data ---
export function generateQR(text: string): { size: number; modules: boolean[][] } {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = pickVersion(bytes.length);
  const codewords = encodeData(text, version);
  const modules = buildMatrix(version, codewords);
  return { size: modules.length, modules };
}

export function qrToSVGPath(text: string, scale = 4, border = 2): string {
  const { size, modules } = generateQR(text);
  const total = (size + border * 2) * scale;
  let path = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        const x = (c + border) * scale;
        const y = (r + border) * scale;
        path += `M${x},${y}h${scale}v${scale}h-${scale}z`;
      }
    }
  }
  return path;
}

export function qrSize(text: string, scale = 4, border = 2): number {
  const { size } = generateQR(text);
  return (size + border * 2) * scale;
}
