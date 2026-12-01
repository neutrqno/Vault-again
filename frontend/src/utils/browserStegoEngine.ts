import type {
  AiSpotCandidate,
  AiSpotRecommendation,
  DecodeMode,
  DecodeResult,
  EncodeResult,
  ImageInfo,
  InspectResult,
  RegionBox,
  SpatialCell,
  StegoMode,
} from "../api/client";

const MAGIC_0 = 0x56; // V
const MAGIC_1 = 0x4c; // L
const MAGIC_2 = 0x54; // T
const MAGIC_3 = 0x31; // 1
const HEADER_SIZE = 9;
const ENCRYPTED_OVERHEAD = 44; // 16B salt + 12B iv + 16B authTag
const MAX_PIXELS = 16_777_216;
const GRID_COLS = 8;
const GRID_ROWS = 6;

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export class BrowserStegoError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "STEGO_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ---------- CRC32 & PNG Codec (Bit-Exact Lossless RGBA) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readU32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

async function zlibDeflate(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream("deflate");
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function zlibInflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crcVal = crc32(chunk.subarray(4, 8 + data.length));
  writeU32BE(chunk, 8 + data.length, crcVal);
  return chunk;
}

async function encodeRgbaToPngBytes(
  rgba: Uint8Array,
  width: number,
  height: number
): Promise<Uint8Array> {
  const rowBytes = width * 4;
  const rawScanlines = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (rowBytes + 1);
    rawScanlines[dst] = 0; // filter None
    rawScanlines.set(rgba.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
  }

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = await zlibDeflate(rawScanlines);

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", compressed);
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let pos = 0;
  out.set(signature, pos);
  pos += signature.length;
  out.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  out.set(idatChunk, pos);
  pos += idatChunk.length;
  out.set(iendChunk, pos);
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function tryDecodePngExact(buffer: Uint8Array): Promise<{
  rgba: Uint8Array;
  width: number;
  height: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
} | null> {
  if (
    buffer.length < 33 ||
    buffer[0] !== 137 ||
    buffer[1] !== 80 ||
    buffer[2] !== 78 ||
    buffer[3] !== 71
  ) {
    return null;
  }

  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatParts: Uint8Array[] = [];

  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = readU32BE(buffer, offset);
    const type = String.fromCharCode(
      buffer[offset + 4],
      buffer[offset + 5],
      buffer[offset + 6],
      buffer[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;
    const data = buffer.subarray(dataStart, dataEnd);

    if (type === "IHDR" && length >= 13) {
      width = readU32BE(data, 0);
      height = readU32BE(data, 4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") {
      plte = data;
    } else if (type === "tRNS") {
      trns = data;
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  // Fallback to canvas/ImageBitmap for interlaced or non-8-bit PNGs
  if (
    width <= 0 ||
    height <= 0 ||
    width * height > MAX_PIXELS ||
    interlace !== 0 ||
    bitDepth !== 8 ||
    idatParts.length === 0
  ) {
    return null;
  }

  const samplesPerPixel =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 || colorType === 3 ? 1 : 0;
  if (samplesPerPixel === 0) return null;

  const totalIdatLen = idatParts.reduce((s, p) => s + p.length, 0);
  const compressed = new Uint8Array(totalIdatLen);
  let ptr = 0;
  for (const part of idatParts) {
    compressed.set(part, ptr);
    ptr += part.length;
  }

  const inflated = await zlibInflate(compressed);
  const bpp = samplesPerPixel;
  const stride = width * bpp;
  if (inflated.length < (stride + 1) * height) {
    return null;
  }

  const recon = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const srcRow = y * (stride + 1);
    const filterType = inflated[srcRow];
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const rawByte = inflated[srcRow + 1 + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstRow - stride + x - bpp] : 0;
      let val = rawByte;
      if (filterType === 1) val = (rawByte + a) & 0xff;
      else if (filterType === 2) val = (rawByte + b) & 0xff;
      else if (filterType === 3) val = (rawByte + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff;
      recon[dstRow + x] = val;
    }
  }

  const totalPixels = width * height;
  const rgba = new Uint8Array(totalPixels * 4);
  if (colorType === 6) {
    rgba.set(recon);
  } else if (colorType === 2) {
    for (let i = 0; i < totalPixels; i++) {
      const s = i * 3;
      const d = i * 4;
      rgba[d] = recon[s];
      rgba[d + 1] = recon[s + 1];
      rgba[d + 2] = recon[s + 2];
      rgba[d + 3] = 255;
    }
  } else if (colorType === 0) {
    for (let i = 0; i < totalPixels; i++) {
      const v = recon[i];
      const d = i * 4;
      rgba[d] = v;
      rgba[d + 1] = v;
      rgba[d + 2] = v;
      rgba[d + 3] = 255;
    }
  } else if (colorType === 4) {
    for (let i = 0; i < totalPixels; i++) {
      const s = i * 2;
      const d = i * 4;
      const v = recon[s];
      rgba[d] = v;
      rgba[d + 1] = v;
      rgba[d + 2] = v;
      rgba[d + 3] = recon[s + 1];
    }
  } else if (colorType === 3 && plte) {
    for (let i = 0; i < totalPixels; i++) {
      const idx = recon[i];
      const d = i * 4;
      const p = idx * 3;
      rgba[d] = plte[p] ?? 0;
      rgba[d + 1] = plte[p + 1] ?? 0;
      rgba[d + 2] = plte[p + 2] ?? 0;
      rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  } else {
    return null;
  }

  return {
    rgba,
    width,
    height,
    format: "PNG",
    bitDepth: 8,
    channels: samplesPerPixel,
    colorSpace: "SRGB",
  };
}

function tryDecodeBmp(buffer: Uint8Array): {
  rgba: Uint8Array;
  width: number;
  height: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
} | null {
  if (buffer.length < 54 || buffer[0] !== 0x42 || buffer[1] !== 0x4d) {
    return null;
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const pixelOffset = view.getUint32(10, true);
  const dibSize = view.getUint32(14, true);
  if (dibSize < 40) {
    throw new BrowserStegoError("Unsupported BMP header format.", 400, "UNSUPPORTED_BMP");
  }
  const width = view.getInt32(18, true);
  const rawHeight = view.getInt32(22, true);
  const planes = view.getUint16(26, true);
  const bpp = view.getUint16(28, true);
  const compression = view.getUint32(30, true);

  if (planes !== 1 || (compression !== 0 && compression !== 3)) {
    throw new BrowserStegoError(
      "Only uncompressed 24-bit or 32-bit BMP files are supported.",
      400,
      "UNSUPPORTED_BMP"
    );
  }
  if (bpp !== 24 && bpp !== 32) {
    throw new BrowserStegoError(
      `Unsupported BMP bit depth (${bpp}-bit). Use 24-bit or 32-bit BMP.`,
      400,
      "UNSUPPORTED_BMP"
    );
  }

  const absHeight = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  if (width <= 0 || absHeight <= 0 || width * absHeight > MAX_PIXELS) {
    throw new BrowserStegoError("Invalid or oversized BMP image dimensions.", 400, "IMAGE_TOO_LARGE");
  }

  const bytesPerPixel = bpp / 8;
  const rowStride = Math.floor((width * bpp + 31) / 32) * 4;
  if (pixelOffset + rowStride * absHeight > buffer.length) {
    throw new BrowserStegoError("Truncated or corrupted BMP pixel data.", 400, "INVALID_IMAGE");
  }

  const rgba = new Uint8Array(width * absHeight * 4);
  for (let y = 0; y < absHeight; y++) {
    const srcRow = topDown ? y : absHeight - 1 - y;
    const rowBase = pixelOffset + srcRow * rowStride;
    for (let x = 0; x < width; x++) {
      const srcOff = rowBase + x * bytesPerPixel;
      const dstOff = (y * width + x) * 4;
      rgba[dstOff] = buffer[srcOff + 2];
      rgba[dstOff + 1] = buffer[srcOff + 1];
      rgba[dstOff + 2] = buffer[srcOff];
      rgba[dstOff + 3] = bytesPerPixel === 4 ? buffer[srcOff + 3] : 255;
    }
  }

  return {
    rgba,
    width,
    height: absHeight,
    format: "BMP",
    bitDepth: 8,
    channels: bytesPerPixel,
    colorSpace: "SRGB",
  };
}

async function decodeWithCanvasFallback(file: File): Promise<{
  rgba: Uint8Array;
  width: number;
  height: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
}> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new BrowserStegoError("Unsupported or corrupted image file.", 400, "INVALID_IMAGE"));
      el.src = url;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (width <= 0 || height <= 0 || width * height > MAX_PIXELS) {
      throw new BrowserStegoError("Invalid or oversized image dimensions.", 400, "IMAGE_TOO_LARGE");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new BrowserStegoError("Browser 2D canvas unavailable.", 500, "CANVAS_ERROR");
    }
    ctx.drawImage(img, 0, 0);
    const frame = ctx.getImageData(0, 0, width, height);
    const ext = file.name.split(".").pop()?.toUpperCase() || "PNG";
    return {
      rgba: new Uint8Array(frame.data.buffer),
      width,
      height,
      format: ext === "TIF" || ext === "TIFF" ? "TIFF" : "PNG",
      bitDepth: 8,
      channels: 4,
      colorSpace: "SRGB",
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadImageRgba(file: File): Promise<{
  buffer: Uint8Array;
  rgba: Uint8Array;
  width: number;
  height: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
  fileSizeBytes: number;
}> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = file.type.toLowerCase();
  if (
    ext === "jpg" ||
    ext === "jpeg" ||
    ext === "webp" ||
    ext === "gif" ||
    ext === "avif" ||
    mime === "image/jpeg" ||
    mime === "image/webp" ||
    mime === "image/gif"
  ) {
    throw new BrowserStegoError(
      `Lossy format (${(ext || "JPEG").toUpperCase()}) destroys LSB data upon recompression. Use lossless PNG, BMP, or TIFF.`,
      400,
      "UNSUPPORTED_LOSSY_FORMAT"
    );
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const bmp = tryDecodeBmp(buffer);
  if (bmp) {
    return { buffer, ...bmp, fileSizeBytes: buffer.length };
  }

  try {
    const png = await tryDecodePngExact(buffer);
    if (png) {
      return { buffer, ...png, fileSizeBytes: buffer.length };
    }
  } catch {
    // Fall through to browser canvas decoder
  }

  const decoded = await decodeWithCanvasFallback(file);
  return { buffer, ...decoded, fileSizeBytes: buffer.length };
}

// ---------- Pure TypeScript scrypt(N=16384, r=8, p=1, dkLen=32) + AES-256-GCM ----------

function rotl32(v: number, c: number): number {
  return (v << c) | (v >>> (32 - c));
}

function salsa208Xor(B: Uint32Array, bOff: number): void {
  let x0 = B[bOff + 0] | 0;
  let x1 = B[bOff + 1] | 0;
  let x2 = B[bOff + 2] | 0;
  let x3 = B[bOff + 3] | 0;
  let x4 = B[bOff + 4] | 0;
  let x5 = B[bOff + 5] | 0;
  let x6 = B[bOff + 6] | 0;
  let x7 = B[bOff + 7] | 0;
  let x8 = B[bOff + 8] | 0;
  let x9 = B[bOff + 9] | 0;
  let x10 = B[bOff + 10] | 0;
  let x11 = B[bOff + 11] | 0;
  let x12 = B[bOff + 12] | 0;
  let x13 = B[bOff + 13] | 0;
  let x14 = B[bOff + 14] | 0;
  let x15 = B[bOff + 15] | 0;

  for (let i = 0; i < 4; i++) {
    x4 ^= rotl32((x0 + x12) | 0, 7);
    x8 ^= rotl32((x4 + x0) | 0, 9);
    x12 ^= rotl32((x8 + x4) | 0, 13);
    x0 ^= rotl32((x12 + x8) | 0, 18);

    x9 ^= rotl32((x5 + x1) | 0, 7);
    x13 ^= rotl32((x9 + x5) | 0, 9);
    x1 ^= rotl32((x13 + x9) | 0, 13);
    x5 ^= rotl32((x1 + x13) | 0, 18);

    x14 ^= rotl32((x10 + x6) | 0, 7);
    x2 ^= rotl32((x14 + x10) | 0, 9);
    x6 ^= rotl32((x2 + x14) | 0, 13);
    x10 ^= rotl32((x6 + x2) | 0, 18);

    x3 ^= rotl32((x15 + x11) | 0, 7);
    x7 ^= rotl32((x3 + x15) | 0, 9);
    x11 ^= rotl32((x7 + x3) | 0, 13);
    x15 ^= rotl32((x11 + x7) | 0, 18);

    x1 ^= rotl32((x0 + x3) | 0, 7);
    x2 ^= rotl32((x1 + x0) | 0, 9);
    x3 ^= rotl32((x2 + x1) | 0, 13);
    x0 ^= rotl32((x3 + x2) | 0, 18);

    x6 ^= rotl32((x5 + x4) | 0, 7);
    x7 ^= rotl32((x6 + x5) | 0, 9);
    x4 ^= rotl32((x7 + x6) | 0, 13);
    x5 ^= rotl32((x4 + x7) | 0, 18);

    x11 ^= rotl32((x10 + x9) | 0, 7);
    x8 ^= rotl32((x11 + x10) | 0, 9);
    x9 ^= rotl32((x8 + x11) | 0, 13);
    x10 ^= rotl32((x9 + x8) | 0, 18);

    x12 ^= rotl32((x15 + x14) | 0, 7);
    x13 ^= rotl32((x12 + x15) | 0, 9);
    x14 ^= rotl32((x13 + x12) | 0, 13);
    x15 ^= rotl32((x14 + x13) | 0, 18);
  }

  B[bOff + 0] = (B[bOff + 0] + x0) >>> 0;
  B[bOff + 1] = (B[bOff + 1] + x1) >>> 0;
  B[bOff + 2] = (B[bOff + 2] + x2) >>> 0;
  B[bOff + 3] = (B[bOff + 3] + x3) >>> 0;
  B[bOff + 4] = (B[bOff + 4] + x4) >>> 0;
  B[bOff + 5] = (B[bOff + 5] + x5) >>> 0;
  B[bOff + 6] = (B[bOff + 6] + x6) >>> 0;
  B[bOff + 7] = (B[bOff + 7] + x7) >>> 0;
  B[bOff + 8] = (B[bOff + 8] + x8) >>> 0;
  B[bOff + 9] = (B[bOff + 9] + x9) >>> 0;
  B[bOff + 10] = (B[bOff + 10] + x10) >>> 0;
  B[bOff + 11] = (B[bOff + 11] + x11) >>> 0;
  B[bOff + 12] = (B[bOff + 12] + x12) >>> 0;
  B[bOff + 13] = (B[bOff + 13] + x13) >>> 0;
  B[bOff + 14] = (B[bOff + 14] + x14) >>> 0;
  B[bOff + 15] = (B[bOff + 15] + x15) >>> 0;
}

function blockMix(
  B: Uint32Array,
  bOff: number,
  Y: Uint32Array,
  yOff: number,
  r: number
): void {
  const X = new Uint32Array(16);
  const lastSrc = bOff + (2 * r - 1) * 16;
  X.set(B.subarray(lastSrc, lastSrc + 16));

  for (let i = 0; i < 2 * r; i++) {
    const src = bOff + i * 16;
    for (let k = 0; k < 16; k++) {
      X[k] ^= B[src + k];
    }
    salsa208Xor(X, 0);
    const dstBlock = (i & 1) === 0 ? i >>> 1 : r + (i >>> 1);
    Y.set(X, yOff + dstBlock * 16);
  }
}

async function pbkdf2Sha256OneIter(
  passBytes: Uint8Array,
  saltBytes: Uint8Array,
  dkLen: number
): Promise<Uint8Array> {
  const passCopy = new Uint8Array(passBytes.byteLength);
  passCopy.set(passBytes);
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passCopy,
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltCopy,
      iterations: 1,
      hash: "SHA-256",
    },
    keyMaterial,
    dkLen * 8
  );
  return new Uint8Array(bits);
}

export async function scryptDeriveKey(
  passphrase: string,
  salt: Uint8Array,
  N = 16384,
  r = 8,
  p = 1,
  dkLen = 32
): Promise<Uint8Array> {
  const passBytes = utf8Encoder.encode(passphrase);
  const bLenBytes = 128 * r * p;
  const BBytes = await pbkdf2Sha256OneIter(passBytes, salt, bLenBytes);
  const blockWords = 32 * r;
  const B = new Uint32Array(blockWords * p);
  const dv = new DataView(BBytes.buffer, BBytes.byteOffset, BBytes.byteLength);
  for (let i = 0; i < B.length; i++) {
    B[i] = dv.getUint32(i * 4, true);
  }

  const V = new Uint32Array(blockWords * N);
  const Y = new Uint32Array(blockWords);

  for (let pi = 0; pi < p; pi++) {
    const bOff = pi * blockWords;
    const X = B.subarray(bOff, bOff + blockWords);
    for (let i = 0; i < N; i++) {
      V.set(X, i * blockWords);
      blockMix(X, 0, Y, 0, r);
      X.set(Y);
    }
    for (let i = 0; i < N; i++) {
      const j = (X[(2 * r - 1) * 16] >>> 0) & (N - 1);
      const vOff = j * blockWords;
      for (let k = 0; k < blockWords; k++) {
        X[k] ^= V[vOff + k];
      }
      blockMix(X, 0, Y, 0, r);
      X.set(Y);
    }
  }

  const outSalt = new Uint8Array(bLenBytes);
  const outDv = new DataView(outSalt.buffer);
  for (let i = 0; i < B.length; i++) {
    outDv.setUint32(i * 4, B[i], true);
  }
  return pbkdf2Sha256OneIter(passBytes, outSalt, dkLen);
}

async function encryptPayloadBrowser(
  plaintext: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyBytes = await scryptDeriveKey(passphrase, salt);
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);

  const aesKey = await crypto.subtle.importKey(
    "raw",
    keyCopy,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const plainCopy = new Uint8Array(plaintext.byteLength);
  plainCopy.set(plaintext);
  const encryptedBuf = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      aesKey,
      plainCopy
    )
  );

  // WebCrypto produces ciphertext || authTag(16); pack as salt || iv || authTag || ciphertext
  const ctLen = encryptedBuf.length - 16;
  const ciphertext = encryptedBuf.subarray(0, ctLen);
  const authTag = encryptedBuf.subarray(ctLen);

  const out = new Uint8Array(ENCRYPTED_OVERHEAD + ctLen);
  out.set(salt, 0);
  out.set(iv, 16);
  out.set(authTag, 28);
  out.set(ciphertext, 44);
  return out;
}

async function decryptPayloadBrowser(
  body: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  if (body.length < ENCRYPTED_OVERHEAD) {
    throw new BrowserStegoError("Corrupted encrypted payload frame.", 400, "CORRUPT_PAYLOAD");
  }
  const salt = body.subarray(0, 16);
  const iv = new Uint8Array(body.subarray(16, 28));
  const authTag = body.subarray(28, 44);
  const ciphertext = body.subarray(44);

  const combined = new Uint8Array(ciphertext.length + 16);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);

  const keyBytes = await scryptDeriveKey(passphrase, salt);
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);
  const aesKey = await crypto.subtle.importKey(
    "raw",
    keyCopy,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      aesKey,
      combined
    );
    return new Uint8Array(decrypted);
  } catch {
    throw new BrowserStegoError(
      "Decryption failed: invalid passphrase, wrong region coordinates, or modified stego image.",
      422,
      "DECRYPTION_FAILED"
    );
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Identical Spatial & Adaptive LSB Logic ----------

function buildImageInfo(params: {
  width: number;
  height: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
  fileSizeBytes: number;
}): ImageInfo {
  const totalPixels = params.width * params.height;
  const totalUsableBytes = Math.floor((totalPixels * 3) / 8);
  const capacityBytes = Math.max(0, totalUsableBytes - HEADER_SIZE);
  const safeCapacityBytes = Math.floor(capacityBytes * 0.72);
  const maxEncryptedMessageBytes = Math.max(0, capacityBytes - ENCRYPTED_OVERHEAD);
  return {
    width: params.width,
    height: params.height,
    totalPixels,
    format: params.format,
    bitDepth: params.bitDepth,
    channels: params.channels,
    colorSpace: params.colorSpace,
    fileSizeBytes: params.fileSizeBytes,
    capacityBytes,
    safeCapacityBytes,
    maxEncryptedMessageBytes,
  };
}

function computeMaskedGradients(rgba: Uint8Array, width: number, height: number): Uint32Array {
  const totalPixels = width * height;
  const lum = new Uint16Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    const r = rgba[off] & 0xfe;
    const g = rgba[off + 1] & 0xfe;
    const b = rgba[off + 2] & 0xfe;
    lum[i] = 77 * r + 150 * g + 29 * b;
  }

  const gradients = new Uint32Array(totalPixels);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const i = rowOffset + x;
      const center = lum[i];
      let grad = 0;
      if (x > 0) grad += Math.abs(center - lum[i - 1]);
      if (x + 1 < width) grad += Math.abs(center - lum[i + 1]);
      if (y > 0) grad += Math.abs(center - lum[i - width]);
      if (y + 1 < height) grad += Math.abs(center - lum[i + width]);
      gradients[i] = grad;
    }
  }
  return gradients;
}

