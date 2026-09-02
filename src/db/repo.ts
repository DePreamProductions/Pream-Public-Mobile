import { getDb, nowIso } from './index';
import { MATCHABLE_KINDS } from './types';
import type {
  Condition,
  Figure,
  FigureWithItem,
  PhotoKind,
  Signature,
  Status,
} from './types';

const SELECT_FIGURE = `
  SELECT f.*,
         i.status         AS status,
         i.quantity       AS quantity,
         i.condition      AS condition,
         i.purchase_date  AS purchase_date,
         i.purchase_price AS purchase_price,
         i.storage        AS storage,
         i.notes          AS item_notes
  FROM figures f
  LEFT JOIN items i ON i.figure_id = f.id
`;

export type SortKey = 'recent' | 'name' | 'release' | 'series';

export interface ListOptions {
  query?: string;
  statuses?: Status[];
  /** true = nur Figuren ganz ohne Eintrag in `items` */
  onlyUnassigned?: boolean;
  onlyUpcoming?: boolean;
  sort?: SortKey;
  limit?: number;
}

export async function listFigures(
  opts: ListOptions = {}
): Promise<FigureWithItem[]> {
  const db = await getDb();
  const where: string[] = [];
  const params: (string | number)[] = [];

  const q = opts.query?.trim();
  if (q) {
    where.push(
      `(f.name LIKE ? OR IFNULL(f.series,'') LIKE ? OR IFNULL(f.manufacturer,'') LIKE ?
        OR IFNULL(f.barcode,'') LIKE ? OR IFNULL(f.character,'') LIKE ?
        OR IFNULL(f.line,'') LIKE ? OR IFNULL(f.colors,'') LIKE ?)`
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }

  if (opts.statuses?.length) {
    where.push(`i.status IN (${opts.statuses.map(() => '?').join(',')})`);
    params.push(...opts.statuses);
  }

  if (opts.onlyUnassigned) where.push('i.id IS NULL');
  if (opts.onlyUpcoming) where.push(`f.release_date IS NOT NULL AND f.release_date > ?`);
  if (opts.onlyUpcoming) params.push(new Date().toISOString().slice(0, 10));

  const order =
    opts.sort === 'name'
      ? 'f.name COLLATE NOCASE ASC'
      : opts.sort === 'release'
        ? 'f.release_date IS NULL, f.release_date ASC'
        : opts.sort === 'series'
          ? `IFNULL(f.series,'zzz') COLLATE NOCASE ASC, f.name COLLATE NOCASE ASC`
          : 'f.updated_at DESC';

  const sql =
    SELECT_FIGURE +
    (where.length ? ` WHERE ${where.join(' AND ')}` : '') +
    ` ORDER BY ${order}` +
    (opts.limit ? ` LIMIT ${Math.max(1, Math.floor(opts.limit))}` : '');

  return db.getAllAsync<FigureWithItem>(sql, params);
}

export async function getFigure(id: number): Promise<FigureWithItem | null> {
  const db = await getDb();
  return db.getFirstAsync<FigureWithItem>(`${SELECT_FIGURE} WHERE f.id = ?`, [id]);
}

export async function findByBarcode(
  barcode: string
): Promise<FigureWithItem | null> {
  const db = await getDb();
  return db.getFirstAsync<FigureWithItem>(`${SELECT_FIGURE} WHERE f.barcode = ?`, [
    barcode.trim(),
  ]);
}

export type FigureInput = Partial<
  Omit<Figure, 'id' | 'created_at' | 'updated_at'>
> & { name: string };

export async function createFigure(input: FigureInput): Promise<number> {
  const db = await getDb();
  const ts = nowIso();
  const res = await db.runAsync(
    `INSERT INTO figures
       (name, series, manufacturer, scale, barcode, release_date, msrp, notes, image_uri,
        character, line, colors, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      input.name.trim(),
      nullify(input.series),
      nullify(input.manufacturer),
      nullify(input.scale),
      nullify(input.barcode),
      nullify(input.release_date),
      input.msrp ?? null,
      nullify(input.notes),
      nullify(input.image_uri),
      nullify(input.character),
      nullify(input.line),
      nullify(input.colors),
      ts,
      ts,
    ]
  );
  return res.lastInsertRowId;
}

export async function updateFigure(
  id: number,
  input: FigureInput
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE figures SET
       name = ?, series = ?, manufacturer = ?, scale = ?, barcode = ?,
       release_date = ?, msrp = ?, notes = ?, image_uri = ?,
       character = ?, line = ?, colors = ?, updated_at = ?
     WHERE id = ?`,
    [
      input.name.trim(),
      nullify(input.series),
      nullify(input.manufacturer),
      nullify(input.scale),
      nullify(input.barcode),
      nullify(input.release_date),
      input.msrp ?? null,
      nullify(input.notes),
      nullify(input.image_uri),
      nullify(input.character),
      nullify(input.line),
      nullify(input.colors),
      nowIso(),
      id,
    ]
  );
}

/** Setzt nur die Farben – z. B. wenn beim Scan das erste Foto dazukommt. */
export async function setFigureColors(id: number, colors: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE figures SET colors = ?, updated_at = ? WHERE id = ?', [
    colors,
    nowIso(),
    id,
  ]);
}

