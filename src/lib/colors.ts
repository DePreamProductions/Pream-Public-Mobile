/**
 * Dominante Farben aus einem Foto. Bewusst ohne React-Native-Importe, damit
 * die Logik in Node testbar bleibt.
 *
 * Nutzt dieselben Pixel, die ohnehin für das Farbhistogramm gelesen werden –
 * die Farberkennung kostet also praktisch nichts extra.
 */

export interface DominantColor {
  /** Hex-Wert, z. B. "#39C5BB". */
  hex: string;
  /** Anteil am Bild, 0..1. */
  share: number;
  /** Deutschsprachiger Farbname für Anzeige und Suche. */
  name: string;
}

/** Grobe Farbnamen. Reihenfolge egal, die Zuordnung läuft über HSV-Bereiche. */
const HUE_NAMES: { max: number; name: string }[] = [
  { max: 12, name: 'Rot' },
  { max: 38, name: 'Orange' },
  { max: 68, name: 'Gelb' },
  { max: 90, name: 'Gelbgrün' },
  { max: 150, name: 'Grün' },
  { max: 185, name: 'Türkis' },
  { max: 200, name: 'Cyan' },
  { max: 250, name: 'Blau' },
  { max: 285, name: 'Violett' },
  { max: 340, name: 'Pink' },
  { max: 360, name: 'Rot' },
];

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgbToHsv(
  r: number,
  g: number,
  b: number
): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;

  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

/** Benennt eine Farbe grob – für Anzeige und Textsuche, nicht für Genauigkeit. */
export function colorName(r: number, g: number, b: number): string {
  const { h, s, v } = rgbToHsv(r, g, b);

  if (v < 0.16) return 'Schwarz';
  if (s < 0.12) {
    if (v > 0.9) return 'Weiß';
    if (v > 0.62) return 'Hellgrau';
    return 'Grau';
  }
  if (s < 0.28 && v > 0.75) return 'Creme';

  const base = HUE_NAMES.find((entry) => h < entry.max)?.name ?? 'Rot';

  // Braun ist dunkles, gesättigtes Orange – ohne Sonderfall landet es bei "Orange".
  if ((base === 'Orange' || base === 'Rot') && v < 0.55 && s > 0.35) return 'Braun';
  if (base === 'Pink' && v < 0.5) return 'Weinrot';
  if (v > 0.85 && s < 0.45) return `Hell${base.toLowerCase()}`;

  return base;
}

function colorDistance(a: number[], b: number[]): number {
  return Math.sqrt(
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  );
}

export interface DominantColorOptions {
  /** Höchstzahl zurückgegebener Farben. */
  maxColors?: number;
  /** Farben unter diesem Bildanteil werden verworfen. */
  minShare?: number;
  /**
   * Sehr helle, entsättigte Pixel ignorieren. Figurenfotos werden meist vor
   * hellem Hintergrund gemacht; sonst gewinnt immer "Weiß".
   */
  ignoreBackground?: boolean;
  /** Ab diesem RGB-Abstand gelten zwei Cluster als verschiedene Farben. */
  mergeDistance?: number;
}

/**
 * Ermittelt die dominanten Farben eines RGBA-Bildes.
 *
 * Arbeitsweise: 6x6x6-Vorquantisierung, dann Zusammenfassen benachbarter
 * Cluster. Deterministisch und ohne k-Means-Zufallsstart – dasselbe Foto
 * liefert immer dieselben Farben.
 */
export function dominantColors(
  rgba: Uint8Array | Uint8ClampedArray,
  options: DominantColorOptions = {}
): DominantColor[] {
  const {
    maxColors = 4,
    minShare = 0.06,
    ignoreBackground = true,
    mergeDistance = 60,
  } = options;

  const LEVELS = 6;
  const step = 256 / LEVELS;
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  let counted = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const alpha = rgba[i + 3];
    if (alpha < 128) continue;

    if (ignoreBackground) {
      const { s, v } = rgbToHsv(r, g, b);
      if (v > 0.93 && s < 0.1) continue; // fast weiß
      if (v < 0.07) continue; // fast schwarz
    }

    const key =
      (Math.min(LEVELS - 1, Math.floor(r / step)) * LEVELS * LEVELS) +
      (Math.min(LEVELS - 1, Math.floor(g / step)) * LEVELS) +
      Math.min(LEVELS - 1, Math.floor(b / step));

    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r; bucket.g += g; bucket.b += b; bucket.n++;
    } else {
      buckets.set(key, { r, g, b, n: 1 });
    }
    counted++;
  }

  if (counted === 0) return [];

  const clusters = [...buckets.values()]
    .map((bucket) => ({
      rgb: [bucket.r / bucket.n, bucket.g / bucket.n, bucket.b / bucket.n],
      n: bucket.n,
    }))
    .sort((a, b) => b.n - a.n);

  // Ähnliche Cluster verschmelzen, damit nicht dreimal fast dasselbe Türkis erscheint.
  const merged: { rgb: number[]; n: number }[] = [];
  for (const cluster of clusters) {
    const near = merged.find((m) => colorDistance(m.rgb, cluster.rgb) < mergeDistance);
    if (near) {
      const total = near.n + cluster.n;
      near.rgb = [0, 1, 2].map(
        (k) => (near.rgb[k] * near.n + cluster.rgb[k] * cluster.n) / total
      );
      near.n = total;
    } else {
      merged.push({ rgb: [...cluster.rgb], n: cluster.n });
    }
  }

  return merged
    .map((cluster) => ({
      hex: rgbToHex(cluster.rgb[0], cluster.rgb[1], cluster.rgb[2]),
      share: cluster.n / counted,
      name: colorName(cluster.rgb[0], cluster.rgb[1], cluster.rgb[2]),
    }))
    .filter((color) => color.share >= minShare)
    .sort((a, b) => b.share - a.share)
    .slice(0, maxColors);
}

/** Serialisiert für die Spalte `figures.colors`. */
export function serializeColors(colors: DominantColor[]): string | null {
  if (!colors.length) return null;
  return JSON.stringify(colors.map((c) => ({ hex: c.hex, name: c.name })));
}

export function parseColors(raw: string | null | undefined): { hex: string; name: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is { hex: string; name: string } =>
        !!c && typeof c.hex === 'string' && typeof c.name === 'string'
    );
  } catch {
    return [];
  }
}
