// Ground cover laid flush on the banks of the garden ramps, from the leaf atlas of the garden edges.
// Karts drive over these banks, so every leaf lies within a few centimetres of the surface.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { Leaf, shareAssets, type Cell } from '../../../lookdev/stretch/nature/assets';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { forgiving } from '../../../lookdev/stretch/nature/species';
import type { Trackside } from '../../types';
import type { Built, Host } from '../garden/build';
import { add, bake, clamp, cross, Geo, lift, mix, mul, norm, Rng, sub, UP, type Lamp, type V } from '../garden/geo';
import { WARM } from '../garden/kit';
import { beds, SYSTEM, type Bank } from './flag';

const TUNE = { wash: 22, stud: 1.3, path: 1, tone: 1.05, under: 0.7, dense: 14, size: 0.7, cover: 0.84, tile: 0.8, dome: 1.2, rim: 0.65 };

interface Kind { cells: Cell[]; tone: V }

/** Drifts of ground cover chosen for each stretch. */
const PALETTE: Record<string, string[]> = {
  'shore-hop': ['green', 'deep', 'lime', 'green', 'wine', 'deep'],
  'grove-hop': ['green', 'ixora', 'deep', 'lime', 'green', 'wine'],
  'home-hop': ['deep', 'green', 'white', 'deep', 'lime', 'green'],
};

/** Heights above the bank of the undergrowth and of the patches over it. */
const UNDER = 0.012, OVER = 0.018, TOP = 0.03;

