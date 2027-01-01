// Look of the Raffles City cluster, read by the bake.
import type { Hex } from './kit';

export interface Look {
  /** Aluminium cladding. */
  clad: Hex; metal: number; rough: number;
  /** Cladding inside the coffers. */
  inner: Hex;
  glass: Hex; reflect: number;
  /** Coffer depth in metres. */
  depth: number;
  /** Amber light in every coffer. */
  amber: Hex; coffer: number;
  /** Night light on the outer cladding. */
  body: Hex; bodyK: number;
  /** Share and strength of lit hotel rooms. */
  share: number; room: number; kelvin: number;
  /** Office tower. */
  band: Hex; officeGlass: Hex; officeShare: number; officeRoom: number; crown: Hex;
  /** Crown restaurant. */
  crownGlass: Hex; crownLit: number;
  /** Distant coffers, drawn as filtered cells. `farRoom` and `farFill` are averaged over the whole cell. */
  farClad: Hex; farWall: number; farRoom: number;
  /** Share of the storey the lit soffit covers at mid distance. */
  drop: number; jamb: number; farGlass: Hex; farPier: number; farPitch: number; spandrel: number;
  /** Colour of lit rooms. */
  lamp: Hex; lampHi: Hex; lampLo: Hex; lampW: number; farShare: number; officeK: number;
  /** How unevenly lit rooms spread over the facade, and the dimmest lit room. */
  clump: number; dim: number; farK: number;
  /** How far drawn curtains narrow some lit rooms, 0..1. */
  curtain: number;
  /** Fairmont's lit share relative to the Swissôtel. */
  fairShare: number;
  /** Row of lamps in the crown: strength, height in metres and share of bays lit. */
  crownRow: number; crownH: number; crownShare: number;
  /** Office floors: bays per run, share of runs lit on a lit floor, and how far neighbouring floors switch together. */
  officeRun: number; officeFill: number; officeGroup: number;
  /** Fill in every distant coffer, standing in for light on the cladding, and its colour temperature. */
  farFill: number; farFillK: number;
  /** Clumping of distant rooms, and how strongly they keep apart from lit neighbours. */
  farClump: number; farApart: number;
  /** Night light on the plain cladding of the distant model. */
  farBody: number;
}

// Night look fitted to 2023–2026 photos: about 30% of rooms lit, dim crown glass with one row of lamps, neutral office light.
export const LOOK: Look = {
  clad: '#dcdfe3', metal: 0.1, rough: 0.45,
  inner: '#a6a9ad',
  glass: '#363a3e', reflect: 0.3,
  depth: 1.3,
  amber: '#f8e0c6', coffer: 0.09,
  body: '#f2eee8', bodyK: 0.01,
  share: 0.32, room: 0.72, kelvin: 2900, lamp: '#ffd6a0', lampHi: '#ffe8cc', lampLo: '#ffc488', lampW: 0.35, clump: 0.8, dim: 0.4,
  band: '#d6d8da', officeGlass: '#2c3034', officeShare: 0.26, officeRoom: 1.6, officeK: 5000, crown: '#7c7e80',
  crownGlass: '#4a5c74', crownLit: 0.05,
  farClad: '#eaecf0', farWall: 0.28, farPier: 0.22, farGlass: '#24272a', farPitch: 1.5, farRoom: 0.58, farShare: 0.3, farK: 3600,
  drop: 0.4, jamb: 0.5, spandrel: 1.2,
  curtain: 0.35, fairShare: 0.9, crownRow: 1.0, crownH: 1.5, crownShare: 0.8, officeRun: 3, officeFill: 0.62, officeGroup: 0.3, farFill: 0.11,
  farFillK: 5600, farClump: 0.2, farApart: 0.45, farBody: 0.02,
};
