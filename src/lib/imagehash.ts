/**
 * Bildsignaturen für den visuellen Abgleich – bewusst ohne React-Native-Importe,
 * damit die Logik isoliert testbar bleibt (siehe scripts/test-imagehash.mjs).
 *
 * Zwei komplementäre Signaturen pro Foto:
 *   1. dHash  – 64 Bit Gradientenmuster, robust gegen Helligkeit/Skalierung,
 *               empfindlich gegen Drehung und Blickwinkel.
 *   2. Farbhistogramm – 4x4x4 RGB-Bins, robust gegen Blickwinkel,
 *               empfindlich gegen Beleuchtung.
 * Kombiniert fangen sie sich gegenseitig die Schwächen ab.
 */

export const DHASH_W = 9;
export const DHASH_H = 8;
export const HIST_SIZE = 32;
export const HIST_BINS = 64;
const HIST_SCALE = 1000;

const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = /* @__PURE__ */ (() => {
  const t = new Uint8Array(256).fill(255);
  for (let i = 0; i < B64_CHARS.length; i++) t[B64_CHARS.charCodeAt(i)] = i;
  return t;
})();

/** Base64 -> Bytes, ohne Abhängigkeit von atob/Buffer (nicht überall vorhanden). */
export function base64ToBytes(b64: string): Uint8Array {
  let clean = '';
  for (let i = 0; i < b64.length; i++) {
    if (B64_LOOKUP[b64.charCodeAt(i)] !== 255) clean += b64[i];
  }
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    buf = (buf << 6) | B64_LOOKUP[clean.charCodeAt(i)];
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buf >> bits) & 0xff;
    }
  }
  return out;
}

/**
 * Box-Filter-Downscale in reinem JS. Normalerweise skaliert der native
 * Resizer; das hier ist das Sicherheitsnetz, falls eine Plattform die exakt
 * angeforderte Zielgröße nicht liefert (z. B. wegen Seitenverhältnis-Korrektur).
 */
export function resizeRgba(
  src: Uint8Array | Uint8ClampedArray,
  sw: number,
  sh: number,
  dw: number,
  dh: number
): Uint8Array {
  if (sw === dw && sh === dh) return new Uint8Array(src);
  const dst = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * sh) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * sw) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / dw));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * sw + xx) * 4;
          r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3];
          n++;
        }
      }
      const o = (y * dw + x) * 4;
      dst[o] = r / n; dst[o + 1] = g / n; dst[o + 2] = b / n; dst[o + 3] = a / n;
    }
  }
  return dst;
}

function luma(rgba: Uint8Array | Uint8ClampedArray, i: number): number {
  return 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
}

/**
 * dHash über ein (w x h)-RGBA-Bild. Erwartet w = DHASH_W, h = DHASH_H und
 * liefert (w-1)*h Bits als Hex-String.
 */
export function dhashFromRgba(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number = DHASH_W,
  height: number = DHASH_H
): string {
  if (rgba.length < width * height * 4) {
    throw new Error(
      `dhashFromRgba: erwarte ${width * height * 4} Bytes, bekam ${rgba.length}`
    );
  }
  const bits: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      const left = luma(rgba, (y * width + x) * 4);
      const right = luma(rgba, (y * width + x + 1) * 4);
      bits.push(left > right ? 1 : 0);
    }
  }
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    const nibble =
      (bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3];
    hex += nibble.toString(16);
  }
  return hex;
}

/** 4x4x4-RGB-Histogramm, auf Promille normiert (Summe ~= 1000). */
export function histogramFromRgba(
  rgba: Uint8Array | Uint8ClampedArray
): number[] {
  const bins = new Array<number>(HIST_BINS).fill(0);
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) return bins;
  for (let i = 0; i < pixels * 4; i += 4) {
    const r = rgba[i] >> 6;
    const g = rgba[i + 1] >> 6;
    const b = rgba[i + 2] >> 6;
    bins[(r << 4) | (g << 2) | b]++;
  }
  return bins.map((v) => Math.round((v / pixels) * HIST_SCALE));
}

export function hammingHex(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let dist = Math.abs(a.length - b.length) * 4;
  for (let i = 0; i < len; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/** Histogramm-Schnittmenge, 0..1. */
export function histSimilarity(a: number[], b: number[]): number {
  let intersection = 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < HIST_BINS; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    intersection += Math.min(va, vb);
    sumA += va;
    sumB += vb;
  }
  const norm = Math.max(sumA, sumB);
  return norm > 0 ? intersection / norm : 0;
}

export interface ImageSignature {
  dhash: string;
  hist: number[];
}

const DHASH_WEIGHT = 0.45;
const HIST_WEIGHT = 0.55;

/** Gesamtähnlichkeit zweier Signaturen, 0..1. */
export function similarity(a: ImageSignature, b: ImageSignature): number {
  const bitCount = (DHASH_W - 1) * DHASH_H;
  const dhashSim = 1 - Math.min(hammingHex(a.dhash, b.dhash), bitCount) / bitCount;
  return DHASH_WEIGHT * dhashSim + HIST_WEIGHT * histSimilarity(a.hist, b.hist);
}

export interface Candidate {
  figureId: number;
  score: number;
  signatureId: number;
}

/**
 * Bewertet eine Aufnahme gegen alle gespeicherten Referenzsignaturen und gibt
 * die besten Treffer je Figur zurück. Brute Force ist hier richtig: bei ein paar
 * tausend Signaturen sind das Mikrosekunden, und es spart eine Vektor-DB.
 */
export function rankCandidates(
  probe: ImageSignature,
  refs: {
    id: number;
    figure_id: number;
    dhash: string;
    hist: string;
    /** Optional; Referenzen der Art 'barcode' werden übersprungen. */
    kind?: string | null;
  }[],
  limit = 5,
  minScore = 0.55
): Candidate[] {
  const best = new Map<number, Candidate>();

  for (const ref of refs) {
    // Barcode-Nahaufnahmen sind schwarze Striche auf Weiß – als Referenz
    // würden sie mit jeder anderen Barcode-Aufnahme hoch korrelieren.
    if (ref.kind === 'barcode') continue;
    let hist: number[];
    try {
      hist = JSON.parse(ref.hist) as number[];
    } catch {
      continue;
    }
    const score = similarity(probe, { dhash: ref.dhash, hist });
    if (score < minScore) continue;
    const prev = best.get(ref.figure_id);
    if (!prev || score > prev.score) {
      best.set(ref.figure_id, {
        figureId: ref.figure_id,
        score,
        signatureId: ref.id,
      });
    }
  }

  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Grobe Einordnung für die UI – bewusst zurückhaltend formuliert. */
export function confidenceLabel(score: number): string {
  if (score >= 0.88) return 'Sehr wahrscheinlich';
  if (score >= 0.75) return 'Wahrscheinlich';
  if (score >= 0.65) return 'Möglich';
  return 'Unsicher';
}
