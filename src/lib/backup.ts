import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getDb, nowIso } from '../db';
import type { Figure, Item, Signature } from '../db/types';

export const BACKUP_FORMAT = 'figurescan-backup';
export const BACKUP_VERSION = 2;

export interface BackupPayload {
  format: string;
  version: number;
  exported_at: string;
  figures: Figure[];
  items: Item[];
  signatures: Signature[];
}

export async function buildBackup(): Promise<BackupPayload> {
  const db = await getDb();
  const [figures, items, signatures] = await Promise.all([
    db.getAllAsync<Figure>('SELECT * FROM figures ORDER BY id'),
    db.getAllAsync<Item>('SELECT * FROM items ORDER BY id'),
    db.getAllAsync<Signature>('SELECT * FROM signatures ORDER BY id'),
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: nowIso(),
    figures,
    items,
    signatures,
  };
}

/**
 * Schreibt das Backup in den Cache und öffnet den Teilen-Dialog. Fotos sind
 * nicht enthalten – die Datei bliebe sonst riesig; Bildsignaturen dagegen schon,
 * damit die visuelle Erkennung nach dem Import weiter funktioniert.
 */
export async function exportBackup(): Promise<{ uri: string; shared: boolean }> {
  const payload = await buildBackup();
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `figurescan-${stamp}.json`);
  if (file.exists) file.delete();
  file.create({ overwrite: true, intermediates: true });
  file.write(JSON.stringify(payload, null, 2));

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Sammlung sichern',
      UTI: 'public.json',
    });
    return { uri: file.uri, shared: true };
  }
  return { uri: file.uri, shared: false };
}

export interface ImportResult {
  figuresAdded: number;
  figuresUpdated: number;
  signaturesAdded: number;
}

/** Öffnet die Dateiauswahl und spielt ein Backup ein. `null` = abgebrochen. */
export async function importBackup(): Promise<ImportResult | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.length) return null;

  const text = await new File(picked.assets[0].uri).text();
  return applyBackup(parseBackup(text));
}

export function parseBackup(text: string): BackupPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist kein gültiges JSON.');
  }
  const data = raw as Partial<BackupPayload>;
  if (data?.format !== BACKUP_FORMAT) {
    throw new Error('Das ist keine FigureScan-Sicherung.');
  }
  if (!Array.isArray(data.figures)) {
    throw new Error('Der Sicherung fehlt die Figurenliste.');
  }
  return {
    format: BACKUP_FORMAT,
    version: data.version ?? 1,
    exported_at: data.exported_at ?? nowIso(),
    figures: data.figures,
    items: Array.isArray(data.items) ? data.items : [],
    signatures: Array.isArray(data.signatures) ? data.signatures : [],
  };
}

/**
 * Spielt ein Backup additiv ein: vorhandene Figuren werden anhand des Barcodes
 * bzw. der Kombination Name + Serie wiedererkannt und aktualisiert, statt
 * Dubletten anzulegen. Die bestehende Sammlung wird nie gelöscht.
 */
export async function applyBackup(payload: BackupPayload): Promise<ImportResult> {
  const db = await getDb();
  const result: ImportResult = {
    figuresAdded: 0,
    figuresUpdated: 0,
    signaturesAdded: 0,
  };
  const idMap = new Map<number, number>();

  await db.withTransactionAsync(async () => {
    for (const figure of payload.figures) {
      if (!figure?.name) continue;
      const ts = nowIso();

      const existing = figure.barcode
        ? await db.getFirstAsync<{ id: number }>(
            'SELECT id FROM figures WHERE barcode = ?',
            [figure.barcode]
          )
        : await db.getFirstAsync<{ id: number }>(
            `SELECT id FROM figures
             WHERE name = ? AND IFNULL(series,'') = IFNULL(?,'')`,
            [figure.name, figure.series ?? null]
          );

      if (existing) {
        idMap.set(figure.id, existing.id);
        await db.runAsync(
          `UPDATE figures SET
             series = COALESCE(?, series),
             manufacturer = COALESCE(?, manufacturer),
             scale = COALESCE(?, scale),
             barcode = COALESCE(?, barcode),
             release_date = COALESCE(?, release_date),
             msrp = COALESCE(?, msrp),
             notes = COALESCE(?, notes),
             character = COALESCE(?, character),
             line = COALESCE(?, line),
             colors = COALESCE(?, colors),
             updated_at = ?
           WHERE id = ?`,
          [
            figure.series ?? null,
            figure.manufacturer ?? null,
            figure.scale ?? null,
            figure.barcode ?? null,
            figure.release_date ?? null,
            figure.msrp ?? null,
            figure.notes ?? null,
            figure.character ?? null,
            figure.line ?? null,
            figure.colors ?? null,
            ts,
            existing.id,
          ]
        );
        result.figuresUpdated++;
      } else {
        const inserted = await db.runAsync(
          `INSERT INTO figures
             (name, series, manufacturer, scale, barcode, release_date, msrp, notes, image_uri,
              character, line, colors, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            figure.name,
            figure.series ?? null,
            figure.manufacturer ?? null,
            figure.scale ?? null,
            figure.barcode ?? null,
            figure.release_date ?? null,
            figure.msrp ?? null,
            figure.notes ?? null,
            null, // Fotos sind nicht Teil der Sicherung
            figure.character ?? null,
            figure.line ?? null,
            figure.colors ?? null,
            figure.created_at ?? ts,
            ts,
          ]
        );
        idMap.set(figure.id, inserted.lastInsertRowId);
        result.figuresAdded++;
      }
    }

    for (const item of payload.items) {
      const figureId = idMap.get(item.figure_id);
      if (!figureId || !item.status) continue;
      const ts = nowIso();
      await db.runAsync(
        `INSERT INTO items
           (figure_id, status, quantity, condition, purchase_date, purchase_price, storage, notes, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(figure_id) DO UPDATE SET
           status = excluded.status,
           quantity = excluded.quantity,
           condition = COALESCE(excluded.condition, items.condition),
           purchase_date = COALESCE(excluded.purchase_date, items.purchase_date),
           purchase_price = COALESCE(excluded.purchase_price, items.purchase_price),
           storage = COALESCE(excluded.storage, items.storage),
           notes = COALESCE(excluded.notes, items.notes),
           updated_at = excluded.updated_at`,
        [
          figureId,
          item.status,
          item.quantity ?? 1,
          item.condition ?? null,
          item.purchase_date ?? null,
          item.purchase_price ?? null,
          item.storage ?? null,
          item.notes ?? null,
          item.created_at ?? ts,
          ts,
        ]
      );
    }

    for (const signature of payload.signatures) {
      const figureId = idMap.get(signature.figure_id);
      if (!figureId || !signature.dhash || !signature.hist) continue;
      const duplicate = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM signatures WHERE figure_id = ? AND dhash = ?',
        [figureId, signature.dhash]
      );
      if (duplicate) continue;
      await db.runAsync(
        `INSERT INTO signatures (figure_id, dhash, hist, photo_uri, kind, created_at)
         VALUES (?,?,?,?,?,?)`,
        [
          figureId,
          signature.dhash,
          signature.hist,
          null,
          signature.kind ?? 'unknown',
          signature.created_at ?? nowIso(),
        ]
      );
      result.signaturesAdded++;
    }
  });

  return result;
}
