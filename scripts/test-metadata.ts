/**
 * Tests für Farberkennung und Metadaten-Parser.
 * Ausführen mit:  node --experimental-strip-types scripts/test-metadata.ts
 */
import { readFileSync } from 'node:fs';
import UPNG from 'upng-js';

import {
  colorName,
  dominantColors,
  parseColors,
  rgbToHex,
  rgbToHsv,
  serializeColors,
} from '../src/lib/colors.ts';
import {
  barcodeInfo,
  isValidGs1Checksum,
  normalizeFullWidth,
  parseFigureText,
} from '../src/lib/figuremeta.ts';
import { mergeRecognizedText } from '../src/lib/ocr.ts';
import {
  MATCHABLE_KINDS,
  PHOTO_KIND_META,
  isMatchable,
  type PhotoKind,
} from '../src/db/types.ts';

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

/** Baut ein RGBA-Bild aus Farbanteilen. */
function makeImage(parts: [number[], number][]): Uint8Array {
  const pixels: number[][] = [];
  for (const [rgb, count] of parts) {
    for (let i = 0; i < count; i++) pixels.push(rgb);
  }
  const out = new Uint8Array(pixels.length * 4);
  pixels.forEach((rgb, i) => {
    out[i * 4] = rgb[0]; out[i * 4 + 1] = rgb[1]; out[i * 4 + 2] = rgb[2]; out[i * 4 + 3] = 255;
  });
  return out;
}

const MIKU_TEAL = [0x39, 0xc5, 0xbb];
const PINK = [0xff, 0x69, 0xb4];
const WHITE = [0xff, 0xff, 0xff];

console.log('\nFarbkonvertierung');
{
  check('rgbToHex', rgbToHex(57, 197, 187) === '#39C5BB', rgbToHex(57, 197, 187));
  check('rgbToHex klemmt Ausreißer', rgbToHex(-5, 300, 128) === '#00FF80', rgbToHex(-5, 300, 128));
  const hsv = rgbToHsv(57, 197, 187);
  check('rgbToHsv Farbton für Mikus Türkis', Math.abs(hsv.h - 175.7) < 1.5, `h=${hsv.h.toFixed(1)}`);
  check('rgbToHsv bei Grau ist Sättigung 0', rgbToHsv(128, 128, 128).s === 0);
  check('rgbToHsv bei Schwarz ist Helligkeit 0', rgbToHsv(0, 0, 0).v === 0);
}

console.log('\nFarbbenennung');
{
  const cases: [number[], string][] = [
    [MIKU_TEAL, 'Türkis'],
    [[255, 105, 180], 'Pink'],
    [[0, 0, 0], 'Schwarz'],
    [[255, 255, 255], 'Weiß'],
    [[128, 128, 128], 'Grau'],
    [[220, 30, 30], 'Rot'],
    [[30, 60, 220], 'Blau'],
    [[250, 200, 40], 'Gelb'],
    [[110, 70, 30], 'Braun'],
    [[140, 60, 200], 'Violett'],
  ];
  for (const [rgb, expected] of cases) {
    const got = colorName(rgb[0], rgb[1], rgb[2]);
    check(`${rgbToHex(rgb[0], rgb[1], rgb[2])} -> ${expected}`, got === expected, `bekam ${got}`);
  }
}