function buildSpatialGrid(
  gradients: Uint32Array,
  width: number,
  height: number
): { cells: SpatialCell[]; recMask: Uint8Array } {
  const cells: SpatialCell[] = [];
  const rawScores: number[] = [];

  for (let r = 0; r < GRID_ROWS; r++) {
    const y0 = Math.floor((r * height) / GRID_ROWS);
    const y1 = Math.floor(((r + 1) * height) / GRID_ROWS);
    const cellH = Math.max(1, y1 - y0);

    for (let c = 0; c < GRID_COLS; c++) {
      const x0 = Math.floor((c * width) / GRID_COLS);
      const x1 = Math.floor(((c + 1) * width) / GRID_COLS);
      const cellW = Math.max(1, x1 - x0);

      let gradSum = 0;
      let gradSqSum = 0;
      let edgeCount = 0;
      let cellPixels = 0;
      const bins = new Uint32Array(16);

      for (let py = y0; py < y1; py++) {
        const rowOff = py * width;
        for (let px = x0; px < x1; px++) {
          const g = gradients[rowOff + px];
          gradSum += g;
          gradSqSum += g * g;
          if (g >= 4000) edgeCount++;
          const binIdx = Math.min(15, Math.floor(g / 1500));
          bins[binIdx]++;
          cellPixels++;
        }
      }

      const safePixels = Math.max(1, cellPixels);
      const meanGrad = gradSum / safePixels;
      const variance = Math.max(0, gradSqSum / safePixels - meanGrad * meanGrad);
      const edgeDensityPct = (edgeCount / safePixels) * 100;
      const rawScore = Math.min(
        100,
        Math.round(Math.min(60, (meanGrad / 12000) * 60) + Math.min(40, edgeDensityPct * 0.65))
      );
      rawScores.push(rawScore);

      const maxBin = Math.max(1, ...bins);
      const frequencyHistogram = Array.from(bins, (count) =>
        Math.round((count / maxBin) * 100)
      );

      const index = r * GRID_COLS + c;
      cells.push({
        index,
        id: `R-${String(index + 1).padStart(2, "0")}`,
        col: c + 1,
        row: r + 1,
        x: x0,
        y: y0,
        width: cellW,
        height: cellH,
        suitabilityScore: rawScore,
        classification: "LOW",
        capacityBytes: Math.floor((safePixels * 3) / 8),
        edgeDensityPct: Number(edgeDensityPct.toFixed(1)),
        localVariance: Number(Math.sqrt(variance).toFixed(1)),
        noiseFloor: Number(Math.min(1, meanGrad / 25000).toFixed(3)),
        frequencyHistogram,
      });
    }
  }

  const sortedScores = [...rawScores].sort((a, b) => b - a);
  const topThreshold = Math.max(45, sortedScores[Math.min(sortedScores.length - 1, 15)] ?? 45);
  const recMask = new Uint8Array(width * height);

  for (const cell of cells) {
    if (cell.suitabilityScore >= topThreshold || cell.suitabilityScore >= 55) {
      cell.classification = "REC";
      for (let py = cell.y; py < cell.y + cell.height; py++) {
        const rowOff = py * width;
        for (let px = cell.x; px < cell.x + cell.width; px++) {
          recMask[rowOff + px] = 1;
        }
      }
    } else if (cell.suitabilityScore < 20) {
      cell.classification = "AVOID";
    } else {
      cell.classification = "LOW";
    }
  }

  return { cells, recMask };
}

