/** Shared fittings for modelled interiors, entrances and trim. */
import { clearGlass, inside, lamp, lit } from './skin';

export const I = {
  floor: inside(0xb0a696, 'floor', { every: 4, gain: 0.8, rough: 0.45, day: 1.0 }),
  timber: inside(0xa07a5a, 'timber', { every: 3.6, gain: 1.1, day: 1.1, scan: 'timber' }),
  plaster: inside(0xb5aa9a, 'wall', { every: 3.2, gain: 0.9, day: 1.0 }),
  slab: inside(0xb8b2a8, 'plain', { every: 4, gain: 0.7, day: 0.9 }),
  ceiling: inside(0xbdb5a8, 'ceiling', { every: 3, gain: 0.7 }),
  dark: inside(0x3a3632, 'plain', { gain: 0.6, day: 0.5 }),
  steel: inside(0x8d9294, 'plain', { gain: 0.6, rough: 0.4, day: 0.8 }),
  wood: inside(0x84644c, 'plain', { gain: 0.8, scan: 'timber' }),
  shelf: inside(0xa89a88, 'shelf', { gain: 0.9 }),
  fabric: inside(0x6e4a40, 'plain', { gain: 0.7 }),
  fabric2: inside(0x4c5a5e, 'plain', { gain: 0.7 }),
  leaf: inside(0x4a6236, 'plain', { gain: 0.6 }),
  poster: inside(0xb8ae9e, 'plain', { gain: 1.0, light: 0xffe0b8 }),
  cool: inside(0xa8a8a4, 'wall', { every: 4, gain: 0.7, light: 0xffd6a8 }),
  // foyer finishes: evenly washed walls and timber balcony fronts
  foyerWall: inside(0xc8bca8, 'plain', { every: 5, gain: 1.7, day: 0.6, light: 0xffdcaa, role: 1 }),
  foyerWood: inside(0xa88a6c, 'plain', { every: 5, gain: 1.4, day: 0.6, light: 0xffc890, scan: 'timber', role: 2 }),
  foyerCeil: inside(0xc8c0b0, 'ceiling', { every: 2.4, gain: 1.6, day: 0.8, light: 0xffd29a, role: 3 }),
  lens: lamp(0xffc890, 2.0, 0.1),
  strip: lamp(0xffc080, 0.9, 0.04),
};

export const X = {
  glass: clearGlass(0x7aa898, 0.18, 0.4, [1.5, 4.5]),
  shopGlass: clearGlass(0xbcc8c4, 0.22, 0.25, [1.6, 3.2]),
  dimGlass: clearGlass(0x70787a, 0.1, 0.5, [1.6, 3.2]),
  mullion: lit({ color: 0x6c706f, roughness: 0.5, metalness: 0.4, grime: 0.1 }, 0xffc890, 0.4),
  bronze: lit({ color: 0x4a443e, roughness: 0.5, metalness: 0.4, grime: 0.1 }, 0xffc080, 0.5),
  steel: lit({ color: 0xa0a2a2, roughness: 0.38, metalness: 0.75, grime: 0.1, scan: 'metal-brushed' }, 0xffc890, 0.4),
  louvre: lit({ color: 0x6a6660, roughness: 0.5, metalness: 0.4, pattern: 'louvres', cell: [3, 0.15], fill: [0.55, 1], color2: 0x1e1e1e }, 0xffc080, 0.4),
  paving: lit({ color: 0x8e8a84, roughness: 0.8, scan: 'paving', grime: 0.2 }, 0xffc080, 0.6),
  kerb: lit({ color: 0x9a968e, roughness: 0.8, pattern: 'concrete', cell: [1, 0.3], scan: 'concrete', grime: 0.4 }, 0xffc080, 0.5),
  soil: lit({ color: 0x3e3a2c, roughness: 0.95 }, 0xffc080, 0.3),
  lens: lamp(0xffc890, 2.2, 0.02),
  bin: lit({ color: 0x4e5650, roughness: 0.6, metalness: 0.2, grime: 0.3, scan: 'metal-painted' }, 0xffc890, 0.4),
};
