/** Turns the authored plan into trees and palms, keeping clear of spectators. Pure. */
import type { ResolvedPlant } from '../core/api';
import { SPECIES, type SpeciesId } from '../core/catalog';
import { soilAt, type Area, type Plan, type Side, type Tree } from './plan';

export interface P { x: number; y: number; z: number }
export interface Ground {
  /** World point `e` metres outside the barrier, at road height. */
  at(s: number, side: Side, e: number): P;
  /** Height of the city ground, or null where it is unknown. */
  ground(x: number, z: number, y: number): number | null;
  /** True size of the model drawn, per unit scale and spread. */
  size?(id: SpeciesId, v: number, x: number, z: number): { height: number; crown: number } | null;
}
export interface Person { s: number; side: Side; e: number }
export interface Built { plants: ResolvedPlant[]; trunks: Person[]; moved: number }

/** Offset of the crown's middle from the trunk, in model space. */
const LEAN: Partial<Record<SpeciesId, [number, number][]>> = {
  'hero-spreading-tree': [[-0.61, -1.5], [-2.6, -1.12], [-0.23, -5.27]],
  'yellow-flame': [[1.15, 0.88], [-1.63, -0.18]],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function foot(G: Ground, s: number, side: Side, e: number): P {
  const p = G.at(s, side, e), soil = soilAt(s, side, e);
  if (soil !== null) return { x: p.x, y: p.y + soil, z: p.z };
  const g = G.ground(p.x, p.z, p.y);
  return { x: p.x, y: g !== null && Math.abs(g - p.y) < 1 ? g : p.y, z: p.z };
}

export const inArea = (areas: Area[], s: number, side: Side, e: number) => areas.some((a) => a[2] === side && s >= a[0] && s <= a[1] && e >= a[3] && e <= a[4]);

/** Whether a standing tree gives way to the plan. */
export function yields(plan: Plan, trunks: Person[], id: SpeciesId, { s, side, e }: Person): boolean {
  if (!inArea(plan.clear, s, side, e)) return false;
  return id !== 'young-street-tree' || trunks.some((t) => t.side === side && (t.s - s) ** 2 + (t.e - e) ** 2 < plan.gap ** 2);
}

/** Clearance a trunk keeps from spectators, so that lines of them are not thinned around it. */
export function room(id: SpeciesId, h: number, crown: number) {
  const info = SPECIES[id];
  return (h < 8.5 ? Math.max(0.8, crown * 0.4) : Math.max(0.5, (info.trunk / 2) * (h / info.height) * 2.2) + (crown > 16 ? 0.5 : 0.2)) + 0.35;
}

const NUDGE: [number, number][] = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.6], [1.6, 0], [-1.6, 0], [1.2, 0.6], [-1.2, 0.6], [2.5, 0], [-2.5, 0], [0, 1.2]];

function plantTree(G: Ground, side: Side, [s0, e0, id, v, h, crown, turn, glow]: Tree, people: Person[], out: Built) {
  const r = room(id, h, crown);
  const free = (s: number, e: number) => !people.some((p) => p.side === side && (p.s - s) ** 2 + (p.e - e) ** 2 < r * r);
  const [ds, de] = NUDGE.find(([a, b]) => free(s0 + a, e0 + b)) ?? [0, 0];
  if (ds || de) out.moved++;
  const s = s0 + ds, e = e0 + de, f = foot(G, s, side, e), m = G.size?.(id, v, f.x, f.z) ?? SPECIES[id];
  const scale = clamp(h / m.height, 0.45, 1.6);
  // Turn 0 leans the crown toward the road; positive turns swing it ahead.
  const q = G.at(s, side, e - 1), w = G.at(s + 1, side, e), lean = LEAN[id]?.[v] ?? [1, 0], a = (turn * Math.PI) / 180;
  const dx = (q.x - f.x) * Math.cos(a) + (w.x - f.x) * Math.sin(a), dz = (q.z - f.z) * Math.cos(a) + (w.z - f.z) * Math.sin(a);
  const p: ResolvedPlant = { species: id, x: f.x, y: f.y - 0.08, z: f.z, heading: Math.atan2(lean[1], lean[0]) - Math.atan2(dz, dx), scale, spread: clamp(crown / (m.crown * scale), 0.65, 1.4), variant: v };
  if (glow) p.indoor = glow;
  out.plants.push(p);
  out.trunks.push({ s, side, e });
}

export function build(G: Ground, plan: Plan, people: Person[]): Built {
  const out: Built = { plants: [], trunks: [], moved: 0 };
  for (const t of plan.left) plantTree(G, 1, t, people, out);
  return out;
}