function computeAdaptiveOrder(
  gradients: Uint32Array,
  allowedPixelIndices?: Uint32Array
): Uint32Array {
  const numBuckets = 2048;
  const counts = new Uint32Array(numBuckets);

  if (!allowedPixelIndices) {
    const totalPixels = gradients.length;
    const buckets = new Uint16Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      const bucket = Math.min(numBuckets - 1, gradients[i] >> 7);
      buckets[i] = bucket;
      counts[bucket]++;
    }
    const offsets = new Uint32Array(numBuckets);
    let running = 0;
    for (let b = numBuckets - 1; b >= 0; b--) {
      offsets[b] = running;
      running += counts[b];
    }
    const order = new Uint32Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      order[offsets[buckets[i]]++] = i;
    }
    return order;
  }

  const subsetLen = allowedPixelIndices.length;
  const buckets = new Uint16Array(subsetLen);
  for (let idx = 0; idx < subsetLen; idx++) {
    const pixelIdx = allowedPixelIndices[idx];
    const bucket = Math.min(numBuckets - 1, gradients[pixelIdx] >> 7);
    buckets[idx] = bucket;
    counts[bucket]++;
  }
  const offsets = new Uint32Array(numBuckets);
  let running = 0;
  for (let b = numBuckets - 1; b >= 0; b--) {
    offsets[b] = running;
    running += counts[b];
  }
  const order = new Uint32Array(subsetLen);
  for (let idx = 0; idx < subsetLen; idx++) {
    order[offsets[buckets[idx]]++] = allowedPixelIndices[idx];
  }
  return order;
}

