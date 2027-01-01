// Podiums measured from rectified street photos.
import type { Cladding, Glazing, Ground, Layer, Podium } from './types';

const solid = (h0: number, h1?: number, o: Partial<Layer> = {}): Layer => ({ kind: 'solid', h0, h1, ...o });
const ribbon = (h0: number, h1: number, o: Partial<Layer> = {}): Layer => ({ kind: 'ribbon', h0, h1, depth: 0.6, hood: 0.6, ...o });

// ---------- IOI Central Boulevard Towers ----------
const IOI_GLASS: Glazing = { col: '#6e6e6c', frame: '#8a8a88', spandrel: '#55565a', reflect: 2.0, floor: 4.6, bay: 3, split: [1, 1], interior: 'office', lit: 0.55, emit: 0.7, warm: 0.45, open: 0.94 };
const IOI_FINS: Layer = { kind: 'fins', h0: 5.4, pitch: 2, w: 0.55, depth: 1, hood: 0.35, mat: 'metal', col: 'wall' };
const IOI: Podium = {
  params: { style: 'atrium', mat: 'metal', wall: '#a6a29c', trim: '#aaa69f', frame: '#55595c', glass: '#6f7c84', accent: '#877d71', label: 'IOI Central Boulevard', glowMode: 'none', top: 'garden', x: { sky: 0.8, green: 0.3 } },
  dark: '#2a2a28', pier: '#b0a496',
  finish: { mat: 'metal', scan: 'aluminium', panel: [2, 5], ledge: { mat: 'metal', scan: 'steel-dark', col: '#55575a' } },
  glaze: IOI_GLASS,
  ground: { h: 5.4, open: 4.3, recess: 2.4, unit: 13, pier: 1.8, reveal: 0.9, setback: 0.6, wall: 'dark', head: 'dark', pierCol: 'pier', pierMat: 'stone', soffit: '#8e8e8c', soffitMat: 'metal', beam: 0.3, sign: 'letters', fascia: 0.9, mix: 'boutique', food: 0.8, signed: 0.9, lobby: 'lobby-cream', light: 1.2 },
  clad: { layers: [IOI_FINS] },
  allRound: true,
  far: { pattern: 'fins', win: [0.55, 0.95], bay: 2, floor: 5, sill: 0.02 },
  faces: [
    { edge: 4, spans: [{ to: 21 }, { from: 21, to: 30, clad: { layers: [{ kind: 'curtain', h0: 5.4, h1: 17, mullion: 1.5, glaze: { interior: 'lobby', lit: 1, warm: 0.7, floor: 5.8 } }, { ...IOI_FINS, h0: 17 }] } }, { from: 30, to: 80 }, { from: 80, clad: { layers: [{ kind: 'curtain', h0: 5.4, mullion: 3, glaze: { floor: 6.2, bay: 3, open: 0.9 } }] }, canopy: { kind: 'slab', h: 7.5, depth: 6, th: 0.9, col: '#b9bcbd', posts: { kind: 'round', w: 1.6, col: '#a8acae', mat: 'metal', pitch: 16, inset: 1.5 } } }],
      entrances: [{ kind: 'flush', at: 25.5, w: 9, room: 'lobby-cream' }, { kind: 'flush', at: 96, w: 12 }] },
    { edge: 10, spans: [{ to: 22 }, { from: 22, clad: { layers: [{ kind: 'curtain', h0: 5.4, mullion: 1.5 }] } }], entrances: [{ kind: 'flush', at: 22, w: 8, vestibule: 3, canopy: { kind: 'glass', h: 5.6, depth: 3, over: 1 } }] },
    { edge: 3, entrances: [{ kind: 'flush', at: 22, w: 10, canopy: { kind: 'glass', h: 5.4, depth: 3.5 } }] },
  ],
};

