import { createFigure, setStatus } from '../db/repo';
import type { Status } from '../db/types';

/**
 * Beispieldaten für den ersten Blick in die App – bewusst erfundene Produkte
 * mit Platzhalter-Barcodes, aber in der Begriffswelt echter Vocaloid-Figuren,
 * damit man sofort sieht, wie die eigene Sammlung später aussieht.
 */
const DEMO: {
  name: string;
  character: string;
  line: string;
  series: string;
  manufacturer: string;
  scale: string;
  barcode: string;
  release_date: string;
  msrp: number;
  colors: { hex: string; name: string }[];
  status: Status | null;
  quantity?: number;
  notes: string;
}[] = [
  {
    name: 'Beispiel: Nendoroid Hatsune Miku Frühlings Ver.',
    character: 'Hatsune Miku',
    line: 'Nendoroid',
    series: 'Character Vocal Series 01',
    manufacturer: 'Good Smile Company',
    scale: 'Non-Scale, ca. 10 cm',
    barcode: '4000000000017',
    release_date: '2025-04-18',
    msrp: 64.99,
    colors: [
      { hex: '#39C5BB', name: 'Türkis' },
      { hex: '#2B2B35', name: 'Schwarz' },
      { hex: '#F2C6C2', name: 'Creme' },
    ],
    status: 'owned',
    notes: 'Beispieleintrag – zeigt eine Figur mit ausgepacktem Referenzfoto.',
  },
  {
    name: 'Beispiel: POP UP PARADE Hatsune Miku Bühnen Ver.',
    character: 'Hatsune Miku',
    line: 'POP UP PARADE',
    series: 'Magical Mirai',
    manufacturer: 'Good Smile Company',
    scale: 'Non-Scale, ca. 17–18 cm',
    barcode: '4000000000024',
    release_date: '2025-09-02',
    msrp: 49.99,
    colors: [
      { hex: '#39C5BB', name: 'Türkis' },
      { hex: '#E8E8EE', name: 'Weiß' },
    ],
    status: 'duplicate',
    quantity: 2,
    notes: 'Beispieleintrag – doppelt vorhanden, gut zum Tauschen.',
  },
  {
    name: 'Beispiel: Hatsune Miku Winterkonzert Ver. 1/7',
    character: 'Hatsune Miku',
    line: '',
    series: 'Snow Miku',
    manufacturer: 'Max Factory',
    scale: '1/7',
    barcode: '4000000000031',
    release_date: '2026-03-14',
    msrp: 189.0,
    colors: [
      { hex: '#DFF3F6', name: 'Hellblau' },
      { hex: '#39C5BB', name: 'Türkis' },
    ],
    status: 'preordered',
    notes: 'Beispieleintrag – vorbestellt und noch nicht erschienen.',
  },
  {
    name: 'Beispiel: figma Kagamine Rin Bühnen Ver.',
    character: 'Kagamine Rin',
    line: 'figma',
    series: 'Character Vocal Series 02',
    manufacturer: 'Max Factory',
    scale: 'Non-Scale, ca. 14 cm',
    barcode: '4000000000048',
    release_date: '2026-11-01',
    msrp: 79.99,
    colors: [
      { hex: '#F5C518', name: 'Gelb' },
      { hex: '#E8E8EE', name: 'Weiß' },
    ],
    status: 'wanted',
    notes: 'Beispieleintrag – steht auf der Wunschliste.',
  },
  {
    name: 'Beispiel: Luminasta Hatsune Miku Katzen Ver.',
    character: 'Hatsune Miku',
    line: 'Luminasta',
    series: 'Project SEKAI',
    manufacturer: 'SEGA',
    scale: 'Non-Scale, ca. 18 cm',
    barcode: '4000000000055',
    release_date: '2024-06-20',
    msrp: 29.99,
    colors: [
      { hex: '#39C5BB', name: 'Türkis' },
      { hex: '#7A5C3E', name: 'Braun' },
    ],
    status: 'not_wanted',
    notes: 'Beispieleintrag – bewusst aussortiert.',
  },
  {
    name: 'Beispiel: Noodle Stopper Megurine Luka',
    character: 'Megurine Luka',
    line: 'Noodle Stopper',
    series: 'Piapro Characters',
    manufacturer: 'FuRyu',
    scale: 'Non-Scale, ca. 14 cm',
    barcode: '4000000000062',
    release_date: '2025-01-30',
    msrp: 27.99,
    colors: [
      { hex: '#F0A0C0', name: 'Pink' },
      { hex: '#2B2B35', name: 'Schwarz' },
    ],
    status: null,
    notes: 'Beispieleintrag – im Katalog, aber noch ohne Status.',
  },
];

export async function seedDemoData(): Promise<number> {
  let created = 0;
  for (const entry of DEMO) {
    const id = await createFigure({
      name: entry.name,
      character: entry.character,
      line: entry.line || null,
      series: entry.series,
      manufacturer: entry.manufacturer,
      scale: entry.scale,
      barcode: entry.barcode,
      release_date: entry.release_date,
      msrp: entry.msrp,
      colors: JSON.stringify(entry.colors),
      notes: entry.notes,
    });
    if (entry.status) {
      await setStatus(id, entry.status, { quantity: entry.quantity ?? 1 });
    }
    created++;
  }
  return created;
}