function computeSequentialOrder(totalPixels: number): Uint32Array {
  const order = new Uint32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) order[i] = i;
  return order;
}

function validateAndBuildBoxPixels(
  box: RegionBox,
  imgWidth: number,
  imgHeight: number
): Uint32Array {
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  const w = Math.floor(box.width);
  const h = Math.floor(box.height);

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    x < 0 ||
    y < 0 ||
    w <= 0 ||
    h <= 0 ||
    x + w > imgWidth ||
    y + h > imgHeight
  ) {
    throw new BrowserStegoError(
      `Invalid region coordinates (${x}, ${y}, ${w}×${h}) for ${imgWidth}×${imgHeight} image.`,
      400,
      "INVALID_REGION"
    );
  }

  const pixels = new Uint32Array(w * h);
  let cursor = 0;
  for (let py = y; py < y + h; py++) {
    const rowOff = py * imgWidth;
    for (let px = x; px < x + w; px++) {
      pixels[cursor++] = rowOff + px;
    }
  }
  return pixels;
}

function encodeModeBits(mode: StegoMode): number {
  switch (mode) {
    case "lsb":
      return 0;
    case "adaptive":
      return 2;
    case "recommended":
      return 4;
    case "manual":
      return 6;
    case "ai_spot":
      return 8;
  }
}

