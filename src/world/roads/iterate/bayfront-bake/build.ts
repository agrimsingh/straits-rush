// Builds on the photographic streetscape of Bayfront Avenue: relit roofs, broader crowns, and the baked
// shelter and verges beside the raised deck before it.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import type { Buf } from '../../../lookdev/stretch/dress/geo';
import { addClearance, trunksNear, type PlantSpec, type Trunk } from '../../../vegetation/api';
import type { Roads } from '../../sim/api';
import type { Hook } from '../bayfront-photo/hook';
import type { Street } from '../bayfront-photo/scene';
import { BEDS, BOLLARDS, ITEMS, RUNS, S0, S1, TREES, TUNES, bays, sizeOf, type Run, type Tune, type Variant, type XZ } from './layout';
import { Spill } from './light';
import { bakedMaterial, type Look } from './material';
import { dressingSave } from '../../../../perf/mem/dressing/stats';
import { DIR, merge, readPack, type Placement } from './pack';
import { relight } from './roofs';

export const OWNER = 'roads-it:bayfront-bake';
export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

const LOOK: Look & { fill: number } = { street: 0.75, own: 1.9, emit: 0.75, leaf: 1.25, amb: 1.2, sign: 0.6, sat: 0.75, fill: 0.7 };

interface Placed extends Placement { s: number; len: number; depth: number }

const jitter = (i: number) => (i * 0.618 + 0.31) % 1;