export async function deleteFigure(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM figures WHERE id = ?', [id]);
}

export interface ItemPatch {
  quantity?: number;
  condition?: Condition | null;
  purchase_date?: string | null;
  purchase_price?: number | null;
  storage?: string | null;
  notes?: string | null;
}

/**
 * Setzt den Besitzstatus. Es gibt höchstens eine `items`-Zeile je Figur
 * (UNIQUE auf figure_id), daher UPSERT statt Insert-or-Update-Logik.
 */
export async function setStatus(
  figureId: number,
  status: Status,
  patch: ItemPatch = {}
): Promise<void> {
  const db = await getDb();
  const ts = nowIso();
  await db.runAsync(
    `INSERT INTO items
       (figure_id, status, quantity, condition, purchase_date, purchase_price, storage, notes, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(figure_id) DO UPDATE SET
       status         = excluded.status,
       quantity       = excluded.quantity,
       condition      = COALESCE(excluded.condition, items.condition),
       purchase_date  = COALESCE(excluded.purchase_date, items.purchase_date),
       purchase_price = COALESCE(excluded.purchase_price, items.purchase_price),
       storage        = COALESCE(excluded.storage, items.storage),
       notes          = COALESCE(excluded.notes, items.notes),
       updated_at     = excluded.updated_at`,
    [
      figureId,
      status,
      patch.quantity ?? (status === 'duplicate' ? 2 : 1),
      patch.condition ?? null,
      patch.purchase_date ?? null,
      patch.purchase_price ?? null,
      patch.storage ?? null,
      patch.notes ?? null,
      ts,
      ts,
    ]
  );
  await db.runAsync('UPDATE figures SET updated_at = ? WHERE id = ?', [ts, figureId]);
}

/** Entfernt die Zuordnung – die Figur bleibt als Katalogeintrag bestehen. */
export async function clearStatus(figureId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM items WHERE figure_id = ?', [figureId]);
}

export async function addSignature(
  figureId: number,
  dhash: string,
  hist: number[],
  photoUri: string | null,
  kind: PhotoKind = 'unknown'
): Promise<number> {
  const db = await getDb();
  const res = await db.runAsync(
    `INSERT INTO signatures (figure_id, dhash, hist, photo_uri, kind, created_at)
     VALUES (?,?,?,?,?,?)`,
    [figureId, dhash, JSON.stringify(hist), photoUri, kind, nowIso()]
  );
  return res.lastInsertRowId;
}

export async function setSignatureKind(id: number, kind: PhotoKind): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE signatures SET kind = ? WHERE id = ?', [kind, id]);
}

