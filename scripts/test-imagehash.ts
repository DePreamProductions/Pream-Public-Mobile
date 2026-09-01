/**
 * Test der reinen Signatur-Logik gegen echte PNG-Dateien.
 * Ausführen mit:  node --experimental-strip-types scripts/test-imagehash.ts
 */
import { readFileSync } from 'node:fs';
import UPNG from 'upng-js';
import {
  base64ToBytes,
  dhashFromRgba,
  histogramFromRgba,
  hammingHex,
  similarity,
  rankCandidates,
  resizeRgba,
  DHASH_W,
  DHASH_H,
  HIST_SIZE,
} from '../src/lib/imagehash.ts';

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function decodePng(path: string): { rgba: Uint8Array; w: number; h: number } {
  const buf = readFileSync(path);
  const dec = UPNG.decode(buf);
  const rgba = new Uint8Array(UPNG.toRGBA8(dec)[0]);
  return { rgba, w: dec.width, h: dec.height };
}

const resize = resizeRgba;

function signatureOf(path: string, mutate?: (px: Uint8Array) => void) {
  const { rgba, w, h } = decodePng(path);
  const copy = new Uint8Array(rgba);
  mutate?.(copy);
  return {
    dhash: dhashFromRgba(resize(copy, w, h, DHASH_W, DHASH_H), DHASH_W, DHASH_H),
    hist: histogramFromRgba(resize(copy, w, h, HIST_SIZE, HIST_SIZE)),
    dims: `${w}x${h}`,
  };
}

console.log('\nbase64ToBytes');
{
  const samples = ['', 'a', 'ab', 'abc', 'hello world', 'ÄÖÜ – Figur #1'];
  let allOk = true;
  for (const s of samples) {
    const b64 = Buffer.from(s, 'utf8').toString('base64');
    const got = Buffer.from(base64ToBytes(b64)).toString('utf8');
    if (got !== s) { allOk = false; console.log(`    mismatch for ${JSON.stringify(s)}: ${JSON.stringify(got)}`); }
  }
  check('dekodiert identisch zu Buffer.from(base64)', allOk);

  const png = readFileSync('assets/favicon.png');
  const rt = base64ToBytes(png.toString('base64'));
  check('binärer Roundtrip einer echten PNG-Datei', Buffer.compare(Buffer.from(rt), png) === 0, `${png.length} Bytes`);

  const withNewlines = base64ToBytes(png.toString('base64').replace(/(.{40})/g, '$1\n'));
  check('toleriert Zeilenumbrüche im Base64', Buffer.compare(Buffer.from(withNewlines), png) === 0);
}

console.log('\nUPNG-Dekodierung echter PNGs (der Pfad, den die App nutzt)');
const files = ['assets/icon.png', 'assets/favicon.png', 'assets/splash-icon.png', 'assets/android-icon-foreground.png'];
for (const f of files) {
  try {
    const { rgba, w, h } = decodePng(f);
    check(`${f} dekodiert`, rgba.length === w * h * 4, `${w}x${h}, ${rgba.length} Bytes RGBA`);
  } catch (e) {
    check(`${f} dekodiert`, false, String(e));
  }
}

console.log('\ndHash');
const icon = signatureOf('assets/icon.png');
const favicon = signatureOf('assets/favicon.png');
const splash = signatureOf('assets/splash-icon.png');
check('liefert 16 Hex-Zeichen (64 Bit)', /^[0-9a-f]{16}$/.test(icon.dhash), icon.dhash);
check('Hamming zu sich selbst ist 0', hammingHex(icon.dhash, icon.dhash) === 0);
check('unterschiedliche Bilder -> Hamming > 0', hammingHex(icon.dhash, favicon.dhash) > 0, `dist=${hammingHex(icon.dhash, favicon.dhash)}`);

console.log('\nHistogramm');
check('64 Bins', icon.hist.length === 64);
const histSum = icon.hist.reduce((a, b) => a + b, 0);
check('Summe ~1000 Promille', Math.abs(histSum - 1000) <= 40, `sum=${histSum}`);

console.log('\nRobustheit: dasselbe Bild unter veränderten Bedingungen');
{
  const brighter = signatureOf('assets/icon.png', (px) => {
    for (let i = 0; i < px.length; i += 4) {
      px[i] = Math.min(255, px[i] * 1.25 + 12);
      px[i + 1] = Math.min(255, px[i + 1] * 1.25 + 12);
      px[i + 2] = Math.min(255, px[i + 2] * 1.25 + 12);
    }
  });
  const noisy = signatureOf('assets/icon.png', (px) => {
    let seed = 42;
    for (let i = 0; i < px.length; i += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = ((seed % 41) - 20);
      px[i] = Math.max(0, Math.min(255, px[i] + n));
      px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + n));
      px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + n));
    }
  });

  const selfScore = similarity(icon, icon);
  const brightScore = similarity(icon, brighter);
  const noiseScore = similarity(icon, noisy);
  const otherScore = similarity(icon, favicon);
  const splashScore = similarity(icon, splash);

  check('identisch -> 1.0', Math.abs(selfScore - 1) < 1e-9, selfScore.toFixed(4));
  check('heller (+25% Belichtung) bleibt über Schwelle 0.55', brightScore > 0.55, brightScore.toFixed(4));
  check('verrauscht bleibt über Schwelle 0.55', noiseScore > 0.55, noiseScore.toFixed(4));
  check('gleiches Motiv schlägt fremdes Motiv', Math.min(brightScore, noiseScore) > Math.max(otherScore, splashScore),
    `same=${Math.min(brightScore, noiseScore).toFixed(3)} vs other=${Math.max(otherScore, splashScore).toFixed(3)}`);
}

