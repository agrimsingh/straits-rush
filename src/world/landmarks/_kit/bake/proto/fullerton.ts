// Demonstration only: carves one bay of the east colonnade out of the built landmark and bakes it.
// Active with ?lmproto=1 or `bake.mjs fullerton/proto`.
import * as THREE from 'three';
import { M } from '../../../fullerton/geom';
import { GOLD } from '../../../fullerton/masonry';
import { H, RUNS, inFrame } from '../../../fullerton/plan';
import { MeshBuilder } from '../../builder';
import { surfaceAt, type Surface } from '../../material';
import type { Vec3 } from '../../pure';
import type { LandmarkDef } from '../../runtime';
import type { ScanId } from '../scans';
import { defineBake, surfaces, type BakeLight, type ScanFields } from '../spec';

const run = RUNS.find((r) => r.f.tag === 'east')!;
const BAY = 9, c0 = run.s0 + BAY * run.step, c1 = c0 + run.step, mid = (c0 + c1) / 2, d = run.depth;
const S0 = c0 - 1.3, S1 = c1 + 1.3, O0 = -d - 0.5, O1 = 3, Y0 = -3.5, Y1 = H.deck + 0.05;

const P = (s: number, y: number, o: number): Vec3 => { const p = run.F.at(s, o); return [p[0], y, p[1]]; };
const D = (s: number, y: number, o: number): Vec3 => [run.F.d[0] * s + run.F.n[0] * o, y, run.F.d[1] * s + run.F.n[1] * o];

const lights: BakeLight[] = [];
const gold = { color: GOLD, soften: 0.4, wrap: 0.35, radius: 0.15, feather: 0.8 };
for (const c of [c0 - run.step, c0, c1, c1 + run.step]) {
  // Uplights washing each column from both flanks.
  for (const k of [-1, 1]) lights.push({ ...gold, type: 'uplight', pos: P(c + k * 1.0, H.base + 0.2, 2.4), target: P(c + k * 0.2, H.colTop - 4, -0.9), cone: 50, intensity: 2.4, reach: 5, range: 18 });
  lights.push({ ...gold, type: 'uplight', pos: P(c, H.base + 0.3, -d + 1.6), target: P(c, 13, -d), cone: 50, intensity: 1.5, reach: 4, range: 14 });
}
for (const m of [mid - run.step, mid, mid + run.step]) {
  lights.push({ type: 'point', pos: P(m, H.colTop - 2.6, -d + 1.8), color: 0xffb060, intensity: 1.2, reach: 3, range: 12, radius: 0.25, soften: 0.4, wrap: 0.2 });
  lights.push({ type: 'area', pos: P(m, 15.6, -d + 0.6), u: D(1.2, 0, 0), v: [0, 1.4, 0], dir: D(0, 0, 1), color: 0xffa850, intensity: 0.8, reach: 2, range: 8 });
  lights.push({ type: 'area', pos: P(m, 10.5, -d + 0.6), u: D(1.2, 0, 0), v: [0, 2, 0], dir: D(0, 0, 1), color: 0xffa850, intensity: 0.6, reach: 2, range: 8 });
  lights.push({ type: 'area', pos: P(m, 2.9, 0.8), u: D(1.2, 0, 0), v: [0, 1.8, 0], dir: D(0, 0, 1), color: 0xffa850, intensity: 0.6, reach: 1.5, range: 6 });
  for (const k of [-1, 1]) lights.push({ ...gold, type: 'uplight', pos: P(m + k * 2.2, 0.4, 1.6), target: P(m + k * 2.2, 7, 0.1), cone: 30, intensity: 1.2, reach: 3, range: 10 });
}
lights.push({ type: 'strip', points: [P(S0 - 4, H.frieze - 0.3, 1.3), P(S1 + 4, H.frieze - 0.3, 1.3)], dir: D(0, 1, -1), color: GOLD, intensity: 2, reach: 1.5, range: 6, wrap: 0.4 });

const st = (scan: ScanId, keep = 0.12): ScanFields => ({ scan, bake: { keep } });
const glass: ScanFields = { bake: { light: 0.25, density: 0.3 } };

const spec = defineBake({
  size: [1024, 0, 0], rays: 64, aoRadius: 4, bounce: 1.5,
  surfaces: surfaces(M, {
    stone: st('shanghai-plaster'), recess: st('shanghai-plaster'), base: st('shanghai-plaster'), col: st('cast-stone'),
    trim: st('cast-stone'), baseTrim: st('cast-stone'), inner: st('cast-stone'), soot: st('cast-stone'), soffit: st('render'),
    rail: { scan: 'render', bake: { keep: 0.3, opacity: 0.5 } },
    pave: { scan: 'paving', bake: { keep: 0 } }, deck: 'concrete',
    metal: { scan: 'metal-painted', bake: { opacity: 0 } }, bulb: { bake: { opacity: 0, emit: { color: 0, intensity: 0 } } },
    bay: glass, bayLow: glass, shop: glass, glassDark: glass,
  }),
  lights,
});

