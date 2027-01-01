// Reversible removal of the content a photographic layer replaces. Collision is never touched.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { CrowdsService } from '../../../crowds/api';
import type { CrowdStandIn } from '../../../crowds/shared/standin';
import type { Trackside } from '../../../trackside/types';
import { inPolygon, query } from '../../../vegetation/core/api';
import { IS_TALL, type VegField } from '../../../vegetation/runtime/field';
import type { Hidden, HideFilter, LayerId, XZ } from './api';
import type { Loc, Route } from './route';

type Test = (x: number, y: number, z: number) => boolean;

/** An area to clear. `band` gives the lateral interval at s. */
export interface Region {
  s: [number, number];
  band?: (s: number) => [number, number];
  /** Height above the road. */
  h?: [number, number];
  discs?: [number, number, number][];
  polygon?: XZ[];
  ids?: string[];
  parts?: string[];
  test?: Test;
}

const REACH: Record<LayerId, number> = { road: 0, verge: 12, edge: 1.6, crowd: 25, trees: 40, fronts: 40, light: 0 };
const HEIGHT: Partial<Record<LayerId, [number, number]>> = { road: [-1, 1.2], verge: [-2, 0.6], edge: [-0.6, 1.7], crowd: [-6, 30], trees: [-10, 40] };

export function regionOf(R: Route, layer: LayerId, f: HideFilter = {}): Region {
  const s = f.s ?? [R.s0, R.s1], reach = f.reach ?? REACH[layer], base = { s, parts: f.parts, test: f.test, h: HEIGHT[layer] };
  if (f.ids?.length && !f.s && !f.discs && !f.polygon) return { ...base, ids: f.ids };
  if (f.discs || f.polygon) return { ...base, discs: f.discs, polygon: f.polygon, ids: f.ids };
  const inner = layer === 'edge' ? -1.2 : layer === 'verge' ? -1 : layer === 'fronts' ? 0 : -Infinity;
  const band = (at: number): [number, number] => {
    const L = R.edge(at, 1), Rt = R.edge(at, -1);
    if (f.side === 'left') return [inner === -Infinity ? 0 : L + inner, L + reach];
    if (f.side === 'right') return [-Rt - reach, inner === -Infinity ? 0 : -Rt - inner];
    return [-Rt - reach, L + reach];
  };
  const test = !f.side && inner > -Infinity ? (x: number, y: number, z: number) => {
    const l = R.locate(x, z); return !!l && Math.abs(l.lateral) - l.edge >= inner && (!f.test || f.test(x, y, z));
  } : f.test;
  return { ...base, band, test, ids: f.ids };
}

// ---------------------------------------------------------------- geometry cutting

/** Degenerate the triangles of `g` whose centroid passes. Independent cuts may be undone in any order. */
function cutMesh(m: THREE.Mesh, box: THREE.Box3, hit: Test, any = false, only?: (v: number) => boolean): Hidden | null {
  const g = m.geometry, P = g?.attributes.position;
  if (!P) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const W = m.matrixWorld, e = W.elements;
  const plain = e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0;
  if (!(plain ? g.boundingBox! : g.boundingBox!.clone().applyMatrix4(W)).intersectsBox(box)) return null;
  const made = !g.index;
  if (made) g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: P.count }, (_, i) => i), 1));
  const I = g.index!, A = I.array as Uint16Array | Uint32Array, at: number[] = [], was: number[] = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const get = (k: number, i: number) => { v[k].fromBufferAttribute(P, i); if (!plain) v[k].applyMatrix4(W); return v[k]; };
  for (let i = 0; i + 2 < A.length; i += 3) {
    const p = A[i], q = A[i + 1], r = A[i + 2];
    if (p === q || (only && !only(p))) continue;
    const a = get(0, p), b = get(1, q), c = get(2, r), x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3;
    if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
    if (hit(x, (a.y + b.y + c.y) / 3, z) || (any && (hit(a.x, a.y, a.z) || hit(b.x, b.y, b.z) || hit(c.x, c.y, c.z)))) {
      at.push(i); was.push(q, r); A[i + 1] = A[i + 2] = p;
    }
  }
  if (!at.length) return null;
  I.needsUpdate = true;
  return { count: at.length, restore() { at.forEach((i, k) => { A[i + 1] = was[k * 2]; A[i + 2] = was[k * 2 + 1]; }); I.needsUpdate = true; } };
}

