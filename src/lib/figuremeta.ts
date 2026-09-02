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
  { name: 'Desktop x Decorate Collections', manufacturer: 'SEGA', aliases: ['desktop x decorate collections', 'デスクトップ', 'でこれくしょんず'] },
  { name: 'POP UP PARADE', manufacturer: 'Good Smile Company', aliases: ['pop up parade', 'popupparade', 'ポップアップパレード'], scale: 'Non-Scale, ca. 17–18 cm' },
  { name: 'Luminasta', manufacturer: 'SEGA', aliases: ['luminasta', 'ルミナスタ'] },
  { name: 'Super Premium Figure', manufacturer: 'SEGA', aliases: ['super premium figure', 'spm figure', 'spmフィギュア'] },
  { name: 'Wonderland', manufacturer: 'SEGA', aliases: ['wonderland', 'ワンダーランド'] },
  { name: 'Premium Figure', manufacturer: 'SEGA', aliases: ['premium figure', 'pm figure', 'プレミアムフィギュア'] },
  { name: 'Noodle Stopper', manufacturer: 'FuRyu', aliases: ['noodle stopper', 'ヌードルストッパー', 'ヌードルストッパーフィギュア'] },
  { name: 'Trio-Try-iT', manufacturer: 'FuRyu', aliases: ['trio-try-it', 'trio try it'] },
  { name: 'BiCute Bunnies', manufacturer: 'FuRyu', aliases: ['bicute bunnies', 'bicute'] },
  { name: 'Ichiban Kuji', manufacturer: 'BANDAI SPIRITS', aliases: ['ichiban kuji', '一番くじ'] },
  { name: 'Figurizm', manufacturer: 'TAITO', aliases: ['figurizm', 'フィギュアリズム'] },
];

/** Hersteller, die auch ohne erkennbare Produktlinie im Text stehen können. */
export const MANUFACTURERS: { name: string; aliases: string[] }[] = [
  { name: 'Good Smile Company', aliases: ['good smile company', 'goodsmile', 'good smile', 'グッドスマイルカンパニー', 'グッスマ', 'gsc'] },
  { name: 'Max Factory', aliases: ['max factory', 'マックスファクトリー'] },
  { name: 'SEGA', aliases: ['sega', 'セガ'] },
  { name: 'FuRyu', aliases: ['furyu', 'フリュー'] },
  { name: 'TAITO', aliases: ['taito', 'タイトー'] },
  { name: 'BANDAI SPIRITS', aliases: ['bandai spirits', 'banpresto', 'バンプレスト'] },
  { name: 'FREEing', aliases: ['freeing', 'フリーイング'] },
  { name: 'Union Creative', aliases: ['union creative', 'ユニオンクリエイティブ'] },
  { name: 'eStream', aliases: ['estream', 'イーストリーム'] },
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
  { name: 'Character Vocal Series 01', aliases: ['character vocal series 01', 'character vocal series', 'キャラクター・ボーカル・シリーズ', 'キャラクターボーカルシリーズ'] },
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
  /** ISO-Datum aus einer Angabe wie „2026年3月発売". */
  releaseDate?: string;
  /**
   * Preisangabe der Verpackung im Originalwortlaut, z. B. „¥7,800".
   * Bewusst kein Zahlenwert: das UVP-Feld der App rechnet in Euro, und
   * eine stille Yen-in-Euro-Übernahme wäre schlicht falsch.
   */
  priceNote?: string;
  /** Aus dem Aufdruck gelesener JAN/EAN, falls vorhanden. */
  barcode?: string;
  /** Menschenlesbare Liste dessen, was erkannt wurde – für die UI. */
  matched: string[];
}

/**
 * Wandelt Zeichen voller Breite in normale um. Japanische Kartons setzen
 * Ziffern und lateinische Buchstaben oft als „１／７" statt „1/7".
 */
export function normalizeFullWidth(text: string): string {
  return text
    .replace(/[\uFF01-\uFF5E]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF5E]/g, '~');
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

/** Nicht-Skalen-Figuren tragen häufig "ノンスケール". */
const NON_SCALE_MARKERS = ['ノンスケール', 'non scale', 'non-scale'];

/**
 * Zieht aus beliebigem Text (OCR eines Kartons, getippter Titel) so viele
 * Metadaten wie möglich.
 *
 * Auf japanischen Kartons steht fast alles Wichtige in festen Mustern:
 * "2026年3月発売", "全高約18cm", "1/7スケール", "¥7,800". Die werden hier
 * gezielt gelesen – das ist deutlich verlässlicher, als aus Fließtext zu raten.
 */
