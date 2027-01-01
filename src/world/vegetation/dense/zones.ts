/**
 * Switches for layout entries marked with a `zone`, such as `grove` and `heritage` on supertree-loop.
 * Light enough for any layer to import.
 *
 *   setDenseZone('grove', true);   // the dense kit plants the grove
 *   setDenseZone('grove', false);  // the grove keeps its own planting
 */
import type { DenseBed, DenseLayout, DensePartName, DenseTree } from './types';

type Choice = boolean | readonly DensePartName[];
const chosen = new Map<string, Choice>();
const listeners = new Set<() => void>();

/**
 * Turn a zone of the track layout on or off, or on for some parts only. `null` restores the default.
 * May be called before or during a race. `?vegdensezones=` in the URL wins over this.
 */
export function setDenseZone(zone: string, on: Choice | null) {
  if (on === null) chosen.delete(zone); else chosen.set(zone, on);
  for (const f of listeners) f();
}
export const onDenseZones = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** `grove,-heritage`, `all` or `none`. */
function fromUrl(raw: URLSearchParams | undefined, zone: string): boolean | undefined {
  const q = raw?.get('vegdensezones');
  if (!q) return undefined;
  let all: boolean | undefined;
  for (const k of q.split(',')) {
    const name = k.replace(/^[-+]/, '');
    if (name === zone) return !k.startsWith('-');
    if (k === 'all' || k === '1') all = true;
    if (k === 'none' || k === '0') all = false;
  }
  return all;
}

/** Whether entries of `zone` are drawn by `part`. Zoned entries are off unless switched on. */
export function denseZoneOn(zone: string, part?: DensePartName, raw?: URLSearchParams, defaults?: Record<string, boolean>): boolean {
  const c = fromUrl(raw, zone) ?? chosen.get(zone) ?? defaults?.[zone] ?? false;
  return typeof c === 'boolean' ? c : part ? c.includes(part) : c.length > 0;
}

export const zonesOf = (l: DenseLayout) => [...new Set([...l.trees, ...l.beds, ...l.clear].flatMap((e) => (e.zone ? [e.zone] : [])))];

/** Rearranges the kit's planting where another layer builds. Lamps and replaced stock plants follow the original. */
export type DenseRearrange = (trees: DenseTree[], beds: DenseBed[]) => { trees: DenseTree[]; beds: DenseBed[] };
let rearrange: DenseRearrange | null = null, rearrangeV = 0;
/** Set before the kit loads, or the kit is rebuilt. Returns the undo. */
export function rearrangeDense(f: DenseRearrange) {
  const set = (v: DenseRearrange | null) => { rearrange = v; rearrangeV++; for (const l of listeners) l(); };
  set(f);
  return () => { if (rearrange === f) set(null); };
}
/** Moves or drops (null) one plant of the authored stands. Set before the kit loads. */
export type StandRearrange = (pos: [number, number, number], height: number, crown: number, tall: boolean) => { pos: [number, number, number]; height: number } | null;
let restage: StandRearrange | null = null;
export function rearrangeStands(f: StandRearrange) { restage = f; return () => { if (restage === f) restage = null; }; }
export const standRearrange = () => restage;

export const denseRearrange = () => rearrange;
export const denseRearrangeVersion = () => rearrangeV;