/** Park matching instances of an instanced buffer far below the world. */
function cutInstances(g: THREE.InstancedBufferGeometry, hit: Test): Hidden | null {
  const name = Object.keys(g.attributes).find((k) => /pos/i.test(k) && (g.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute && g.attributes[k].itemSize >= 3);
  if (!name) return null;
  const pos = g.attributes[name] as THREE.InstancedBufferAttribute, n = Math.min(g.instanceCount, pos.count), saved: [number, number][] = [];
  for (let i = 0; i < n; i++) if (hit(pos.getX(i), pos.getY(i), pos.getZ(i))) { saved.push([i, pos.getY(i)]); pos.setY(i, -1e5); }
  if (!saved.length) return null;
  pos.needsUpdate = true;
  return { count: saved.length, restore() { for (const [i, y] of saved) pos.setY(i, y); pos.needsUpdate = true; } };
}

function cutInstanced(m: THREE.InstancedMesh, hit: Test): Hidden | null {
  const A = m.instanceMatrix.array as Float32Array, saved: [number, number[]][] = [], v = new THREE.Vector3();
  for (let i = 0; i < m.count; i++) {
    const o = i * 16; v.set(A[o + 12], A[o + 13], A[o + 14]).applyMatrix4(m.matrixWorld);
    if (!hit(v.x, v.y, v.z)) continue;
    saved.push([o, Array.from(A.subarray(o, o + 12))]); A.fill(0, o, o + 12);
  }
  if (!saved.length) return null;
  m.instanceMatrix.needsUpdate = true;
  return { count: saved.length, restore() { for (const [o, s] of saved) A.set(s, o); m.instanceMatrix.needsUpdate = true; } };
}

type Kind = 'road' | 'ground' | 'edge' | 'fronts' | 'trees' | 'crowd' | 'mixed' | 'keep';
/** What a mesh of an authored stretch holds, judged by its name. */
function kindOf(o: THREE.Object3D, root: THREE.Object3D): Kind {
  let n = '';
  for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) n += ' ' + q.name.toLowerCase();
  const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
  n += ' ' + (mat?.name ?? '').toLowerCase();
  if (/glow|halo|flame|towers|skyline|overhead|gantry/.test(n)) return 'keep';
  if (/^trace-(under|fade)/.test(o.name)) return 'road';
  if (/crowd|fans|people/.test(n)) return 'crowd';
  if (/foliage|leaves|plant|tree|hedge|shrub/.test(n)) return 'trees';
  if (/road|paint/.test(n)) return 'road';
  if (/ground|lawn|paving|terrain|carpark|shade|contact/.test(n)) return 'ground';
  if (/fence|signs|prints/.test(n)) return 'keep';
  if (/glass|lettering|structures/.test(n)) return 'fronts';
  if (/edges/.test(n)) return 'edge';
  return 'mixed';
}

// ---------------------------------------------------------------- crowd stand-in

interface CrowdPart { count: number; pts: Float32Array; each: Float32Array; at: THREE.Vector3 }

export class CrowdSwap implements CrowdStandIn {
  hidden = 0;
  private tests = new Set<Test>();
  private parts = new Set<CrowdPart>();
  private on = false;
  constructor(private ctx: WorldContext) {}
  private sync() {
    const want = this.tests.size > 0 || this.parts.size > 0;
    if (want === this.on) return;
    const svc = this.ctx.services.get<CrowdsService>('crowds');
    if (!svc?.standIn) return;
    this.on = want; this.hidden = 0; svc.standIn(want ? this : null);
  }
  hide(t: Test): () => void { this.tests.add(t); this.sync(); return () => { this.tests.delete(t); this.sync(); }; }
  show(p: CrowdPart): () => void { this.parts.add(p); this.sync(); return () => { this.parts.delete(p); this.sync(); }; }
  hides(x: number, y: number, z: number) { for (const t of this.tests) if (t(x, y, z)) return true; return false; }
  /** People within the distance the simulated crowd covers on medium. */
  shown() {
    const c = this.ctx.camera.position; let n = 0;
    for (const p of this.parts) n += p.each.length ? this.count(p, c.x, c.y, c.z, 210, Infinity) : c.distanceTo(p.at) < 250 ? p.count : 0;
    return Math.round(n);
  }
  within(x: number, y: number, z: number, r: number, band: number) {
    let n = 0; for (const p of this.parts) n += this.count(p, x, y, z, r, band); return n;
  }
  private count(p: CrowdPart, x: number, y: number, z: number, r: number, band: number) {
    let n = 0; const P = p.pts;
    for (let i = 0; i < p.each.length; i++) { const dx = P[i * 3] - x, dz = P[i * 3 + 2] - z; if (dx * dx + dz * dz <= r * r && Math.abs(P[i * 3 + 1] - y) <= band) n += p.each[i]; }
    return n;
  }
  total() { let n = 0; for (const p of this.parts) n += p.count; return n; }
  tick() { this.sync(); }
  dispose() { this.tests.clear(); this.parts.clear(); this.sync(); }
}