/** Loads the baked models and returns the hook that fits this dressing into the streetscape. */
export async function prepare(ctx: WorldContext, race: RaceSession, t: Track, variant: Variant, on: (l: Live | null) => void): Promise<Hook | null> {
  const [buf, img] = await Promise.all([assetIO.tryRead(DIR + 'models.bin'), assetIO.tryRead(DIR + 'atlas.webp')]);
  if (!buf || !img) return null;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const [pack, bmp] = await Promise.all([readPack(buf), createImageBitmap(new Blob([img], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })]);
  const tune = TUNES[variant], ref = ctx.world.groundHeight(780, -53);
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const ground = (x: number, z: number) => {
    const h = roads?.surfaceAt(x, z, ref);
    return h && h.kind !== 'footbridge' && h.kind !== 'water' && Math.abs(h.y - ref) < 2.5 ? h.y : ctx.world.groundHeight(x, z);
  };
  const where = (x: number, z: number) => t.locateOn(0, x, ref, z, 2900);
  const all = new Map<string, Trunk>();
  for (let s = S0 - 20; s <= S1 + 40; s += 40) { const q = t.pointAt(0, Math.min(s, S1 + 20), 0, 0); for (const k of trunksNear(q.x, q.z, 70)) all.set(`${k.x.toFixed(1)},${k.z.toFixed(1)}`, k); }
  const trunks = [...all.values()].filter((k) => k.y < ref + 3);

  const W = (p: Placement, u: number, w: number, h = 0): [number, number, number] => [p.x + p.ax * u + p.ox * w, p.y + h + (p.slope ?? 0) * u, p.z + p.az * u + p.oz * w];
  const xz = (p: Placement, u: number, w: number): XZ => [p.x + p.ax * u + p.ox * w, p.z + p.az * u + p.oz * w];
  const ring = (p: Placed, pad = 0): XZ[] => [xz(p, -pad, -pad), xz(p, p.len + pad, -pad), xz(p, p.len + pad, p.depth + pad), xz(p, -pad, p.depth + pad)];
  const inside = (p: Placed, x: number, z: number, pad: number) => {
    const dx = x - p.x, dz = z - p.z, u = dx * p.ax + dz * p.az, w = dx * p.ox + dz * p.oz;
    return u > -pad && u < p.len + pad && w > -pad && w < p.depth + pad;
  };
  const frame = (model: string, a: XZ, b: XZ, side: number, back: number): Placed => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ax = (b[0] - a[0]) / L, az = (b[1] - a[1]) / L;
    const ox = az * side, oz = -ax * side, [nl, nd] = sizeOf(model);
    const x = a[0] + ox * back, z = a[1] + oz * back;
    const g = (u: number) => Math.max(ground(x + ax * u + ox * 0.3, z + az * u + oz * 0.3), ground(x + ax * u + ox * nd * 0.5, z + az * u + oz * nd * 0.5));
    const ya = g(0.3), yb = g(L - 0.3);
    return { model, s: where(x, z).s, len: L, depth: nd, x, y: ya, z, ax, az, ox, oz, sx: nl ? L / nl : 1, sz: 1, slope: (yb - ya) / L };
  };
  const tight = (p: Placed, r: Run) => [0.2, p.len / 2, p.len - 0.2].some((u) => [0, p.depth].some((w) => where(...xz(p, u, w)).outside < (r.gap ?? 3)));

  const placed: Placed[] = [], roofs: Placed[] = [], beds: Placed[] = [], walls: Placed[] = [];
  let n = 0;
  for (const r of RUNS) {
    const list = bays(r.line, sizeOf(r.models[0]!)[0]);
    list.forEach((b, i) => {
      const model = r.models[i % r.models.length]!;
      let p = frame(model, b.a, b.b, r.side, r.back ?? 0);
      if (!r.roof && tight(p, r)) {
        p = frame(model, b.a, b.b, r.side, (r.back ?? 0) + 1);
        if (tight(p, r)) return;
      }
      const wall = model.startsWith('hoard');
      if (wall && trunks.some((k) => inside(p, k.x, k.z, k.radius + 0.2))) return;
      p.tone = 0.92 + jitter(n++) * 0.14;
      placed.push(p);
      if (r.roof) {
        roofs.push(p); p.shade = 0.5;
        if (r.caps && i === 0) placed.push({ ...p, model: r.caps[0], sx: 1 });
        if (r.caps && i === list.length - 1) { const [x, y, z] = W(p, p.len, 0); placed.push({ ...p, model: r.caps[1], x, y, z, sx: 1 }); }
      } else (wall ? walls : beds).push(p);
    });
  }
  const one = (model: string, [x, z]: XZ, [dx, dz]: XZ) => {
    const l = Math.hypot(dx, dz) || 1, ax = dx / l, az = dz / l;
    if (where(x, z).outside < 1.5) return;
    placed.push({ model, s: where(x, z).s, len: 0, depth: 0, x, y: ground(x, z), z, ax, az, ox: -az, oz: ax });
  };
  for (const it of ITEMS) one(it.model, it.at, it.dir);
  for (const row of BOLLARDS) {
    const L = Math.hypot(row.b[0] - row.a[0], row.b[1] - row.a[1]), k = Math.round(L / row.step);
    for (let i = 0; i <= k; i++) one('bollard', [row.a[0] + ((row.b[0] - row.a[0]) * i) / k, row.a[1] + ((row.b[1] - row.a[1]) * i) / k], [1, 0]);
  }

  let lit: (b: Buf) => void = () => {}, added = 0;
  return {
    shape(st) {
      for (const b of BEDS) st.bed(b.style, b.pts);
      lit = relight(st, tune.roof);
      added = plantTrees(st, tune, trunks, (x, z) => where(x, z).outside, ground, (x, z) => roofs.some((p) => inside(p, x, z, 2.5)));
    },
    lit(b) { lit(b); },
    live(_st, S) {
      const t0 = performance.now();
      const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = hi ? 8 : 4; tex.needsUpdate = true;
      const look = { ...LOOK };
      const undo: (() => void)[] = [() => { tex.dispose(); bmp.close(); }];
      const crowds = ctx.services.get<CrowdsService>('crowds');
      const band = { minY: ref - 2, maxY: ref + 6 };
      let zones = 0;
      const hush = (r: XZ[]) => { if (crowds) undo.push(crowds.suppress(`${OWNER}:${zones++}`, { ring: r, ...band })); };
      const clear = (r: XZ[], affects: 'understory' | 'trees') => { const h = addClearance({ polygon: r, affects, clearGrass: false, margin: affects === 'trees' ? 1.0 : 0.2, yMax: ref + 4 }); undo.push(() => h.remove()); };
      const mask = (r: XZ[], appliesTo: string[]) => ctx.exclusions.addMask(OWNER, { ring: r, appliesTo, ...band });
      undo.push(() => ctx.exclusions.removeOwner(OWNER));

      const spill = new Spill(S.scene.rig, S.scene.lights, look.fill);
      const spots: CrowdSpot[] = [];
      const person = (p: Placed, u: number, w: number, pose: string, seat?: number, turn = 0) => {
        const [x, y, z] = W(p, u, w, 0.04);
        spots.push({ pos: { x, y, z }, heading: Math.atan2(p.ox, p.oz) + turn, pose, style: ['commuter', 'tourist', 'office', 'mixed'][spots.length % 4], ...(seat ? { seatHeight: seat } : {}) });
      };
      roofs.forEach((p, i) => {
        const R = ring(p, 0.3);
        mask(R, ['furniture', 'signs', 'walks']); clear(R, 'understory'); clear(ring(p, 1.2), 'trees'); hush(R);
        spill.add({ p: W(p, p.len / 2, -1.0, 2.6), c: [1, 0.92, 0.82], k: 7, r: 8 });
        if (p.model === 'shelter') person(p, 2.4 * p.sx!, 2.35, 'sit', 0.46);
        if (i % 2 === 0) person(p, p.len * (0.2 + ((i * 0.37) % 0.6)), 0.7 + (i % 3) * 0.5, ['wait', 'phone', 'look', 'talk'][i % 4]!, undefined, ((i * 1.3) % 1.6) - 0.8);
      });
      for (const p of beds) { const R = ring(p); clear(R, 'understory'); hush(R); mask(R, ['furniture']); }
      for (const p of walls) { spill.add({ p: W(p, p.len / 2, -1.5, 4), c: [0.85, 0.9, 1], k: 8, r: 9 }); mask(ring(p, 0.5), ['furniture']); }
      for (const it of ITEMS) {
        const [x, z] = it.at;
        mask([[x - 2.5, z - 2.5], [x + 2.5, z - 2.5], [x + 2.5, z + 2.5], [x - 2.5, z + 2.5]], it.model.startsWith('dir') ? ['signs', 'furniture'] : ['furniture']);
      }
      if (crowds && spots.length) {
        const h = crowds.place({ id: `${OWNER}:people`, owner: 'roads', count: spots.length, fixedCount: true, style: 'commuter', inRaces: true, radius: 220, spots, lighting: { indoor: 0.5, skyVis: 0.6, irradiance: [0.4, 0.38, 0.35] } });
        if (h) undo.push(() => h.release());
      }

      const { mat, u } = bakedMaterial(tex); undo.push(() => mat.dispose());
      const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';
      const mesh = (g: THREE.BufferGeometry) => {
        const m = new THREE.Mesh(g, mat); m.name = 'roads-it-bayfront-bake'; m.matrixAutoUpdate = false; m.userData.noReflection = true;
        root.add(m); undo.push(() => g.dispose()); return m;
      };
      const g = merge(pack, placed, spill.at), f = merge(pack, placed, spill.at, '_far');
      if (dressingSave()) pack.models.clear();
      const pair = g && f ? { near: mesh(g), far: mesh(f), c: g.boundingSphere! } : null;
      race.root.add(root);
      const reach = hi ? 140 : 70;
      const update = (cam: THREE.Camera) => {
        u.bK.value.set(1 / (env.baseExposure * 2 ** S.ev), S.gain * look.street, S.gain * look.own, look.emit);
        u.bG.value.set(look.leaf, look.amb, look.sign, look.sat);
        if (!pair) return;
        const d = pair.c.center.distanceTo(cam.position) - pair.c.radius;
        pair.near.visible = d < reach; pair.far.visible = d >= reach && d < 450;
      };
      update(ctx.camera);
      const count: Record<string, number> = {};
      for (const p of placed) count[p.model] = (count[p.model] ?? 0) + 1;
      const stats = { variant, span: [S0, S1], tris: g ? g.index!.count / 3 : 0, count, people: spots.length, trees: added, buildMs: Math.round(performance.now() - t0), look, root };
      const dispose = () => { root.removeFromParent(); for (const fn of undo.splice(0).reverse()) fn(); on(null); };
      on({ stats, update, dispose });
      return dispose;
    },
  };
}