// ---------- Asia Square ----------
const ASIA: Podium = {
  params: { style: 'atrium', mat: 'metal', wall: '#4f5052', trim: '#8a8c8c', frame: '#2c2e30', glass: '#4c5a60', label: 'Asia Square', glowMode: 'none' },
  dark: '#26282a',
  finish: { mat: 'metal', panel: [3, 4], ledge: { mat: 'metal', scan: 'steel-dark', col: '#4a4c4e' } },
  glaze: { col: '#4c5a60' },
  ground: { h: 5.2, open: 4.2, recess: 0, setback: 0.7, unit: 10, pier: 1.2, sign: 'letters', fascia: 0.9, mix: 'boutique', food: 1, signed: 0.85, lobby: 'lobby-concierge', light: 0.8 },
  clad: { layers: [] },
  plaza: {
    skirt: 3, h: 11, wall: '#303234', riser: { col: '#4a5a6a', frame: '#5a6470', reflect: 1.8, floor: 4.5, bay: 3, split: [2, 1], interior: 'office', lit: 0.5 },
    // published 16.5-17 m ceiling, fritted glass screens and a single central column
    roof: { h: 16.5, th: 2, col: '#6c6e6e', cell: 5, sky: 0.45, floor: '#4a4a48', inset: [6, 10], cols: { kind: 'round', w: 1.8, col: '#8a8c8c', mat: 'metal' }, colPitch: 200, media: true, screen: { h0: 8.5, glaze: { col: '#4a4844', frame: '#5c5c5a', reflect: 1.2, floor: 6, bay: 4.5, split: [1, 2], interior: 'office', lit: 0.3 } } },
    eave: { kind: 'slab', h: 6, depth: 3.5, th: 0.6, ribs: 2, col: '#3a3c3e', soffit: '#8a6c50', soffitMat: 'timber' },
  },
};

