// Curated character for named concrete buildings seen from the Marina Bay track.
// Everything here is a default: core applies fitted overrides on top.
// Where bespoke builders set a fitted field aside, the exceptions are listed in bespoke.ts.
import type { Hex, Override, Params, Part, SrcBuilding, XValue } from '../../core/types';

type Fit = Partial<Params> & { x?: Record<string, XValue> };
export interface Hero {
  fit: Fit;
  /** per-part refinements, keyed by part id */
  parts?: Record<string, Fit>;
  /** colour of the roof lettering */
  sign?: Hex;
  /** part and bearing of the face that carries the name */
  signOn?: string; signFace?: number;
  /** plain colour of the crown fascia on the part with a tall crown */
  cap?: Hex;
  /** part whose deep coffers catch warm light in their soffits */
  gilded?: string;
  /** part whose window bands wrap every corner without breaks */
  wrap?: string;
  /** storeys of solid wall between the body and the glazed band */
  collar?: number;
  /** keep the bespoke builder only while these mapped parts exist */
  needs?: string[];
}

const hotel: Fit = { style: 'hotel', interior: 'hotel', base: 'lobby', warm: 0.85, lit: 0.45, glow: '#ffd7a0', glowMode: 'none', wear: 0.15, mat: 'plaster' };
const hx = (x: Record<string, XValue> = {}) => ({ form: 'coffer', relief: 0.7, core: 0, crown: 4, ac: 0, canopy: 6, ends: false, rear: false, ...x });
const stone: Fit = { arcade: 0 };

