/**
 * Texterkennung auf dem Karton (Google ML Kit, on-device).
 *
 * Bewusst über ein verzögertes `require` mit Fallback: schlägt das native Modul
 * fehl oder fehlt es in einem Build, soll die App weiterlaufen und das Formular
 * einfach von Hand ausfüllbar bleiben – statt beim Import abzustürzen.
 */

interface RecognizedText {
  text: string;
  blocks?: { text: string }[];
}

type RecognizeFn = (imagePath: string) => Promise<RecognizedText>;

let cachedRecognizer: RecognizeFn | null | undefined;

function loadRecognizer(): RecognizeFn | null {
  if (cachedRecognizer !== undefined) return cachedRecognizer;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require('@infinitered/react-native-mlkit-text-recognition');
    cachedRecognizer =
      typeof module?.recognizeText === 'function'
        ? (module.recognizeText as RecognizeFn)
        : null;
  } catch (error) {
    console.warn('[ocr] Texterkennung nicht verfügbar:', error);
    cachedRecognizer = null;
  }
  return cachedRecognizer;
}

export function isOcrAvailable(): boolean {
  return loadRecognizer() !== null;
}

/**
 * Liest den Text eines Bildes. `null` heißt: Modul nicht verfügbar oder
 * Erkennung fehlgeschlagen – der Aufrufer soll dann auf manuelle Eingabe
 * zurückfallen, nicht auf einen Fehlerdialog.
 */
export async function readTextFromImage(uri: string): Promise<string | null> {
  const recognize = loadRecognizer();
  if (!recognize) return null;
  try {
    const result = await recognize(uri);
    const text = result?.text?.trim();
    if (text) return text;
    const fromBlocks = (result?.blocks ?? [])
      .map((b) => b.text)
      .filter(Boolean)
      .join('\n')
      .trim();
    return fromBlocks || null;
  } catch (error) {
    console.warn('[ocr] Erkennung fehlgeschlagen:', error);
    return null;
  }
}
