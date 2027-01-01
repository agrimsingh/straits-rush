// Per-address module layouts read from street photographs. The prototype covers Cross Street.
import type { Bay, Recipe, Upper } from './modular';

const CREAM = '#d4d0c2', CREAM2 = '#c4c0b0', COPPER = '#b08a7c', LEAF = '#c8b890';
const louvres = (w: number): Upper => ({ m: 'louvre-bay', tint: CREAM, tint2: CREAM2, w, h: 5, light: 0 });
const hang = { h: 1.1, tint: CREAM, m: 'transom-clear' as const };
const station: Bay = { m: 'hall-steps', span: 2, room: 'lobby', board: '#1f4a66', flip: true };
const hall: Bay = { m: 'hall-side', room: 'dim', board: '#1f4a66' };
const copper: Upper = { m: 'clad-stagger', tint: COPPER, tint2: COPPER, w: 6.5, h: 7, lit: 0.25, light: 0.4 };

export const RECIPES: Record<string, Recipe> = {
  // Telok Ayer MRT station
  w493590187: {
    tint: '#d2ccbc', tint2: LEAF, fill: 'wall-jointed', bay: 6.5, col: 'col-jointed', colW: 0.7, colTint: CREAM, colEvery: 6.5,
    soffit: 'soffit-plain', soffitTint: '#c4c4be', floor: '#6a6a6c', warm: 0.4, light: 0.75, lift: 0.6, emit: 0.6, cap: CREAM, upper: louvres(6.5),
    sides: [
      { at: 27, back: 3, fascia: hang, once: true, bays: [hall, station, 'wall-jointed'], hung: { m: 'sign-hung', at: 0.6, w: 6.2, y: 4.3, text: 'Telok Ayer  DT18', board: '#1f4a66', fg: '#eef0f0' } },
      { at: 118, back: 2.5, fascia: hang, once: true, bays: ['wall-jointed', { ...hall, room: 'lobby' }], emblem: { at: 0.25, y: 2.7, size: 4.4, color: '#c0a468' } },
      { at: 298, back: 3, fascia: hang, once: true, bays: ['wall-jointed', 'wall-service-course'] },
    ],
    rest: { bays: ['wall-service-course', 'wall-jointed', 'wall-service-course'], upper: { m: 'clad-band', tint: CREAM, light: 0 } },
  },
  // colonnaded plant block at Amoy Street: a drive-through on Cross Street, doors on the other faces
  w738897381: {
    tint: '#cfc8b4', tint2: '#dccfae', fill: 'wall-jointed', bay: 6, col: 'col-jointed', colW: 0.75, colTint: CREAM, colEvery: 6,
    soffit: 'soffit-deep', soffitTint: '#c4c2ba', floor: '#5c5c60', warm: 0.6, light: 0.5, cap: CREAM, upper: louvres(6),
    sides: [
      { at: 30, back: 6, fascia: hang, pave: 'drive', shade: 0.8, bays: [{ m: 'wall-jointed', light: 0.6 }, { m: 'wall-jointed', light: 0.3 }], upper: { ...louvres(6), inset: { m: 'frame-open', from: 0.75, to: 1, same: true } } },
      { at: 120, bays: ['wall-plant', 'wall-jointed'] },
      { at: 300, back: 3, fascia: hang, once: true, ends: 'closed', bays: ['wall-vent-door', { m: 'wall-doors', span: 1.1 }], upper: { ...louvres(5), inset: { m: 'frame-open', from: 0, to: 0.25, same: true } } },
    ],
    rest: { bays: ['wall-jointed', 'wall-service-course'], upper: { m: 'clad-band', tint: CREAM, light: 0 } },
  },
  // The Clan Hotel
  w713903742: {
    tint: '#74503f', tint2: '#3a302c', fill: 'wall-metal', bay: 6.5, col: 'col-smooth', colW: 1.1, colEvery: 10, lift: 2.5, bayH: 5.2,
    over: { m: 'wall-metal', tint: '#40322c', h: 3, w: 6.5, light: 0 },
    soffit: 'soffit-plain', soffitTint: '#3c3634', floor: '#7c7e80', warm: 0.75, light: 0.8, emit: 0.7, cap: COPPER, upper: copper,
    sides: [
      { at: 209, back: 4.5, once: true, bays: [{ m: 'lobby-deep', room: 'hotel' }, { m: 'entry-deep', span: 1.4, room: 'hotel' }, 'wall-weathered'],
        canopy: { m: 'canopy-ribbed', from: 0.08, to: 0.86, y: 5.3, out: 1.6, tint: '#7c8888', tint2: '#6e7c7e' }, bollards: { from: 0.2, to: 0.9, every: 1.8 } },
      { at: 120, bays: ['wall-metal'], upper: { ...copper, inset: { m: 'screen-grid', from: 0.15, to: 0.45 } } },
    ],
    rest: { bays: ['wall-metal'] },
  },
  // Far East Square
  w125836771: {
    tint: '#4c5256', tint2: '#8a9296', bay: 7, col: 'col-round', colW: 0.9, colEvery: 9,
    soffit: 'soffit-plain', soffitTint: '#6a6e70', floor: '#8c8a86', warm: 0.6, light: 0.8, emit: 0.8, glass: '#3c4c50', f0: 0.16,
    sides: [
      { at: 209, back: 3.2, bays: [{ m: 'lobby-tall', room: 'cafe' }, { m: 'lobby-tall', room: 'dim' }, 'wall-metal', { m: 'lobby-tall', room: 'dining' }, { m: 'lobby-tall', room: 'shop' }],
        entry: { m: 'lobby-entry', room: 'lobby', sign: 'FAR EAST SQUARE', fg: '#e4e6e6', board: '#2e3236' }, entryAt: 0.55 },
    ],
    rest: { bays: ['wall-metal', { m: 'wall-window', room: 'dim' }, 'wall-service'] },
  },
  // IOB Building
  w171999300: {
    tint: '#cfc8bc', tint2: '#a89c90', bay: 6, col: 'col-square', colW: 0.8, colTint: '#cfc8bc', colEvery: 12,
    soffit: 'soffit-plain', soffitTint: '#a8a49c', floor: '#9a948c', warm: 0.5, glass: '#5a4a44', lift: 1.2, ownSign: true,
    sides: [
      { at: 213, back: 2.2, bays: [{ m: 'lobby-glass', room: 'office' }, 'wall-clad', { m: 'wall-window', room: 'office' }], entry: { m: 'entry-raised', room: 'lobby', board: '#1e4aa0', sign: 'IOB' }, entryAt: 0.85,
        fascia: { h: 1.5, tint: '#cfc8bc' }, board: { text: 'IOB', sub: 'BUILDING', from: 0.8, to: 1, y: 4.3, h: 1.6, fg: '#f0f0ec', bg: '#1e4aa0', out: 0.15 } },
      { at: 123, back: 2.2, bays: [{ m: 'lobby-glass', room: 'office' }], fascia: { h: 1.5, tint: '#cfc8bc' } },
    ],
    rest: { bays: ['wall-clad', 'wall-service'] },
  },
};
