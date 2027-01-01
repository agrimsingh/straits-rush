/** Material roles understood by the kart uber shader. Pure data. */

export const PATTERN = {
  plain: 0, paint: 1, metal: 2, brushed: 3, carbon: 4, rubber: 5, leather: 6, stitched: 7, pleated: 8, wood: 9, planks: 10,
  fabric: 11, sail: 12, tread: 13, knobby: 14, sidewall: 15, lens: 16, lightbar: 17, grille: 18, hazard: 19, roundel: 20, badge: 21,
  rope: 22, mesh: 23, perforated: 24, disc: 25, screen: 26, worn: 27, glass: 28, blur: 29, shift: 30, spangle: 31, industrial: 32, rimfar: 33, heat: 34,
} as const;
export type Pattern = keyof typeof PATTERN;

/** Livery slot that tints the role. `fixed` keeps the role colour. */
export type Slot = 'fixed' | 'primary' | 'secondary' | 'trim';
export const SLOT: Record<Slot, number> = { fixed: 0, primary: 1, secondary: 2, trim: 3 };
/** What drives emission. */
export type Emit = 'none' | 'head' | 'tail' | 'always' | 'boost' | 'aux';
export const EMIT: Record<Emit, number> = { none: 0, head: 1, tail: 2, always: 3, boost: 4, aux: 5 };

export interface SurfaceDef {
  /** sRGB hex or css colour. With a livery slot this multiplies the livery colour. */
  color?: string | number;
  slot?: Slot;
  roughness?: number;
  metalness?: number;
  /** 0..1, LOD 0 only. */
  clearcoat?: number;
  pattern?: Pattern;
  emit?: Emit;
  /** Emission strength multiplier (0..4). */
  glow?: number;
  /** 0..1 opacity for transparent roles (glass). */
  opacity?: number;
}

const paint = (slot: Slot, o: SurfaceDef = {}): SurfaceDef => ({ color: '#ffffff', slot, roughness: 0.5, metalness: 0, clearcoat: 1, pattern: 'paint', ...o });

