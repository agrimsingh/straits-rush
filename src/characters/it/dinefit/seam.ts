/** Seam through which another layer directs the fitted diners of one crowd. */
import type { Object3D } from 'three';
import type { CrowdBuffer, CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { Body, Place, Prop, Terrace } from './data';

/** Offsets in a diner's record that a director may read or change. */
export const AT = {
  x: 0, y: 1, z: 2, /** Facing; the body's +z looks along it. */ yaw: 3, scale: 4, lift: 9,
  /** Head turn, positive to the left. */ look: 10,
  /** Motion share (hundreds) plus half the brightness. */ amp: 14,
  /** Where the hand finds the meal, in body space. */ dish: 16,
  /** 1 stops the eating cycle with the hand at rest. */ pause: 19,
  /** Added to the body's own motion: trunk twist (left), lean (forward), nod (down). */ twist: 24, lean: 25, nod: 26,
  /** Picking at food while the hand is directed. */ gather: 27,
  /** Fixed forearms: lift and sweep of the leading hand, lift of the other. */ raise: 28, sweep: 29, stir: 30,
  /** How far a directed hand is raised (0 picking, 1 at the mouth); add 2 while it carries a morsel. */ pose: 31,
  /** Target of a directed hand in body space, and how much it holds. */ hand: 32, hold: 35,
} as const;

/** What a director decides about one diner. */
export interface Directed {
  /** Body to draw. */ body: number;
  /** Added to the facing. */ turn: number;
  /** Where the meal lies, for a seat dinefit laid none for. */ place?: Place | null;
  /** Index of the dish in front of this diner; -1 for none, undefined for dinefit's choice. */ dish?: number;
  /** Leave out dinefit's dish in the middle of the table. */ bare?: boolean;
}

export interface FitHost {
  bodies: Body[];
  props: Prop[];
  terraces: Terrace[];
  /** Uid of the diner in terrace seat j, counted across all terraces. */
  seatUid(j: number): number;
  /** Whether dinefit seats a diner in terrace seat j now. */
  occupied(j: number, f: CrowdRenderFrame): boolean;
  /** Whether slot i is drawn as a fitted diner. */
  takes(b: CrowdBuffer, i: number, f: CrowdRenderFrame): boolean;
  /** The body this diner wears, chosen now when needed. `table` is the table height. */
  worn(uid: number, x: number, z: number, clip: number, body: number, table: number, y: number, seat: number): number;
  /** The body dinefit would give terrace seat j. */
  wornAt(j: number): number;
  /** The meal dinefit lays for whoever sits here. */
  place(x: number, z: number, y: number, seat: number): Place | null;
  seatPlace(j: number): Place;
  /** Draw dish k this frame; only inside `FitDirector.lay`. `zone` < 0 is the terraces' light. */
  lay(k: number, x: number, y: number, z: number, a: number, s: number, zone: number): void;
}

export interface FitDirector {
  /** Runs before diners are drawn and may append figures past `b.count` until `end`. */
  begin(b: CrowdBuffer, f: CrowdRenderFrame): void;
  end(b: CrowdBuffer): void;
  /** Triangles granted on top of dinefit's budget for the people added. */
  extra(): number;
  /** Whether to seat someone in a terrace seat dinefit left empty. */
  seat(j: number): boolean;
  who(uid: number): Directed | null;
  /** Adjust the record of a drawn diner. */
  drive(uid: number, A: Float32Array, a: number, d: number): void;
  /** Lay more dishes after the diners are drawn. */
  lay(): void;
}

export interface FitLink { host: FitHost | null; director: FitDirector | null }
const links = new WeakMap<Object3D, FitLink>();
export function fitLink(root: Object3D): FitLink {
  let l = links.get(root);
  if (!l) links.set(root, (l = { host: null, director: null }));
  return l;
}
