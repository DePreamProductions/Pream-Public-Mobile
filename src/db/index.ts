import * as SQLite from 'expo-sqlite';

export const DB_NAME = 'figurescan.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Migrationen als Liste von Schritten. `user_version` in SQLite hält fest,
 * welcher Schritt zuletzt lief – so kann das Schema später wachsen, ohne die
 * Sammlung der Nutzer zu verlieren.
 */
const MIGRATIONS: string[] = [
  // v1 – Grundschema
  `
  CREATE TABLE IF NOT EXISTS figures (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    series        TEXT,
    manufacturer  TEXT,
    scale         TEXT,
    barcode       TEXT,
    release_date  TEXT,
    msrp          REAL,
    notes         TEXT,
    image_uri     TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_figures_barcode
    ON figures(barcode) WHERE barcode IS NOT NULL AND barcode <> '';
  CREATE INDEX IF NOT EXISTS idx_figures_name    ON figures(name);
  CREATE INDEX IF NOT EXISTS idx_figures_series  ON figures(series);
  CREATE INDEX IF NOT EXISTS idx_figures_release ON figures(release_date);

  CREATE TABLE IF NOT EXISTS items (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    figure_id      INTEGER NOT NULL UNIQUE REFERENCES figures(id) ON DELETE CASCADE,
    status         TEXT NOT NULL,
    quantity       INTEGER NOT NULL DEFAULT 1,
    condition      TEXT,
    purchase_date  TEXT,
    purchase_price REAL,
    storage        TEXT,
    notes          TEXT,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);

  CREATE TABLE IF NOT EXISTS signatures (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    figure_id  INTEGER NOT NULL REFERENCES figures(id) ON DELETE CASCADE,
    dhash      TEXT NOT NULL,
    hist       TEXT NOT NULL,
    photo_uri  TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_signatures_figure ON signatures(figure_id);

  CREATE TABLE IF NOT EXISTS scans (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    figure_id  INTEGER REFERENCES figures(id) ON DELETE SET NULL,
    method     TEXT NOT NULL,
    raw        TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // v2 – Unterscheidung ausgepackt/verpackt, Charakter, Produktlinie, Farben
  `
  ALTER TABLE signatures ADD COLUMN kind TEXT NOT NULL DEFAULT 'unknown';
  ALTER TABLE figures    ADD COLUMN character TEXT;
  ALTER TABLE figures    ADD COLUMN line TEXT;
  ALTER TABLE figures    ADD COLUMN colors TEXT;

  CREATE INDEX IF NOT EXISTS idx_signatures_kind      ON signatures(kind);
  CREATE INDEX IF NOT EXISTS idx_figures_character    ON figures(character);
  CREATE INDEX IF NOT EXISTS idx_figures_line         ON figures(line);
  `,
];

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version'
  );
  let version = row?.user_version ?? 0;

  for (let i = version; i < MIGRATIONS.length; i++) {
    await db.execAsync(MIGRATIONS[i]);
    version = i + 1;
  }
  // PRAGMA akzeptiert keine gebundenen Parameter, daher Interpolation einer
  // rein intern erzeugten Zahl.
  await db.execAsync(`PRAGMA user_version = ${version}`);
}

/** Nur für Tests/Reset: schließt den Cache-Handle. */
export function resetDbHandle(): void {
  dbPromise = null;
}

export function nowIso(): string {
  return new Date().toISOString();
}
