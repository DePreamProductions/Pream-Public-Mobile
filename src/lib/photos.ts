import { Directory, File, Paths } from 'expo-file-system';

/**
 * Kamera-Aufnahmen landen im Cache-Verzeichnis und können vom System jederzeit
 * gelöscht werden. Alles, was dauerhaft zur Sammlung gehört, wird deshalb ins
 * Dokumentenverzeichnis kopiert.
 */
const PHOTO_DIR = 'figure-photos';

function photoDirectory(): Directory {
  const dir = new Directory(Paths.document, PHOTO_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Kopiert ein Foto dauerhaft und liefert die neue URI. */
export async function persistPhoto(sourceUri: string): Promise<string> {
  const dir = photoDirectory();
  const extension = sourceUri.split('?')[0].split('.').pop() ?? 'jpg';
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const target = new File(dir, name);
  await new File(sourceUri).copy(target);
  return target.uri;
}

/** Löscht ein dauerhaft gespeichertes Foto; Fehler werden bewusst geschluckt. */
export function deletePhoto(uri: string | null | undefined): void {
  if (!uri || !uri.includes(PHOTO_DIR)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('[photos] Konnte Foto nicht löschen:', error);
  }
}
