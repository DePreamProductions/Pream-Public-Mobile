/**
 * Ableitung von Metadaten aus Text – entweder aus der OCR des Kartons oder aus
 * dem, was man selbst eintippt. Ohne React-Native-Importe, damit testbar.
 *
 * Der Schwerpunkt liegt auf Vocaloid-/Hatsune-Miku-Figuren: dort ist die
 * Benennung stark standardisiert ("Nendoroid …", "figma …", "POP UP PARADE …"),
 * und aus der Produktlinie folgt fast immer der Hersteller. Das ersetzt keine
 * Produktdatenbank, deckt aber den Großteil der Fälle ohne Netz ab.
 *
 * Alles hier liefert *Vorschläge*, die im Formular bestätigt oder überschrieben
 * werden – nie eine stille Behauptung.
 */

export interface ProductLine {
  /** Kanonische Schreibweise. */
  name: string;
  manufacturer: string;
  /** Erkennungsmuster in Kleinschreibung. */
  aliases: string[];
  /** Typischer Maßstab bzw. typische Größe, falls charakteristisch. */
  scale?: string;
}

/**
 * Produktlinien, sortiert nach Spezifität – "Nendoroid Doll" muss vor
 * "Nendoroid" geprüft werden, sonst gewinnt immer die kürzere Variante.
 */
export const PRODUCT_LINES: ProductLine[] = [
  { name: 'Nendoroid Doll', manufacturer: 'Good Smile Company', aliases: ['nendoroid doll', 'ねんどろいどどーる'], scale: 'Non-Scale, ca. 14 cm' },
  { name: 'Nendoroid', manufacturer: 'Good Smile Company', aliases: ['nendoroid', 'ねんどろいど'], scale: 'Non-Scale, ca. 10 cm' },
  { name: 'figma', manufacturer: 'Max Factory', aliases: ['figma', 'フィグマ'], scale: 'Non-Scale, ca. 14 cm' },
  { name: 'POP UP PARADE', manufacturer: 'Good Smile Company', aliases: ['pop up parade', 'popupparade', 'ポップアップパレード'], scale: 'Non-Scale, ca. 17–18 cm' },
  { name: 'Luminasta', manufacturer: 'SEGA', aliases: ['luminasta', 'ルミナスタ'] },
  { name: 'Super Premium Figure', manufacturer: 'SEGA', aliases: ['super premium figure', 'spm figure', 'spmフィギュア'] },
  { name: 'Wonderland', manufacturer: 'SEGA', aliases: ['wonderland', 'ワンダーランド'] },
  { name: 'Premium Figure', manufacturer: 'SEGA', aliases: ['premium figure', 'pm figure', 'プレミアムフィギュア'] },
  { name: 'Noodle Stopper', manufacturer: 'FuRyu', aliases: ['noodle stopper', 'ヌードルストッパー'] },
  { name: 'Trio-Try-iT', manufacturer: 'FuRyu', aliases: ['trio-try-it', 'trio try it'] },
  { name: 'BiCute Bunnies', manufacturer: 'FuRyu', aliases: ['bicute bunnies', 'bicute'] },
  { name: 'Ichiban Kuji', manufacturer: 'BANDAI SPIRITS', aliases: ['ichiban kuji', '一番くじ'] },
  { name: 'Figurizm', manufacturer: 'TAITO', aliases: ['figurizm', 'フィギュアリズム'] },
];

/** Hersteller, die auch ohne erkennbare Produktlinie im Text stehen können. */
export const MANUFACTURERS: { name: string; aliases: string[] }[] = [
  { name: 'Good Smile Company', aliases: ['good smile company', 'goodsmile', 'good smile', 'グッドスマイルカンパニー', 'gsc'] },
  { name: 'Max Factory', aliases: ['max factory', 'マックスファクトリー'] },
  { name: 'SEGA', aliases: ['sega', 'セガ'] },
  { name: 'FuRyu', aliases: ['furyu', 'フリュー'] },
  { name: 'TAITO', aliases: ['taito', 'タイトー'] },
  { name: 'BANDAI SPIRITS', aliases: ['bandai spirits', 'banpresto', 'バンプレスト'] },
  { name: 'FREEing', aliases: ['freeing', 'フリーイング'] },
  { name: 'Kotobukiya', aliases: ['kotobukiya', 'コトブキヤ'] },
  { name: 'ALTER', aliases: ['alter', 'アルター'] },
  { name: 'Myethos', aliases: ['myethos'] },
  { name: 'Hobby Max', aliases: ['hobby max', 'hobbymax'] },
];

