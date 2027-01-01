// tools/photo/pack/pack.sh <track> <s0> <s1> [--use road=a,edge=b] ...   See README.md.
import fs from 'node:fs';
import path from 'node:path';
import { buildIndex, saveIndex } from '../../../scripts/assets/index.mjs';
import { readPack } from '../../../scripts/assets/pack.mjs';
import { createTrackRuntime, tracks } from '../../../src/sim/registry';
import { loadWorld } from '../../../src/sim/world';
import { STRETCHES, type Stretch, type V3 } from '../../../src/world/lookdev/photo/core/api';
import { PACK_DIR, codecOf, gpuBytes, packPath, spotDistance, type PackIndex } from '../../../src/world/lookdev/photo/pack/format';
import { plan, resident, tierPlan, type Item } from '../../../src/world/lookdev/photo/pack/plan';
import { build, candidates, choose, stretchId, type Route } from './build';

const ASSETS = 'public/__cursor/assets';
const STORE = process.env.PHOTO || path.join(process.env.STORE || '.cache/studio', 'internal/lookdev/photo');
const HOURS: Record<string, number> = { 'marina-night': 20, 'skyline-glide': 16.25, 'chinatown-sprint': 19.3, 'river-run': 10, 'supertree-loop': 19.6 };
const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

const USAGE = `usage: tools/photo/pack/pack.sh <track> <s0> <s1> [options]
       tools/photo/pack/pack.sh <stretch-id> [options]
       tools/photo/pack/pack.sh info <stretch-id>
       tools/photo/pack/pack.sh drive <track> [--tier medium] [--mb N]`;

const routes = new Map<string, Promise<Route>>();
export function routeOf(track: string): Promise<Route> {
  let r = routes.get(track);
  if (!r) routes.set(track, (r = (async () => {
    const def = tracks.get(track);
    if (!def) throw new Error(`unknown track ${track} (have ${[...tracks.keys()].join(', ')})`);
    await loadWorld();
    const t = createTrackRuntime(def);
    return {
      point: (s: number, l: number): V3 => { const p = t.pointAt(s, l); return [p.x, p.y, p.z]; },
      edge: (s: number, side: 1 | -1) => { const q = t.sampleAt(s); return (side > 0 ? q.left : q.right)?.halfWidth ?? q.halfWidth; },
    };
  })()));
  return r;
}

const indexOf = (file: string): PackIndex | null => {
  if (!fs.existsSync(file)) return null;
  const p = readPack(fs.readFileSync(file));
  return p.names.includes('index.json') ? JSON.parse(p.get('index.json').toString()) : null;
};

function packed(root: string) {
  const d = path.join(root, PACK_DIR);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith('.pack.bin')).sort().flatMap((f) => {
    const file = path.join(d, f), index = indexOf(file);
    return index?.stretch ? [{ index, bytes: fs.statSync(file).size }] : [];
  });
}

function writeAtomic(file: string, data: Buffer | string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', data); fs.renameSync(file + '.tmp', file);
}

function items(index: PackIndex, at: V3): Item[] {
  return Object.entries(index.textures).filter(([k, t]) => index.use[t.layer] === k.split('/')[1]).map(([, t]) => ({
    layer: t.layer, cost: t.levels.map((l) => gpuBytes(l.w, l.h, codecOf(t, true))), density: t.density,
    dist: spotDistance(t.spots, at[0], at[1] + 2, at[2]), held: -1, minor: t.kind !== 'color',
  }));
}

/** Planned GPU memory along a track, with the same rules the game uses. */
async function drive(root: string, track: string, tier: string, budget?: number) {
  const all = packed(root).filter((p) => p.index.stretch.track === track);
  if (!all.length) throw new Error(`no packs for ${track}`);
  const r = await routeOf(track), t = tierPlan(tier), cap = (budget ?? t.mb) * 1048576;
  const spans = all.map((p) => { const s = p.index.stretch, pts: V3[] = []; for (let x = s.s0; x <= s.s1; x += 20) pts.push(r.point(x, 0)); return { ...p, pts, on: false }; });
  const s0 = Math.min(...all.map((p) => p.index.stretch.s0)), s1 = Math.max(...all.map((p) => p.index.stretch.s1));
  let peak = 0, most = 0, floor = 0;
  const total = all.reduce((n, p) => n + items(p.index, [0, 0, 0]).reduce((m, i) => m + i.cost[0]!, 0), 0);
  for (let s = s0; s <= s1; s += 20) {
    const at = r.point(s, 0);
    for (const p of spans) p.on = resident(t, Math.min(...p.pts.map((q) => Math.hypot(q[0] - at[0], q[2] - at[2]))), p.on);
    const on = spans.filter((p) => p.on), it = on.flatMap((p) => items(p.index, at)), lv = plan(it, cap, t.reach);
    peak = Math.max(peak, it.reduce((n, i, k) => n + i.cost[lv[k]!]!, 0));
    floor = Math.max(floor, it.reduce((n, i) => n + i.cost[i.cost.length - 1]!, 0));
    most = Math.max(most, on.length);
  }
  console.log(`${track} s ${s0}-${s1}, ${all.length} packs, ${mb(all.reduce((n, p) => n + p.bytes, 0))} download`);
  console.log(`GPU at full detail everywhere ${mb(total)}; planned peak ${mb(peak)} of ${mb(cap)} (${tier}), at most ${most} stretches loaded, coarsest levels ${mb(floor)}`);
}