console.log('\ndominantColors');
{
  const img = makeImage([[MIKU_TEAL, 600], [PINK, 300], [WHITE, 100]]);
  const colors = dominantColors(img);
  check('findet mindestens zwei Farben', colors.length >= 2, `${colors.length}: ${colors.map((c) => `${c.name} ${(c.share * 100).toFixed(0)}%`).join(', ')}`);
  check('dominanteste Farbe ist das Türkis', colors[0]?.name === 'Türkis', colors[0]?.hex);
  check('Türkis-Hex bleibt exakt', colors[0]?.hex === '#39C5BB', colors[0]?.hex);
  check('zweite Farbe ist Pink', colors[1]?.name === 'Pink', colors[1]?.hex);
  check('weißer Hintergrund wird ignoriert', !colors.some((c) => c.name === 'Weiß'));
  check('Anteile summieren sich auf ~1', Math.abs(colors.reduce((a, c) => a + c.share, 0) - 1) < 0.02,
    colors.reduce((a, c) => a + c.share, 0).toFixed(3));
  check('Anteile absteigend', colors.every((c, i) => i === 0 || colors[i - 1].share >= c.share));

  const withBg = dominantColors(img, { ignoreBackground: false });
  check('ohne ignoreBackground erscheint Weiß', withBg.some((c) => c.name === 'Weiß'));

  check('maxColors wird eingehalten', dominantColors(img, { maxColors: 1 }).length === 1);
  check('leeres Bild -> keine Farben', dominantColors(new Uint8Array(0)).length === 0);
  check('nur Hintergrund -> keine Farben', dominantColors(makeImage([[WHITE, 100]])).length === 0);

  const nearlyEqual = dominantColors(makeImage([[[57, 197, 187], 500], [[60, 200, 190], 500]]));
  check('fast gleiche Farbtöne werden verschmolzen', nearlyEqual.length === 1, `${nearlyEqual.length} Farbe(n)`);

  const transparent = new Uint8Array(makeImage([[MIKU_TEAL, 10]]));
  for (let i = 3; i < transparent.length; i += 4) transparent[i] = 0;
  check('transparente Pixel zählen nicht', dominantColors(transparent).length === 0);
}

console.log('\nSerialisierung der Farben');
{
  const colors = dominantColors(makeImage([[MIKU_TEAL, 700], [PINK, 300]]));
  const raw = serializeColors(colors);
  const back = parseColors(raw);
  check('Roundtrip erhält Anzahl', back.length === colors.length, `${back.length}`);
  check('Roundtrip erhält Hex', back[0].hex === colors[0].hex);
  check('serializeColors([]) ist null', serializeColors([]) === null);
  check('parseColors(null) ist leer', parseColors(null).length === 0);
  check('parseColors bei Müll ist leer', parseColors('kein json').length === 0);
  check('parseColors filtert kaputte Einträge', parseColors('[{"hex":"#FFF","name":"X"},{"foo":1}]').length === 1);
}