function decodeModeBits(flags: number): StegoMode {
  const bits = flags & 14;
  if (bits === 8) return "ai_spot";
  const lowBits = flags & 6;
  if (lowBits === 2) return "adaptive";
  if (lowBits === 4) return "recommended";
  if (lowBits === 6) return "manual";
  return "lsb";
}

function extractFrame(
  rgba: Uint8Array,
  order: Uint32Array
): { flags: number; body: Uint8Array; encrypted: boolean; embeddedMode: StegoMode } | null {
  const maxUsableBytes = Math.floor((order.length * 3) / 8);
  if (maxUsableBytes < HEADER_SIZE) return null;

  const readByte = (byteIdx: number): number => {
    let val = 0;
    const baseBit = byteIdx * 8;
    for (let b = 0; b < 8; b++) {
      const bitPos = baseBit + b;
      const pixelIdx = order[Math.floor(bitPos / 3)];
      const channel = bitPos % 3;
      const bit = rgba[pixelIdx * 4 + channel] & 1;
      val = (val << 1) | bit;
    }
    return val;
  };

  const header = new Uint8Array(HEADER_SIZE);
  for (let i = 0; i < HEADER_SIZE; i++) header[i] = readByte(i);

  if (
    header[0] !== MAGIC_0 ||
    header[1] !== MAGIC_1 ||
    header[2] !== MAGIC_2 ||
    header[3] !== MAGIC_3
  ) {
    return null;
  }

  const flags = header[4];
  const bodyLength = readU32BE(header, 5);
  if (bodyLength === 0 || HEADER_SIZE + bodyLength > maxUsableBytes) return null;

  const body = new Uint8Array(bodyLength);
  for (let i = 0; i < bodyLength; i++) body[i] = readByte(HEADER_SIZE + i);

  return {
    flags,
    body,
    encrypted: (flags & 1) !== 0,
    embeddedMode: decodeModeBits(flags),
  };
}

function buildRecommendedPixelIndices(recMask: Uint8Array): Uint32Array {
  let count = 0;
  for (let i = 0; i < recMask.length; i++) if (recMask[i]) count++;
  const indices = new Uint32Array(count);
  let cursor = 0;
  for (let i = 0; i < recMask.length; i++) if (recMask[i]) indices[cursor++] = i;
  return indices;
}

function describeBoxLocation(box: RegionBox, imgW: number, imgH: number): string {
  const cx = (box.x + box.width / 2) / Math.max(1, imgW);
  const cy = (box.y + box.height / 2) / Math.max(1, imgH);
  const vLabel = cy < 0.36 ? "Upper" : cy > 0.64 ? "Lower" : "Center";
  const hLabel = cx < 0.36 ? "Left" : cx > 0.64 ? "Right" : "Middle";
  if (vLabel === "Center" && hLabel === "Middle") return "Center Detail Area";
  return `${vLabel}-${hLabel} Textured Zone`;
}

function computeAiSpotRecommendations(
  cells: SpatialCell[],
  imgW: number,
  imgH: number
): AiSpotRecommendation {
  const lookup = new Map<string, SpatialCell>();
  for (const c of cells) lookup.set(`${c.row - 1}:${c.col - 1}`, c);

  const shapes: Array<[number, number]> = [
    [2, 2],
    [3, 2],
    [2, 3],
    [3, 3],
    [4, 2],
    [2, 4],
    [4, 3],
    [3, 4],
    [4, 4],
    [5, 3],
    [5, 4],
    [6, 3],
    [6, 4],
  ];

  interface ScoredCandidate extends AiSpotCandidate {
    rankScore: number;
    rowStart: number;
    rowEnd: number;
    colStart: number;
    colEnd: number;
  }

  const candidates: ScoredCandidate[] = [];

  for (const [wCols, hRows] of shapes) {
    if (wCols > GRID_COLS || hRows > GRID_ROWS) continue;
    for (let r0 = 0; r0 <= GRID_ROWS - hRows; r0++) {
      for (let c0 = 0; c0 <= GRID_COLS - wCols; c0++) {
        const blockCells: SpatialCell[] = [];
        for (let r = r0; r < r0 + hRows; r++) {
          for (let c = c0; c < c0 + wCols; c++) {
            const cell = lookup.get(`${r}:${c}`);
            if (cell) blockCells.push(cell);
          }
        }
        if (blockCells.length === 0) continue;

        const minX = Math.min(...blockCells.map((cell) => cell.x));
        const minY = Math.min(...blockCells.map((cell) => cell.y));
        const maxX = Math.max(...blockCells.map((cell) => cell.x + cell.width));
        const maxY = Math.max(...blockCells.map((cell) => cell.y + cell.height));
        const box: RegionBox = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
        const rawBytes = Math.max(0, Math.floor((box.width * box.height * 3) / 8) - HEADER_SIZE);
        const safeCap = Math.max(0, Math.floor(rawBytes * 0.72));
        const avgSuit =
          blockCells.reduce((sum, cell) => sum + cell.suitabilityScore, 0) / blockCells.length;
        const avoidCount = blockCells.filter((cell) => cell.classification === "AVOID").length;
        const recCount = blockCells.filter((cell) => cell.classification === "REC").length;

        const capacityBonus =
          rawBytes >= 24_000 ? 11 : rawBytes >= 12_000 ? 8 : rawBytes >= 6_000 ? 4 : -18;
        const sizeBonus = blockCells.length >= 6 && blockCells.length <= 16 ? 5 : 2;
        const avoidPenalty = (avoidCount / blockCells.length) * 16;
        const recBonus = (recCount / blockCells.length) * 8;
        const rankScore = avgSuit + capacityBonus + sizeBonus + recBonus - avoidPenalty;

        candidates.push({
          locationLabel: describeBoxLocation(box, imgW, imgH),
          box,
          cellIds: blockCells.map((cell) => cell.id),
          suitabilityScore: Math.round(avgSuit),
          safeCapacityBytes: safeCap,
          rankScore,
          rowStart: r0,
          rowEnd: r0 + hRows - 1,
          colStart: c0,
          colEnd: c0 + wCols - 1,
        });
      }
    }
  }

  candidates.sort((a, b) => b.rankScore - a.rankScore);
  const top = candidates[0] ?? {
    locationLabel: "Full Frame",
    box: { x: 0, y: 0, width: imgW, height: imgH },
    cellIds: cells.map((c) => c.id),
    suitabilityScore: 50,
    safeCapacityBytes: Math.max(0, Math.floor((imgW * imgH * 3) / 8) - HEADER_SIZE),
    rankScore: 50,
    rowStart: 0,
    rowEnd: GRID_ROWS - 1,
    colStart: 0,
    colEnd: GRID_COLS - 1,
  };

  const alternatives: AiSpotCandidate[] = [];
  for (const cand of candidates.slice(1)) {
    if (cand.cellIds.length < 4) continue;
    const overlapsTop =
      cand.rowStart <= top.rowEnd &&
      cand.rowEnd >= top.rowStart &&
      cand.colStart <= top.colEnd &&
      cand.colEnd >= top.colStart;
    if (overlapsTop) continue;
    const overlapsAlt = alternatives.some(
      (alt) => alt.locationLabel === cand.locationLabel || cand.cellIds.some((id) => alt.cellIds.includes(id))
    );
    if (overlapsAlt) continue;
    alternatives.push({
      locationLabel: cand.locationLabel,
      box: cand.box,
      cellIds: cand.cellIds,
      suitabilityScore: cand.suitabilityScore,
      safeCapacityBytes: cand.safeCapacityBytes,
    });
    if (alternatives.length >= 2) break;
  }

  let reason =
    "Natural edges and pixel detail in this area mask changes effectively, keeping hidden data virtually invisible.";
  if (top.suitabilityScore >= 70) {
    reason =
      "High natural detail and complex edges here hide your secret seamlessly with minimal visual trace.";
  } else if (top.suitabilityScore < 35) {
    reason =
      "This is the most textured spot available on a mostly smooth image. Keep your pass key on to protect the payload.";
  }

  return {
    locationLabel: top.locationLabel,
    reason,
    box: top.box,
    cellIds: top.cellIds,
    suitabilityScore: top.suitabilityScore,
    safeCapacityBytes: top.safeCapacityBytes,
    alternatives,
  };
}