/** Gives the streetscape's narrow trees broad oval crowns and fills the gaps in its rows. Returns how many were added. */
function plantTrees(st: Street, tune: Tune, trunks: readonly Trunk[], out: (x: number, z: number) => number, ground: (x: number, z: number) => number, taken: (x: number, z: number) => boolean) {
  let i = 0;
  const crown = (position: PlantSpec['position'], height: number, upright = false): PlantSpec => {
    let [species, variant, k] = tune.crowns[i++ % tune.crowns.length]!;
    if (upright && species === 'angsana') [species, variant, k] = ['hero-street-tree', 0, 0.74];
    return { species, variant, position, height, crown: height * k, indoor: tune.tree };
  };
  st.trees = st.trees.map((t) => (t.species === 'hopea' ? crown(t.position, t.height ?? 12) : t));
  const before = st.trees.length;
  for (const row of TREES) {
    if (row.extra && !tune.extra) continue;
    for (const [x, z] of row.at) {
      const y = ground(x, z);
      if (out(x, z) < 3.5 || taken(x, z) || st.blocked(x, z, 0.8) || st.inside(x, z, ['roof', 'solid']) || st.P.solid(x, z, y + 0.5, y + 10)) continue;
      if (trunks.some((k) => k.height > 6 && Math.hypot(k.x - x, k.z - z) < 4)) continue;
      if (st.trees.some((t) => Math.hypot(t.position[0] - x, t.position[2] - z) < 5)) continue;
      st.trees.push(crown([x, y + (st.inside(x, z, ['bed']) ? 0.3 : 0.05), z], row.height * (0.92 + jitter(i) * 0.16), row.upright));
    }
  }
  return st.trees.length - before;
}