console.log('\nFarben aus einem echten Foto');
{
  const buf = readFileSync('assets/icon.png');
  const dec = UPNG.decode(buf);
  const rgba = new Uint8Array(UPNG.toRGBA8(dec)[0]);
  const colors = dominantColors(rgba);
  check('liefert Farben für ein echtes PNG', colors.length > 0,
    colors.map((c) => `${c.name} ${c.hex} ${(c.share * 100).toFixed(0)}%`).join(', '));
  check('alle Hex-Werte sind gültig', colors.every((c) => /^#[0-9A-F]{6}$/.test(c.hex)));
  check('alle haben einen Namen', colors.every((c) => c.name.length > 0));
}

console.log('\nparseFigureText – Produktlinien');
{
  const nendo = parseFigureText('Nendoroid Hatsune Miku Symphony 2023 Ver.');
  check('erkennt Nendoroid', nendo.line === 'Nendoroid', nendo.line);
  check('leitet Good Smile Company ab', nendo.manufacturer === 'Good Smile Company', nendo.manufacturer);
  check('erkennt Hatsune Miku', nendo.character === 'Hatsune Miku', nendo.character);
  check('nimmt die Ver.-Zeile als Namen', nendo.name === 'Nendoroid Hatsune Miku Symphony 2023 Ver.', nendo.name);

  const doll = parseFigureText('Nendoroid Doll Hatsune Miku');
  check('Nendoroid Doll schlägt Nendoroid', doll.line === 'Nendoroid Doll', doll.line);

  const figma = parseFigureText('figma Hatsune Miku 2.0');
  check('erkennt figma', figma.line === 'figma', figma.line);
  check('figma -> Max Factory', figma.manufacturer === 'Max Factory', figma.manufacturer);

  const pup = parseFigureText('POP UP PARADE Hatsune Miku: Hanamai Ver.');
  check('erkennt POP UP PARADE', pup.line === 'POP UP PARADE', pup.line);

  const luminasta = parseFigureText('SEGA Luminasta Hatsune Miku Bitter Rabbit');
  check('erkennt Luminasta', luminasta.line === 'Luminasta', luminasta.line);
  check('Luminasta -> SEGA', luminasta.manufacturer === 'SEGA', luminasta.manufacturer);

  const noodle = parseFigureText('Noodle Stopper Figure Hatsune Miku');
  check('erkennt Noodle Stopper', noodle.line === 'Noodle Stopper', noodle.line);
  check('Noodle Stopper -> FuRyu', noodle.manufacturer === 'FuRyu', noodle.manufacturer);
}

console.log('\nparseFigureText – weitere Felder');
{
  const scale = parseFigureText('Hatsune Miku 1/7 Scale Figure Good Smile Company');
  check('erkennt Maßstab 1/7', scale.scale === '1/7', scale.scale);
  check('expliziter Hersteller gewinnt', scale.manufacturer === 'Good Smile Company', scale.manufacturer);

  const snow = parseFigureText('Snow Miku 2024 Nendoroid');
  check('erkennt die Reihe Snow Miku', snow.series === 'Snow Miku', snow.series);

  const racing = parseFigureText('Racing Miku 2023 Ver. 1/7');
  check('erkennt Racing Miku', racing.series === 'Racing Miku', racing.series);
  check('kombiniert mit Maßstab', racing.scale === '1/7', racing.scale);

  const jp = parseFigureText('ねんどろいど 初音ミク グッドスマイルカンパニー');
  check('erkennt japanische Schreibweise (Linie)', jp.line === 'Nendoroid', jp.line);
  check('erkennt japanische Schreibweise (Charakter)', jp.character === 'Hatsune Miku', jp.character);

  const rin = parseFigureText('figma Kagamine Rin');
  check('erkennt Kagamine Rin', rin.character === 'Kagamine Rin', rin.character);

  const size = parseFigureText('Hatsune Miku Prize Figure 18 cm');
  check('erkennt Größenangabe', size.scale === '18 cm', size.scale);

  const noisy = parseFigureText('GOOD SMILE\nCOMPANY\nNendoroid\nHatsune Miku\nHarvest Moon Ver.\nMADE IN CHINA');
  check('kommt mit mehrzeiliger OCR klar', noisy.line === 'Nendoroid' && noisy.character === 'Hatsune Miku');
  check('wählt die Ver.-Zeile als Namen', noisy.name === 'Harvest Moon Ver.', noisy.name);

  const empty = parseFigureText('');
  check('leerer Text -> nichts erkannt', empty.matched.length === 0 && !empty.line);
  check('matched beschreibt die Treffer', parseFigureText('Nendoroid Hatsune Miku').matched.length >= 3,
    parseFigureText('Nendoroid Hatsune Miku').matched.join(' | '));
}



console.log('\nZeichen voller Breite');
{
  check('Ziffern werden normalisiert', normalizeFullWidth('１／７スケール') === '1/7スケール',
    normalizeFullWidth('１／７スケール'));
  check('Buchstaben werden normalisiert', normalizeFullWidth('ＮｅｎｄｏｒｏｉＤ') === 'NendoroiD');
  check('Ideographisches Leerzeichen wird normal', normalizeFullWidth('初音　ミク') === '初音 ミク');
  check('normale Zeichen bleiben unberührt', normalizeFullWidth('Nendoroid 1/7') === 'Nendoroid 1/7');
  check('Kana bleiben erhalten', normalizeFullWidth('ねんどろいど') === 'ねんどろいど');
}

console.log('\nJapanische Kartonaufdrucke');
{
  // So sieht die OCR eines typischen Kartons aus: Blöcke ohne feste Reihenfolge.
  const karton = [
    'グッドスマイルカンパニー',
    'ねんどろいど',
    '初音ミク Symphony 2023 Ver.',
    'ノンスケール',
    '全高約100mm',
    '2026年3月発売',
    '¥7,800（税込）',
    'JAN 4571245299154',
    'MADE IN CHINA',
  ].join('\n');
  const m = parseFigureText(karton);

  check('erkennt ねんどろいど als Nendoroid', m.line === 'Nendoroid', m.line);
  check('erkennt グッドスマイルカンパニー', m.manufacturer === 'Good Smile Company', m.manufacturer);
  check('erkennt 初音ミク', m.character === 'Hatsune Miku', m.character);
  check('liest 2026年3月発売 als Datum', m.releaseDate === '2026-03-01', m.releaseDate);
  check('liest 全高約100mm', m.scale === '100 mm', m.scale);
  check('liest den Preis im Wortlaut', m.priceNote === '¥7.800', m.priceNote);
  check('nimmt die Ver.-Zeile als Namen', m.name === '初音ミク Symphony 2023 Ver.', m.name);

  const scaleBox = [
    '初音ミク',
    '1/7スケール塗装済み完成品フィギュア',
    'マックスファクトリー',
    '2025年11月',
  ].join('\n');
  const ms = parseFigureText(scaleBox);
  check('liest 1/7スケール', ms.scale === '1/7', ms.scale);
  check('erkennt マックスファクトリー', ms.manufacturer === 'Max Factory', ms.manufacturer);
  check('Datum ohne 発売', ms.releaseDate === '2025-11-01', ms.releaseDate);
  check('Name ist die längste Zeile mit dem Charakter',
    ms.name === '1/7スケール塗装済み完成品フィギュア' || ms.name === '初音ミク',
    ms.name);

  const kanjiScale = parseFigureText('初音ミク 8分の1 セガ');
  check('liest 8分の1 als Maßstab', kanjiScale.scale === '1/8', kanjiScale.scale);
  check('erkennt セガ', kanjiScale.manufacturer === 'SEGA', kanjiScale.manufacturer);

  const fullWidth = parseFigureText('初音ミク　１／７スケール　２０２６年３月発売');
  check('kommt mit Zeichen voller Breite klar', fullWidth.scale === '1/7', fullWidth.scale);
  check('Datum in voller Breite', fullWidth.releaseDate === '2026-03-01', fullWidth.releaseDate);

  const yen = parseFigureText('本体価格 12,000円');
  check('liest den Preis in der Form „円"', yen.priceNote === '¥12.000', yen.priceNote);

  const nonScale = parseFigureText('ねんどろいど 初音ミク ノンスケール');
  check('erkennt ノンスケール', /Non-Scale/.test(nonScale.scale ?? ''), nonScale.scale);

  const noodle = parseFigureText('ヌードルストッパーフィギュア 初音ミク フリュー');
  check('erkennt ヌードルストッパー', noodle.line === 'Noodle Stopper', noodle.line);
  check('erkennt フリュー', noodle.manufacturer === 'FuRyu', noodle.manufacturer);
}

console.log('\nBarcode aus dem Kartonaufdruck');
{
  const valid = '4006381333931';
  const m = parseFigureText(`ねんどろいど\nJAN ${valid}\n初音ミク`);
  check('liest einen gültigen Code aus dem Text', m.barcode === valid, m.barcode);

  const spaced = parseFigureText(`JAN 4 006381 333931`);
  check('toleriert Leerzeichen im Code', spaced.barcode === valid, spaced.barcode);

  const broken = parseFigureText('JAN 4006381333932');
  check('verwirft einen Code mit falscher Prüfziffer', broken.barcode === undefined, String(broken.barcode));

  const noise = parseFigureText('2026年3月発売 全高約180mm');
  check('hält Datums- und Größenangaben nicht für Barcodes', noise.barcode === undefined, String(noise.barcode));
}

console.log('\nZusammenführen der OCR-Durchläufe');
{
  check('doppelte Zeilen erscheinen einmal',
    mergeRecognizedText('初音ミク\nNendoroid', 'Nendoroid\nGood Smile') === '初音ミク\nNendoroid\nGood Smile',
    JSON.stringify(mergeRecognizedText('初音ミク\nNendoroid', 'Nendoroid\nGood Smile')));
  check('Leerzeilen fallen weg', mergeRecognizedText('a\n\n\nb') === 'a\nb');
  check('Groß-/Kleinschreibung gilt als gleich', mergeRecognizedText('Miku', 'miku') === 'Miku');
  check('unterschiedliche Abstände gelten als gleich', mergeRecognizedText('Good Smile', 'GoodSmile') === 'Good Smile');
  check('leere Eingabe ergibt leeren Text', mergeRecognizedText('', '') === '');
}

console.log('\nFoto-Arten');
{
  const allKinds = Object.keys(PHOTO_KIND_META) as PhotoKind[];
  check('jede Art hat Label, Kurzform und Farbe',
    allKinds.every((k) => PHOTO_KIND_META[k].label && PHOTO_KIND_META[k].short && /^#[0-9A-Fa-f]{6}$/.test(PHOTO_KIND_META[k].color)),
    allKinds.join(', '));
  check('MATCHABLE_KINDS enthält nur bekannte Arten',
    MATCHABLE_KINDS.every((k) => allKinds.includes(k)));
  check('Barcode-Aufnahmen sind nicht abgleichbar', !MATCHABLE_KINDS.includes('barcode'));
  check('isMatchable("barcode") ist false', !isMatchable('barcode'));
  check('isMatchable("loose") ist true', isMatchable('loose'));
  check('isMatchable(null) ist true (Altbestand ohne Art)', isMatchable(null));
  check('isMatchable(undefined) ist true', isMatchable(undefined));
  // Sicherung dagegen, dass eine neue Art stillschweigend abgleichbar wird.
  check('jede Art ist bewusst ein- oder ausgeschlossen',
    allKinds.every((k) => MATCHABLE_KINDS.includes(k) || k === 'barcode'),
    `nicht abgleichbar: ${allKinds.filter((k) => !MATCHABLE_KINDS.includes(k)).join(', ')}`);
}

console.log('\nBarcode');
{
  // Unabhängige Zweitimplementierung der Prüfziffer als Gegenprobe.
  const independent = (code: string) => {
    const d = code.split('').map(Number);
    const check = d.pop() as number;
    const padded = d.length === 7 ? d : d; // EAN-8 und EAN-13 gleiche Regel
    let sum = 0;
    for (let i = 0; i < padded.length; i++) {
      // von rechts gezählt: letzte Nutzziffer bekommt Gewicht 3
      const fromRight = padded.length - 1 - i;
      sum += padded[i] * (fromRight % 2 === 0 ? 3 : 1);
    }
    return (10 - (sum % 10)) % 10 === check;
  };

  const valid = '4006381333931'; // bekanntes gültiges EAN-13-Beispiel
  check('gültige EAN-13 wird akzeptiert', isValidGs1Checksum(valid));
  check('Gegenprobe mit zweiter Implementierung', independent(valid) === isValidGs1Checksum(valid));
  check('verfälschte Prüfziffer wird abgelehnt', !isValidGs1Checksum('4006381333932'));
  check('zu kurzer Code wird abgelehnt', !isValidGs1Checksum('12345'));
  check('Buchstaben werden abgelehnt', !isValidGs1Checksum('abcdefghijklm'));

  const de = barcodeInfo(valid);
  check('erkennt EAN-13', de.format === 'EAN-13', de.format);
  check('erkennt Deutschland', de.country === 'Deutschland', de.country);
  check('Prüfziffer gültig', de.checksumValid);
  check('nicht japanisch', !de.likelyJapanese);

  // Japanischer Code mit korrekt berechneter Prüfziffer (Präfix 4571 = Japan).
  const jpBase = '457100000001';
  const jpDigits = jpBase.split('').map(Number);
  let s = 0;
  for (let i = 0; i < jpDigits.length; i++) s += jpDigits[i] * (i % 2 === 0 ? 1 : 3);
  const jp = jpBase + String((10 - (s % 10)) % 10);
  const jpInfo = barcodeInfo(jp);
  check('erkennt Japan', jpInfo.country === 'Japan', `${jp} -> ${jpInfo.country}`);
  check('likelyJapanese gesetzt', jpInfo.likelyJapanese);
  check('Prüfziffer der konstruierten JAN stimmt', jpInfo.checksumValid);

  check('normalisiert Trennzeichen', barcodeInfo('4006-3813 3393 1').normalized === valid,
    barcodeInfo('4006-3813 3393 1').normalized);
  check('unbekannte Länge', barcodeInfo('123').format === 'unbekannt');
  check('leerer Code stürzt nicht ab', barcodeInfo('').format === 'unbekannt');
  check('UPC-A wird erkannt', barcodeInfo('012345678905').format === 'UPC-A');
}

console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen\n`);
process.exit(failed === 0 ? 0 : 1);
