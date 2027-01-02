/**
 * Replanted trees beside the Flyer and War Memorial Park on the night circuit. Each tree is grown where it stands and
 * carries the floodlight of the lamps around it. The stock trees stay in the field, hidden.
 */
import { wrap } from '../../../core/wrap';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { earlyAtlas } from '../../../perf/mem/dressing/atlas';
import { TreeBatch } from '../../../perf/mem/dressing/trees';
import { budgetTier } from '../../../perf/budgets';
import { Tone, type PostLike } from '../../../render/lighting/photo/shade/tone';
import type { RaceSession } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import type { Trackside } from '../../trackside/types';
import { decodeImage } from '../core/atlas';
import { leanMemory } from '../gpumem/flags';
import { indexArray, narrow } from '../gpumem/narrow';
import { leanFor } from '../nightbough/atlas';
import type { AtlasManifest, PlantModel } from '../core/model';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL } from '../runtime/field';
import { buildMips, resample } from '../runtime/mips';
import { species as PALMS } from '../species/palms';
import { boughs, type Boughs } from './boughs';
import { FLYER_SPAN, RAFFLES_SPAN, handover, taken } from './gate';
import { grow, sprays, type Form, type Grown } from './grow';
import { flyer, raffles, type Grounds, type Plan, type Plant, type Site } from './layout';
import { baker, irradiance, type Lamp } from './light';
import { LOOKS, materials, type Look } from './material';
import { Mesh, ST, meshPool, clamp, norm, sub, type V } from './mesh';

export interface Replanted { dispose(): void }

const DEFAULT = 'deep';
/** Distances at which the coarser levels take over, and the last at which trees draw. */
const LOD_AT = [70, 150, 520];
const GAIN = 1.3;
const ATLAS = { bark: 'hero-d/bark', leaf: 'hero-b/far', palmBark: 'palms/bark', palmLeaf: 'palms/leaves' } as const;
type Slot = keyof typeof ATLAS;

interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null; featuresNear?(x: number, z: number, r: number, kind?: string): unknown[] }
interface Tex { map: THREE.DataTexture; man: AtlasManifest; bytes: number }

async function texture(id: string, max: number, ctx?: WorldContext): Promise<Tex> {
  const base = `vegetation/atlas/${id}`;
  const [man, buf] = await Promise.all([assetIO.json<AtlasManifest>(base + '.json'), assetIO.read(base + '.albedo.webp')]);
  const wood = man.kind === 'bark';
  const early = await earlyAtlas<THREE.DataTexture>(ctx, 'nbMap', wood ? 'nightform-b-bark' : 'nightform-b-leaf', { kind: 'foliage', files: [buf], max, wood }, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (wood) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  });
  if (early) return { map: early.tex, man, bytes: (early.w * early.h * 4 * 4) / 3 };
  let img = await decodeImage(buf);
  if (img.w > max) img = { w: max, h: max, data: resample(img, max, max) };
  const mips = buildMips(img, wood ? 'opaque' : 'coverage', wood ? 0 : img.w / 8);
  const map = new THREE.DataTexture(mips[0].data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  (map as { mipmaps: unknown }).mipmaps = mips.map((m) => ({ data: m.data, width: m.w, height: m.h }));
  map.generateMipmaps = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
  if (wood) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return { map, man, bytes: (img.w * img.h * 4 * 4) / 3 };
}

