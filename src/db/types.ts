/**
 * Domänenmodell.
 *
 * Wichtigste Trennung: `Figure` ist der Katalogeintrag (die Figur als Produkt –
 * global gültig, teilbar, importierbar), `Item` ist der eigene Bezug dazu
 * (besitze ich sie, will ich sie, habe ich sie vorbestellt). Ohne diese
 * Trennung lassen sich "doppelt", "vorbestellt" und "erscheint erst" nicht
 * sauber abbilden.
 */

export type Status =
  | 'owned'
  | 'duplicate'
  | 'wanted'
  | 'preordered'
  | 'not_wanted'
  | 'sold';

export type Condition = 'mib' | 'opened' | 'loose' | 'damaged';

/**
 * Art einer Referenzaufnahme. Der Unterschied ist wichtig: ein Foto der
 * Verpackung hilft nicht, eine ausgepackte Figur im Regal wiederzuerkennen –
 * und umgekehrt.
 */
export type PhotoKind = 'loose' | 'boxed' | 'barcode' | 'unknown';

export const PHOTO_KIND_META: Record<
  PhotoKind,
  { label: string; short: string; color: string }
> = {
  loose: { label: 'Ausgepackt', short: 'Ausgepackt', color: '#34D399' },
  boxed: { label: 'In Verpackung', short: 'Verpackung', color: '#A78BFA' },
  barcode: { label: 'Barcode-Aufnahme', short: 'Barcode', color: '#F59E0B' },
  unknown: { label: 'Nicht zugeordnet', short: 'Unklar', color: '#5C7186' },
};

/**
 * Arten, die für den visuellen Abgleich taugen. Eine Barcode-Nahaufnahme zeigt
 * schwarze Striche auf Weiß – als Referenz würde sie mit *jeder* anderen
 * Barcode-Aufnahme hoch korrelieren und die Erkennung unbrauchbar machen.
 */
export const MATCHABLE_KINDS: PhotoKind[] = ['loose', 'boxed', 'unknown'];

export function isMatchable(kind: PhotoKind | null | undefined): boolean {
  return kind == null || MATCHABLE_KINDS.includes(kind);
}

export interface Figure {
  id: number;
  name: string;
  series: string | null;
  manufacturer: string | null;
  scale: string | null;
  barcode: string | null;
  release_date: string | null; // ISO yyyy-mm-dd
  msrp: number | null;
  notes: string | null;
  image_uri: string | null;
  /** Dargestellte Figur, z. B. "Hatsune Miku". */
  character: string | null;
  /** Produktlinie, z. B. "Nendoroid", "figma", "POP UP PARADE". */
  line: string | null;
  /** Dominante Farben als JSON-Array von Hex-Werten. */
  colors: string | null;
  created_at: string;
  updated_at: string;
}

export interface Item {
  id: number;
  figure_id: number;
  status: Status;
  quantity: number;
  condition: Condition | null;
  purchase_date: string | null;
  purchase_price: number | null;
  storage: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/** Katalogeintrag samt eigenem Besitzstatus – das, was die Listen anzeigen. */
export interface FigureWithItem extends Figure {
  status: Status | null;
  quantity: number | null;
  condition: Condition | null;
  purchase_date: string | null;
  purchase_price: number | null;
  storage: string | null;
  item_notes: string | null;
}

export interface Signature {
  id: number;
  figure_id: number;
  dhash: string;
  hist: string;
  photo_uri: string | null;
  kind: PhotoKind;
  created_at: string;
}

export const STATUS_META: Record<
  Status,
  { label: string; color: string; short: string; verdict: string }
> = {
  owned: {
    label: 'Habe ich',
    short: 'Sammlung',
    color: '#34D399',
    verdict: 'Die hast du schon',
  },
  duplicate: {
    label: 'Doppelt',
    short: 'Doppelt',
    color: '#FBBF24',
    verdict: 'Die hast du mehrfach',
  },
  wanted: {
    label: 'Wunschliste',
    short: 'Wunsch',
    color: '#60A5FA',
    verdict: 'Steht auf deiner Wunschliste',
  },
  preordered: {
    label: 'Vorbestellt',
    short: 'Vorbestellt',
    color: '#A78BFA',
    verdict: 'Hast du schon vorbestellt',
  },
  not_wanted: {
    label: 'Will ich nicht',
    short: 'Abgelehnt',
    color: '#6B7280',
    verdict: 'Die wolltest du bewusst nicht',
  },
  sold: {
    label: 'Abgegeben',
    short: 'Abgegeben',
    color: '#94A3B8',
    verdict: 'Die hattest du, hast sie aber abgegeben',
  },
};

export const STATUS_ORDER: Status[] = [
  'owned',
  'duplicate',
  'preordered',
  'wanted',
  'not_wanted',
  'sold',
];

export const CONDITION_META: Record<Condition, string> = {
  mib: 'OVP / ungeöffnet',
  opened: 'Geöffnet, komplett',
  loose: 'Lose',
  damaged: 'Beschädigt',
};

/** Erscheint die Figur erst in der Zukunft? Wird aus release_date abgeleitet. */
export function isUpcoming(releaseDate: string | null | undefined): boolean {
  if (!releaseDate) return false;
  const d = Date.parse(releaseDate);
  if (Number.isNaN(d)) return false;
  return d > Date.now();
}

export function daysUntil(releaseDate: string): number {
  const diff = Date.parse(releaseDate) - Date.now();
  return Math.ceil(diff / 86_400_000);
}