function buildLsbVisualRgba(rgba: Uint8Array, totalPixels: number): Uint8Array {
  const lsbRgba = new Uint8Array(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    lsbRgba[off] = (rgba[off] & 1) * 255;
    lsbRgba[off + 1] = (rgba[off + 1] & 1) * 255;
    lsbRgba[off + 2] = (rgba[off + 2] & 1) * 255;
    lsbRgba[off + 3] = 255;
  }
  return lsbRgba;
}

// ---------- Public Browser Engine Entry Points ----------

export async function inspectImageInBrowser(file: File): Promise<InspectResult> {
  const startMs = performance.now();
  const loaded = await loadImageRgba(file);
  const { buffer, rgba, width, height } = loaded;
  const imageInfo = buildImageInfo(loaded);
  const totalPixels = width * height;

  const gradients = computeMaskedGradients(rgba, width, height);
  const { cells: spatialGrid, recMask } = buildSpatialGrid(gradients, width, height);

  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;
  let gradSum = 0;
  let gradSqSum = 0;
  let rOnes = 0;
  let gOnes = 0;
  let bOnes = 0;

  const textureMapRgba = new Uint8Array(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    if (rgba[off] & 1) rOnes++;
    if (rgba[off + 1] & 1) gOnes++;
    if (rgba[off + 2] & 1) bOnes++;

    const grad = gradients[i];
    gradSum += grad;
    gradSqSum += grad * grad;

    if (grad >= 8000) highCount++;
    else if (grad >= 2000) mediumCount++;
    else lowCount++;

    const norm = Math.min(1, grad / 24000);
    if (norm > 0.55) {
      const t = (norm - 0.55) / 0.45;
      textureMapRgba[off] = Math.round(140 + t * 66);
      textureMapRgba[off + 1] = Math.round(160 + t * 95);
      textureMapRgba[off + 2] = Math.round(140 - t * 140);
    } else {
      const t = norm / 0.55;
      textureMapRgba[off] = Math.round(15 + t * 125);
      textureMapRgba[off + 1] = Math.round(16 + t * 144);
      textureMapRgba[off + 2] = Math.round(19 + t * 121);
    }
    textureMapRgba[off + 3] = 255;
  }

  const meanGrad = gradSum / totalPixels;
  const variance = Math.max(0, gradSqSum / totalPixels - meanGrad * meanGrad);
  const edgeDensityPct = Number((((highCount + mediumCount) / totalPixels) * 100).toFixed(1));
  const localVariance = Number(Math.sqrt(variance).toFixed(1));
  const noiseFloor = Number(Math.min(1, meanGrad / 25000).toFixed(3));
  const meanSuitabilityScore = Math.round(
    spatialGrid.reduce((acc, c) => acc + c.suitabilityScore, 0) / spatialGrid.length
  );

  let analysisStatus: "Optimal" | "Moderate" | "Low Texture" = "Moderate";
  if (meanSuitabilityScore >= 55 && edgeDensityPct >= 20) analysisStatus = "Optimal";
  else if (meanSuitabilityScore < 25 || edgeDensityPct < 8) analysisStatus = "Low Texture";

  const recommendedCapacityBytes = spatialGrid
    .filter((c) => c.classification === "REC")
    .reduce((acc, c) => acc + c.capacityBytes, 0);

  const aiRecommendation = computeAiSpotRecommendations(spatialGrid, width, height);

  let detectedFrame: ReturnType<typeof extractFrame> = null;
  const aiBoxPixels = validateAndBuildBoxPixels(aiRecommendation.box, width, height);
  const aiFrame = extractFrame(rgba, computeAdaptiveOrder(gradients, aiBoxPixels));
  if (aiFrame && aiFrame.embeddedMode === "ai_spot") detectedFrame = aiFrame;

  if (!detectedFrame) {
    const adFrame = extractFrame(rgba, computeAdaptiveOrder(gradients));
    if (adFrame && adFrame.embeddedMode === "adaptive") detectedFrame = adFrame;
  }
  if (!detectedFrame) {
    const recPixels = buildRecommendedPixelIndices(recMask);
    if (recPixels.length > 0) {
      const recFrame = extractFrame(rgba, computeAdaptiveOrder(gradients, recPixels));
      if (recFrame && recFrame.embeddedMode === "recommended") detectedFrame = recFrame;
    }
  }
  if (!detectedFrame) {
    const lsbFrame = extractFrame(rgba, computeSequentialOrder(totalPixels));
    if (lsbFrame && lsbFrame.embeddedMode === "lsb") detectedFrame = lsbFrame;
  }

  const lsbVisualRgba = buildLsbVisualRgba(rgba, totalPixels);
  const [textureMapPng, lsbMapPng, sha256] = await Promise.all([
    encodeRgbaToPngBytes(textureMapRgba, width, height),
    encodeRgbaToPngBytes(lsbVisualRgba, width, height),
    sha256Hex(buffer),
  ]);

  return {
    imageInfo,
    sha256,
    analysisStatus,
    meanSuitabilityScore,
    edgeDensityPct,
    localVariance,
    noiseFloor,
    recommendedCapacityBytes: Math.max(0, recommendedCapacityBytes - HEADER_SIZE),
    textureBreakdown: {
      highTexturePct: Number(((highCount / totalPixels) * 100).toFixed(1)),
      mediumTexturePct: Number(((mediumCount / totalPixels) * 100).toFixed(1)),
      lowTexturePct: Number(((lowCount / totalPixels) * 100).toFixed(1)),
    },
    lsbParity: {
      rOnesPct: Number(((rOnes / totalPixels) * 100).toFixed(2)),
      gOnesPct: Number(((gOnes / totalPixels) * 100).toFixed(2)),
      bOnesPct: Number(((bOnes / totalPixels) * 100).toFixed(2)),
    },
    vaultHeader: detectedFrame
      ? {
          detected: true,
          mode: detectedFrame.embeddedMode,
          encrypted: detectedFrame.encrypted,
          embeddedBytes: detectedFrame.body.length,
        }
      : {
          detected: false,
          mode: null,
          encrypted: null,
          embeddedBytes: null,
        },
    spatialGrid,
    aiRecommendation,
    textureMapDataUrl: `data:image/png;base64,${uint8ToBase64(textureMapPng)}`,
    lsbMapDataUrl: `data:image/png;base64,${uint8ToBase64(lsbMapPng)}`,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
  };
}

