import { releaseWhenIdle } from '../../../perf/mem/workers/lean';
import { AssetError, cleanAssetPath, setWorkerReader } from '../../../core/assets-io';
import { QUALITY_TIERS } from '../../../core/quality';
import type { TileBuilder } from '../../../core/world-types';
import type { City } from '../kit/city';
import type { ClearanceSpec } from '../kit/clearance';
import type { Lod } from '../kit/layer';
import { RaceClearance } from '../race/spec';
import { loadCity } from '../sim/data';
import { Composer, type ChunkedBuild } from './compose';
import { LAYERS } from './layers';

export interface RoadsJob { spec: ClearanceSpec; specKey: string; only: string[] | null }
export interface RoadsTile { specKey: string; build: ChunkedBuild }

let city: City;
let composer: Composer | null = null, key = '';

const builder: TileBuilder<RoadsJob, RoadsTile> = {
  async init(base) {
    setWorkerReader(base, async (p) => {
      const r = await fetch(base + cleanAssetPath(p));
      if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) throw new AssetError(`asset not found: ${p}`, r.ok ? 404 : r.status);
      return r.arrayBuffer();
    });
    city = await loadCity();
  },
  build({ tile, lod, level, params }) {
    const k = `${params.specKey}|${level}`;
    if (!composer || k !== key) {
      const layers = Object.values(LAYERS).filter((l: { id: string }) => !params.only || params.only.includes(l.id));
      composer = new Composer(city, new RaceClearance(params.spec), layers, QUALITY_TIERS[level] ?? 'medium');
      composer.chunked = true;
      key = k;
    }
    const data = composer.build(tile.tx, tile.tz, Math.min(lod, 2) as Lod);
    releaseWhenIdle(city.cache);
    const transfer: Transferable[] = [];
    for (const c of data.chunks ?? []) transfer.push(c.table.buffer as ArrayBuffer);
    for (const m of [...data.meshes.values(), ...(data.chunks ?? []).map((c) => c.data)]) for (const a of Object.values(m)) transfer.push((a as Float32Array).buffer as ArrayBuffer);
    return { meshes: [], data: { specKey: params.specKey, build: data }, transfer };
  },
};
export default builder;
