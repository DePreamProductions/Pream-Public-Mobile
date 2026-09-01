/** Deutschsprachige Formatierung von Datum, Preis und Zeitspannen. */

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

/** ISO-Datum -> "14. März 2026". Ungültige Werte kommen unverändert zurück. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  const month = MONTHS[Number(mo) - 1];
  if (!month) return iso;
  return `${Number(d)}. ${month} ${y}`;
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '–';
  return `${value.toFixed(2).replace('.', ',')} €`;
}

/** "in 12 Tagen", "morgen", "heute", "vor 3 Tagen". */
export function formatRelativeDays(days: number): string {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === -1) return 'gestern';
  if (days > 0) return `in ${days} Tagen`;
  return `vor ${Math.abs(days)} Tagen`;
}

/** Akzeptiert "14.03.2026", "2026-03-14" und "03/2026"; liefert ISO oder null. */
export function parseDateInput(input: string): string | null {
  const s = input.trim();
  if (!s) return null;

  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return isoOrNull(m[1], m[2], m[3]);

  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (m) return isoOrNull(m[3], m[2], m[1]);

  m = /^(\d{1,2})[./](\d{4})$/.exec(s);
  if (m) return isoOrNull(m[2], m[1], '1');

  m = /^(\d{4})$/.exec(s);
  if (m) return isoOrNull(m[1], '1', '1');

  return null;
}

function isoOrNull(y: string, mo: string, d: string): string | null {
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (year < 1900 || year > 2999) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseMoneyInput(input: string): number | null {
  const s = input.trim().replace(/[^\d,.-]/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}