/** Vocaloid- und Piapro-Charaktere. */
export const CHARACTERS: { name: string; aliases: string[] }[] = [
  { name: 'Hatsune Miku', aliases: ['hatsune miku', 'miku hatsune', '初音ミク', 'hatsunemiku', 'miku'] },
  { name: 'Kagamine Rin', aliases: ['kagamine rin', 'rin kagamine', '鏡音リン'] },
  { name: 'Kagamine Len', aliases: ['kagamine len', 'len kagamine', '鏡音レン'] },
  { name: 'Megurine Luka', aliases: ['megurine luka', 'luka megurine', '巡音ルカ'] },
  { name: 'MEIKO', aliases: ['meiko', 'メイコ'] },
  { name: 'KAITO', aliases: ['kaito', 'カイト'] },
  { name: 'Kasane Teto', aliases: ['kasane teto', 'teto kasane', '重音テト'] },
];

/** Reihen, in denen die Figuren erscheinen. */
export const SERIES: { name: string; aliases: string[] }[] = [
  { name: 'Snow Miku', aliases: ['snow miku', 'yuki miku', '雪ミク'] },
  { name: 'Racing Miku', aliases: ['racing miku', 'レーシングミク', 'hatsune miku gt project', 'gt project'] },
  { name: 'Magical Mirai', aliases: ['magical mirai', 'マジカルミライ'] },
  { name: 'Project SEKAI', aliases: ['project sekai', 'プロジェクトセカイ', 'colorful stage'] },
  { name: 'Project DIVA', aliases: ['project diva', 'プロジェクトディーヴァ'] },
  { name: 'Character Vocal Series 01', aliases: ['character vocal series 01', 'character vocal series'] },
  { name: 'Piapro Characters', aliases: ['piapro characters', 'piapro', 'ピアプロキャラクターズ'] },
  { name: 'Vocaloid', aliases: ['vocaloid', 'ボーカロイド', 'ボカロ'] },
];

export interface ParsedMeta {
  name?: string;
  line?: string;
  manufacturer?: string;
  character?: string;
  series?: string;
  scale?: string;
  /** Menschenlesbare Liste dessen, was erkannt wurde – für die UI. */
  matched: string[];
}

function findAlias<T extends { aliases: string[] }>(
  haystack: string,
  entries: T[]
): T | undefined {
  return entries.find((entry) => entry.aliases.some((a) => haystack.includes(a)));
}

/** Für den Vergleich: Kleinschreibung, Bindestriche/Whitespace vereinheitlicht. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Zieht aus beliebigem Text (OCR eines Kartons, getippter Titel) so viele
 * Metadaten wie möglich.
 */
export function parseFigureText(text: string): ParsedMeta {
  const result: ParsedMeta = { matched: [] };
  if (!text?.trim()) return result;

  const haystack = normalize(text);

  const line = findAlias(haystack, PRODUCT_LINES);
  if (line) {
    result.line = line.name;
    result.manufacturer = line.manufacturer;
    if (line.scale) result.scale = line.scale;
    result.matched.push(`Produktlinie „${line.name}"`);
    result.matched.push(`Hersteller „${line.manufacturer}" (aus der Produktlinie)`);
  }

  // Ein explizit genannter Hersteller schlägt die Ableitung aus der Linie.
  const manufacturer = findAlias(haystack, MANUFACTURERS);
  if (manufacturer && manufacturer.name !== result.manufacturer) {
    result.manufacturer = manufacturer.name;
    result.matched.push(`Hersteller „${manufacturer.name}"`);
  }

  const character = findAlias(haystack, CHARACTERS);
  if (character) {
    result.character = character.name;
    result.matched.push(`Charakter „${character.name}"`);
  }

  const series = findAlias(haystack, SERIES);
  if (series) {
    result.series = series.name;
    result.matched.push(`Reihe „${series.name}"`);
  }

  const scale = /\b1\s*[/:]\s*(4|6|7|8|10|12)\b/.exec(haystack);
  if (scale) {
    result.scale = `1/${scale[1]}`;
    result.matched.push(`Maßstab 1/${scale[1]}`);
  } else if (!result.scale) {
    const size = /\b(\d{1,3})\s?(cm|mm)\b/.exec(haystack);
    if (size) {
      result.scale = `${size[1]} ${size[2]}`;
      result.matched.push(`Größe ${size[1]} ${size[2]}`);
    }
  }

  const name = buildName(text, result);
  if (name) result.name = name;

  return result;
}