/** One draw for every tree of a stretch that shares a texture. The index list holds the level each tree shows. */
class Batch {
  P: number[] = []; U: number[] = []; L: number[] = []; M: number[] = [];
  ranges: [number, number][][] = [];
  src: number[] = [];
  n = 0;
  tight = TreeBatch.make();
  mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  index!: THREE.BufferAttribute;
  own: THREE.ShaderMaterial | null = null;
  add(tree: number, lod: number, m: Mesh, xf: (x: number, y: number, z: number) => V, gain: number, phase: number) {
    const a = m.a, base = this.n, b8 = (v: number) => Math.round(clamp(v) * 255);
    const T = this.tight;
    if (T) {
      T.reserve(m.n, m.ni);
      const P = T.P.a, U = T.U.a, L = T.L.a, M = T.M.a, I = T.I.a, g8 = b8(gain / 2), p8 = b8(phase);
      for (let i = 0; i < m.n; i++) {
        const q = i * ST, p = xf(a[q], a[q + 1], a[q + 2]), v = base + i;
        P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2]; U[v * 2] = a[q + 6]; U[v * 2 + 1] = a[q + 7];
        L[v * 4] = b8(a[q + 11] / 4); L[v * 4 + 1] = b8(a[q + 12]); L[v * 4 + 2] = b8(a[q + 13] / 2); L[v * 4 + 3] = b8(a[q + 8] / 2);
        M[v * 4] = b8(a[q + 9] * 0.5 + 0.5); M[v * 4 + 1] = b8(a[q + 10]); M[v * 4 + 2] = g8; M[v * 4 + 3] = p8;
      }
      (this.ranges[tree] ??= [])[lod] = [T.I.n, m.ni];
      for (let i = 0; i < m.ni; i++) I[T.I.n + i] = base + m.idx[i];
      T.I.n += m.ni; this.n += m.n;
      T.P.n = this.n * 3; T.U.n = this.n * 2; T.L.n = T.M.n = this.n * 4;
      return;
    }
    for (let i = 0; i < m.n; i++) {
      const q = i * ST, p = xf(a[q], a[q + 1], a[q + 2]);
      this.P.push(p[0], p[1], p[2]); this.U.push(a[q + 6], a[q + 7]);
      this.L.push(b8(a[q + 11] / 4), b8(a[q + 12]), b8(a[q + 13] / 2), b8(a[q + 8] / 2));
      this.M.push(b8(a[q + 9] * 0.5 + 0.5), b8(a[q + 10]), b8(gain / 2), b8(phase));
    }
    const r = (this.ranges[tree] ??= []);
    r[lod] = [this.src.length, m.ni];
    for (let i = 0; i < m.ni; i++) this.src.push(base + m.idx[i]);
    this.n += m.n;
  }
  all!: Uint32Array | Uint16Array;
  finish(mat: THREE.ShaderMaterial, name: string, lean = false) {
    const g = new THREE.BufferGeometry(), done = this.tight?.finish(g, lean, this.n);
    if (lean) {
      const p = done ? done.p : narrow(this.P, 3, 4), u = done ? done.u : narrow(this.U, 2);
      if (!done) {
        g.setAttribute('position', new THREE.BufferAttribute(p.data, 4, true));
        g.setAttribute('uv', new THREE.BufferAttribute(u.data, 2, true));
      }
      // Each batch has ranges of its own.
      mat = this.own = new THREE.ShaderMaterial({ name: mat.name, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader, side: mat.side,
        uniforms: { ...mat.uniforms, nbLo: { value: new THREE.Vector3(...p.lo) }, nbSpan: { value: new THREE.Vector3(...p.span) }, nbUv: { value: new THREE.Vector4(u.lo[0], u.lo[1], u.span[0], u.span[1]) } } });
    } else if (!done) {
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    }
    if (done) { this.all = done.all; this.tight = null; } else {
      g.setAttribute('nbL', new THREE.Uint8BufferAttribute(this.L, 4, true));
      g.setAttribute('nbM', new THREE.Uint8BufferAttribute(this.M, 4, true));
      this.all = Uint32Array.from(this.src);
    }
    let cap = 0; for (const r of this.ranges) if (r) cap += r[0][1];
    this.index = new THREE.BufferAttribute(lean ? indexArray(this.n, cap) : new Uint32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.index); g.setDrawRange(0, 0);
    this.P = this.U = this.L = this.M = this.src = [];
    const o = (this.mesh = new THREE.Mesh(g, mat));
    o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false;
    o.userData.noMerge = true; o.userData.noCull = true; o.userData.noReflection = true; o.userData.reflection = false;
    return o;
  }
  select(levels: Int8Array) {
    const out = this.index.array as Uint16Array | Uint32Array;
    let n = 0;
    for (let t = 0; t < levels.length; t++) {
      const r = levels[t] >= 0 ? this.ranges[t]?.[levels[t]] : undefined;
      if (!r) continue;
      out.set(this.all.subarray(r[0], r[0] + r[1]), n); n += r[1];
    }
    this.mesh.geometry.setDrawRange(0, n); this.mesh.visible = n > 0;
    if (n) { this.index.clearUpdateRanges(); this.index.addUpdateRange(0, n); this.index.needsUpdate = true; }
  }
}

