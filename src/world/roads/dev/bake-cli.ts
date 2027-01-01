// npm run headless -- src/world/roads/dev/bake-cli.ts <geoDir> [outDir] [extra.json] [--overlay=dir] [--flat] [--json] [--full] [--no-foot] [--report=file]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { City } from '../kit/city';
import { bakeNetwork } from '../network/bake';
import { writeFoot } from '../network/foot-bake';
import { readGeoDir } from '../network/geo';
import { FOOT_FILE } from '../sim/footdata';

import { BAKERS } from '../runtime/bakers';
import { decodeRoadData, encodeRoadData, ROAD_BIN_FILE, ROAD_DATA_FILE } from '../sim/data';

export default async function main(args: string[]) {
  const flags = args.filter((a) => a.startsWith('--'));
  const [geoDir, outDir = 'public/__cursor/assets/roads', extraFile] = args.filter((a) => !a.startsWith('--'));
  const val = (k: string) => flags.filter((f) => f.startsWith(`--${k}=`)).map((f) => f.slice(k.length + 3));
  const extra = extraFile ? JSON.parse(fs.readFileSync(extraFile, 'utf8')) : undefined;
  // In the shared processed root, use terrain only once geo marks it ready.
  const shared = fs.existsSync(path.join(geoDir, 'releases'));
  const src = readGeoDir(geoDir, val('overlay'));
  const terrainReady = !shared || fs.existsSync(path.join(geoDir, 'terrain.ready')) || val('overlay').length > 0;
  const report: Record<string, unknown> = {};
  const t0 = performance.now();
  const raw = bakeNetwork(src, extra, { flat: flags.includes('--flat') || !terrainReady, fullFeatures: flags.includes('--full'), report });
  const bakeMs = Math.round(performance.now() - t0);
  // Layer bakers see exactly the decoded (quantized) network.
  const bin = encodeRoadData(raw);
  const data = decodeRoadData(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
  let any = false;
  for (const [id, b] of Object.entries(BAKERS)) {
    const payload = await b.bake(new City(data), { geoDir, extraDir: extraFile ? path.dirname(extraFile) : undefined });
    if (payload != null) { data.layers[id] = payload; any = true; }
  }
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, flags.includes('--json') ? ROAD_DATA_FILE : ROAD_BIN_FILE);
  const packed = any ? encodeRoadData(data) : bin;
  if (flags.includes('--json')) fs.writeFileSync(file, JSON.stringify({ ...data, terrain: { ...data.terrain, heights: Array.from(data.terrain.heights) } }));
  else fs.writeFileSync(file, zlib.gzipSync(packed, { level: 9 }));
  // Side file with the precomputed footway layout and layer colliders.
  if (!flags.includes('--no-foot') && !flags.includes('--json')) writeFoot(decodeRoadData(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer), path.join(outDir, FOOT_FILE));
  const rpt = val('report')[0];
  if (rpt) fs.writeFileSync(rpt, JSON.stringify({ bakeMs, rawBytes: packed.length, ...report }));
  console.log(`${file}: ${(fs.statSync(file).size / 1e6).toFixed(2)} MB in ${bakeMs} ms`, data.meta, { edges: data.edges.length, junctions: data.junctions.length, signals: data.signals.length, crossings: data.crossings.length, walks: data.walks.length, structures: data.structures.length, features: data.features.length, twins: data.edges.filter((e) => e.twin >= 0).length, slips: data.edges.filter((e) => e.slip).length });
}