/**
 * Baut einen Namensvorschlag. Bevorzugt eine Zeile mit "Ver." – so heißen
 * Figurenvarianten fast durchgängig ("Hatsune Miku: Symphony 2023 Ver.").
 */
function buildName(rawText: string, meta: ParsedMeta): string | undefined {
  const lines = rawText
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 90);

  const versionLine = lines.find((l) => /\bver\.?\b/i.test(l));
  if (versionLine) return tidy(versionLine);

  if (meta.line && meta.character) return `${meta.line} ${meta.character}`;
  if (meta.character) return meta.character;

  // Sonst die längste Zeile, die überwiegend aus Buchstaben besteht.
  const wordy = lines
    .filter((l) => (l.replace(/[^\p{L}]/gu, '').length / l.length) > 0.5)
    .sort((a, b) => b.length - a.length);
  return wordy.length ? tidy(wordy[0]) : undefined;
}

function tidy(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '').trim();
}

/* ------------------------------------------------------------------ Barcode */

/** GS1-Präfixe, auf die man sich verlassen kann. Unbekanntes bleibt leer. */
const GS1_PREFIXES: { from: number; to: number; country: string }[] = [
  { from: 0, to: 19, country: 'USA / Kanada' },
  { from: 30, to: 39, country: 'USA' },
  { from: 60, to: 139, country: 'USA / Kanada' },
  { from: 300, to: 379, country: 'Frankreich' },
  { from: 400, to: 440, country: 'Deutschland' },
  { from: 450, to: 459, country: 'Japan' },
  { from: 471, to: 471, country: 'Taiwan' },
  { from: 489, to: 489, country: 'Hongkong' },
  { from: 490, to: 499, country: 'Japan' },
  { from: 500, to: 509, country: 'Vereinigtes Königreich' },
  { from: 690, to: 699, country: 'China' },
  { from: 760, to: 769, country: 'Schweiz' },
  { from: 800, to: 839, country: 'Italien' },
  { from: 840, to: 849, country: 'Spanien' },
  { from: 880, to: 880, country: 'Südkorea' },
];

export interface BarcodeInfo {
  normalized: string;
  format: 'EAN-13' | 'EAN-8' | 'UPC-A' | 'unbekannt';
  /** Prüfziffer korrekt? Bei unbekanntem Format immer false. */
  checksumValid: boolean;
  country?: string;
  /** Japanische Codes sind ein starkes Indiz für einen Import-Artikel. */
  likelyJapanese: boolean;
}

/** Prüfziffer nach GS1 (gewichtet 3/1 von rechts). */
export function isValidGs1Checksum(code: string): boolean {
  if (!/^\d{8}$|^\d{12}$|^\d{13}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  // Von rechts nach links abwechselnd mit 3 und 1 gewichten.
  for (let i = digits.length - 1, weight = 3; i >= 0; i--, weight = weight === 3 ? 1 : 3) {
    sum += digits[i] * weight;
  }
  return (10 - (sum % 10)) % 10 === check;
}

export function barcodeInfo(raw: string): BarcodeInfo {
  const normalized = (raw ?? '').replace(/\D/g, '');
  const format =
    normalized.length === 13 ? 'EAN-13'
      : normalized.length === 12 ? 'UPC-A'
        : normalized.length === 8 ? 'EAN-8'
          : 'unbekannt';

  if (format === 'unbekannt') {
    return { normalized, format, checksumValid: false, likelyJapanese: false };
  }

  // UPC-A entspricht EAN-13 mit führender Null.
  const ean13 = format === 'UPC-A' ? `0${normalized}` : normalized;
  const prefix = Number(ean13.slice(0, 3));
  const entry =
    format === 'EAN-8'
      ? undefined
      : GS1_PREFIXES.find((p) => prefix >= p.from && prefix <= p.to);

  return {
    normalized,
    format,
    checksumValid: isValidGs1Checksum(normalized),
    country: entry?.country,
    likelyJapanese: entry?.country === 'Japan',
  };
}

/** Vorschlagslisten für die Eingabefelder. */
export const QUICK_PICKS = {
  characters: CHARACTERS.map((c) => c.name),
  lines: PRODUCT_LINES.map((l) => l.name),
  manufacturers: MANUFACTURERS.map((m) => m.name),
  series: SERIES.map((s) => s.name),
};