function fromModel(model: PlantModel, k: number, bark: string): Grown {
  const lods = model.lods.map((l): [Mesh, Mesh] => {
    const pair: [Mesh, Mesh] = [new Mesh(), new Mesh()];
    for (const part of l.parts) {
      const g = part.geometry, wood = part.atlas === bark, m = pair[wood ? 0 : 1], base = m.n;
      for (let i = 0; i < g.vertexCount; i++) {
        const r = g.tint[i * 4] / 128, gg = g.tint[i * 4 + 1] / 128, b = g.tint[i * 4 + 2] / 128;
        // Palm crownshafts are green; keep them a little brighter than bark.
        const tone = clamp((r + gg + b) / 3, 0.5, 1.5) * (wood ? 1 : 0.6 + 0.5 * (g.tint[i * 4 + 3] / 255));
        m.v([g.position[i * 3] * k, g.position[i * 3 + 1] * k, g.position[i * 3 + 2] * k], [g.normal[i * 3], g.normal[i * 3 + 1], g.normal[i * 3 + 2]], g.uv[i * 2], g.uv[i * 2 + 1], tone, clamp((r - b) * 2, -1, 1), g.wind[i * 4] / 255);
      }
      for (let i = 0; i < g.index.length; i += 3) m.tri(base + g.index[i], base + g.index[i + 1], base + g.index[i + 2]);
    }
    return pair;
  });
  const leaf = lods[1][1], blobs: Grown['blobs'] = [];
  for (let i = 0; i < leaf.n; i += 3) blobs.push({ p: [leaf.a[i * ST], leaf.a[i * ST + 1], leaf.a[i * ST + 2]], r: 0.6 });
  return { lods, blobs, height: model.height * k, radius: (model.crown * k) / 2 };
}