// ---------------------------------------------------------------- hider

export class Hiding {
  private jobs = new Set<() => void>();
  private n = 0;
  constructor(private ctx: WorldContext, private race: RaceSession, private R: Route, private crowd: CrowdSwap) {}

  update() {
    const scan = ++this.n % 30 === 0;
    if (scan) for (const j of this.jobs) j();
  }

  private boxOf(g: Region) {
    const b = new THREE.Box3(), v = new THREE.Vector3();
    if (g.band) for (let s = g.s[0]; ; s = Math.min(g.s[1], s + 5)) {
      const [lo, hi] = g.band(s);
      b.expandByPoint(v.fromArray(this.R.point(s, lo))); b.expandByPoint(v.fromArray(this.R.point(s, hi)));
      if (s >= g.s[1]) break;
    }
    const y0 = this.R.box.min.y, y1 = this.R.box.max.y;
    for (const [x, z, r] of g.discs ?? []) { b.expandByPoint(v.set(x - r, y0, z - r)); b.expandByPoint(v.set(x + r, y1, z + r)); }
    for (const [x, z] of g.polygon ?? []) { b.expandByPoint(v.set(x, y0, z)); b.expandByPoint(v.set(x, y1, z)); }
    if (!b.isEmpty()) { b.min.y -= (g.h ? -g.h[0] : 20) + 2; b.max.y += (g.h ? g.h[1] : 400) + 2; b.min.x -= 1; b.min.z -= 1; b.max.x += 1; b.max.z += 1; }
    return b;
  }

