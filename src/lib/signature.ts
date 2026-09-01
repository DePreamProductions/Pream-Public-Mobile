import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import UPNG from 'upng-js';

import { dominantColors, type DominantColor } from './colors';
import {
  DHASH_H,
  DHASH_W,
  HIST_SIZE,
  base64ToBytes,
  dhashFromRgba,
  histogramFromRgba,
  resizeRgba,
  type ImageSignature,
} from './imagehash';

/**
 * Verkleinert ein Foto nativ auf die Zielgröße und liest die Pixel zurück.
 *
 * Umweg über PNG-Base64, weil expo-image-manipulator keinen direkten
 * Pixelzugriff anbietet. Bei 9x8 bzw. 32x32 sind das wenige Kilobyte – der
 * Dekodieraufwand ist vernachlässigbar.
 */
async function readPixels(
  uri: string,
  width: number,
  height: number
): Promise<Uint8Array> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width, height });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    format: SaveFormat.PNG,
    base64: true,
    compress: 1,
  });

  if (!saved.base64) {
    throw new Error('Bildmanipulator lieferte keine Base64-Daten zurück.');
  }

  const decoded = UPNG.decode(base64ToBytes(saved.base64));
  const rgba = new Uint8Array(UPNG.toRGBA8(decoded)[0]);

  // Manche Plattformen korrigieren das Seitenverhältnis und liefern nicht exakt
  // die angeforderte Größe – dann in JS nachskalieren.
  if (decoded.width !== width || decoded.height !== height) {
    return resizeRgba(rgba, decoded.width, decoded.height, width, height);
  }
  return rgba;
}

export interface PhotoAnalysis {
  signature: ImageSignature;
  /** Dominante Farben – fallen bei der Histogramm-Berechnung mit ab. */
  colors: DominantColor[];
}

/**
 * Wertet ein Foto einmal vollständig aus: Signatur für die Wiedererkennung und
 * dominante Farben fürs Formular. Beides aus denselben zwei Verkleinerungen,
 * die Farben kosten also keinen zusätzlichen Bildzugriff.
 */
export async function analyzePhoto(uri: string): Promise<PhotoAnalysis> {
  const [dhashPixels, histPixels] = await Promise.all([
    readPixels(uri, DHASH_W, DHASH_H),
    readPixels(uri, HIST_SIZE, HIST_SIZE),
  ]);
  return {
    signature: {
      dhash: dhashFromRgba(dhashPixels, DHASH_W, DHASH_H),
      hist: histogramFromRgba(histPixels),
    },
    colors: dominantColors(histPixels),
  };
}

/** Berechnet dHash + Farbhistogramm für ein Foto. */
export async function signatureFromUri(uri: string): Promise<ImageSignature> {
  return (await analyzePhoto(uri)).signature;
}

/**
 * Wie `signatureFromUri`, gibt aber `null` statt zu werfen. Der visuelle
 * Abgleich ist ein Komfort-Feature – schlägt er fehl, soll der Scan trotzdem
 * mit manueller Suche weitergehen.
 */
export async function trySignatureFromUri(
  uri: string
): Promise<ImageSignature | null> {
  try {
    return await signatureFromUri(uri);
  } catch (error) {
    console.warn('[signature] Bildsignatur fehlgeschlagen:', error);
    return null;
  }
}

/** Kleines, dauerhaft speicherbares Vorschaubild für Katalog und Trefferliste. */
export async function makeThumbnail(uri: string, size = 512): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: size });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.75,
  });
  return saved.uri;
}
