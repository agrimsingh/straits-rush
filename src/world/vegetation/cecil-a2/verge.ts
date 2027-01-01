/**
 * The young trees of the Cecil Street streetscape are merged into its meshes. Each is stored as one run of
 * vertices: trunk and limbs first, then leaf cards that end in a shaded core. This finds those runs so single
 * trees can be taken out, resized or copied to another spot. New trees grown in its format go into
 * the same meshes, so they cost no draw calls.
 */
import * as THREE from 'three';
import { merge, type Model, type Pack } from '../../roads/iterate/cecil-bake/pack';
import { Mats } from '../../roads/iterate/cecil-fit/mesh';
import { growCrown, type CrownSpec } from './crown';

export const VERGE = 'roads-it:cecil-bake';
const CARD = 8;
/** How far below its foot each trunk starts. */
const FOOT = -0.3;
/** Occlusion byte of the shaded core cards. */
const CORE = 38;

export interface Grown {
  x: number; y: number; z: number;
  /** Height and crown width of the stored tree. */
  h: number; c: number;
  /** Vertex range in its geometry. */
  a: number; b: number;
}

export interface Copy {
  /** Index into the found trees. */
  src: number;
  x: number; y: number; z: number;
  /** Scale up and across. */
  k: number; w: number;
  /** Turn in radians. */
  turn: number;
  /** A tree grown for this spot in place of a copy of `src`. */
  grow?: { spec: CrownSpec; seed: number; tone: number };
}

const LEAVES = 'roads-it-cecil-leaves';

/** Grows trees in the streetscape's format and keeps them for later layouts. */
class Nursery {
  private M: Mats;
  private made = new Map<string, string>();
  constructor() {
    this.M = new Mats({ mats: [], models: new Map() } as Pack);
    for (const [n, c] of [['card', 0xfff4e6], ['cardd', 0xe6e4d4], ['cfdeep', 0xd2e0c8], ['cfwarm', 0xfff0c0], ['cffresh', 0xe4ffd0], ['cfolive', 0xe8dcb8], ['cfgrass', 0xf4ffc8]] as const) this.M.def(n, 'foliage', c, 0.8, 0, CARD);
    this.M.def('bark', 'bark', 0x5a4c40, 0.9, 0, 0);
    this.M.def('bark2', 'bark', 0x7a6450, 0.9, 0, 0);
    this.M.def('bark3', 'bark', 0x514a42, 0.9, 0, 0);
  }
  build(list: Copy[], far: boolean, leaves: boolean) {
    return merge(this.M.pack, list.map((c) => {
      const g = c.grow!, k = JSON.stringify(g);
      let model = this.made.get(k);
      if (!model) {
        model = `t${this.made.size}`; this.made.set(k, model);
        this.M.put(model, (m) => growCrown(m, g.spec, g.seed));
        for (const n of [model, `${model}_far`]) {
          const whole = this.M.pack.models.get(n)!;
          this.M.pack.models.set(`l${n}`, this.only(whole, true));
          this.M.pack.models.set(n, this.only(whole, false));
        }
      }
      const ax = Math.cos(c.turn), az = Math.sin(c.turn);
      return { model: leaves ? `l${model}` : model, frame: { x: c.x, y: c.y, z: c.z, ax, az, ox: -az, oz: ax }, tone: g.tone };
    }), far ? '_far' : '', leaves);
  }