export const HEROES: Record<string, Hero> = {
  // The Ritz-Carlton, Millenia Singapore (Kevin Roche, 1996)
  w46594815: {
    needs: ['w326926564', 'w591619207'],
    fit: { ...hotel, ...stone, mat: 'stone', floor: 3.75, gf: 6, bay: 4.4, pattern: 'punched', win: [0.62, 0.58], sill: 0.24, split: [2, 1],
      wall: '#a6a8a9', trim: '#abadae', frame: '#6d665c', glass: '#47505c', accent: '#a89c8a', x: hx({ crown: 7, form: 'strip', relief: 0.3 }) },
  },
  r9964358: {
    needs: ['r9964358'], sign: '#b59a62',
    fit: { ...hotel, ...stone, mat: 'stone', floor: 8, floors: 2, gf: 6, bay: 7.5, pattern: 'grid', win: [0.74, 0.62], sill: 0.16, split: [4, 1],
      wall: '#c9bfae', trim: '#d6cebf', frame: '#5d554a', glass: '#4a5256', accent: '#a8a49b', label: 'THE RITZ-CARLTON', top: 'garden', x: hx({ crown: 0, form: 'strip' }) },
  },
  w46594816: {
    needs: ['w741934166', 'w393090402', 'w743776032'], sign: '#c9a55e',
    fit: { ...hotel, ...stone, floor: 3.6, gf: 6.5, bay: 4.2, pattern: 'grid', win: [0.84, 0.7], sill: 0.18, split: [3, 1],
      wall: '#cfccc4', trim: '#d8d6cf', frame: '#4e5560', glass: '#4a5866', accent: '#6f7d68', lit: 0.7, glow: '#8f7550', label: 'MANDARIN ORIENTAL', x: hx({ crown: 7 }) },
  },
  w172373823: {
    needs: ['w172373823'],
    // Named Esplanade Mall in OSM, but this is the Esplanade powerhouse.
    fit: { style: 'clad', base: 'blank', mat: 'stone', floor: 9.5, bay: 6, pattern: 'punched', win: [0.8, 0.65], sill: 0.25, split: [4, 1],
      wall: '#8a726c', trim: '#a3968f', glass: '#8a8b88', roof: '#7f7c76', lit: 0, glowMode: 'none', wear: 0.25, arcade: 0, label: '', top: 'none', x: hx({ crown: 0, canopy: 0, form: 'flat' }) },
  },
  w191650145: {
    // Makansutra Gluttons Bay stall row
    fit: { style: 'ribbon', interior: 'food', base: 'shops', mat: 'timber', pattern: 'grid', win: [0.85, 0.7], sill: 0.05, wall: '#6e6258', trim: '#b9a283', frame: '#3a3632', lit: 0.85, warm: 0.9, wear: 0.15, arcade: 0, x: hx({ crown: 0, canopy: 1.5, form: 'strip', relief: 0.3 }) },
  },
  w184297025: {
    needs: ['w406900561'],
    fit: { ...hotel, ...stone, mat: 'timber', floor: 3.8, gf: 5.8, bay: 4.2, pattern: 'balcony', win: [0.92, 0.8], sill: 0.12, wall: '#7a4f3e', trim: '#b9b5ad', frame: '#6b7074',
      glass: '#56636a', accent: '#8f9396', label: 'THE FULLERTON BAY HOTEL', glowMode: 'none', top: 'pool', x: hx({ crown: 0, form: 'ledge', relief: 1.4, canopy: 0 }) },
  },
  w986973996: {
    needs: ['w172915339'],
    fit: { floor: 6, floors: 1, pattern: 'ribbon', win: [0.97, 0.5], sill: 0.22, wall: '#d4d3ce', trim: '#d8d7d2', lit: 0.7, warm: 0.8, glowMode: 'soffit', wear: 0.15, top: 'none', mat: 'plaster', x: hx({ crown: 0, form: 'ledge', canopy: 0 }) },
  },
  w407926380: {
    needs: ['w407926380'],
    fit: { ...stone, pattern: 'blank', mat: 'plaster', wall: '#d4d3ce', trim: '#d8d7d2', wear: 0.15, base: 'plain', glowMode: 'none', x: hx({ crown: 0, canopy: 0, form: 'flat' }) },
  },
  w742205653: {
    needs: ['w742205656', 'w742205661'], sign: '#8a6238',
    fit: { ...hotel, ...stone, mat: 'plaster', wear: 0, floor: 3.6, bay: 4.5, pattern: 'grid', win: [0.84, 0.7], sill: 0.2, split: [2, 1], wall: '#d2cfc6', trim: '#d8d5cc', frame: '#5a5650', glass: '#4a4c4e',
      label: 'PARKROYAL', x: hx({ relief: 1.1, crown: 5, canopy: 0 }) },
  },
  w39487263: {
    cap: '#5a5e63', gilded: 'w172364975', wrap: 'w172364974', collar: 2,
    fit: { style: 'hotel', mat: 'metal', interior: 'hotel', pattern: 'grid', floor: 3.1, bay: 4, win: [0.74, 0.52], sill: 0.24, split: [2, 1],
      wall: '#cfcdc6', trim: '#d6d4cd', accent: '#2c3440', frame: '#57585a', glass: '#454c54', wear: 0.12, lit: 0.45, warm: 0.95, glowMode: 'none', label: '', x: hx({ relief: 0.8, crown: 3, canopy: 0, deckBand: 2 }) },
    parts: { w172364974: { interior: 'office', pattern: 'bands', bay: 4.5, floor: 3.9, win: [0.98, 0.46], sill: 0.27, split: [3, 1], lit: 0.25, warm: 0.4, x: { form: 'flat', relief: 0.15, crown: 10, deckBand: 0 } },
      w172364973: { x: { deckBand: 0, crown: 4 } } },
  },
  w171999325: {
    sign: '#c8322c',
    fit: { style: 'brutalist', mat: 'concrete', interior: 'office', pattern: 'blank', floor: 3.8, bay: 4.5, win: [0.98, 0.5], sill: 0.26, split: [3, 1],
      wall: '#b3a898', trim: '#bcb2a2', frame: '#4d4b48', glass: '#424a52', wear: 0.25, lit: 0.15, warm: 0.4, label: 'OCBC Bank', glowMode: 'none',
      x: hx({ form: 'ledge', relief: 0.5, crown: 8, canopy: 0 }) },
    parts: Object.fromEntries([
      ...['w325793729', 'w335167802', 'w460431821', 'w460431822', 'w460431823', 'w460431824'].map((id) => [id, { pattern: 'ribbon', x: { crown: 0, form: 'ledge' } } as Fit]),
      ...['w407705487', 'w407705497', 'w407705501'].map((id) => [id, { pattern: 'ribbon', wall: '#8d877d', trim: '#9a948a', win: [0.97, 0.45], x: { crown: 2, form: 'ledge' } } as Fit]),
    ]),
  },
  w155987124: {
    sign: '#eeeeea', signOn: 'w393090482', signFace: 167,
    fit: { ...hotel, floor: 3.6, bay: 3.8, pattern: 'grid', win: [0.86, 0.64], sill: 0.2, split: [2, 1], wall: '#d2cfc6', trim: '#dad8d1', frame: '#5a5650', glass: '#4b5058',
      glow: '#b08c5c', glowMode: 'none', label: 'PAN PACIFIC', x: hx({ relief: 0.9, crown: 3, segments: 12, form: 'coffer' }) },
    parts: { w393090482: { top: 'none', x: { crown: 4, segments: 0, core: 0 } }, w393090400: { x: { crown: 0, segments: 0 } }, w393090488: { x: { crown: 0, segments: 12 } } },
  },
  w126520582: {
    fit: { style: 'brutalist', mat: 'concrete', pattern: 'punched', floor: 4, bay: 3, win: [0.5, 0.45], sill: 0.3, split: [1, 1], wall: '#a9adb0', trim: '#b5b9bb',
      frame: '#55595c', glass: '#3f464c', wear: 0.25, lit: 0.1, warm: 0.3, label: '', x: hx({ form: 'coffer', relief: 0.5, crown: 6, slots: 6, ends: true, core: 0.1, canopy: 0 }) },
  },
  w46595138: {
    sign: '#d8402e',
    fit: { ...hotel, mat: 'stone', floor: 3.5, bay: 4, pattern: 'punched', win: [0.62, 0.62], sill: 0.2, split: [2, 1], wall: '#c8b597', trim: '#d2c3a8', frame: '#5a4e40', glass: '#474b50',
      glow: '#b08a55', label: 'CONRAD', x: hx({ form: 'strip', relief: 0.4, crown: 5 }) },
    parts: { w460264270: { pattern: 'mullion', glass: '#3e4c58', wall: '#4a4d50', trim: '#b8a98f', x: { form: 'flat', crown: 0 } } },
  },
  w46594832: {
    fit: { style: 'fins', mat: 'tile', pattern: 'vertical', bay: 1.8, win: [0.66, 0.94], sill: 0.03, split: [1, 1], wall: '#cfcdc7', trim: '#d6d4ce', glass: '#444c52', wear: 0.35,
      x: hx({ form: 'fin', relief: 0.7, crown: 4, segments: 9, canopy: 0 }) },
  },
  w44414529: {
    fit: { ...hotel, style: 'brutalist', mat: 'concrete', pattern: 'grid', bay: 4.2, win: [0.7, 0.6], sill: 0.22, wall: '#c2ae90', trim: '#cdbb9f', glass: '#4a4440', wear: 0.3,
      label: 'CARLTON', x: hx({ form: 'hood', relief: 0.9, core: 0, crown: 6 }) },
  },
  w334127049: {
    sign: '#d8d4ca',
    fit: { ...hotel, pattern: 'grid', bay: 4.2, win: [0.88, 0.58], sill: 0.24, wall: '#d2d0ca', trim: '#d8d6d0', glass: '#41464c', roofline: 'mansard', roofH: 6, roofMat: 'metal', roof: '#4f7d72',
      label: 'PENINSULA', glowMode: 'none', wear: 0.3, x: hx({ relief: 0.8, crown: 3.5 }) },
  },
  w44414530: {
    fit: { ...hotel, pattern: 'grid', bay: 4, win: [0.8, 0.6], sill: 0.22, wall: '#cbc7bd', trim: '#d4d0c7', glass: '#444a50', label: 'EXCELSIOR', glowMode: 'none', wear: 0.3, x: hx({ relief: 0.7, deckBand: 2 }) },
  },
  w117041257: {
    fit: { style: 'fins', mat: 'concrete', pattern: 'vertical', bay: 1.7, win: [0.7, 0.94], sill: 0.03, split: [1, 1], wall: '#c9c1b0', trim: '#d1cab9', glass: '#3f4246', label: '', glowMode: 'none',
      x: hx({ form: 'fin', relief: 0.8, crown: 7, canopy: 0, slots: 14 }) },
  },
  w103110146: {
    fit: { ...hotel, pattern: 'grid', win: [0.8, 0.62], sill: 0.2, wall: '#d0cdc6', trim: '#d8d6d0', glass: '#46505a', label: 'PULLMAN', x: hx({ relief: 0.7 }) },
  },
};