export async function encodeImageInBrowser(params: {
  file: File;
  message: string;
  passphrase: string;
  mode: StegoMode;
  regionBox?: RegionBox | null;
}): Promise<EncodeResult> {
  const startMs = performance.now();
  const { file, message, passphrase = "", mode, regionBox = null } = params;

  if (!message || message.length === 0) {
    throw new BrowserStegoError("Message payload cannot be empty.", 400, "EMPTY_MESSAGE");
  }

  const loaded = await loadImageRgba(file);
  const { rgba, width, height, format } = loaded;
  const fullImageInfo = buildImageInfo(loaded);

  let order: Uint32Array;
  let effectiveCapacityBytes = fullImageInfo.capacityBytes;
  let normalizedBox: RegionBox | null = null;

  if (mode === "lsb") {
    order = computeSequentialOrder(width * height);
  } else if (mode === "adaptive") {
    const gradients = computeMaskedGradients(rgba, width, height);
    order = computeAdaptiveOrder(gradients);
  } else if (mode === "ai_spot") {
    const gradients = computeMaskedGradients(rgba, width, height);
    const { cells } = buildSpatialGrid(gradients, width, height);
    const aiRec = computeAiSpotRecommendations(cells, width, height);
    const boxPixels = validateAndBuildBoxPixels(aiRec.box, width, height);
    normalizedBox = aiRec.box;
    order = computeAdaptiveOrder(gradients, boxPixels);
    effectiveCapacityBytes = Math.max(0, Math.floor((order.length * 3) / 8) - HEADER_SIZE);
  } else if (mode === "recommended") {
    const gradients = computeMaskedGradients(rgba, width, height);
    const { recMask } = buildSpatialGrid(gradients, width, height);
    const recPixels = buildRecommendedPixelIndices(recMask);
    if (recPixels.length === 0) {
      throw new BrowserStegoError(
        "No recommended high-texture regions found in this image. Switch to Smart Full mode.",
        400,
        "NO_RECOMMENDED_REGIONS"
      );
    }
    order = computeAdaptiveOrder(gradients, recPixels);
    effectiveCapacityBytes = Math.max(0, Math.floor((order.length * 3) / 8) - HEADER_SIZE);
  } else {
    if (!regionBox) {
      throw new BrowserStegoError(
        "Manual Region mode requires valid region coordinates (x, y, width, height).",
        400,
        "MISSING_REGION"
      );
    }
    const boxPixels = validateAndBuildBoxPixels(regionBox, width, height);
    normalizedBox = {
      x: Math.floor(regionBox.x),
      y: Math.floor(regionBox.y),
      width: Math.floor(regionBox.width),
      height: Math.floor(regionBox.height),
    };
    const gradients = computeMaskedGradients(rgba, width, height);
    order = computeAdaptiveOrder(gradients, boxPixels);
    effectiveCapacityBytes = Math.max(0, Math.floor((order.length * 3) / 8) - HEADER_SIZE);
  }

  const plaintextBuf = utf8Encoder.encode(message);
  const encrypted = passphrase.length > 0;
  const bodyBuf = encrypted
    ? await encryptPayloadBrowser(plaintextBuf, passphrase)
    : plaintextBuf;

  if (bodyBuf.length > effectiveCapacityBytes) {
    throw new BrowserStegoError(
      `Payload (${bodyBuf.length.toLocaleString()} bytes) exceeds selected region capacity (${effectiveCapacityBytes.toLocaleString()} bytes).`,
      400,
      "CAPACITY_EXCEEDED"
    );
  }

  const flags = (encrypted ? 1 : 0) | encodeModeBits(mode);
  const header = new Uint8Array(HEADER_SIZE);
  header[0] = MAGIC_0;
  header[1] = MAGIC_1;
  header[2] = MAGIC_2;
  header[3] = MAGIC_3;
  header[4] = flags;
  writeU32BE(header, 5, bodyBuf.length);

  const frame = new Uint8Array(HEADER_SIZE + bodyBuf.length);
  frame.set(header, 0);
  frame.set(bodyBuf, HEADER_SIZE);

  const totalBits = frame.length * 8;
  const stegoRgba = new Uint8Array(rgba);
  const totalPixels = width * height;

  const diffMapRgba = new Uint8Array(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    diffMapRgba[off] = 15;
    diffMapRgba[off + 1] = 16;
    diffMapRgba[off + 2] = 19;
    diffMapRgba[off + 3] = 255;
  }

  let changedChannels = 0;
  const touchedPixels = new Uint8Array(totalPixels);
  const modifiedPixels = new Uint8Array(totalPixels);

  for (let bitPos = 0; bitPos < totalBits; bitPos++) {
    const byteIdx = Math.floor(bitPos / 8);
    const bitInByte = 7 - (bitPos % 8);
    const bit = (frame[byteIdx] >> bitInByte) & 1;

    const pixelIdx = order[Math.floor(bitPos / 3)];
    const channel = bitPos % 3;
    const off = pixelIdx * 4 + channel;

    const prev = stegoRgba[off];
    const next = (prev & 0xfe) | bit;
    stegoRgba[off] = next;

    touchedPixels[pixelIdx] = 1;
    if (prev !== next) {
      changedChannels++;
      modifiedPixels[pixelIdx] = 1;
    }
  }

  let changedPixels = 0;
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    if (modifiedPixels[i]) {
      changedPixels++;
      diffMapRgba[off] = 206;
      diffMapRgba[off + 1] = 255;
      diffMapRgba[off + 2] = 0;
    } else if (touchedPixels[i]) {
      diffMapRgba[off] = 128;
      diffMapRgba[off + 1] = 133;
      diffMapRgba[off + 2] = 144;
    }
  }

  const totalChannels = totalPixels * 3;
  const mse = changedChannels / totalChannels;
  const psnrDb = mse === 0 ? 99.99 : 10 * Math.log10((255 * 255) / mse);
  const utilizationPercent =
    effectiveCapacityBytes > 0 ? (bodyBuf.length / effectiveCapacityBytes) * 100 : 0;
  const changedPixelsPercent = (changedPixels / totalPixels) * 100;

  let detectabilityEstimate = "Minimal";
  if (utilizationPercent > 65 || mode === "lsb") {
    detectabilityEstimate = utilizationPercent > 65 ? "Elevated" : "Low";
  }

  const stegoLsbRgba = buildLsbVisualRgba(stegoRgba, totalPixels);

  const [stegoPng, diffPng, lsbPng, payloadSha256] = await Promise.all([
    encodeRgbaToPngBytes(stegoRgba, width, height),
    encodeRgbaToPngBytes(diffMapRgba, width, height),
    encodeRgbaToPngBytes(stegoLsbRgba, width, height),
    sha256Hex(plaintextBuf),
  ]);
  const sha256 = await sha256Hex(stegoPng);
  const baseName = file.name.replace(/\.[^.]+$/, "") || "vault-output";
  const durationMs = Math.max(1, Math.round(performance.now() - startMs));

  return {
    stegoImageDataUrl: `data:image/png;base64,${uint8ToBase64(stegoPng)}`,
    diffMapDataUrl: `data:image/png;base64,${uint8ToBase64(diffPng)}`,
    lsbMapDataUrl: `data:image/png;base64,${uint8ToBase64(lsbPng)}`,
    sha256,
    payloadSha256,
    suggestedFilename: `${baseName}-vault-${mode}.png`,
    metrics: {
      width,
      height,
      format,
      mode,
      encrypted,
      messageBytes: plaintextBuf.length,
      embeddedBytes: bodyBuf.length,
      capacityBytes: effectiveCapacityBytes,
      utilizationPercent: Number(utilizationPercent.toFixed(2)),
      detectabilityEstimate,
      changedChannels,
      changedPixels,
      changedPixelsPercent: Number(changedPixelsPercent.toFixed(3)),
      mse: Number(mse.toFixed(6)),
      psnrDb: Number(psnrDb.toFixed(2)),
      durationMs,
      regionBox: normalizedBox,
    },
  };
}

