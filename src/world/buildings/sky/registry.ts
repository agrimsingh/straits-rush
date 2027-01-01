import type { BuildCtx, Kit } from '../core/kit';
import type { Sink } from '../core/sink';
import type { Building, GroundPlan, Part } from '../core/types';
import type { FarRow, HorizonSector, TowerModel } from './api';

const load = <T>(mods: Record<string, { default?: T }>) => Object.keys(mods).sort().map((k) => mods[k].default).filter((m): m is T => !!m);

const TOWERS = new Map<string, TowerModel>();
for (const m of load(import.meta.glob<{ default?: TowerModel }>('./towers/*.ts', { eager: true }))) for (const id of m.ids) TOWERS.set(id, m);
const SECTORS = load(import.meta.glob<{ default?: HorizonSector }>('./horizon/*.ts', { eager: true }));

export const hasTower = (id: string) => TOWERS.has(id);

/** The kit to draw `parts` with: the fitted model of this building, or `kit` itself. */
export function towerKit(b: Building, kit: Kit): Kit {
  const m = TOWERS.get(b.id);
  if (!m) return kit;
  const build = (ctx: BuildCtx) => m.build(ctx, () => kit.build(ctx));
  return { ...kit, build, customFar: true, deriveFar: false, autoRelief: m.autoRelief ?? false };
}

export const towerPlan = (b: Building, part: Part): GroundPlan | undefined => TOWERS.get(b.id)?.plan?.(b, part);

/** Splits rows between sectors and the generic generator. */
export function sectorRows(rows: FarRow[]): { rest: FarRow[]; own: [HorizonSector, FarRow[]][] } {
  if (!SECTORS.length) return { rest: rows, own: [] };
  const rest: FarRow[] = [], own = SECTORS.map((s): [HorizonSector, FarRow[]] => [s, []]);
  for (const r of rows) { const o = own.find(([s]) => s.owns(r)); (o ? o[1] : rest).push(r); }
  return { rest, own: own.filter((o) => o[1].length) };
}

export function drawSectors(g: Sink, own: [HorizonSector, FarRow[]][], ground: number) {
  for (const [s, rows] of own) {
    const m = g.mark(); g.groundY = ground;
    try { s.build(g, rows); } catch (e) { g.rollback(m); console.warn('[buildings] horizon sector failed', e); }
  }
}