export async function replant(d: VegDriver, race: RaceSession, hold: boolean): Promise<Replanted | null> {
  const { ctx, field } = d, view = d.view!, t = trackOf(race.track);
  if (!t) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium', lean = leanMemory(ctx.params.raw);
  const slots = Object.keys(ATLAS) as Slot[];
  const texs = await Promise.all(slots.map((s) => texture(ATLAS[s], s === 'leaf' ? 2048 : s === 'palmLeaf' && hi ? 2048 : s === 'palmBark' && !hi ? 512 : 1024, ctx)));
  const tex = Object.fromEntries(slots.map((s, i) => [s, texs[i]])) as Record<Slot, Tex>;
  const foliage = sprays(tex.leaf.man.cells);

  const pipe = ctx.services.get<{ pipeline?: { post?: unknown } }>('render')?.pipeline;
  const tone = new Tone(pipe?.post as PostLike | undefined);
  tone.update();
  const mats = materials(tone);
  const named = ctx.params.raw.get('nightformb') ?? '';
  mats.set(LOOKS[Object.hasOwn(LOOKS, named) ? named : DEFAULT]);
  const mat = Object.fromEntries(slots.map((s) => [s, mats.make(tex[s].map, tex[s].man.meanAlbedo, tex[s].man.kind === 'bark', s === 'bark')])) as Record<Slot, THREE.ShaderMaterial>;

  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const ground = (x: number, z: number, y: number) => {
    const made = ts?.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return { y: made, kind: 'paved' };
    return roads?.surfaceAt ? roads.surfaceAt(x, z, y) : { y: ctx.world.groundHeight(x, z), kind: 'paved' };
  };
  const at = (s: number, l: number, h = 0): V => { const p = t.pointAt(0, s, l); return [p.x, p.y + h, p.z]; };
  const hw = (s: number) => t.sampleAt(0, s).halfWidth;
  const out = (s: number, side: number, e: number, h = 0) => at(s, side * (hw(s) + e), h);

  const models = new Map<string, PlantModel>();
  const palmModel = (id: string, v: number) => {
    const key = id + v;
    let m = models.get(key);
    if (!m) { m = PALMS.find((s) => s.id === id)!.build(v, (a) => (a === ATLAS.palmBark ? tex.palmBark.man : tex.palmLeaf.man)); models.set(key, m); }
    return m;
  };
  const rest = () => (hold ? Promise.resolve() : new Promise<void>((ok) => setTimeout(ok, 0)));

  field.sync();
  const root = new THREE.Group(); root.name = 'nightform-b'; root.matrixAutoUpdate = false;
  const undo: (() => void)[] = [];
  const sites: { plan: Plan; centre: THREE.Vector3; reach: number; trees: { c: THREE.Vector3; r: number; off?: boolean }[]; batches: (Pick<Batch, 'mesh' | 'select'> & { own?: THREE.Material | null })[]; levels: Int8Array; group: THREE.Group; off: () => void; on: () => void }[] = [];

  const build = async (s0: number, s1: number, make: (S: Site) => Plan) => {
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    for (let s = s0 - 20; s <= s1 + 20; s += 10) { const p = at(s, 0); box[0] = Math.min(box[0], p[0] - 70); box[1] = Math.min(box[1], p[2] - 70); box[2] = Math.max(box[2], p[0] + 70); box[3] = Math.max(box[3], p[2] + 70); }
    const mid = (s0 + s1) / 2;
    const plan = make({ out, at, ground, building: (x, z, r) => !!ts?.site?.inBuilding?.(x, z, r) });
    const spill = plan.spill;
    const batches = new Map<Slot, Batch>(), batch = (s: Slot) => { let b = batches.get(s); if (!b) batches.set(s, (b = new Batch())); return b; };
    const trees: { c: THREE.Vector3; r: number; off?: boolean }[] = [];
    let last = performance.now();
    meshPool.begin();
    for (const [i, pl] of plan.plants.entries()) {
      const palm = pl.kind.endsWith('palm');
      let g: Grown;
      if (palm) { const m = palmModel(pl.kind, pl.seed & 1); g = fromModel(m, pl.h / m.height, ATLAS.palmBark); }
      else g = grow({ form: pl.kind as Form, h: pl.h, w: pl.w, clear: pl.clear, seed: pl.seed, front: pl.front, back: pl.back, fill: pl.fill, more: pl.more, foliage });
      // Local +X faces the track.
      const c = at(pl.s, 0), f = norm([c[0] - pl.p[0], 0, c[2] - pl.p[2]]), yaw = Math.atan2(f[2], f[0]) + (pl.yaw ?? 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
      const toW = (x: number, y: number, z: number): V => [pl.p[0] + x * cs - z * sn, pl.p[1] + y, pl.p[2] + x * sn + z * cs];
      const toL = (p: V): V => { const x = p[0] - pl.p[0], z = p[2] - pl.p[2]; return [x * cs + z * sn, p[1] - pl.p[1], -x * sn + z * cs]; };
      const dirL = (v: V): V => [v[0] * cs + v[2] * sn, v[1], -v[0] * sn + v[2] * cs];
      // Real heads are aimed unevenly. Favouring those on one side of each tree gives every crown a lit and a shaded flank.
      const u = ((pl.seed * 2654435761) >>> 0) / 4294967296, flank = u < 0.8 ? 1 : -1, ahead = at(pl.s + 10, 0), fw = dirL(norm(sub(ahead, c)));
      const key = (l: Lamp) => 0.2 + 1.5 * clamp(0.5 - (flank * (l.p[0] * fw[0] + l.p[2] * fw[2])) / 14);
      const lamps: Lamp[] = plan.lamps.map((l) => ({ p: toL(l.p), dir: dirL(l.dir), k: l.k * shade(plan.plants, pl, l.p) }))
        .map((l) => ({ ...l, k: l.k * key(l) }))
        .map((l) => ({ l, e: irradiance(l, 0, pl.h * 0.65, 0, spill) })).filter((x) => x.e > 0.02).sort((a, b) => b.e - a.e).slice(0, 4).map((x) => x.l);
      const own = GAIN * (0.8 + 0.4 * (((pl.seed * 40503) >>> 3) % 100) / 100);
      const bake = baker(g.blobs, { lamps, road: toL(c), density: plan.density * (palm ? 0.5 : 1), spill });
      g.lods.forEach(([w, l]) => { bake(w, true); bake(l, false); });
      // Level each crown partway, so trees off the beam still read while those beside a lamp stay brightest.
      const ref = g.lods[1][1], vals: number[] = [];
      for (let q = 0; q < ref.n; q += 2) vals.push(ref.a[q * ST + 11]);
      vals.sort((p, q) => p - q);
      const p85 = Math.max(0.03, vals[Math.floor(vals.length * 0.85)] ?? 0.5), lev = clamp((0.7 / p85) ** 0.7, 0.5, 3);
      // Light passing through the fuller regrowth keeps its shaded tufts readable.
      const floor = pl.more ? 0.12 : 0;
      g.lods.forEach(([w, l], k) => {
        for (const m of [w, l]) for (let q = 0; q < m.n; q++) m.a[q * ST + 11] *= lev;
        if (floor) for (let q = 0; q < l.n; q++) l.a[q * ST + 11] += floor * (0.4 + 0.6 * l.a[q * ST + 12]);
        const ph = (pl.seed % 97) / 97;
        batch(palm ? 'palmBark' : 'bark').add(i, k, w, toW, own, ph);
        batch(palm ? 'palmLeaf' : 'leaf').add(i, k, l, toW, own, ph);
        meshPool.give(w); meshPool.give(l);
      });
      trees.push({ c: new THREE.Vector3(pl.p[0], pl.p[1] + g.height / 2, pl.p[2]), r: Math.max(g.radius, g.height / 2) + 2 });
      if (!hold && performance.now() - last > 8) { await rest(); last = performance.now(); }
    }
    meshPool.end();
    const group = new THREE.Group(); group.matrixAutoUpdate = false; root.add(group);
    for (const [s, b] of batches) group.add(b.finish(mat[s], `nightform-b-${s}`, lean));
    const mask = {
      bounds: box,
      plant: (i: number) => {
        const F = field.d;
        if (!IS_TALL[F.sp[i]] || F.indoor[i]) return false;
        const l = t.locateOn(0, F.x[i], F.y[i], F.z[i], mid);
        return Math.abs(F.y[i] - l.y) < 5 && plan.replaces(l.s, Math.abs(l.offset) - l.halfWidth, !!F.custom[i]);
      },
    };
    let unhide: (() => void) | null = null;
    const on = () => { unhide ??= field.hide(mask); group.visible = true; }, off = () => { unhide?.(); unhide = null; group.visible = false; };
    on(); undo.push(off);
    sites.push({ plan, centre: new THREE.Vector3(...at(mid, 0)), reach: (s1 - s0) / 2 + 60, trees, batches: [...batches.values()], levels: new Int8Array(trees.length).fill(-2), group, on, off });
  };

  await build(FLYER_SPAN[0], FLYER_SPAN[1], (S) => flyer(S, FLYER_SPAN, handover.flyer));

  // `?nightformb=flyer` keeps the Flyer stretch alone.
  let park: Boughs | null = null;
  if (named !== 'flyer') {
    const [a, b] = RAFFLES_SPAN, mid = (a + b) / 2, c = at(mid, 0), reach = (b - a) / 2 + 70;
    const props = (ts?.edgeCover?.taken ?? ts?.footprints ?? []).filter((k) => Math.hypot(k.x - c[0], k.z - c[2]) < reach);
    const stands: Grounds['stands'] = [];
    for (const g of ts?.spectators ?? []) {
      if (g.kind !== 'stand' || g.s1 < a - 20 || g.s0 > b + 20 || !g.footprint.length) continue;
      const e = g.footprint.map(([x, z]) => { const l = t.locateOn(0, x, c[1], z, mid); return Math.abs(l.offset) - l.halfWidth; });
      stands.push({ s0: g.s0, s1: g.s1, side: g.side, e0: Math.min(...e), e1: Math.max(...e) });
    }
    const grounds: Grounds = { stands, taken: (x, z, r) => props.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r) || !!roads?.featuresNear?.(x, z, r + 0.5, 'lamp').length };
    const plan = raffles({ out, at, ground, building: (x, z, r) => !!ts?.site?.inBuilding?.(x, z, r) }, RAFFLES_SPAN, grounds);
    const line: { x: number; z: number }[] = [];
    for (let s = a - 80; s <= b + 80; s += 12) { const p = at(s, 0); line.push({ x: p[0], z: p[2] }); }
    park = await boughs(plan, { scene: ctx.scene, root: view.root, tone, line, at, rest, lean, atlas: lean ? leanFor(ctx.renderer, ctx.quality.level) : null });
    if (park) {
      const group = new THREE.Group(); group.matrixAutoUpdate = false; group.add(park.mesh); root.add(group);
      const mask = {
        bounds: [c[0] - reach, c[2] - reach, c[0] + reach, c[2] + reach] as [number, number, number, number],
        plant: (i: number) => {
          const F = field.d;
          if (!IS_TALL[F.sp[i]] || F.indoor[i]) return false;
          const l = t.locateOn(0, F.x[i], F.y[i], F.z[i], mid);
          return Math.abs(F.y[i] - l.y) < 5 && plan.replaces(l.s, Math.abs(l.offset) - l.halfWidth, !!F.custom[i], Math.sign(l.offset));
        },
      };
      let unhide: (() => void) | null = null;
      const on = () => { unhide ??= field.hide(mask); group.visible = true; }, off = () => { unhide?.(); unhide = null; group.visible = false; };
      on(); undo.push(off);
      sites.push({ plan, centre: new THREE.Vector3(...c), reach: (b - a) / 2 + 60, trees: park.trees, batches: [park], levels: new Int8Array(park.trees.length).fill(-2), group, on, off });
    }
  }
  const buildMs = Math.round(performance.now() - t0);

  const fr = new THREE.Frustum(), M4 = new THREE.Matrix4(), eye = new THREE.Vector3(), sph = new THREE.Sphere(), rich = hi ? 1.4 : 1;
  let shown = true, held = 0;
  const select = (cam: THREE.Camera) => {
    if (!shown) return;
    if (held !== taken.version) {
      held = taken.version;
      for (const s of sites) for (const tr of s.trees) tr.off = [...taken.tests].some((f) => f(tr.c.x, tr.c.z));
    }
    cam.updateMatrixWorld();
    eye.setFromMatrixPosition(cam.matrixWorld);
    let any = false;
    for (const s of sites) {
      const near = eye.distanceTo(s.centre) < LOD_AT[2] + s.reach;
      s.group.visible = near;
      if (!near) continue;
      if (!any) { any = true; tone.update(); fr.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth); }
      let moved = false;
      s.trees.forEach((tr, i) => {
        const e = eye.distanceTo(tr.c) - tr.r * 0.5;
        sph.center.copy(tr.c); sph.radius = tr.r;
        const k = tr.off || e > LOD_AT[2] || (!view.omni && !fr.intersectsSphere(sph)) ? -1 : e < LOD_AT[0] * rich ? 0 : e < LOD_AT[1] * rich ? 1 : 2;
        if (k !== s.levels[i]) { s.levels[i] = k; moved = true; }
      });
      if (moved) for (const b of s.batches) b.select(s.levels);
    }
    if (any) { mats.U.nbTime.value.x = ctx.params.manual ? 0 : (performance.now() / 1000) % 1000; park?.tick(mats.U.nbTime.value.x); }
  };

  if (view.prewarm && !hold) await view.prewarm(root).catch(() => null);
  view.root.add(root);
  const wF = wrap(view, 'onFrame'), prev = wF.below;
  const hook = (cam: THREE.Camera) => { prev?.(cam); select(cam); };
  wF.set(hook);
  select(ctx.camera);

  const stats = () => {
    let tris = 0, draws = 0;
    for (const s of sites) if (s.group.visible) for (const b of s.batches) if (b.mesh.visible) { tris += b.mesh.geometry.drawRange.count / 3; draws++; }
    return { tris, draws, buildMs, texMB: +(texs.reduce((a, x) => a + x.bytes, 0) / 1048576).toFixed(1), trees: sites.reduce((a, s) => a + s.trees.length, 0) };
  };
  const w = window as unknown as Record<string, unknown>;
  const api = {
    stats, plans: sites.map((s) => s.plan),
    set(l: string | Partial<Look>) { mats.set({ ...LOOKS[DEFAULT], ...(typeof l === 'string' ? LOOKS[l] : l) }); },
    show(v: boolean) { shown = v; root.visible = v; for (const s of sites) (v ? s.on : s.off)(); view.snap(); },
  };
  const live: Replanted = {
    dispose() {
      wF.off();
      undo.forEach((f) => f()); root.removeFromParent();
      for (const s of sites) for (const b of s.batches) { b.mesh.geometry.dispose(); b.own?.dispose(); }
      mats.dispose(); park?.dispose(); texs.forEach((x) => x.map.dispose());
      if (w.__nightformb === api) delete w.__nightformb;
    },
  };
  if (ctx.params.raw.has('vegdebug')) w.__nightformb = api;
  return live;
}

/** Share of a lamp's light that neighbouring crowns let through to this tree. */
function shade(all: Plant[], me: Plant, lamp: V) {
  const a: V = [me.p[0], me.p[1] + me.h * 0.7, me.p[2]], d = sub(lamp, a), L = Math.hypot(d[0], d[2]);
  if (L < 4 || L > 70) return 1;
  let k = 1;
  for (const o of all) {
    if (o === me) continue;
    const x = o.p[0] - a[0], z = o.p[2] - a[2], u = (x * d[0] + z * d[2]) / (L * L);
    if (u <= 0.05 || u >= 0.95) continue;
    const side = Math.abs(x * d[2] - z * d[0]) / L, r = o.w / 2, y = a[1] + d[1] * u - o.p[1];
    if (side < r && y > o.clear && y < o.h) k *= o.kind === 'mahogany' || o.kind.endsWith('palm') ? 0.8 : 0.5 + 0.5 * (side / r);
  }
  return Math.max(0.3, k);
}