export async function decodeImageInBrowser(params: {
  file: File;
  passphrase: string;
  mode: DecodeMode;
  regionBox?: RegionBox | null;
}): Promise<DecodeResult> {
  const startMs = performance.now();
  const { file, passphrase = "", mode, regionBox = null } = params;
  const loaded = await loadImageRgba(file);
  const { buffer, rgba, width, height } = loaded;
  const imageInfo = buildImageInfo(loaded);

  let found: ReturnType<typeof extractFrame> = null;
  let matchedMode: StegoMode = "adaptive";

  if (mode === "manual" || regionBox !== null) {
    if (!regionBox) {
      throw new BrowserStegoError(
        "Manual coordinates (X, Y, Width, Height) are required in Manual mode.",
        400,
        "MISSING_REGION"
      );
    }
    const boxPixels = validateAndBuildBoxPixels(regionBox, width, height);
    const gradients = computeMaskedGradients(rgba, width, height);
    found = extractFrame(rgba, computeAdaptiveOrder(gradients, boxPixels));
    if (!found) {
      found = extractFrame(rgba, boxPixels);
    }
    if (found) matchedMode = found.embeddedMode;
  } else {
    const candidates: StegoMode[] =
      mode === "auto" ? ["ai_spot", "adaptive", "recommended", "lsb"] : [mode];

    let gradients: Uint32Array | null = null;
    for (const candidateMode of candidates) {
      let order: Uint32Array;
      if (candidateMode === "lsb") {
        order = computeSequentialOrder(width * height);
      } else if (candidateMode === "adaptive") {
        gradients = gradients ?? computeMaskedGradients(rgba, width, height);
        order = computeAdaptiveOrder(gradients);
      } else if (candidateMode === "ai_spot") {
        gradients = gradients ?? computeMaskedGradients(rgba, width, height);
        const { cells } = buildSpatialGrid(gradients, width, height);
        const aiRec = computeAiSpotRecommendations(cells, width, height);
        const boxPixels = validateAndBuildBoxPixels(aiRec.box, width, height);
        order = computeAdaptiveOrder(gradients, boxPixels);
      } else {
        gradients = gradients ?? computeMaskedGradients(rgba, width, height);
        const { recMask } = buildSpatialGrid(gradients, width, height);
        const recPixels = buildRecommendedPixelIndices(recMask);
        if (recPixels.length === 0) continue;
        order = computeAdaptiveOrder(gradients, recPixels);
      }

      const frame = extractFrame(rgba, order);
      if (frame && (mode !== "auto" || frame.embeddedMode === candidateMode)) {
        found = frame;
        matchedMode = frame.embeddedMode;
        break;
      }
    }
  }

  if (!found) {
    throw new BrowserStegoError(
      "No valid VAULT payload header found. Check if the image is unmodified, lossless, or requires Manual Coordinates.",
      404,
      "NO_PAYLOAD_FOUND"
    );
  }

  if (found.encrypted && passphrase.length === 0) {
    throw new BrowserStegoError(
      "This image contains an AES-256-GCM encrypted payload. Enter the passphrase to decrypt.",
      422,
      "PASSPHRASE_REQUIRED"
    );
  }

  const plaintext = found.encrypted
    ? await decryptPayloadBrowser(found.body, passphrase)
    : found.body;
  const [sha256, payloadSha256] = await Promise.all([
    sha256Hex(buffer),
    sha256Hex(plaintext),
  ]);

  return {
    message: utf8Decoder.decode(plaintext),
    mode: matchedMode,
    encrypted: found.encrypted,
    payloadBytes: plaintext.length,
    embeddedBytes: found.body.length,
    extractionTimeMs: Math.max(1, Math.round(performance.now() - startMs)),
    sha256,
    payloadSha256,
    imageInfo,
  };
}