// ---------- 18 Cross ----------
const CROSS_G: Ground = { h: 5, open: 3.9, recess: 3, unit: 8.2, pier: 1.6, reveal: 0.5, setback: 0.6, wall: '#555553', head: '#6e6e6c', pierCol: 'wall', pierMat: 'paint', soffit: '#a8a8a6', columns: { kind: 'square', w: 1.5, col: 'wall', mat: 'paint' }, beam: 0.6, sign: 'mixed', fascia: 0.85, mix: 'city', food: 0.7, signed: 0.9, lobby: 'lobby-cream', light: 0.9 };
const CROSS_RED: Layer = solid(10, 12.3, { col: 'accent', out: 0.85, mat: 'metal', plates: 4.5 });
const CROSS_BANDS: Cladding = { layers: [solid(5, 6.4, { out: 0.6 }), ribbon(6.4, 8.5, { margin: 1.5, mullion: 1.8 }), solid(8.5, 10, { out: 0.6 }), CROSS_RED, solid(12.3, 13.6, { out: 0.6 }), ribbon(13.6, 15.8, { margin: 1.5, mullion: 1.8 }), solid(15.8, undefined, { out: 0.6 })] };
const CROSS_EAST: Cladding = { layers: [solid(5, 6.2, { out: 0.6 }), solid(6.2, 8.6, { col: 'alt', out: 0.6 }), solid(8.6, 10, { out: 0.6 }), CROSS_RED, solid(12.3, 13.6, { out: 0.6 }), ribbon(13.6, 15.8, { margin: 1.5 }), solid(15.8, undefined, { out: 0.6 })] };
const CROSS_TOWER: Cladding = { layers: [solid(5, 8.6, { out: 0.7 }), { kind: 'bays', h0: 8.6, pitch: 9, w: 6, win: [0.6, 6.4], depth: 0.7, hood: 0.8, mullion: 2, glaze: { split: [3, 2] } }] };
const CROSS: Podium = {
  params: { style: 'clad', mat: 'metal', wall: '#a5a4a5', trim: '#aeadae', frame: '#8a8c8e', glass: '#4f5866', accent: '#b84a58', wear: 0.15, label: '18 Cross', glowMode: 'wash', glow: '#8a8680', x: { sky: 0 } },
  alt: '#7a8891', pier: '#bcbbbc',
  finish: { mat: 'paint', scan: 'panel', panel: [3, 1.5], ledge: { mat: 'metal', scan: 'steel-brushed', col: '#8e9092' } },
  glaze: { reflect: 1.1, interior: 'office', lit: 0.45, emit: 0.7, warm: 0.4, split: [4, 1] },
  ground: CROSS_G, clad: CROSS_BANDS, allRound: true,
  rear: { layers: [solid(5, 10), CROSS_RED, solid(12.3)] },
  far: { pattern: 'ribbon', win: [0.95, 0.45], bay: 6, floor: 6.5, sill: 0.25 },
  notTenants: ['China Square Central'],
};
const CROSS_MAIN: Podium = {
  ...CROSS,
  faces: [
    { edge: 0, spans: [
      { to: 6, clad: CROSS_TOWER },
      { from: 6, to: 30, use: 'food', clad: { layers: [solid(5, 10), { kind: 'curtain', h0: 10, glaze: { floor: 4, bay: 3 } }] }, canopy: { kind: 'barrel', h: 5.2, depth: 2.2, th: 4.4, col: '#c4c6c8' } },
      { from: 30, to: 54, clad: CROSS_TOWER },
      { from: 54, to: 64, use: 'lobby', clad: { layers: [solid(5, undefined, { out: 1 })] } },
      { from: 64, clad: CROSS_EAST },
    ], entrances: [{ kind: 'portal', at: 59, w: 10, top: 11, depth: 1.6, canopy: { kind: 'slab', h: 5.2, depth: 2.8, th: 0.7, col: 'trim', over: 1 } }] },
    { edge: [1, 2, 3, 4, 5], spans: [{ clad: CROSS_EAST }] },
    { edge: 6, spans: [{ to: 11, clad: CROSS_EAST }, { from: 11, to: 21, use: 'carpark', clad: CROSS_EAST }, { from: 21, clad: CROSS_EAST }] },
    { edge: 7, spans: [{ use: 'blank', clad: CROSS_EAST }] },
  ],
};
const CROSS_WEST: Podium = { ...CROSS, top: 18, faces: [{ edge: 1, entrances: [{ kind: 'flush', at: 22, w: 8, canopy: { kind: 'slab', h: 5, depth: 3, th: 0.6, col: 'trim', over: 1 } }] }, { edge: 3, spans: [{ use: 'blank' }] }] };

