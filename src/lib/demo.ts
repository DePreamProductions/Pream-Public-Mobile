import { createFigure, setStatus } from '../db/repo';
import type { Status } from '../db/types';

/**
 * Beispieldaten für den ersten Blick in die App. Bewusst erfundene Produkte –
 * echte Kataloge kommen über den Scan oder einen Import herein.
 */
const DEMO: {
  name: string;
  series: string;
  manufacturer: string;
  scale: string;
  barcode: string;
  release_date: string;
  msrp: number;
  status: Status | null;
  quantity?: number;
  notes?: string;
}[] = [
  {
    name: 'Beispiel: Sternenwächter Kai',
    series: 'Orbit Legends',
    manufacturer: 'Demo Toys',
    scale: '1:12',
    barcode: '4000000000017',
    release_date: '2025-04-18',
    msrp: 24.99,
    status: 'owned',
    notes: 'Beispieleintrag – zeigt, wie eine Figur in der Sammlung aussieht.',
  },
  {
    name: 'Beispiel: Sternenwächter Kai (Schwarze Rüstung)',
    series: 'Orbit Legends',
    manufacturer: 'Demo Toys',
    scale: '1:12',
    barcode: '4000000000024',
    release_date: '2025-09-02',
    msrp: 27.99,
    status: 'duplicate',
    quantity: 2,
    notes: 'Beispieleintrag – doppelt vorhanden, gut zum Tauschen.',
  },
  {
    name: 'Beispiel: Tiefsee-Ingenieurin Vera',
    series: 'Deep Current',
    manufacturer: 'Demo Toys',
    scale: '1:12',
    barcode: '4000000000031',
    release_date: '2026-03-14',
    msrp: 29.99,
    status: 'preordered',
    notes: 'Beispieleintrag – vorbestellt und noch nicht erschienen.',
  },
  {
    name: 'Beispiel: Wüstenläufer Nox',
    series: 'Deep Current',
    manufacturer: 'Demo Toys',
    scale: '1:12',
    barcode: '4000000000048',
    release_date: '2026-11-01',
    msrp: 32.99,
    status: 'wanted',
    notes: 'Beispieleintrag – steht auf der Wunschliste.',
  },
  {
    name: 'Beispiel: Mecha-Wachposten T3',
    series: 'Iron Verdict',
    manufacturer: 'Beispiel Werk',
    scale: '1:18',
    barcode: '4000000000055',
    release_date: '2024-06-20',
    msrp: 19.99,
    status: 'not_wanted',
    notes: 'Beispieleintrag – bewusst aussortiert.',
  },
  {
    name: 'Beispiel: Archivarin Sole',
    series: 'Iron Verdict',
    manufacturer: 'Beispiel Werk',
    scale: '1:18',
    barcode: '4000000000062',
    release_date: '2025-01-30',
    msrp: 22.99,
    status: null,
    notes: 'Beispieleintrag – im Katalog, aber noch ohne Status.',
  },
];

export async function seedDemoData(): Promise<number> {
  let created = 0;
  for (const entry of DEMO) {
    const id = await createFigure({
      name: entry.name,
      series: entry.series,
      manufacturer: entry.manufacturer,
      scale: entry.scale,
      barcode: entry.barcode,
      release_date: entry.release_date,
      msrp: entry.msrp,
      notes: entry.notes ?? null,
    });
    if (entry.status) {
      await setStatus(id, entry.status, { quantity: entry.quantity ?? 1 });
    }
    created++;
  }
  return created;
}