type Vtx = number[]; // p3 n3 uv2 col4 glow phase
const lerpV = (a: Vtx, b: Vtx, t: number) => a.map((v, i) => (i >= 12 ? a[i] : v + (b[i] - v) * t));
function clip(poly: Vtx[], f: (v: Vtx) => number): [Vtx[], Vtx[]] {
  const inn: Vtx[] = [], out: Vtx[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = f(a), db = f(b);
    (da >= 0 ? inn : out).push(a);
    if ((da >= 0) !== (db >= 0)) { const m = lerpV(a, b, da / (da - db)); inn.push(m); out.push(m); }
  });
  return [inn, out];
}
const planes: ((v: Vtx) => number)[] = [
  (v) => inFrame(run.F, [v[0], v[2]])[0] - S0, (v) => S1 - inFrame(run.F, [v[0], v[2]])[0],
  (v) => inFrame(run.F, [v[0], v[2]])[1] - O0, (v) => O1 - inFrame(run.F, [v[0], v[2]])[1],
  (v) => v[1] - Y0, (v) => Y1 - v[1],
];

function fill(b: MeshBuilder, list: [Surface, Vtx[], string[]][]) {
  let cur: Surface | null = null, v: Vtx = [], tintKey = '';
  const weld = new Map<string, number>();
  const one = (s: Surface, poly: Vtx[], keys: string[]) => {
    if (s !== cur) { b.begin(s); cur = s; }
    const ids = poly.map((p, i) => {
      const k = s.index + ':' + keys[i];
      let id = weld.get(k);
      if (id === undefined) { v = p; id = b.vert(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]); weld.set(k, id); }
      return id;
    });
    for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0], ids[i], ids[i + 1]);
  };
  const shade = { ao: () => v[11], glow: () => v[12], phase: () => v[13] };
  for (let i = 0; i < list.length;) {
    const tintOf = ([s, poly]: (typeof list)[number]) => [0, 1, 2].map((k) => Math.round((s.rgb[k] > 0 ? poly[0][8 + k] / s.rgb[k] : 1) * 50) / 50);
    const t = tintOf(list[i]); tintKey = t.join();
    let j = i + 1;
    while (j < list.length && tintOf(list[j]).join() === tintKey) j++;
    const from = i;
    b.shade({ ...shade, tint: t as [number, number, number] }, () => { for (let k = from; k < j; k++) one(...list[k]); });
    i = j;
  }
}

export default function proto(def: LandmarkDef): LandmarkDef {
  return {
    ...def,
    async build(b, lod, ctx) {
      if (lod !== 0) return def.build(b, lod, ctx);
      const tmp = new MeshBuilder(lod, def.id);
      await def.build(tmp, lod, ctx);
      const inside: [Surface, Vtx[], string[]][] = [], outside: [Surface, Vtx[], string[]][] = [];
      tmp.finish().children.forEach((o, mi) => {
        const m = o as THREE.Mesh, g = m.geometry;
        if (!g?.attributes.lmInfo) { b.add(o); return; }
        const { position: p, normal: n, lmUv: u, lmColor: c, lmInfo: inf } = g.attributes, ix = g.index!.array;
        const get = (i: number): Vtx => [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), u.getX(i), u.getY(i), c.getX(i), c.getY(i), c.getZ(i), c.getW(i), inf.getY(i), inf.getZ(i)];
        for (let t = 0; t < ix.length; t += 3) {
          const tri = [ix[t], ix[t + 1], ix[t + 2]], s = surfaceAt(inf.getX(tri[0]));
          const poly0 = tri.map(get);
          let poly = poly0;
          const key = (q: Vtx) => { const i = poly0.indexOf(q); return i >= 0 ? `${mi}.${tri[i]}` : `${mi}.${t}.${q[0]},${q[1]},${q[2]}`; };
          if (planes.some((f) => poly.every((q) => f(q) < 0))) { outside.push([s, poly, poly.map(key)]); continue; }
          for (const f of planes) {
            const [a, z] = clip(poly, f);
            if (z.length >= 3) outside.push([s, z, z.map(key)]);
            poly = a;
            if (poly.length < 3) break;
          }
          if (poly.length >= 3) inside.push([s, poly, poly.map(key)]);
        }
      });
      fill(b, outside);
      b.bakePart('proto', spec, () => fill(b, inside));
    },
  };
}
