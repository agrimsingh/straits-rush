/** Tolerant wrapper around the public API for callers that reach vegetation through the service. */
import * as api from '../api';
import { isSpecies } from '../core/catalog';
import { noteLandscaping } from './stretch';
import type { Clearance, Frame, PlantingDecl, PlantSpec, ResolvedPlant, VegHandle, XZ, XYZ } from '../core/api';

export type FramedDecl = PlantingDecl & { frame?: Frame };
export type VegetationService = Omit<typeof api, 'plantDecl'> & {
  plantDecl(d: FramedDecl): VegHandle;
  /** Renderer counters, or null while nothing is drawn. */
  stats?: () => unknown;
  /** Re-evaluate terrain under vegetation. */
  reseat?: () => void;
  setVisible?: (on: boolean) => void;
  /** Multiplier on the triangle budget, used by adaptive quality. */
  setBudgetScale?: (k: number) => void;
};

const NONE: VegHandle = { remove() {} };
const warned = new Set<string>();
function known(s: unknown): boolean {
  if (typeof s === 'string' && (isSpecies(s) || Object.prototype.hasOwnProperty.call(api.MIXES, s))) return true;
  const k = String(s);
  if (!warned.has(k)) { warned.add(k); console.warn(`[vegetation] unknown species "${k}" skipped`); }
  return false;
}
const validFrame = (f?: Frame): f is Frame => !!f && Array.isArray(f.origin) && f.origin.length >= 3;

function keep(list: ResolvedPlant[]): VegHandle {
  const ok = list.filter((p) => Number.isFinite(p.x + p.y + p.z));
  if (!ok.length) return NONE;
  api.registry.plants.add(ok); api.registry.version++;
  return { remove: () => { if (api.registry.plants.delete(ok)) api.registry.version++; } };
}
function specs(list: readonly PlantSpec[], f?: Frame): ResolvedPlant[] {
  const out: ResolvedPlant[] = [];
  for (const p of list) {
    if (!p?.position || !known(p.species)) continue;
    out.push(api.resolvePlant(f ? { ...p, position: api.toWorld(p.position, f), heading: p.heading === undefined ? undefined : p.heading + (f.rotationY ?? 0) } : p));
  }
  return out;
}

/** Express a framed declaration in world coordinates. */
export function declToWorld(d: FramedDecl): PlantingDecl {
  const f = d.frame;
  if (!validFrame(f)) return d;
  const P = (p: XYZ) => api.toWorld(p, f);
  const R = (r: readonly XZ[]) => r.map(([x, z]): XZ => { const w = P([x, 0, z]); return [w[0], w[2]]; });
  const Y = (y: number) => y + f.origin[1];
  const rot = f.rotationY ?? 0;
  return {
    plants: d.plants?.filter((p) => p?.position).map((p) => ({ ...p, position: P(p.position), heading: p.heading === undefined ? undefined : p.heading + rot })),
    lines: d.lines?.filter((l) => l?.points).map((l) => ({ ...l, points: l.points.map(P) })),
    fills: d.fills?.filter((l) => l?.polygon).map((l) => ({ ...l, polygon: R(l.polygon), y: Y(l.y ?? 0), opts: l.opts?.holes ? { ...l.opts, holes: l.opts.holes.map(R) } : l.opts })),
    lawns: d.lawns?.filter((l) => l?.polygon).map((l) => ({ ...l, polygon: R(l.polygon), y: Y(l.y ?? 0) })),
    clearances: d.clearances?.filter(Boolean).map((c): Clearance => ({
      ...c,
      polygon: c.polygon && R(c.polygon),
      corridor: c.corridor?.map((p) => (p.length === 3 ? P(p) : R([p as XZ])[0])),
      yMin: c.yMin === undefined ? undefined : Y(c.yMin),
      yMax: c.yMax === undefined ? undefined : Y(c.yMax),
    })),
  };
}

export function safeDecl(decl: FramedDecl): VegHandle {
  if (!decl || typeof decl !== 'object') return NONE;
  try {
    const d = declToWorld(decl);
    const out = specs(d.plants ?? []);
    for (const l of d.lines ?? []) if (l?.points && known(l.species)) for (const p of api.lineOf(l.species, l.points, l.opts)) out.push(p);
    for (const f of d.fills ?? []) if (f?.polygon && known(f.species)) for (const p of api.fillOf(f.species, f.polygon, f.y, f.opts)) out.push(p);
    if (d.clearances?.length && out.length) noteLandscaping(d.clearances, out);
    const hs = [keep(out)];
    for (const l of d.lawns ?? []) if (l?.polygon) hs.push(api.addLawn(l));
    for (const c of d.clearances ?? []) if (c) hs.push(api.addClearance(c));
    return { remove: () => hs.forEach((h) => h.remove()) };
  } catch (e) { console.warn('[vegetation] invalid planting declaration', e); return NONE; }
}

const guard = <A extends unknown[]>(fn: (...a: A) => VegHandle) => (...a: A): VegHandle => {
  try { return fn(...a); } catch (e) { console.warn('[vegetation] invalid call ignored', e); return NONE; }
};

export function createService(): VegetationService {
  return {
    ...api,
    plant: guard((s: PlantSpec | PlantSpec[]) => keep(specs(Array.isArray(s) ? s : [s]))),
    plantIn: guard((f: Frame, s: PlantSpec[]) => keep(specs(s ?? [], f))),
    plantLine: guard((...a: Parameters<typeof api.plantLine>) => (known(a[0]) ? keep(api.lineOf(...a)) : NONE)),
    plantFill: guard((...a: Parameters<typeof api.plantFill>) => (known(a[0]) ? keep(api.fillOf(...a)) : NONE)),
    plantDecl: safeDecl,
    addLawn: guard((l) => (l?.polygon ? api.addLawn(l) : NONE)),
    addClearance: guard((c) => (c ? api.addClearance(c) : NONE)),
  };
}