  /** The leaf cards or the solid faces of a model, without the other's vertices. */
  private only(m: Model, leaves: boolean): Model {
    const keep: number[] = [], to = new Int32Array(m.mat.length);
    m.mat.forEach((id, i) => { to[i] = keep.length; if ((this.M.pack.mats[id].kind === CARD) === leaves) keep.push(i); });
    const pick = <A extends Float32Array | Uint8Array>(a: A, n: number) => {
      const o = new (a.constructor as new (n: number) => A)(keep.length * n);
      keep.forEach((i, j) => { for (let c = 0; c < n; c++) o[j * n + c] = a[i * n + c]; });
      return o;
    };
    const idx: number[] = [];
    for (let t = 0; t < m.idx.length; t += 3) if ((this.M.pack.mats[m.mat[m.idx[t]]].kind === CARD) === leaves) idx.push(to[m.idx[t]], to[m.idx[t + 1]], to[m.idx[t + 2]]);
    return { len: 0, pos: pick(m.pos, 3), nrm: pick(m.nrm, 3), mat: pick(m.mat, 1), aux: pick(m.aux, 3), uv: pick(m.uv, 2), idx: new Uint16Array(idx) };
  }
}

type Arr = Float32Array | Uint8Array;

/** Trees stored in one merged geometry of the streetscape. */
export function findGrown(g: THREE.BufferGeometry): Grown[] {
  const P = g.attributes.position?.array as Float32Array | undefined, M = g.attributes.cbMat?.array as Uint8Array | undefined;
  const U = g.attributes.cbUv?.array as Float32Array | undefined, C = g.attributes.cbCol?.array as Uint8Array | undefined;
  if (!P || !M || !U || !C) return [];
  const n = P.length / 3, card = (i: number) => M[i * 4 + 3] === CARD, foot = (i: number) => Math.abs(U[i * 4 + 2] - FOOT) < 0.03;
  const core = (q: number) => q + 3 < n && card(q) && C[q * 4 + 3] === CORE && C[q * 4 + 15] === CORE && U[q * 4] < 0.01
    && Math.abs(U[q * 4 + 4] - 0.25) < 0.01 && Math.abs(U[q * 4 + 1] - 0.5) < 0.01;
  const out: Grown[] = [];
  let i = 0;
  while (i < n) {
    if (card(i)) { i++; continue; }
    const a = i;
    while (i < n && !card(i)) i++;
    const b = i;
    while (i < n && card(i)) i++;
    if (i === b) break;
    let s = b - 1;
    while (s >= a && !foot(s)) s--;
    if (s < a) continue;
    while (s > a && foot(s - 1)) s--;
    let q = b, cores = 0;
    while (q < i && !core(q)) q += 4;
    while (q < i && core(q)) { q += 4; cores++; }
    if (cores < 4) continue;
    let x = 0, z = 0, m = 0;
    for (let v = s; v < b && foot(v); v++, m++) { x += P[v * 3]; z += P[v * 3 + 2]; }
    x /= m; z /= m;
    const y = P[s * 3 + 1] - U[s * 4 + 2];
    let h = 0, r = 0;
    for (let v = b; v < q; v += 4) {
      let cx = 0, cy = 0, cz = 0;
      for (let w = v; w < v + 4; w++) { cx += P[w * 3] / 4; cy += P[w * 3 + 1] / 4; cz += P[w * 3 + 2] / 4; }
      h = Math.max(h, cy - y); r = Math.max(r, Math.hypot(cx - x, cz - z));
    }
    if (h > 3) out.push({ x, y, z, h: h + 0.4, c: r * 2 + 0.6, a: s, b: q });
  }
  return out;
}