export const heroOf = (id: string): Hero | undefined => HEROES[id];

/** Merge a hero's curated defaults over the generic ones. */
export function applyHero(src: SrcBuilding, o: Override, p: Partial<Params>) {
  const h = HEROES[src.id]; if (!h) return p;
  const { x, ...rest } = h.fit;
  const trim = p.trim;
  Object.assign(p, rest);
  if (o.style) p.style = o.style;
  if (o.wall) p.trim = trim;
  p.x = { ...p.x, ...x };
  if (o.pattern && o.pattern !== h.fit.pattern && o.x?.form === undefined) p.x.form = 'auto';
  return p;
}

/** Curated colours outrank OSM tints, and parts get their own refinements. Fitted fields always win. */
export function adjustHero(part: Part, src: SrcBuilding, o: Override) {
  // Bespoke heroes dress their own ground walls.
  if (HEROES[src.id]?.needs && o.x?.wallDress === undefined) part.p.x.wallDress = 0;
  const h = HEROES[src.id]; if (!h) return;
  const po = o.parts?.[part.id] ?? {};
  const own = h.parts?.[part.id];
  const p = part.p as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...Object.fromEntries(['wall', 'roof', 'glowMode'].filter((k) => (h.fit as Record<string, unknown>)[k] !== undefined).map((k) => [k, (h.fit as Record<string, unknown>)[k]])), ...own };
  if (part.top < src.h * 0.8 && merged.glowMode === 'crown' && !own?.glowMode) delete merged.glowMode;
  for (const k in merged) if (k !== 'x' && (po as Record<string, unknown>)[k] === undefined && (o as Record<string, unknown>)[k] === undefined) p[k] = merged[k];
  for (const k in own?.x ?? {}) if (po.x?.[k] === undefined && o.x?.[k] === undefined) part.p.x[k] = own!.x![k];
}