console.log('\nrankCandidates');
{
  const refs = [
    { id: 1, figure_id: 10, dhash: icon.dhash, hist: JSON.stringify(icon.hist) },
    { id: 2, figure_id: 20, dhash: favicon.dhash, hist: JSON.stringify(favicon.hist) },
    { id: 3, figure_id: 30, dhash: splash.dhash, hist: JSON.stringify(splash.hist) },
    { id: 4, figure_id: 10, dhash: icon.dhash, hist: JSON.stringify(icon.hist) },
  ];
  const ranked = rankCandidates(icon, refs, 5, 0.0);
  check('bester Treffer ist die richtige Figur', ranked[0]?.figureId === 10, `figureId=${ranked[0]?.figureId} score=${ranked[0]?.score.toFixed(3)}`);
  check('dedupliziert je Figur', new Set(ranked.map((r) => r.figureId)).size === ranked.length, `${ranked.length} Kandidaten`);
  check('absteigend sortiert', ranked.every((r, i) => i === 0 || ranked[i - 1].score >= r.score));
  check('minScore filtert', rankCandidates(icon, refs, 5, 0.999).every((r) => r.score >= 0.999));
  check('leere Referenzliste -> keine Kandidaten', rankCandidates(icon, [], 5, 0.5).length === 0);
  check('kaputtes hist-JSON wird übersprungen',
    rankCandidates(icon, [{ id: 9, figure_id: 99, dhash: icon.dhash, hist: 'nicht json' }], 5, 0).length === 0);
}



console.log('\nBarcode-Aufnahmen werden vom Abgleich ausgenommen');
{
  // Eine Barcode-Nahaufnahme als Referenz wäre fatal: schwarze Striche auf
  // Weiß ähneln jeder anderen Barcode-Aufnahme und würden Fehltreffer erzeugen.
  const refs = [
    { id: 1, figure_id: 10, dhash: icon.dhash, hist: JSON.stringify(icon.hist), kind: 'barcode' },
    { id: 2, figure_id: 20, dhash: favicon.dhash, hist: JSON.stringify(favicon.hist), kind: 'loose' },
  ];
  const ranked = rankCandidates(icon, refs, 5, 0.0);
  check('perfekt passende Barcode-Referenz wird ignoriert',
    !ranked.some((r) => r.figureId === 10),
    `Treffer: ${ranked.map((r) => r.figureId).join(', ') || 'keine'}`);
  check('andere Arten bleiben im Rennen', ranked.some((r) => r.figureId === 20));

  const kinds = ['loose', 'boxed', 'unknown'];
  for (const kind of kinds) {
    const only = rankCandidates(icon, [
      { id: 3, figure_id: 30, dhash: icon.dhash, hist: JSON.stringify(icon.hist), kind },
    ], 5, 0.0);
    check(`Art "${kind}" wird berücksichtigt`, only.length === 1);
  }

  const noKind = rankCandidates(icon, [
    { id: 4, figure_id: 40, dhash: icon.dhash, hist: JSON.stringify(icon.hist) },
  ], 5, 0.0);
  check('fehlende Art wird als abgleichbar behandelt', noKind.length === 1);

  const nullKind = rankCandidates(icon, [
    { id: 5, figure_id: 50, dhash: icon.dhash, hist: JSON.stringify(icon.hist), kind: null },
  ], 5, 0.0);
  check('kind = null wird als abgleichbar behandelt', nullKind.length === 1);

  const allBarcode = rankCandidates(icon, [
    { id: 6, figure_id: 60, dhash: icon.dhash, hist: JSON.stringify(icon.hist), kind: 'barcode' },
  ], 5, 0.0);
  check('nur Barcode-Referenzen -> keine Kandidaten', allBarcode.length === 0);
}

console.log('\nresizeRgba');
{
  const src = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    src[i * 4] = i * 16; src[i * 4 + 1] = 255 - i * 16; src[i * 4 + 2] = 128; src[i * 4 + 3] = 255;
  }
  const same = resizeRgba(src, 4, 4, 4, 4);
  check('identische Zielgröße kopiert unverändert', Buffer.compare(Buffer.from(same), Buffer.from(src)) === 0);
  const half = resizeRgba(src, 4, 4, 2, 2);
  check('4x4 -> 2x2 liefert korrekte Länge', half.length === 2 * 2 * 4, `${half.length} Bytes`);
  check('2x2-Mittelwert stimmt', half[0] === Math.round((0 + 16 + 64 + 80) / 4), `got ${half[0]}, erwartet ${Math.round((0 + 16 + 64 + 80) / 4)}`);
  const big = resizeRgba(src, 4, 4, 9, 8);
  check('Hochskalieren liefert korrekte Länge', big.length === 9 * 8 * 4);
  const { rgba, w, h } = decodePng('assets/icon.png');
  check('1024x1024 -> 9x8 ist dHash-tauglich', resizeRgba(rgba, w, h, DHASH_W, DHASH_H).length === DHASH_W * DHASH_H * 4);
}

console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen\n`);
process.exit(failed === 0 ? 0 : 1);