/** A copy of `g` without the trees in `gone`, with `copies` and the geometry `more` added. */
export function regrow(g: THREE.BufferGeometry, trees: Grown[], gone: Set<number>, copies: Copy[], more?: THREE.BufferGeometry | null): THREE.BufferGeometry {
  const src = g.index!.array, n = g.attributes.position.count;
  const owner = new Int32Array(n).fill(-1);
  trees.forEach((t, k) => owner.fill(k, t.a, t.b));
  const keep: number[] = [], own = new Map<number, number[]>();
  for (const c of copies) own.set(c.src, []);
  for (let t = 0; t < src.length; t += 3) {
    const k = owner[src[t]];
    own.get(k)?.push(src[t], src[t + 1], src[t + 2]);
    if (!gone.has(k)) keep.push(src[t], src[t + 1], src[t + 2]);
  }
  const total = copies.reduce((s, c) => s + trees[c.src].b - trees[c.src].a, n) + (more?.attributes.position.count ?? 0);
  const out = new THREE.BufferGeometry(), arrs: Record<string, Arr> = {};
  for (const [name, at] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const from = at.array as Arr, to = new (from.constructor as new (n: number) => Arr)(total * at.itemSize);
    to.set(from);
    let o = n * at.itemSize;
    for (const c of copies) {
      const t = trees[c.src];
      to.set(from.subarray(t.a * at.itemSize, t.b * at.itemSize), o);
      o += (t.b - t.a) * at.itemSize;
    }
    if (more) to.set(more.attributes[name].array as Arr, o);
    arrs[name] = to;
    out.setAttribute(name, new THREE.BufferAttribute(to, at.itemSize, at.normalized));
  }
  const P = arrs.position, N = arrs.normal;
  let o = n;
  for (const c of copies) {
    const t = trees[c.src], cs = Math.cos(c.turn), sn = Math.sin(c.turn);
    for (let v = o; v < o + t.b - t.a; v++) {
      const j = v * 3, dx = (P[j] - t.x) * c.w, dz = (P[j + 2] - t.z) * c.w, nx = N[j], nz = N[j + 2];
      P[j] = c.x + dx * cs - dz * sn; P[j + 1] = c.y + (P[j + 1] - t.y) * c.k; P[j + 2] = c.z + dx * sn + dz * cs;
      N[j] = nx * cs - nz * sn; N[j + 2] = nx * sn + nz * cs;
    }
    for (const v of own.get(c.src)!) keep.push(v - t.a + o);
    o += t.b - t.a;
  }
  if (more) for (const v of more.index!.array as Uint32Array) keep.push(v + o);
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

interface Part { mesh: THREE.Mesh; g: THREE.BufferGeometry; found: Grown[]; ids: number[]; far: boolean; leaves: boolean; made?: THREE.BufferGeometry }

/** Every stored tree of the streetscape, with its near and far copies across the merged meshes. */
export class Verge {
  readonly trees: Grown[] = [];
  private parts: Part[] = [];
  private nursery: Nursery | null = null;

  constructor(root: THREE.Object3D | undefined) {
    // The streetscape adds its meshes in pairs: near, then far.
    (root?.children ?? []).forEach((o, n) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.index) return;
      const found = findGrown(mesh.geometry);
      if (!found.length) return;
      const ids = found.map((f) => {
        let k = this.trees.findIndex((t) => Math.hypot(t.x - f.x, t.z - f.z) < 0.5);
        if (k < 0) k = this.trees.push(f) - 1;
        return k;
      });
      this.parts.push({ mesh, g: mesh.geometry, found, ids, far: n % 2 === 1, leaves: (mesh.material as THREE.Material).name === LEAVES });
    });
  }

  near(x: number, z: number, r = 1.5) {
    let best = -1, d = r;
    this.trees.forEach((t, k) => { const e = Math.hypot(t.x - x, t.z - z); if (e < d) { d = e; best = k; } });
    return best;
  }

  apply(gone: Set<number>, copies: Copy[]) {
    this.restore();
    for (const p of this.parts) {
      const g = new Set<number>(), c: Copy[] = [], fresh: Copy[] = [];
      p.ids.forEach((id, k) => { if (gone.has(id)) g.add(k); });
      for (const q of copies) { const k = p.ids.indexOf(q.src); if (k >= 0) (q.grow ? fresh : c).push({ ...q, src: k }); }
      if (!g.size && !c.length && !fresh.length) continue;
      const more = fresh.length ? (this.nursery ??= new Nursery()).build(fresh, p.far, p.leaves) : null;
      p.mesh.geometry = p.made = regrow(p.g, p.found, g, c, more);
    }
  }

  restore() {
    for (const p of this.parts) if (p.made) { p.mesh.geometry = p.g; p.made.dispose(); p.made = undefined; }
  }
}