export async function buildPlanting(ctx: WorldContext, race: RaceSession, host: Host, edges: Built): Promise<Built | null> {
  const mat = (edges.root.getObjectByName('it-garden-edge') as THREE.Mesh | undefined)?.material as THREE.Material | undefined;
  const ts = ctx.services.get<Trackside>('trackside');
  if (!mat || !ts || !beds.list.length) return null;
  const t0 = performance.now(), tier = tierFor(ctx);
  const assets = await shareAssets(ctx, tier.leaf, tier.scan);
  const C = assets.cells.map(forgiving), U = C[Leaf.Under]!, H = C[Leaf.Hedge]!;
  const kind = (cells: Cell[], tone: V): Kind => ({ cells, tone: mul(tone, TUNE.tone) });
  const K: Record<string, Kind> = {
    green: kind([H['lod-cluster.murraya0']!, U['lod-cluster.deep0']!, U['tuft.green0']!], [1.05, 1.15, 0.95]),
    deep: kind([U['lod-cluster.deep0']!, U['lod-cluster.broad0']!, U['tuft.deep0']!], [1.0, 1.1, 0.95]),
    lime: kind([H['lod-cluster.duranta0']!, U['lod-cluster.gold0']!, U['tuft.gold0']!], [0.85, 0.95, 0.8]),
    wine: kind([U['lod-cluster.purple0']!, U['tuft.red0']!], [1.15, 1.0, 1.05]),
    white: kind([U['lod-cluster.murrayaW0']!, U['lod-cluster.murrayaW0']!, H['lod-cluster.murraya0']!], [1.05, 1.1, 1.0]),
    ixora: kind([U['lod-cluster.ixR0']!, H['lod-cluster.ixora0']!, U['lod-cluster.ixP0']!], [1.05, 1.05, 1.0]),
  };

  const grow = (g: Geo, b: Bank, L: number, seed: number, pal: string[], share: number, far: boolean) => {
    const R = new Rng(seed + (b.side > 0 ? 7 : 0)), ph = R.r(0, 6), k0 = Math.floor(R.r(0, pal.length));
    const y0 = 0.45, y1 = L - 0.02;
    /** Outer reach of the cover at `y`. */
    const reach = (y: number) => Math.max(0.05, Math.min(b.outer(y) - 0.2, b.width * share * Math.sqrt(clamp((y - y0 + 0.3) / 2.2)) * (0.94 + 0.06 * Math.sin(y * 1.3 + ph))));
    const kindAt = (a: number, y: number) => K[pal[(k0 + Math.floor(Math.max(0, y + a * 0.7 + 0.5 * Math.sin(a * 2 + ph)) / 1.7)) % pal.length]!]!;
    const nAt = (a: number, y: number): V => {
      const n = norm(cross(sub(b.at(a + 0.2, y, 0), b.at(a - 0.2, y, 0)), sub(b.at(a, y + 0.2, 0), b.at(a, y - 0.2, 0))));
      return norm(add(n[1] < 0 ? mul(n, -1) : n, UP, 0.4));
    };
    /** Broad mottling that runs across the tiles. */
    const shadeAt = (a: number, y: number) => clamp(0.78 + 0.14 * Math.sin(y * 2.1 + a * 1.9 + ph) + 0.1 * Math.sin(y * 4.3 - a * 3.7 + ph * 2) - 0.2 * clamp(1 - a / 0.3), 0.4, 1);

    // Undergrowth: a closed mat of leaf tiles, kept inside the patches that fringe it.
    const tile = far ? TUNE.tile * 2 : TUNE.tile, m0 = far ? y0 : y0 + 0.3, inset = far ? 0 : 0.15;
    const rows = Math.ceil((y1 - m0) / tile), cols = Math.max(1, Math.ceil((b.width * share) / tile)), core = H['core.murraya']!, [u0, v0, u1, v1] = core.rect;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const ya = m0 + ((y1 - m0) * i) / rows, yb = m0 + ((y1 - m0) * (i + 1)) / rows;
      const turn = Math.floor(R.r(0, 4)), i0 = g.count;
      g.use(core.layer, mul(K.green!.tone, far ? 1 : TUNE.under));
      const n = far ? 2 : 3;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const y = ya + ((yb - ya) * r) / (n - 1), a = (Math.max(0.02, reach(y) - inset) * (j + c / (n - 1))) / cols;
        let s = c / (n - 1), t = r / (n - 1);
        if (turn & 1) s = 1 - s; if (turn & 2) t = 1 - t;
        g.vert(b.at(a, y, UNDER), nAt(a, y), u0 + (u1 - u0) * (0.08 + 0.84 * s), v0 + (v1 - v0) * (0.08 + 0.84 * t), shadeAt(a, y) * (far ? 1 : 0.8));
      }
      g.grid(i0, n, n);
    }

    /** A patch of leaves draped on the bank. Its shading is domed while the patch itself stays flat. */
    const patch = (a0: number, ya: number, scale: number, h: number) => {
      const S = kindAt(a0 + R.r(-0.2, 0.2), ya + R.r(-0.25, 0.25)), cl = R.pick(S.cells), q = cl.rect;
      const size = Math.min(b.outer(ya) - 0.1, scale * (cl.sizeM[1] < 0.5 ? 0.75 : 1) * R.r(0.8, 1.25)), rot = R.r(0, 6.28), cs = Math.cos(rot), sn = Math.sin(rot);
      const m = size * 0.38, y = clamp(ya, 0.15 + m, L - m), a = clamp(a0, m, Math.max(m, b.outer(y) - 0.14 - m));
      const i0 = g.count, n = far ? 2 : 3, mid = b.at(a, y, h), N0 = nAt(a, y), lit = 0.85 + 0.15 * shadeAt(a, y);
      g.use(cl.layer, mul(S.tone, R.r(0.85, 1.2)));
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const s = c / (n - 1), t = r / (n - 1), x = (s - 0.5) * size, z = (t - 0.5) * size;
        const yy = clamp(y + x * sn + z * cs, 0.15, L), aa = clamp(a + x * cs - z * sn, 0, Math.max(0, b.outer(yy) - 0.14));
        const p = b.at(aa, yy, h), centre = r === 1 && c === 1 && !far;
        g.vert(p, norm(add(N0, sub(p, mid), TUNE.dome / size)), q[0] + (q[2] - q[0]) * s, q[1] + (q[3] - q[1]) * t, far ? 0.85 : lit * (centre ? 1 : TUNE.rim));
      }
      g.grid(i0, n, n);
    };
    const N = Math.ceil((y1 - y0) * b.width * share * (far ? 1.5 : TUNE.dense));
    for (let i = 0; i < N; i++) {
      const y = y0 + ((y1 - y0) * (i + R.next())) / N;
      patch(reach(y) * R.next(), y, far ? 1.2 : TUNE.size, OVER + (TOP - OVER) * R.next());
    }
    if (!far) {
      for (let y = m0; y < y1; y += 0.3) patch(reach(y) - 0.1, y, TUNE.size, OVER + (TOP - OVER) * R.next());
      for (let a = 0.2; a < reach(m0); a += 0.3) patch(a, m0, TUNE.size, OVER + (TOP - OVER) * R.next());
    }
  };

  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'trackside';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const bed of beds.list) {
    if (!bed.banks.length) continue;
    const pal = PALETTE[bed.id] ?? PALETTE['grove-hop']!, share = bed.look === 'path' ? 0.55 : TUNE.cover;
    const lamps: Lamp[] = [{ p: lift(bed.centre, 6), c: WARM, I: TUNE.wash, r: 16, soft: 8 }];
    for (const p of bed.lights) lamps.push({ p, c: WARM, I: TUNE.stud, r: 3, soft: 0.8 });
    for (const f of host.fixes) {
      if (Math.hypot(f.at[0] - bed.centre[0], f.at[2] - bed.centre[2]) > f.r * 2.2 + 12) continue;
      const k = f.I * f.n * TUNE.path;
      if (f.kind === 0) lamps.push({ p: mix(f.p, f.at, 0.35), I: k * 30, r: f.r * 2.2, c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.3, soft: 12, leaf: 0.6 });
      else lamps.push({ p: f.p, I: k * 0.5, r: Math.min(5, f.r), c: f.c });
    }
    const mk = (far: boolean) => {
      const g = new Geo();
      for (const b of bed.banks) grow(g, b, bed.length, bed.seed % 100000, pal, share, far);
      if (!far) tris += g.tris;
      const me = new THREE.Mesh(bake(g, lamps, () => bed.centre[1]), mat);
      me.matrixAutoUpdate = false; me.userData.noReflection = true; me.name = `${SYSTEM}-plants`; root.add(me);
      return me;
    };
    parts.push({ near: mk(false), far: mk(true), c: new THREE.Vector3(...bed.centre) });
  }
  race.root.add(root);
  const nearR = tier.lite ? 60 : 90, stats: Record<string, unknown> = { tris, ramps: parts.length, buildMs: Math.round(performance.now() - t0) };
  const rs: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
    preRender(rc) {
      const cam = rc.camera.position, on = ts.isLayerVisible('feature');
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = on && d < nearR; p.far.visible = on && !p.near.visible && d < 260; }
    },
  };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  pipe?.systems.push(rs);
  return {
    root, u: edges.u, stats,
    dispose() {
      if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); }
      root.removeFromParent(); for (const p of parts) { p.near.geometry.dispose(); p.far.geometry.dispose(); }
      assets.dispose();
    },
  };
}