// ---------- Great Eastern Centre ----------
const GE_SLOTS: Layer = { kind: 'bays', h0: 8.6, h1: 23.6, pitch: 6.25, w: 2, win: [0.6, 14.4], depth: 0.7, hood: 0.5, surround: [0.4, 0.3], glaze: { floor: 4.6, split: [2, 3], frame: '#c8c8c4', spandrel: '#3a404c', open: 0.9 } };
const GE_CLAD: Cladding = { layers: [solid(6.2, 8.6, { out: 0.7 }), GE_SLOTS, solid(23.6, undefined, { out: 0.7 })], courses: [{ h: 8.1, th: 0.6, out: 1.3 }, { h: 24.2, th: 1, out: 1.6 }] };
const GE: Podium = {
  params: { wall: '#c4b0a0', trim: '#cbb8a8', frame: '#b8b8b4', glass: '#3c4454', accent: '#c8402e', label: 'Great Eastern Centre' },
  dark: '#3a2e26', pier: '#c4b0a0',
  finish: { mat: 'granite', panel: [1.5, 1.4], ledge: { mat: 'stone', scan: 'limestone', col: '#d2c2b2' } },
  glaze: { reflect: 1.1, interior: 'office', lit: 0.35, emit: 0.8, warm: 0.7 },
  ground: { h: 6.2, open: 5.2, recess: 2, unit: 12.5, pier: 2.2, reveal: 0.9, setback: 0.6, wall: 'wall', head: 'wall', pierCol: 'pier', pierMat: 'granite', soffit: '#a89c8c', beam: 0.4, sign: 'letters', fascia: 0.8, mix: 'city', food: 0.7, signed: 0.8, lobby: 'lobby-sandstone', light: 1.1 },
  clad: GE_CLAD, allRound: true,
  far: { pattern: 'vertical', win: [0.32, 0.9], bay: 6.25, floor: 4.6, sill: 0.05 },
  faces: [
    // the portico sits in the notch of the mapped tower
    { edge: 2, entrances: [{ kind: 'portico', at: 71, w: 42, top: 20.5, depth: 9, pediment: true, columns: { kind: 'fluted', w: 2.2, col: '#b8a696', mat: 'stone', pitch: 7.6 }, sign: 'GREAT EASTERN CENTRE', ink: '#5a5048' }] },
    { edge: 3, spans: [{ to: 22, clad: { layers: [solid(6.2, 20.5, { out: 0.7, plates: 4.4 }), { kind: 'bays', h0: 20.5, pitch: 11, w: 8, win: [0.6, 3.6], depth: 0.7, glaze: { split: [4, 1] } }], courses: [{ h: 7.6, th: 0.7, out: 1.3 }, { h: 19.8, th: 0.7, out: 1.3 }] } }, { from: 22 }],
      boards: [{ kind: 'name', at: 11, h: 11.5, w: 17, ht: 4.6, text: 'Great\nEastern', ink: '#5c5e66', mark: 'accent', face: 'bold' }] },
    { edge: 0, spans: [{ to: 60, use: 'blank' }, { from: 60, to: 72, use: 'carpark' }, { from: 72, use: 'blank' }] },
  ],
};

