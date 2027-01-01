import type { FacadeSpec } from './facade';
import type { Rng } from './geom';
import type { Frame, Sink } from './sink';
import type { Building, Frontage, GroundPlan, KitId, Knob, Lod, Override, Params, Part, SrcBuilding, Vec2 } from './types';

/** A flat roof area handed to the rooftop layer. */
export interface RoofRegion {
  poly: Vec2[]; holes: Vec2[][];
  /** absolute Y of the deck */
  y: number;
  /** height of surrounding parapet above y (0 = open edge) */
  parapet: number;
  part: Part;
  /** outlines occupied by taller parts or kit features; keep dressing out */
  blocked: Vec2[][];
  /** force a dressing kind for this region */
  kind?: Params['top'];
}

export interface BuildCtx {
  b: Building;
  lod: Lod;
  g: Sink;
  rng: Rng;
  /** budget hint: 1 normal, lower in very dense tiles. Scale optional detail with it. */
  detail: number;
  /** Parts assigned to this kit. At most one of them has its own ground plan (ctx.plan). */
  parts: Part[];
  plan: GroundPlan;
  frontages: Frontage[]; // only those on ctx.parts
  /** Register a facade derived from params (cached per spec equality is up to you). */
  spec(p: Params, over?: Partial<FacadeSpec>): number;
  /** Hand a flat roof to the rooftop layer. */
  addRoof(r: RoofRegion): void;
  /** Suppress the storefront layer for one frontage (you draw it yourself, keeping infill roles). */
  ownFrontage(f: Frontage): void;
  /** Absolute Y below which geometry should extend so the base never floats. */
  skirtY: number;
  /** First sink index of the host kit's geometry in this ctx. */
  hostFrom?: number;
  /** True while the close tier is being built (LOD0 only). Emit into it with closeOnly/closeSwap from core/detail. */
  close?: boolean;
}

export interface Kit {
  id: KitId;
  styles: readonly string[];
  knobs?: Record<string, Knob>;
  /**
   * Default params for a building. `hint` holds an override's fields (notably style); core applies
   * the override afterwards, so honour hint.style when choosing per-style defaults.
   * `h` is the resolved height. Must be deterministic and cheap.
   */
  defaults(src: SrcBuilding, h: number, rng: Rng, hint: Override): Partial<Params>;
  /** Per-part adjustment after defaults (e.g. ground podium of a tower gets another kit). Return a kit to redelegate. */
  partKit?(part: { area: number; base: number; top: number; index: number; count: number; maxTop: number }, src: SrcBuilding): KitId | null;
  /** Called on each resolved part after core has fitted floors, to realign its storey stack or top. Runs before covers are computed. */
  adjust?(part: Part, src: SrcBuilding, o: Override): void;
  /** Ground floor layout. Omit to use the core default. */
  plan?(b: Building, part: Part): GroundPlan;
  /** Set true to draw LOD2 yourself; otherwise core draws a matching simplified mass. */
  customFar?: boolean;
  /** Towers' LOD2 reduced by core from this kit's LOD1 output. Default: on without customFar and for glass, condo and concrete. Set false to always draw `customFar`. */
  deriveFar?: boolean;
  /** True when the kit hand-authors this building; core then leaves its colours, glow and object identity alone. */
  curated?(b: Building): boolean;
  /** Set false when the kit models its own close relief; core then adds none to this kit's flat facades. */
  autoRelief?: boolean;
  build(ctx: BuildCtx): void;
}

/** Knobs a shared layer reads from Params.x. */
interface Layer { knobs?: Record<string, Knob> }
export interface RooftopLayer extends Layer {
  /** `all` holds every deck registered in this ctx. */
  build(ctx: BuildCtx, r: RoofRegion, all?: RoofRegion[]): void;
}
export interface StorefrontLayer extends Layer {
  /** `f` frontage, `fr` frame on the recessed plane: s in [0, f.width], h = 0 at floorY. */
  build(ctx: BuildCtx, f: Frontage, fr: Frame, part: Part): void;
  /** Optional: one-off preparation per building in this ctx. */
  begin?(ctx: BuildCtx): void;
  /** Optional: true when this front is cheap enough at LOD1 to keep even on long frontages. */
  keepMid?(ctx: BuildCtx, part: Part): boolean;
}

export const defineKit = (k: Kit) => k;
