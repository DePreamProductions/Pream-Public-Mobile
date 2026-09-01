import { scanFromURLAsync, type BarcodeType } from 'expo-camera';

import { barcodeInfo, type BarcodeInfo } from './figuremeta';

/**
 * Barcode aus einem bereits aufgenommenen Foto lesen.
 *
 * Anders als der Live-Scanner arbeitet das auf einer Datei – gedacht für den
 * Fall, dass man die Verpackung in Ruhe ablichtet statt die Kamera ruhig halten
 * zu müssen. Auf Android sollte der Code den Großteil des Bildes einnehmen.
 */
const PRODUCT_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'itf14',
];

export interface BarcodeFromImage {
  /** Die reine Zahlenfolge, bereit fürs Eingabefeld. */
  value: string;
  /** Format, Prüfziffer, Herkunftsland. */
  info: BarcodeInfo;
  /** Vom Scanner gemeldeter Typ, z. B. "ean13". */
  rawType: string;
}

/**
 * `null` heißt: kein Code gefunden. Der Aufrufer soll dann einen Hinweis zum
 * Bildausschnitt geben, statt einen Fehler zu melden.
 */
export async function readBarcodeFromImage(
  uri: string
): Promise<BarcodeFromImage | null> {
  let results;
  try {
    results = await scanFromURLAsync(uri, PRODUCT_TYPES);
  } catch (error) {
    console.warn('[barcode] Erkennung im Bild fehlgeschlagen:', error);
    return null;
  }
  if (!results?.length) return null;

  // Mehrere Funde kommen vor (Karton plus Preisetikett). Ein Code mit gültiger
  // Prüfziffer ist verlässlicher als der erstbeste Treffer.
  const candidates = results
    .map((result) => {
      const value = (result.data ?? '').trim();
      return { value, info: barcodeInfo(value), rawType: String(result.type ?? '') };
    })
    .filter((c) => c.value.length > 0);

  if (!candidates.length) return null;

  const valid = candidates.find((c) => c.info.checksumValid);
  const chosen = valid ?? candidates[0];

  return {
    value: chosen.info.normalized || chosen.value,
    info: chosen.info,
    rawType: chosen.rawType,
  };
}

/** Kurzer, verständlicher Statustext für die Oberfläche. */
export function describeBarcode(result: BarcodeFromImage): string {
  const parts = [result.info.format === 'unbekannt' ? result.rawType : result.info.format];
  parts.push(result.info.checksumValid ? 'Prüfziffer stimmt' : 'Prüfziffer passt nicht');
  if (result.info.country) parts.push(result.info.country);
  return parts.filter(Boolean).join(' · ');
}