export interface PhotoCounts {
  loose: number;
  boxed: number;
  unknown: number;
  total: number;
}

/**
 * Wie viele Referenzfotos welcher Art zu einer Figur vorliegen. Grundlage für
 * den Hinweis „von der hast du noch kein ausgepacktes Foto".
 */
export async function getPhotoCounts(figureId: number): Promise<PhotoCounts> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ kind: PhotoKind; n: number }>(
    'SELECT kind, COUNT(*) AS n FROM signatures WHERE figure_id = ? GROUP BY kind',
    [figureId]
  );
  const counts: PhotoCounts = { loose: 0, boxed: 0, unknown: 0, total: 0 };
  for (const row of rows) {
    if (row.kind === 'loose' || row.kind === 'boxed' || row.kind === 'unknown') {
      counts[row.kind] = row.n;
    }
    counts.total += row.n;
  }
  return counts;
}

/**
 * Signaturen für den visuellen Abgleich. Barcode-Nahaufnahmen bleiben bewusst
 * draußen – sie würden untereinander hoch korrelieren und Fehltreffer erzeugen.
 */
export async function listSignatures(): Promise<Signature[]> {
  const db = await getDb();
  return db.getAllAsync<Signature>(
    `SELECT * FROM signatures WHERE kind IN (${MATCHABLE_KINDS.map(() => '?').join(',')})`,
    MATCHABLE_KINDS
  );
}

export async function listSignaturesFor(figureId: number): Promise<Signature[]> {
  const db = await getDb();
  return db.getAllAsync<Signature>(
    'SELECT * FROM signatures WHERE figure_id = ? ORDER BY created_at DESC',
    [figureId]
  );
}

/**
 * Löscht ein Referenzfoto. War es zugleich das Hauptbild, rückt automatisch
 * ein anderes Foto derselben Figur nach – sonst zeigte die Liste eine
 * verwaiste Datei.
 */
export async function deleteSignature(id: number): Promise<void> {
  const db = await getDb();
  const signature = await db.getFirstAsync<{ figure_id: number; photo_uri: string | null }>(
    'SELECT figure_id, photo_uri FROM signatures WHERE id = ?',
    [id]
  );
  await db.runAsync('DELETE FROM signatures WHERE id = ?', [id]);
  if (!signature?.photo_uri) return;

  const figure = await db.getFirstAsync<{ image_uri: string | null }>(
    'SELECT image_uri FROM figures WHERE id = ?',
    [signature.figure_id]
  );
  if (figure?.image_uri !== signature.photo_uri) return;

  const replacement = await db.getFirstAsync<{ photo_uri: string }>(
    `SELECT photo_uri FROM signatures
     WHERE figure_id = ? AND photo_uri IS NOT NULL AND kind != 'barcode'
     ORDER BY CASE kind WHEN 'loose' THEN 0 WHEN 'boxed' THEN 1 ELSE 2 END, created_at DESC
     LIMIT 1`,
    [signature.figure_id]
  );
  await db.runAsync('UPDATE figures SET image_uri = ?, updated_at = ? WHERE id = ?', [
    replacement?.photo_uri ?? null,
    nowIso(),
    signature.figure_id,
  ]);
}

/** Legt fest, welches Foto in Listen und auf der Detailseite groß erscheint. */
export async function setPrimaryImage(
  figureId: number,
  photoUri: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE figures SET image_uri = ?, updated_at = ? WHERE id = ?', [
    photoUri,
    nowIso(),
    figureId,
  ]);
}

/**
 * Füllt ausschließlich Spalten, die noch leer sind. Für nachträglich erkannte
 * Daten gedacht: eigene Eingaben dürfen dabei nie überschrieben werden.
 * Gibt die Namen der tatsächlich gefüllten Felder zurück.
 */
