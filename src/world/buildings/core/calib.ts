// Photo-calibrated overrides (`overrides/calib-*.json`, written by tools/calib) fill in only where nobody fitted by hand.
import { resolveBuilding } from './resolve';
import type { Kits } from './resolve';
import type { Override, OverrideFile, Pattern, SrcBuilding } from './types';

const calibrated = new WeakSet<Override>();

export const isCalib = (f: OverrideFile) => f.group.startsWith('calib-');

/** Drops calibrated records for every building that a hand-fitted file covers, by id, by site or by a nearby orphaned `at`. */
export function yieldToHand(files: OverrideFile[], list: SrcBuilding[]): OverrideFile[] {
  if (!files.some(isCalib)) return files;
  const taken = new Set<string>(), sites = new Set<string>(), orphans: [number, number][] = [];
  const ids = new Set(list.map((b) => b.id));
  for (const f of files) {
    if (isCalib(f)) continue;
    for (const k in f.sites ?? {}) sites.add(k);
    for (const id in f.buildings) {
      taken.add(id);
      const at = f.buildings[id].at;
      if (at && !ids.has(id)) orphans.push(at);
    }
  }
  if (sites.size || orphans.length) for (const b of list) {
    if ((b.site && sites.has(b.site)) || orphans.some((o) => Math.hypot(b.c[0] - o[0], b.c[1] - o[1]) < 6)) taken.add(b.id);
  }
  return files.map((f) => {
    if (!isCalib(f)) return f;
    const buildings: Record<string, Override> = {};
    for (const id in f.buildings) if (!taken.has(id)) { buildings[id] = f.buildings[id]; calibrated.add(buildings[id]); taken.add(id); }
    return { ...f, buildings };
  });
}

const SCHEME_FOR: Partial<Record<Pattern, string>> = { ribbon: 'bands', bands: 'bands', vertical: 'strips', fins: 'strips', grid: 'lattice', punched: 'punched', mullion: 'curtain' };

/**
 * Fits calibrated records to the kits present at load time. A record yields when a kit has since
 * curated the building, and keeps the kit's composed facade scheme where the kit offers one.
 */
export function adaptCalib(out: Map<string, Override>, list: SrcBuilding[], kits: Kits): Map<string, Override> {
  for (const src of list) {
    const o = out.get(src.id);
    if (!o || !calibrated.has(o)) continue;
    const b = resolveBuilding(src, kits);
    if (kits[b.p.kit].curated?.(b) || b.parts.some((q) => kits[q.p.kit].curated?.(b))) { out.delete(src.id); continue; }
    if (b.p.kit === 'condo' && !o.kit && !o.style) {
      // the condo kit varies silhouette and glow only while a building has no override
      out.set(src.id, { roofline: b.p.roofline, roofH: +b.p.roofH.toFixed(1), glowMode: b.p.glowMode, ...o, x: { ...b.p.x, ...o.x } });
      continue;
    }
    const knob = kits[b.p.kit].knobs?.scheme, now = b.p.x.scheme;
    if (!knob || !('values' in knob) || typeof now !== 'string' || now === knob.default || o.kit || o.style || o.x?.scheme) continue;
    let scheme = o.pattern ? SCHEME_FOR[o.pattern] ?? now : now;
    if (scheme === 'curtain' && o.mat !== 'glass' && o.wall) scheme = 'lattice';
    if (!knob.values.includes(scheme)) continue;
    const { pattern, ...rest } = o;
    const q: Override = { ...rest, x: { ...o.x, scheme } };
    if (pattern && !SCHEME_FOR[pattern]) q.pattern = pattern;
    if (scheme === 'curtain') { delete q.mat; delete q.wall; delete q.trim; }
    out.set(src.id, q);
  }
  return out;
}