export function parseFigureText(text: string): ParsedMeta {
  const result: ParsedMeta = { matched: [] };
  if (!text?.trim()) return result;

  const normalized = normalizeFullWidth(text);
  const haystack = normalize(normalized);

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

  /* -------------------------------------------------------------- Maßstab */

  const scaleSlash = /\b1\s*[/:]\s*(\d{1,2})\b/.exec(normalized);
  const scaleKanji = /(\d{1,2})\s*分の\s*1/.exec(normalized);
  if (scaleSlash) {
    result.scale = `1/${scaleSlash[1]}`;
    result.matched.push(`Maßstab 1/${scaleSlash[1]}`);
  } else if (scaleKanji) {
    result.scale = `1/${scaleKanji[1]}`;
    result.matched.push(`Maßstab 1/${scaleKanji[1]}`);
  } else {
    // "全高約18cm" ist die übliche Höhenangabe auf japanischen Kartons.
    const height =
      /全高\s*[:：]?\s*約?\s*(\d{1,3})\s*(cm|mm|センチ|ミリ)/.exec(normalized) ??
      /\b約\s*(\d{1,3})\s*(cm|mm)\b/.exec(normalized) ??
      /\b(\d{1,3})\s*(cm|mm)\b/.exec(normalized);
    if (height) {
      const unit = height[2] === 'センチ' ? 'cm' : height[2] === 'ミリ' ? 'mm' : height[2];
      result.scale = `${height[1]} ${unit}`;
      result.matched.push(`Größe ${height[1]} ${unit}`);
    } else if (!result.scale && NON_SCALE_MARKERS.some((m) => haystack.includes(m))) {
      result.scale = 'Non-Scale';
      result.matched.push('Non-Scale');
    }
  }

  /* --------------------------------------------------------- Erscheinung */

  const release = /(\d{4})\s*年\s*(\d{1,2})\s*月/.exec(normalized);
  if (release) {
    const year = Number(release[1]);
    const month = Number(release[2]);
    if (year >= 1990 && year <= 2999 && month >= 1 && month <= 12) {
      result.releaseDate = `${year}-${String(month).padStart(2, '0')}-01`;
      result.matched.push(`Erscheinung ${month}/${year}`);
    }
  }

  /* --------------------------------------------------------------- Preis */

  const price =
    /[¥￥]\s*([\d,]{3,9})/.exec(normalized) ??
    /([\d,]{3,9})\s*円/.exec(normalized);
  if (price) {
    const digits = price[1].replace(/,/g, '');
    if (/^\d{3,7}$/.test(digits)) {
      result.priceNote = `¥${Number(digits).toLocaleString('de-DE')}`;
      result.matched.push(`Preis laut Verpackung ${result.priceNote}`);
    }
  }

  /* -------------------------------------------------------------- JAN/EAN */

  // Auf dem Karton steht der Code oft als Klartext neben dem Strichcode.
  for (const candidate of normalized.match(/\d[\d\s-]{10,20}\d/g) ?? []) {
    const digits = candidate.replace(/\D/g, '');
    if ((digits.length === 13 || digits.length === 12) && isValidGs1Checksum(digits)) {
      result.barcode = digits;
      result.matched.push(`Barcode ${digits}`);
      break;
    }
  }

  const name = buildName(normalized, result);
  if (name) result.name = name;

  return result;
}

/**
 * Baut einen Namensvorschlag.
 *
 * Reihenfolge nach Verlässlichkeit: eine Zeile mit "Ver." benennt bei
 * Figurenvarianten fast immer das Produkt; sonst die längste Zeile, die den
 * erkannten Charakter enthält – auf japanischen Kartons ist das der Titel.
 */
function buildName(rawText: string, meta: ParsedMeta): string | undefined {
  const lines = rawText
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && l.length <= 90);

  const versionLine = lines.find((l) => /\bver\.?\b/i.test(l));
  if (versionLine) return tidy(versionLine);

  if (meta.character) {
    const aliases =
      CHARACTERS.find((c) => c.name === meta.character)?.aliases ?? [];
    const withCharacter = lines
      .filter((l) => {
        const low = l.toLowerCase();
        return aliases.some((a) => low.includes(a));
      })
      .sort((a, b) => b.length - a.length);
    if (withCharacter.length) return tidy(withCharacter[0]);
  }

  if (meta.line && meta.character) return `${meta.line} ${meta.character}`;
  if (meta.character) return meta.character;

  // Sonst die längste Zeile, die überwiegend aus Buchstaben besteht.
  const wordy = lines
    .filter((l) => l.replace(/[^\p{L}]/gu, '').length / l.length > 0.5)
    .sort((a, b) => b.length - a.length);
  return wordy.length ? tidy(wordy[0]) : undefined;
}

function tidy(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '')
    .trim();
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