  private flat(g: Region): (x: number, z: number, l?: Loc | null) => boolean {
    if (g.band) return (x, z, l = this.R.locate(x, z)) => {
      if (!l || l.s < g.s[0] || l.s > g.s[1]) return false;
      const [lo, hi] = g.band!(l.s); return l.lateral >= lo && l.lateral <= hi;
    };
    return (x, z) => !!g.discs?.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 <= r * r) || (!!g.polygon && inPolygon(x, z, g.polygon));
  }

  /** `meshesOnly` clears just authored stretch meshes. */
  hide(layer: LayerId, g: Region, meshesOnly = false): Hidden {
    const R = this.R, undo: (() => void)[] = [];
    let count = 0, live = true;
    const take = (h: Hidden | null | undefined) => { if (h) { count += h.count; undo.push(() => h.restore()); } };
    const box = this.boxOf(g), flat = this.flat(g), area = !!(g.band || g.discs || g.polygon);
    const inBox = (x: number, z: number) => x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z;
    const hit: Test = (x, y, z) => {
      if (!inBox(x, z)) return false;
      const l = g.band || g.h ? R.locate(x, z) : null;
      if (!flat(x, z, l)) return false;
      if (g.h && l && (y - l.y < g.h[0] || y - l.y > g.h[1])) return false;
      return !g.test || g.test(x, y, z);
    };
    // Ignores height.
    const low: Test = (x, y, z) => inBox(x, z) && flat(x, z) && (!g.test || g.test(x, y, z));
    const ts = this.ctx.services.get<Trackside>('trackside');
    const kit = (layers: string[], f: Test = hit) => {
      if (!ts?.cut || !layers.length || meshesOnly) return;
      undo.push(ts.cut({ layers, box, hit: (x, y, z) => f(x, y, z), taken: (_g, gone) => { count += gone.length / 3; } }));
    };
    const seen = new WeakSet<object>(), scans: (() => void)[] = [];
    const once = (o: object, f: () => void) => { if (!seen.has(o)) { seen.add(o); f(); } };
    const authored = (accept: (k: Kind, name: string) => Test | null) => scans.push(() => {
      for (const root of this.race.root.children) {
        if (root.userData.perfLayer !== 'lookdev' || root.userData.photo) continue;
        const walk = (o: THREE.Object3D) => {
          const own = o.userData.hideWhere as ((t: Test) => Hidden) | undefined;
          if (own) { once(o, () => { const f = accept(kindOf(o, root), o.name); if (f) take(own(f)); }); return; }
          const m = o as THREE.Mesh;
          if (m.isMesh && m.geometry) once(m.geometry, () => {
            const f = accept(kindOf(m, root), m.name); if (!f) return;
            m.updateWorldMatrix(true, false);
            if ((m as THREE.InstancedMesh).isInstancedMesh) take(cutInstanced(m as THREE.InstancedMesh, f));
            else if ((m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) take(cutInstances(m.geometry as THREE.InstancedBufferGeometry, f));
            else take(cutMesh(m, box, f));
          });
          for (const c of o.children) walk(c);
        };
        for (const c of root.children) walk(c);
      }
    });
    const named = g.parts && layer !== 'trees' ? (n: string) => g.parts!.some((p) => n.includes(p)) : null;

    if (area) switch (layer) {
      case 'edge': {
        const posts = (ts?.edgeCover?.posts ?? []).filter((p) => inBox(p.x, p.z));
        const f: Test = g.parts ? hit : (x, y, z) => hit(x, y, z) && !posts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + 0.3) ** 2 && (p.sign || y > p.y + 0.2));
        kit(g.parts ?? ['solid', 'detail'], f);
        // Glows of the marker lamps that sat on the removed barriers. Pools on the ground stay.
        if (!g.parts) kit(['fx'], (x, y, z) => {
          if (!low(x, y, z)) return false;
          const l = R.locate(x, z), h = l ? y - l.y : -1;
          return h > 0.3 && h < 1.6 && !posts.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + 0.3) ** 2 && (p.sign || y > p.y + 0.2));
        });
        if (!g.parts) authored((k) => (k === 'edge' || k === 'mixed' ? f : null));
        break;
      }
      case 'crowd': {
        // Cache per half metre; the test runs for every person each frame.
        const memo = new Map<number, boolean>();
        const f: Test = (x, y, z) => {
          if (!inBox(x, z)) return false;
          const k = (Math.floor(x * 2) + 32768) * 65536 + Math.floor(z * 2) + 32768;
          let r = memo.get(k); if (r === undefined) memo.set(k, (r = hit(x, y, z))); return r;
        };
        if (!meshesOnly) undo.push(this.crowd.hide(f));
        authored((k) => (k === 'crowd' ? f : null));
        break;
      }
      case 'trees': {
        if (!meshesOnly) {
          const all = !!g.parts?.includes('all'), low = !!g.parts?.includes('planting');
          let field: VegField | null = null;
          scans.push(() => {
            const F = query.current as VegField | null;
            if (!F?.hide || F === field) return;
            field = F;
            let n = 0, counting = true;
            const off = F.hide({ bounds: [box.min.x, box.min.z, box.max.x, box.max.z], plant: (i) => {
              const d = F.d;
              if (!(all || !!IS_TALL[d.sp[i]] !== low) || !hit(d.x[i], d.y[i], d.z[i])) return false;
              if (counting && F.present(i)) n++;
              return true;
            } });
            counting = false; take({ count: n, restore: off });
          });
        }
        authored((k) => (k === 'trees' ? hit : null));
        break;
      }
      default: break;
    }
    if (named && area) authored((_k, n) => (named(n) ? hit : null));

    if (scans.length) { const scan = () => scans.forEach((f) => f()); scan(); this.jobs.add(scan); undo.push(() => this.jobs.delete(scan)); }
    const swap = layer === 'crowd' ? this.crowd : null;
    return {
      get count() { return count + (swap && live ? swap.hidden : 0); },
      restore() { if (!live) return; live = false; for (const u of undo.splice(0).reverse()) u(); },
    };
  }
}