export default async function main(argv: string[]) {
  const pos: string[] = [], opt: Record<string, string> = {};
  const flags = new Set(['all', 'only', 'keep-names', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const [k, v] = a.slice(2).split(/=(.*)/s);
    opt[k!] = v ?? (flags.has(k!) ? '1' : argv[++i] ?? '');
  }
  const root = opt.out ?? ASSETS, num = (k: string) => (opt[k] ? Number(opt[k]) : undefined);
  if (opt.help || !pos.length) { console.log(USAGE); return; }
  if (pos[0] === 'drive') return drive(root, pos[1]!, opt.tier ?? 'medium', num('mb'));
  if (pos[0] === 'info') {
    const file = path.join(root, packPath(pos[1]!)), ix = indexOf(file);
    if (!ix) throw new Error(`no pack ${file}`);
    console.log(`${file}: ${mb(fs.statSync(file).size)}, ${ix.stretch.track} ${ix.stretch.s0}-${ix.stretch.s1} at ${ix.stretch.hour}h`);
    for (const c of ix.candidates) {
      const ts = Object.entries(ix.textures).filter(([k]) => k.startsWith(`${c.layer}/${c.name}/`)).map(([, t]) => t);
      const disk = ts.reduce((n, t) => n + t.levels.reduce((m, l) => m + l.bytes, 0), 0), gpu = ts.reduce((n, t) => n + gpuBytes(t.levels[0]!.w, t.levels[0]!.h, codecOf(t, true)), 0);
      console.log(`${ix.use[c.layer] === c.name ? '*' : ' '} ${c.layer}/${c.name}: ${ts.length} textures, ${mb(disk)} stored, ${mb(gpu)} GPU at full detail`);
    }
    return;
  }

  const from = opt.from ?? path.join(STORE, 'stretches');
  const id = opt.stretch || process.env.PHOTO_STRETCH || (pos.length >= 3 ? stretchId(pos[0]!, Number(pos[1])) : pos[0]!);
  const base = path.join(from, id);
  const have = candidates(base);
  if (!have.length) throw new Error(`no <layer>/<name>/layer.json under ${base}`);
  const json = (f: string) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
  const guide = json(path.join(base, 'guides/route.json')), first = json(path.join(have[0]!.dir, 'layer.json'));
  const known = STRETCHES.find((s) => s.id === id);
  const track: string = pos.length >= 3 ? pos[0]! : known?.track ?? guide.track ?? first.track;
  if (!track) throw new Error(`${id} is not a known stretch; give <track> <s0> <s1>`);
  const stretch: Stretch = {
    ...known, id, track,
    s0: pos.length >= 3 ? Number(pos[1]) : known?.s0 ?? guide.s0 ?? first.s0,
    s1: pos.length >= 3 ? Number(pos[2]) : known?.s1 ?? guide.s1 ?? first.s1,
    hour: num('hour') ?? guide.hour ?? first.hour ?? known?.hour ?? (Number(process.env.PHOTO_HOUR) || (HOURS[track] ?? tracks.get(track)?.env?.timeOfDay ?? 12)),
    ...(opt.tolerance ? { tolerance: Number(opt.tolerance) } : {}),
  };
  if (!(stretch.s1 > stretch.s0)) throw new Error(`bad range ${stretch.s0}-${stretch.s1}`);

  const file = path.join(root, packPath(id));
  const { list, use } = choose(have, opt.use ?? process.env.PHOTO_USE ?? '', indexOf(file)?.use, { all: !!opt.all, only: !!opt.only });
  if (!list.length) throw new Error('nothing chosen to pack');
  const t0 = Date.now();
  const { buf, report: r } = await build(stretch, list, use, await routeOf(track), {
    custom: () => true,
    q: num('q'), tile: num('tile'), tileM: num('tile-m'), maxDensity: num('max-density'), keepNames: !!opt['keep-names'], log: (m) => console.log(`  ${m}`),
  });
  writeAtomic(file, buf);
  if (path.resolve(root) === path.resolve(ASSETS)) saveIndex(buildIndex());
  console.log(`${file}: ${mb(r.packed)} from ${mb(r.source)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`${r.textures} textures (${r.split} surfaces cut into tiles, ${r.kept} files kept as they were). GPU: ${mb(r.gpuRaw)} uncompressed, ${mb(r.gpuFull)} compressed, ${mb(r.gpuFloor)} at the coarsest levels`);
}