export const ROLES = {
  /** Colour-shift pearl in the livery colours. */
  primaryShift: { color: '#ffffff', slot: 'primary', roughness: 0.25, metalness: 0.6, clearcoat: 1, pattern: 'shift' },
  secondaryShift: { color: '#ffffff', slot: 'secondary', roughness: 0.25, metalness: 0.6, clearcoat: 1, pattern: 'shift' },
  trimShift: { color: '#ffffff', slot: 'trim', roughness: 0.25, metalness: 0.6, clearcoat: 1, pattern: 'shift' },
  /** Industrial enamel with light wear low on the panels. */
  primaryIndustrial: { color: '#ffffff', slot: 'primary', roughness: 0.36, metalness: 0.2, clearcoat: 0.35, pattern: 'industrial' },
  secondaryIndustrial: { color: '#ffffff', slot: 'secondary', roughness: 0.36, metalness: 0.2, clearcoat: 0.35, pattern: 'industrial' },
  trimIndustrial: { color: '#ffffff', slot: 'trim', roughness: 0.36, metalness: 0.2, clearcoat: 0.35, pattern: 'industrial' },
  galvanised: { color: '#a9adb0', roughness: 0.42, metalness: 1, pattern: 'spangle' },
  /** Gloss clearcoat paint in the livery colours; non-metallic base. */
  primary: paint('primary', { roughness: 0.42 }),
  secondary: paint('secondary', { roughness: 0.42 }),
  trim: paint('trim', { roughness: 0.42 }),
  /** Explicitly metallic flake paint. */
  primaryMetallic: paint('primary', { roughness: 0.4, metalness: 0.4 }),
  secondaryMetallic: paint('secondary', { roughness: 0.4, metalness: 0.4 }),
  /** Solid (non-metallic) enamel. */
  primarySolid: paint('primary', { metalness: 0, roughness: 0.45 }),
  secondarySolid: paint('secondary', { metalness: 0, roughness: 0.45 }),
  trimSolid: paint('trim', { metalness: 0, roughness: 0.45 }),
  /** Satin and matte finishes. */
  primarySatin: paint('primary', { roughness: 0.42, metalness: 0.35, clearcoat: 0.25 }),
  secondarySatin: paint('secondary', { roughness: 0.42, metalness: 0.35, clearcoat: 0.25 }),
  primaryMatte: paint('primary', { roughness: 0.62, metalness: 0.05, clearcoat: 0 }),
  secondaryMatte: paint('secondary', { roughness: 0.62, metalness: 0.05, clearcoat: 0 }),
  /** Scuffed industrial paint. */
  primaryWorn: paint('primary', { roughness: 0.5, metalness: 0.1, clearcoat: 0.15, pattern: 'worn' }),
  secondaryWorn: paint('secondary', { roughness: 0.5, metalness: 0.1, clearcoat: 0.15, pattern: 'worn' }),
  /** Anodised or plated metal in the trim colour. */
  trimMetal: { color: '#ffffff', slot: 'trim', roughness: 0.24, metalness: 1, pattern: 'metal' },

  chrome: { color: '#e4e6e8', roughness: 0.06, metalness: 1, pattern: 'metal' },
  aluminium: { color: '#c4c7ca', roughness: 0.32, metalness: 1, pattern: 'brushed' },
  steel: { color: '#9a9da1', roughness: 0.38, metalness: 1, pattern: 'metal' },
  gunmetal: { color: '#55585d', roughness: 0.36, metalness: 1, pattern: 'metal' },
  castMetal: { color: '#3c3d40', roughness: 0.55, metalness: 0.85, pattern: 'rubber' },
  brass: { color: '#c9a25a', roughness: 0.26, metalness: 1, pattern: 'metal' },
  copper: { color: '#c27a55', roughness: 0.3, metalness: 1, pattern: 'metal' },
  /** Steel with violet-to-straw heat tint along v (0..1). */
  heatTint: { color: '#c8c2bc', roughness: 0.28, metalness: 1, pattern: 'heat' },
  exhaust: { color: '#8d7f78', roughness: 0.34, metalness: 1, pattern: 'brushed' },
  /** Brake disc; uv -1..1. */
  rotor: { color: '#8b8b8c', roughness: 0.4, metalness: 1, pattern: 'disc' },
  caliper: { color: '#b3202a', roughness: 0.35, metalness: 0.2, clearcoat: 0.6, pattern: 'paint' },

  carbon: { color: '#2a2c30', roughness: 0.4, metalness: 0.3, clearcoat: 1, pattern: 'carbon' },
  carbonMatte: { color: '#2a2c30', roughness: 0.5, metalness: 0.25, clearcoat: 0.2, pattern: 'carbon' },
  plastic: { color: '#1f2022', roughness: 0.55, pattern: 'rubber' },
  plasticGloss: { color: '#141517', roughness: 0.25, clearcoat: 0.8, pattern: 'metal' },
  rubber: { color: '#1d1d1e', roughness: 0.82, pattern: 'rubber' },
  /** Tyre tread. u = metres around, v = -1..1 across the tread. */
  tread: { color: '#2b2b2c', roughness: 0.72, pattern: 'tread' },
  knobby: { color: '#232324', roughness: 0.85, pattern: 'knobby' },
  slick: { color: '#232324', roughness: 0.7, pattern: 'rubber' },
  /** u = metres around, v = 0..1 from bead to shoulder. */
  sidewall: { color: '#232324', roughness: 0.68, pattern: 'sidewall' },
  /** Shadowed cavity interiors. */
  void: { color: '#0b0b0c', roughness: 0.9 },

  leather: { color: '#5a3622', roughness: 0.4, clearcoat: 0.3, pattern: 'leather' },
  /** Leather with a stitched seam along v = 0 (u along the seam, metres). */
  stitched: { color: '#5a3622', roughness: 0.4, clearcoat: 0.3, pattern: 'stitched' },
  /** Fluted leather; channels run along u, repeating every 5 cm in v. */
  pleated: { color: '#5a3622', roughness: 0.4, clearcoat: 0.3, pattern: 'pleated' },
  fabric: { color: '#3a3d40', roughness: 0.92, pattern: 'fabric' },
  /** Breathable sports mesh. */
  mesh: { color: '#2c2e31', roughness: 0.9, pattern: 'mesh' },
  rope: { color: '#b9a37c', roughness: 0.9, pattern: 'rope' },
  /** Varnished wood; grain along u. */
  wood: { color: '#8a5530', roughness: 0.45, clearcoat: 0.8, pattern: 'wood' },
  /** Wood planks 9 cm wide running along u. */
  planks: { color: '#8a5530', roughness: 0.5, clearcoat: 0.5, pattern: 'planks' },
  rawWood: { color: '#9a7a58', roughness: 0.8, pattern: 'wood' },

  grille: { color: '#26282b', roughness: 0.5, metalness: 0.6, pattern: 'grille' },
  perforated: { color: '#b9bcc0', roughness: 0.35, metalness: 1, pattern: 'perforated' },
  /** Diagonal hazard stripes. */
  hazard: { color: '#d9a514', roughness: 0.45, clearcoat: 0.3, pattern: 'hazard' },
  sail: { color: '#ffffff', slot: 'primary', roughness: 0.7, pattern: 'sail' },

  /** Lamp lens with prism facets; uv -1..1 across the lamp. */
  headlamp: { color: '#ffe6c4', roughness: 0.08, metalness: 0.5, clearcoat: 1, pattern: 'lens', emit: 'head', glow: 1 },
  /** Tail light strip; u along the strip, v across 0..1. */
  taillamp: { color: '#ff0000', roughness: 0.15, clearcoat: 1, pattern: 'lightbar', emit: 'tail', glow: 1 },
  tailLens: { color: '#ff0000', roughness: 0.12, clearcoat: 1, pattern: 'lens', emit: 'tail', glow: 1 },
  amber: { color: '#ff8a10', roughness: 0.15, clearcoat: 1, pattern: 'lightbar', emit: 'always', glow: 0.25 },
  /** Plain glowing strip (LED). */
  led: { color: '#fff4e6', roughness: 0.2, clearcoat: 1, emit: 'head', glow: 1 },
  /** Glows with boost. */
  boostGlow: { color: '#ff7a2a', roughness: 0.4, emit: 'boost', glow: 1 },
  /** Instrument screen; uv 0..1. */
  screen: { color: '#0fa3a0', roughness: 0.1, clearcoat: 1, pattern: 'screen', emit: 'always', glow: 0.6 },
  /** Opaque smoked glass. */
  tint: { color: '#101418', roughness: 0.06, metalness: 0.6, clearcoat: 1, pattern: 'plain' },
  /** Transparent glass (adds one draw at LOD 0-1; opaque tint at LOD 2). */
  glass: { color: '#8fa3ad', roughness: 0.05, pattern: 'glass', opacity: 0.3 },

  /** Race number (opts.number) on a roundel; uv 0..1, outside the circle is cut away at LOD 0-1. */
  roundel: { color: '#e6e0d2', roughness: 0.35, clearcoat: 0.8, pattern: 'roundel' },
  /** League badge; uv 0..1, cut to shape. */
  badge: { color: '#12343d', roughness: 0.3, metalness: 0.3, clearcoat: 1, pattern: 'badge' },
} satisfies Record<string, SurfaceDef>;

export type Role = keyof typeof ROLES;
/** A named role or a custom surface (optionally based on a role). */
export type MaterialRef = Role | (SurfaceDef & { base?: Role });

export function resolveRole(m: MaterialRef): SurfaceDef {
  if (typeof m === 'string') {
    const r = ROLES[m];
    if (!r) throw new Error(`kart kit: unknown material role '${m}'`);
    return r;
  }
  return m.base ? { ...ROLES[m.base], ...m } : m;
}
