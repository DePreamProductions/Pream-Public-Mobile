/**
 * Texterkennung auf der Verpackung (Google ML Kit, on-device).
 *
 * Figurenkartons aus Japan tragen den eigentlichen Produktnamen fast immer in
 * japanischer Schrift – der lateinische Aufdruck beschränkt sich oft auf das
 * Linien-Logo. Deshalb läuft die Erkennung zweigleisig: einmal mit dem
 * japanischen Modell (Kanji/Kana) und einmal mit dem lateinischen, und beide
 * Ergebnisse werden zusammengeführt.
 *
 * Das native Modul wird verzögert geladen; fehlt es in einem Build, bleibt die
 * App bedienbar und das Formular einfach von Hand ausfüllbar.
 */

interface RecognizedText {
  text: string;
  blocks?: { text: string }[];
}

type Script = 'Latin' | 'Japanese';

interface TextRecognitionModule {
  default: {
    recognize: (uri: string, script?: string) => Promise<RecognizedText>;
  };
  TextRecognitionScript: Record<string, string>;
}

let cached: TextRecognitionModule | null | undefined;

function loadModule(): TextRecognitionModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-ml-kit/text-recognition') as
      | TextRecognitionModule
      | undefined;
    cached = typeof mod?.default?.recognize === 'function' ? mod : null;
  } catch (error) {
    console.warn('[ocr] Texterkennung nicht verfügbar:', error);
    cached = null;
  }
  return cached;
}

export function isOcrAvailable(): boolean {
  return loadModule() !== null;
}

async function recognizeWith(uri: string, script: Script): Promise<string> {
  const mod = loadModule();
  if (!mod) return '';
  try {
    const scriptValue = mod.TextRecognitionScript?.[script.toUpperCase()] ?? script;
    const result = await mod.default.recognize(uri, scriptValue);
    const text = result?.text?.trim();
    if (text) return text;
    return (result?.blocks ?? [])
      .map((b) => b.text)
      .filter(Boolean)
      .join('\n')
      .trim();
  } catch (error) {
    console.warn(`[ocr] Erkennung (${script}) fehlgeschlagen:`, error);
    return '';
  }
}

/** Führt zwei Textblöcke zusammen, ohne identische Zeilen zu doppeln. */
export function mergeRecognizedText(...blocks: string[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const block of blocks) {
    for (const raw of block.split(/[\r\n]+/)) {
      const line = raw.trim();
      if (!line) continue;
      const key = line.replace(/\s+/g, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(line);
    }
  }
  return lines.join('\n');
}

/**
 * Liest den Text eines Bildes in japanischer und lateinischer Schrift.
 * `null` heißt: Modul nicht verfügbar oder nichts erkannt – der Aufrufer soll
 * dann auf manuelle Eingabe zurückfallen, nicht auf einen Fehlerdialog.
 */
export async function readTextFromImage(uri: string): Promise<string | null> {
  if (!loadModule()) return null;
  // Nacheinander statt parallel: zwei ML-Kit-Durchläufe gleichzeitig auf
  // demselben Bild sind auf schwächeren Geräten unnötig speicherhungrig.
  const japanese = await recognizeWith(uri, 'Japanese');
  const latin = await recognizeWith(uri, 'Latin');
  const merged = mergeRecognizedText(japanese, latin);
  return merged || null;
}
