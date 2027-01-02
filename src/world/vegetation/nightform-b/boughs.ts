/** Draws the park trees with the atlas and shading of the floodlit bough trees that stand around them. */
import * as THREE from 'three';
import { ParkBatch } from '../../../perf/mem/dressing/trees';
import { AssetPack, assetIO } from '../../../core/assets-io';
import type { Tone } from '../../../render/lighting/photo/shade/tone';
import { indexArray } from '../gpumem/narrow';
import { holdAtlas, type Lean } from '../nightbough/atlas';
import { LOOKS, nightMaterial } from '../nightbough/material';
import { Rig } from '../nightbough/rig';
import type { Plan, Plant } from './layout';
import { Rng, ST, meshPool, clamp, norm, sub, type V } from './mesh';
import { growPark, type ParkForm } from './park';

const PACK = 'vegetation/nightbough.pack.bin';
const { smoothstep } = THREE.MathUtils;

interface Lod { p: number; u: number; l: number; r: number; n: number; i: number; ni: number }
interface Model { form: string; h: number; w: number; clear: number; ext: number; lods: Lod[] }

export interface Boughs {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  trees: { c: THREE.Vector3; r: number }[];
  select(levels: Int8Array): void;
  tick(t: number): void;
  dispose(): void;
}

export async function boughs(plan: Plan, o: {
  scene: THREE.Object3D; root: THREE.Object3D; tone: Tone;
  line: { x: number; z: number }[]; at(s: number, d: number, h?: number): V; rest(): Promise<void>;
  /** Store each tree's values once. */ lean?: boolean; atlas?: Lean | null;
}): Promise<Boughs | null> {
  let pack: AssetPack;
  try { pack = await AssetPack.fromBuffer(await assetIO.read(PACK), PACK); } catch { return null; }
  const atlas = await holdAtlas(PACK, pack, o.atlas ?? null);
  const look = LOOKS.deep;
  const rows = new Float32Array(Math.max(1, plan.plants.length) * 16);
  const table = o.lean ? new THREE.DataTexture(rows, 4, rows.length / 16, THREE.RGBAFormat, THREE.FloatType) : null;
  if (table) { table.minFilter = table.magFilter = THREE.NearestFilter; table.generateMipmaps = false; table.needsUpdate = true; }
  const mat = nightMaterial(atlas.map, atlas.width, atlas.height, o.tone, atlas.more, table);
  mat.set(look);
  const time = { value: new THREE.Vector4() }, material = mat.make(1, 4, time);

  const kit = plan.plants.some((p) => p.model)
    ? { models: (JSON.parse(await pack.text('trees.json')) as { models: Model[] }).models, buf: await pack.read('trees.bin') } : null;

  const rig = new Rig(o.scene, o.line);
  rig.sync();
  const got = plan.plants.map((pl) => rig.at(pl.p[0], pl.p[1] + Math.min(pl.h * 0.65, 11), pl.p[2], pl.w / 2));
  const most = Math.max(0.5, ...got.map((g) => g.e));

  const tight = table ? ParkBatch.make(plan.plants.length) : null, A: number[] = [];
  const { P, U, L, Rl, I, who } = tight ? tight.lists() : { P: [] as number[], U: [] as number[], L: [] as number[], Rl: [] as number[], I: [] as number[], who: [] as number[] };
  meshPool.begin();
  // Geometry is already turned and scaled, so every tree shares one frame.
  const perTree = (i: number, count: number, v: number[]) => {
    if (table) { rows.set(v, i * 16); for (let k = 0; k < count; k++) who.push(i); } else for (let k = 0; k < count; k++) A.push(...v);
  };
  const ranges: [number, number][][] = [], trees: Boughs['trees'] = [];
  const b8 = (v: number) => Math.round(clamp(v) * 255), s8 = (v: number) => Math.round(clamp(v, -1, 1) * 127);
  let n = 0, last = performance.now(), beat = 0.5;

  const order = plan.plants.map((_, i) => i).sort((a, b) => plan.plants[a].s - plan.plants[b].s);
  const beats = new Map<number, number>();
  for (const i of order) { const u = new Rng(plan.plants[i].seed + 1).next(); beat = beat > 0.5 ? u * 0.5 : 0.5 + u * 0.5; beats.set(i, beat); }

  for (const [i, pl] of plan.plants.entries()) {
    const R = new Rng(pl.seed * 3 + 7), r = pl.w / 2, q = got[i];
    const c = o.at(pl.s, 0), to = sub(c, pl.p), dist = Math.hypot(to[0], to[2]) || 1;
    const f: V = [to[0] / dist, 0, to[2] / dist], fw = norm(sub(o.at(pl.s + 10, 0), c));
    const cs = f[0], sn = f[2];
    const lit = rig.count ? 0.75 * (q.e / 0.5) + 0.25 * (q.e / most) : -1;
    // Light crosses the row from the lamps, shifted a little along it per tree.
    const w = smoothstep(lit, 0.05, 0.3) * 2;
    let ax = f[0] + q.dx * w, az = f[2] + q.dz * w;
    const al = dot2(ax, az, fw); ax -= fw[0] * al; az -= fw[2] * al;
    let cl = Math.hypot(ax, az);
    if (cl < 0.3) { ax = f[0]; az = f[2]; cl = 1; }
    const turn = R.r(-0.45, 0.35);
    let lx = ax / cl + fw[0] * turn, lz = az / cl + fw[2] * turn;
    cl = Math.hypot(lx, lz); lx /= cl; lz /= cl;

    const gap = (pl.e ?? 6) - r * 0.5, near = 1 - smoothstep(gap, 0, look.reach);
    const share = (lit < 0 ? near : Math.min(1.2, lit) * (0.25 + 0.75 * near)) ** look.spread;
    const flood = (look.far + (1 - look.far) * share) * (1 - 0.5 * blocked(plan.plants, pl, lx, lz)) * 2 ** (look.beat * (beats.get(i)! - 0.5) * 2);
    const top = q.e > 0 ? clamp(q.y - pl.p[1], 6, 16) : 12;
    const tone = R.r(0.88, 1.12), hue = R.r(-0.7, 0.7), ph = R.r(0.05, 1);
    const rs: [number, number][] = (ranges[i] = []);
    const pool = (low: number, h: number): [number, number, number, number] => [pl.p[0] + lx * r, pl.p[1] + clamp(top, low + (h - low) * 0.2, low + (h - low) * 0.65), pl.p[2] + lz * r, Math.max(3.5, r * 1.1)];
    let h = pl.h, rad = r;

    const list = pl.model && kit ? kit.models.filter((m) => m.form === pl.model) : [];
    if (list.length && kit) {
      // A model of the bough kit, its lit side turned to the lamps.
      const M = R.pick(list), s = pl.h / M.h, sp = clamp(pl.w / M.w / s, 0.8, 1.25), mir = R.p(0.5) ? -1 : 1, b = kit.buf;
      const D = pool(M.clear * s, pl.h);
      rad = (M.w * s * sp) / 2;
      for (const l of M.lods) {
        const p16 = new Int16Array(b, l.p, l.n * 4), u16 = new Uint16Array(b, l.u, l.n * 2), l8 = new Uint8Array(b, l.l, l.n * 4), r8 = new Int8Array(b, l.r, l.n * 4), ix = new Uint16Array(b, l.i, l.ni);
        const k = (M.ext / 32767) * s;
        for (let v = 0; v < l.n; v++) {
          const x = p16[v * 4] * k * sp, y = p16[v * 4 + 1] * k, z = p16[v * 4 + 2] * k * sp * mir;
          P.push(x * lx - z * lz, y, x * lz + z * lx); U.push(u16[v * 2] / 65535, u16[v * 2 + 1] / 65535);
          L.push(l8[v * 4], l8[v * 4 + 1], l8[v * 4 + 2], l8[v * 4 + 3]); Rl.push(r8[v * 4], r8[v * 4 + 1], r8[v * 4 + 2], 0);
        }
        perTree(i, l.n, [pl.p[0], pl.p[1], pl.p[2], 1, 1, 0, 1, 0, flood, tone, hue, ph, ...D]);
        rs.push([I.length, l.ni]);
        for (let v = 0; v < l.ni; v++) I.push(n + ix[v]);
        n += l.n;
      }
    } else {
      const g = growPark({ form: pl.kind as ParkForm, h: pl.h, w: pl.w, clear: pl.clear, seed: pl.seed, front: pl.front, back: pl.back, fill: pl.fill, face: across(o.at(pl.s - 40, 0), pl.p, cs, sn),
        light: norm([lx * cs + lz * sn, 0.45, -lx * sn + lz * cs]) });
      const D = pool(g.low, g.height);
      h = g.height; rad = g.radius;
      for (const { m, l, r: rr } of g.lods) {
        for (let v = 0; v < m.n; v++) {
          const x = m.a[v * ST], y = m.a[v * ST + 1], z = m.a[v * ST + 2], wood = l[v * 4 + 3] > 0.5;
          P.push(x * cs - z * sn, y, x * sn + z * cs);
          // Bark tiles in the shader at twenty repeats per unit.
          if (wood) U.push(m.a[v * ST + 6] / 20 + 0.4, m.a[v * ST + 7] / 20 + 0.4); else U.push(m.a[v * ST + 6], m.a[v * ST + 7]);
          L.push(b8(l[v * 4]), b8(l[v * 4 + 1]), b8(l[v * 4 + 2] / 2), wood ? 255 : 0);
          Rl.push(s8(rr[v * 3]), s8(rr[v * 3 + 1]), s8(rr[v * 3 + 2]), 0);
        }
        perTree(i, m.n, [pl.p[0], pl.p[1], pl.p[2], 1, 1, 0, 1, 0, flood, tone, hue, ph, ...D]);
        rs.push([I.length, m.ni]);
        for (let v = 0; v < m.ni; v++) I.push(n + m.idx[v]);
        n += m.n;
        meshPool.give(m);
      }
    }
    trees.push({ c: new THREE.Vector3(pl.p[0], pl.p[1] + h / 2, pl.p[2]), r: Math.max(rad, h / 2) + 2 });
    if (performance.now() - last > 8) { await o.rest(); last = performance.now(); }
  }

  meshPool.end();
  const g = new THREE.BufferGeometry(), kept = tight?.finish(g, n);
  if (kept) {
    // filled above
  } else if (table) {
    const Q = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { Q[v * 4] = P[v * 3]; Q[v * 4 + 1] = P[v * 3 + 1]; Q[v * 4 + 2] = P[v * 3 + 2]; Q[v * 4 + 3] = who[v]; }
    g.setAttribute('nfP', new THREE.BufferAttribute(Q, 4));
    // Leaf and bark coordinates both lie within 0..1.
    g.setAttribute('nfU', U.every((u) => u >= 0 && u <= 1) ? new THREE.BufferAttribute(Uint16Array.from(U, (u) => Math.round(u * 65535)), 2, true) : new THREE.Float32BufferAttribute(U, 2));
  } else {
    g.setAttribute('nfP', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('nfU', new THREE.Float32BufferAttribute(U, 2));
    const per = new THREE.InterleavedBuffer(Float32Array.from(A), 16);
    ['nfA', 'nfB', 'nfC', 'nfD'].forEach((k, j) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(per, 4, j * 4)));
  }
  if (!kept) {
    g.setAttribute('nfL', new THREE.Uint8BufferAttribute(L, 4, true));
    g.setAttribute('nfR', new THREE.Int8BufferAttribute(Rl, 4, true));
  }
  const cap = ranges.reduce((a, r) => a + r[0][1], 0);
  const all = kept ?? Uint32Array.from(I), index = new THREE.BufferAttribute(table ? indexArray(n, cap) : new Uint32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
  g.setIndex(index); g.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'nightform-b-park'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = -5;
  mesh.userData.noMerge = true; mesh.userData.noCull = true; mesh.userData.noReflection = true; mesh.userData.reflection = false;
  return {
    mesh, trees,
    select(levels) {
      const out = index.array as Uint16Array | Uint32Array;
      let k = 0;
      for (let t = 0; t < levels.length; t++) {
        const r = levels[t] >= 0 ? ranges[t][levels[t]] : undefined;
        if (!r) continue;
        out.set(all.subarray(r[0], r[0] + r[1]), k); k += r[1];
      }
      g.setDrawRange(0, k); mesh.visible = k > 0;
      if (k) { index.clearUpdateRanges(); index.addUpdateRange(0, k); index.needsUpdate = true; }
    },
    tick(t) { time.value.z = t; },
    dispose() { g.dispose(); material.dispose(); table?.dispose(); atlas.release(); },
  };
}

/** Heading across the line of sight from `eye`, in a tree's frame. Crowns open toward drivers coming up the road. */
const across = (eye: V, p: V, cs: number, sn: number) => { const x = p[0] - eye[0], z = p[2] - eye[2]; return Math.atan2(-x * sn + z * cs, x * cs + z * sn) + Math.PI / 2; };
const dot2 = (x: number, z: number, f: V) => x * f[0] + z * f[2];

/** How much of the light reaching this tree its neighbours take. */
function blocked(all: Plant[], me: Plant, lx: number, lz: number) {
  let b = 0;
  for (const o of all) {
    const dx = o.p[0] - me.p[0], dz = o.p[2] - me.p[2];
    if (o === me) continue;
    const along = dx * lx + dz * lz, side = Math.abs(dx * lz - dz * lx);
    // Open pruned crowns let more through.
    if (along > 2 && along < 35 && o.h > me.h * 0.6) b = Math.max(b, (1 - smoothstep(side, o.w * 0.2, o.w / 2 + me.w * 0.2)) * (o.kind === 'pruned' ? 0.5 : 1));
  }
  return b;
}