// ---------- Chinatown Point ----------
const CP_PIERS = { pitch: 10, w: 1.6, out: 1.6, h0: 4.5, col: 'trim', stripe: 'accent', glow: 0.12 };
const CP_SHOP: Glazing = { interior: 'shop', rooms: 'shop', lit: 0.85, emit: 0.75, warm: 0.6, reflect: 1.1, split: [3, 1] };
const CP_CLAD: Cladding = {
  layers: [solid(4.5, 7, { out: 0.6, plates: 0 }), { kind: 'bays', h0: 7, h1: 11.5, pitch: 10, w: 8.4, depth: 0.6, hood: 0.8, mullion: 2.8, glaze: CP_SHOP }, { kind: 'checker', h0: 11.5, h1: 13.5, out: 0.6 },
    { kind: 'bays', h0: 13.5, h1: 25, pitch: 10, w: 7, win: [1, 10.5], depth: 0.6, glaze: { interior: 'office', lit: 0.4, reflect: 1.4, floor: 4.75, split: [3, 2] } }, solid(25, undefined, { out: 0.6 })],
  piers: CP_PIERS,
};
const CP_GLASS: Cladding = {
  layers: [solid(4.5, 6.2, { out: 0.3 }), { kind: 'curtain', h0: 6.2, h1: 8.4, glaze: { ...CP_SHOP, floor: 2.4, bay: 3 } }, solid(8.4, 11.5, { out: 0.3 }), { kind: 'curtain', h0: 11.5, h1: 23, mullion: 2.5, glaze: { floor: 5.75, bay: 5, split: [2, 2], reflect: 1.5, lit: 0.6 } }, solid(23, undefined, { out: 0.3 })],
  piers: { ...CP_PIERS, pitch: 11 },
};
const CP_VOID: Cladding = { layers: [{ kind: 'curtain', h0: 4.5, glaze: { ...CP_SHOP, floor: 6, bay: 3 } }] };
const CP: Podium = {
  params: { wall: '#b0a49c', trim: '#bcae9c', frame: '#6a645c', glass: '#6a7e8a', accent: '#a89478', label: 'Chinatown Point' },
  alt: '#a08c84', pier: '#b4a69c', dark: '#2e2c2a',
  finish: { mat: 'granite', panel: [1.5, 1], ledge: { mat: 'metal', scan: 'bronze', col: '#8a7458' } },
  glaze: { reflect: 1.3, interior: 'office', lit: 0.45, warm: 0.55 },
  ground: { h: 4.5, open: 4.05, recess: 2.4, unit: 10, pier: 1.4, reveal: 0.6, setback: 0.6, wall: 'dark', head: 'dark', pierCol: '#9a8e86', pierMat: 'granite', soffit: '#8e887c', beam: 0.2, sign: 'board', fascia: 1.6, mix: 'zh', food: 0.5, signed: 1, lobby: 'lobby-cream', light: 0.75 },
  clad: CP_CLAD, allRound: true,
  rear: { layers: [solid(4.5, 8), { kind: 'gallery', h0: 8, h1: 26, pitch: 8, w: 6.5, win: [1.2, 3], storey: 3.6, depth: 1.2 }, solid(26, undefined, { out: 1.2 })] },
  far: { win: [0.7, 0.65], bay: 10, floor: 6, sill: 0.2 },
  faces: [
    { edge: [5, 6, 7, 8, 9], active: false },
    { edge: 4, spans: [{ unit: 11, clad: { ...CP_CLAD, piers: { ...CP_PIERS, pitch: 11 }, layers: CP_CLAD.layers.map((l) => (l.pitch ? { ...l, pitch: 11 } : l)) } }], entrances: [{ kind: 'recessed', at: 38, w: 11, top: 11.5, depth: 4, canopy: { kind: 'glass', h: 4.6, depth: 3.5 } }] },
    { edge: 15, entrances: [{ kind: 'flush', at: 5.4, w: 10 }] },
    { edge: 17, boards: [{ kind: 'billboard', at: 3.25, h: 13, w: 6.5, ht: 11, out: 1.1, seed: 5 }] },
    { edge: 18, boards: [{ kind: 'billboard', at: 3.55, h: 13, w: 7.1, ht: 11, out: 1.1, seed: 5 }] },
    { edge: 23, active: true, spans: [{ clad: CP_VOID }], entrances: [{ kind: 'flush', at: 3.2, w: 6, canopy: { kind: 'fan', h: 21, depth: 9, sweep: 150, col: '#b8a888' } }], boards: [{ kind: 'name', at: 3.2, h: 24.8, w: 12, ht: 2.6, text: 'Chinatown Point', ink: '#e8b040', out: 4 }] },
    { edge: 20, entrances: [{ kind: 'flush', at: 26, w: 10, canopy: { kind: 'slab', h: 6.3, depth: 3.5, th: 0.6, col: 'trim', over: 1 } }] },
    { edge: [21, 22, 23, 24, 25, 26], active: true, spans: [{ clad: CP_VOID }] },
    { edge: [27, 28, 29, 30, 31, 32, 33, 34, 35], spans: [{ clad: CP_GLASS }] },
    { edge: 32, entrances: [{ kind: 'flush', at: 3.3, w: 6 }], spans: [{ clad: CP_GLASS }], boards: [{ kind: 'billboard', at: 3.3, h: 12, w: 6, ht: 10.5, out: 1.1, seed: 8 }] },
    { edge: 39, spans: [{ clad: CP_GLASS }], boards: [{ kind: 'screen', at: 6.4, h: 12, w: 10, ht: 8, out: 1.1 }] },
  ],
};

/** Surveyed podiums by building id and part id. */
export const SURVEYED: Record<string, Record<string, Podium>> = {
  w1206694672: { w1075230981: IOI, w725993952: { ...IOI, hidden: true } },
  r21584413: { r21584413: ASIA },
  w47300929: { w326926555: CROSS_MAIN, w326926556: CROSS_WEST },
  w47300926: { w1075244648: GE },
  w125836966: { 'w125836966.base': CP },
};
