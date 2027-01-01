import { buildBlock, buildErrors, buildPatch } from '../core/build';
import type { PatchJob } from './patches';
import type { Mod, TileItem } from '../core/build';
import type { CityFile } from '../core/data';
import { BuildingIndex } from '../core/index-impl';
import type { Lod, Override } from '../core/types';
import { REGISTRY } from '../registry';
import { setModulesEnabled } from '../modules/place';
import { setRoomsLive } from '../rooms/pin';

export type WorkMsg =
  | { t: 'init'; file: CityFile; ground: number[]; overrides: [string, Override][] }
  | { t: 'build'; job: number; lod: Lod; ox: number; oz: number; quality: number; close?: boolean | 'split'; groups: { key: string; ids: string[]; mods: Record<string, Mod>; toggle?: string[] }[] }
  | { t: 'modules'; on: boolean }
  | ({ t: 'patch'; job: number } & PatchJob);

let index: BuildingIndex;
const ctx = self as unknown as Worker;
ctx.onmessage = (ev: MessageEvent<WorkMsg>) => {
  const m = ev.data;
  if (m.t === 'modules') { setModulesEnabled(m.on); return; }
  if (m.t === 'init') {
    index = new BuildingIndex(m.file, REGISTRY, [{ group: 'w', version: 1, buildings: Object.fromEntries(m.overrides) }]);
    let i = 0; for (const e of index.entries.values()) e.src.ground = m.ground[i++];
    return;
  }
  setRoomsLive((m as { rooms?: number | boolean }).rooms ?? false);
  try {
    const t0 = performance.now();
    if (m.t === 'patch') {
      const items = m.ids.map((id): TileItem => (index.setAdjust(id, m.mods[id]?.adj), { ...index.visual(id, m.mods[id]?.look), mod: m.mods[id] }));
      const d = buildPatch(items, m.spans, m.ox, m.oz, REGISTRY, m.detail, m.level);
      ctx.postMessage({ job: m.job, d, ms: performance.now() - t0, errors: buildErrors.splice(0) }, d ? [d.pos, d.nrm, d.uv, d.tint, d.kind, d.slot, d.idx, d.cast, d.facades].map((a) => a.buffer as ArrayBuffer) : []);
      return;
    }
    const groups = m.groups.map((g) => ({ key: g.key, items: g.ids.map((id): TileItem => (index.setAdjust(id, g.mods[id]?.adj), { ...index.visual(id, g.mods[id]?.look), mod: g.mods[id], toggle: g.toggle?.includes(id) })) }));
    const d = buildBlock(groups, m.lod, m.ox, m.oz, REGISTRY, m.quality, m.close ?? false);
    const tr = [d.pos, d.nrm, d.uv, d.tint, d.kind, d.slot, d.idx, d.cutIdx, d.facades, ...(d.close ? [d.close.idx] : []), ...(d.spans ? [d.spans] : [])].map((a) => a.buffer as ArrayBuffer);
    ctx.postMessage({ job: m.job, d, ms: performance.now() - t0, errors: buildErrors.splice(0) }, tr);
  } catch (err) { ctx.postMessage({ job: m.job, error: String(err) }); }
};