export async function fillMissingFigureFields(
  figureId: number,
  values: Partial<Record<'name' | 'series' | 'manufacturer' | 'scale' | 'barcode' | 'release_date' | 'character' | 'line', string | null>>
): Promise<string[]> {
  const db = await getDb();
  const current = await db.getFirstAsync<Record<string, string | null>>(
    'SELECT name, series, manufacturer, scale, barcode, release_date, character, line FROM figures WHERE id = ?',
    [figureId]
  );
  if (!current) return [];

  const filled: string[] = [];
  const sets: string[] = [];
  const params: (string | number)[] = [];

  for (const [column, value] of Object.entries(values)) {
    const clean = nullify(value ?? null);
    if (!clean) continue;
    // "name" ist immer belegt; ein leerer Platzhalter zählt trotzdem als leer.
    const existing = (current[column] ?? '').trim();
    if (existing) continue;
    sets.push(`${column} = ?`);
    params.push(clean);
    filled.push(column);
  }

  if (!sets.length) return [];
  params.push(nowIso(), figureId);
  await db.runAsync(
    `UPDATE figures SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`,
    params
  );
  return filled;
}

/** Trägt einen nachträglich erfassten Barcode ein. */
export async function setFigureBarcode(
  figureId: number,
  barcode: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE figures SET barcode = ?, updated_at = ? WHERE id = ?', [
    nullify(barcode),
    nowIso(),
    figureId,
  ]);
}

export async function recordScan(
  method: 'barcode' | 'photo' | 'manual',
  raw: string | null,
  figureId: number | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO scans (figure_id, method, raw, created_at) VALUES (?,?,?,?)',
    [figureId, method, raw, nowIso()]
  );
}

export interface Stats {
  figures: number;
  owned: number;
  ownedPieces: number;
  wanted: number;
  preordered: number;
  notWanted: number;
  upcoming: number;
  unassigned: number;
  investment: number;
  series: { series: string; count: number }[];
}

export async function getStats(): Promise<Stats> {
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);

  const one = async (sql: string, params: (string | number)[] = []) =>
    (await db.getFirstAsync<{ n: number }>(sql, params))?.n ?? 0;

  const [
    figures,
    owned,
    ownedPieces,
    wanted,
    preordered,
    notWanted,
    upcoming,
    unassigned,
    investment,
  ] = await Promise.all([
    one('SELECT COUNT(*) n FROM figures'),
    one(`SELECT COUNT(*) n FROM items WHERE status IN ('owned','duplicate')`),
    one(`SELECT IFNULL(SUM(quantity),0) n FROM items WHERE status IN ('owned','duplicate')`),
    one(`SELECT COUNT(*) n FROM items WHERE status = 'wanted'`),
    one(`SELECT COUNT(*) n FROM items WHERE status = 'preordered'`),
    one(`SELECT COUNT(*) n FROM items WHERE status = 'not_wanted'`),
    one('SELECT COUNT(*) n FROM figures WHERE release_date IS NOT NULL AND release_date > ?', [today]),
    one('SELECT COUNT(*) n FROM figures f LEFT JOIN items i ON i.figure_id = f.id WHERE i.id IS NULL'),
    one(`SELECT IFNULL(SUM(purchase_price * quantity),0) n FROM items WHERE status IN ('owned','duplicate')`),
  ]);

  const series = await db.getAllAsync<{ series: string; count: number }>(
    `SELECT IFNULL(NULLIF(TRIM(f.series),''),'Ohne Serie') AS series, COUNT(*) AS count
     FROM figures f
     JOIN items i ON i.figure_id = f.id AND i.status IN ('owned','duplicate')
     GROUP BY series ORDER BY count DESC, series ASC LIMIT 12`
  );

  return {
    figures, owned, ownedPieces, wanted, preordered, notWanted,
    upcoming, unassigned, investment, series,
  };
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    [key]
  );
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO meta (key, value) VALUES (?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value]
  );
}

function nullify(v: string | null | undefined): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t === '' ? null : t;
}
