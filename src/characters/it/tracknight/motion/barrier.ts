/** Finds the top of the barrier in front of a spectator by measuring the solid trackside geometry. */
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';

/** A ledge to rest arms on: the point on its near top edge and the horizontal direction toward it. `depth` is the usable depth. */
export interface Ledge { x: number; y: number; z: number; dx: number; dz: number; gap: number; depth: number; /** A fence stands over it. */ fenced: boolean }

const CELL = 2;
const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
type Near = (x: number, z: number) => number | null;

/** Calls `f` for every triangle of the given meshes that starts near the spots. */
function eachTri(meshes: THREE.Mesh[], near: Near, lo: number, hi: number, f: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ny: number, ground: number) => void, box?: THREE.Box3) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), inst = new THREE.Matrix4(), bb = new THREE.Box3();
  for (const mesh of meshes) {
    const g = mesh.geometry, P = g.attributes.position;
    if (!P) continue;
    mesh.updateWorldMatrix(true, false);
    const I = g.index, n = Math.min(I ? I.count : P.count, g.drawRange.start + g.drawRange.count), im = mesh as THREE.InstancedMesh, copies = im.isInstancedMesh ? im.count : 1;
    if (!g.boundingBox) g.computeBoundingBox();
    const idx = I ? I.array : null;
    for (let k = 0; k < copies; k++) {
      if (im.isInstancedMesh) { im.getMatrixAt(k, inst); m.multiplyMatrices(mesh.matrixWorld, inst); } else m.copy(mesh.matrixWorld);
      if (box && !bb.copy(g.boundingBox!).applyMatrix4(m).intersectsBox(box)) continue;
      for (let t = g.drawRange.start; t + 2 < n; t += 3) {
        const i0 = idx ? idx[t]! : t, i1 = idx ? idx[t + 1]! : t + 1;
        if (i0 === i1) continue;
        a.fromBufferAttribute(P, i0).applyMatrix4(m);
        const ground = near(a.x, a.z);
        if (ground === null || a.y < ground + lo || a.y > ground + hi) continue;
        b.fromBufferAttribute(P, i1).applyMatrix4(m);
        c.fromBufferAttribute(P, idx ? idx[t + 2]! : t + 2).applyMatrix4(m);
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
        if (len > 1e-7) f(a, b, c, ny / len, ground);
      }
    }
  }
}

class Grid {
  readonly T: number[] = [];
  private cells = new Map<number, number[]>();
  add(v: number[], x0: number, x1: number, z0: number, z1: number) {
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return;
    const id = this.T.length;
    for (const x of v) this.T.push(x);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j), l = this.cells.get(k);
      if (l) l.push(id); else this.cells.set(k, [id]);
    }
  }
  at(x: number, z: number) { return this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); }
}

/** Keeps the longest horizontal span of an upright triangle. */
function span(G: Grid, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, min: number) {
  const P = [a, b, c];
  let p = a, q = b, best = -1;
  for (let i = 0; i < 3; i++) { const u = P[i]!, v = P[(i + 1) % 3]!, l = Math.hypot(u.x - v.x, u.z - v.z); if (l > best) { best = l; p = u; q = v; } }
  if (best > min) G.add([p.x, p.z, q.x, q.z, Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)], Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.z, q.z), Math.max(p.z, q.z));
}

/** Upward-facing triangles between knee and chest height, and the fences standing over them. */
export class Ledges {
  private tops = new Grid();
  private fences = new Grid();
  private walls = new Grid();

  /** `near(x, z)` returns the ground height where ledges matter, or null. */
  measure(solid: THREE.Mesh[], fence: THREE.Mesh[], near: Near, box?: THREE.Box3) {
    eachTri(solid, near, -1, 6, (a, b, c, ny, g) => {
      if (Math.abs(ny) > 0.7) { if (a.y > g + 0.2 && a.y < g + 2.6) this.add(a, b, c); }
      else if (Math.max(a.y, b.y, c.y) > g + 0.8 && Math.min(a.y, b.y, c.y) < g + 1.8) span(this.walls, a, b, c, 0.02);
    }, box);
    eachTri(fence, near, -1.5, 8, (a, b, c, ny) => { if (Math.abs(ny) <= 0.7) span(this.fences, a, b, c, 0.05); }, box);
    return this;
  }

  add(a: THREE.Vector3Like, b: THREE.Vector3Like, c: THREE.Vector3Like) {
    this.tops.add([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z));
  }

  addFence(x0: number, z0: number, x1: number, z1: number, lo: number, hi: number) {
    this.fences.add([x0, z0, x1, z1, lo, hi], Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1));
  }

  /** Highest surface over (x, z) between lo and hi, or -Infinity. */
  top(x: number, z: number, lo: number, hi: number) {
    const l = this.tops.at(x, z), T = this.tops.T;
    let best = -Infinity;
    if (l) for (const o of l) {
      const ax = T[o]!, az = T[o + 2]!, bx = T[o + 3]! - ax, bz = T[o + 5]! - az, cx = T[o + 6]! - ax, cz = T[o + 8]! - az;
      const d = bx * cz - bz * cx, px = x - ax, pz = z - az;
      const u = (px * cz - pz * cx) / d, v = (bx * pz - bz * px) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = T[o + 1]! + u * (T[o + 4]! - T[o + 1]!) + v * (T[o + 7]! - T[o + 1]!);
      if (y >= lo && y <= hi && y > best) best = y;
    }
    return best;
  }

  /** Distance to the first fence crossing the ray at height y. */
  fence(x: number, y: number, z: number, dx: number, dz: number, reach: number) {
    const T = this.fences.T, seen = new Set<number[]>();
    let best = Infinity;
    for (let s = 0; s <= reach + 1; s += 1) for (const side of [-0.1, 0.1]) {
      const l = this.fences.at(x + dx * Math.min(s, reach) - dz * side, z + dz * Math.min(s, reach) + dx * side);
      if (!l || seen.has(l)) continue;
      seen.add(l);
      for (const o of l) {
        if (y < T[o + 4]! || y > T[o + 5]!) continue;
        const ex = T[o + 2]! - T[o]!, ez = T[o + 3]! - T[o + 1]!, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const px = T[o]! - x, pz = T[o + 1]! - z, t = (px * ez - pz * ex) / den, u = (px * dz - pz * dx) / den;
        if (t >= 0 && t <= reach && u >= 0 && u <= 1 && t < best) best = t;
      }
    }
    return best;
  }

  /** Whether a post or wall stands within `r` of this point. */
  crowded(x: number, y: number, z: number, r: number) {
    const T = this.walls.T;
    for (const i of [-r, r]) for (const j of [-r, r]) for (const o of this.walls.at(x + i, z + j) ?? []) {
      if (y < T[o + 4]! || y > T[o + 5]!) continue;
      const ex = T[o + 2]! - T[o]!, ez = T[o + 3]! - T[o + 1]!;
      const u = Math.max(0, Math.min(1, ((x - T[o]!) * ex + (z - T[o + 1]!) * ez) / (ex * ex + ez * ez)));
      if (Math.hypot(T[o]! + ex * u - x, T[o + 1]! + ez * u - z) < r) return true;
    }
    return false;
  }

  scan(x: number, y: number, z: number, dx: number, dz: number, reach: number, from = 0.1, step = 0.03): [number, number] | null {
    for (let s = from; s <= reach; s += step) {
      const t = this.top(x + dx * s, z + dz * s, y + 0.75, y + 1.3);
      if (t > -Infinity) return [s, t];
    }
    return null;
  }

  /** The first ledge within `reach` of someone at (x, y, z) looking along (dx, dz). */
  find(x: number, y: number, z: number, dx: number, dz: number, reach = 1.3): Ledge | null {
    let hit = this.scan(x, y, z, dx, dz, reach, 0.1, 0.05);
    if (!hit) return null;
    // Square up to the edge from two more probes beside the first.
    for (let pass = 0; pass < 2; pass++) {
      const sx = -dz * 0.35, sz = dx * 0.35, from = Math.max(0, hit[0] - 0.4);
      const L = this.scan(x + sx, y, z + sz, dx, dz, hit[0] + 0.4, from, 0.015), R = this.scan(x - sx, y, z - sz, dx, dz, hit[0] + 0.4, from, 0.015);
      if (!L || !R || Math.abs(L[1] - R[1]) > 0.08) return null;
      const ex = 2 * sx + dx * (L[0] - R[0]), ez = 2 * sz + dz * (L[0] - R[0]), l = Math.hypot(ex, ez) || 1;
      let nx = ez / l, nz = -ex / l;
      if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
      dx = nx; dz = nz;
      hit = this.scan(x, y, z, dx, dz, reach, Math.max(0.05, hit[0] - 0.3), 0.01);
      if (!hit) return null;
    }
    const [s, t] = hit;
    let depth = 0.02, top = t;
    while (depth < 0.6) {
      const q = this.top(x + dx * (s + depth), z + dz * (s + depth), t - 0.06, t + 0.06);
      if (q === -Infinity) break;
      top = Math.max(top, q); depth += 0.02;
    }
    // A fence in front of or on the ledge, or something tall on it, leaves no room for arms.
    const wire = this.fence(x, top + 0.25, z, dx, dz, s + 0.6) - s, fenced = wire < depth;
    depth = Math.min(depth, wire);
    if (depth < (fenced ? 0.05 : 0.03)) return null;
    if (this.crowded(x + dx * s, top + 0.3, z + dz * s, 0.38)) return null;
    // Nothing lower in the way of stepping up.
    for (let f = 0.2; f < s - 0.25; f += 0.1) if (this.top(x + dx * f, z + dz * f, y + 0.3, y + 0.75) > -Infinity) return null;
    return { x: x + dx * s, y: top, z: z + dz * s, dx, dz, gap: s, depth, fenced };
  }
}

const SKIP = /shadow|fence|glow|road|decal|fx|glare|leaves|crowd|hero-near/i;
const TILE = 48;

interface Trackside { layers?: Record<string, THREE.Object3D[]>; edgeCover?: { barriers?: { points: [number, number, number][]; kind: string }[] }; spectators?: { kind: string; footprint: [number, number][] }[] }

/** Ledges along a whole lap, measured one tile at a time as people appear. */
export class LapLedges {
  readonly ledges = new Ledges();
  private done = new Set<number>();
  private kinds = new Map<number, { x: number; z: number; kind: string }[]>();
  private stands: [number, number][][] = [];
  private read = false;
  ms = 0;

  constructor(private ctx: WorldContext) {}

  private get ts() { return this.ctx.services.get<Trackside>('trackside'); }

  private index() {
    const ts = this.ts;
    if (this.read || !ts) return;
    this.read = true;
    for (const b of ts.edgeCover?.barriers ?? []) for (let i = 0; i + 1 < b.points.length; i++) {
      const p = b.points[i]!, q = b.points[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 2));
      for (let j = 0; j <= n; j++) {
        const x = p[0] + ((q[0] - p[0]) * j) / n, z = p[2] + ((q[2] - p[2]) * j) / n, k = key(Math.floor(x / 4), Math.floor(z / 4));
        let l = this.kinds.get(k); if (!l) this.kinds.set(k, (l = []));
        l.push({ x, z, kind: b.kind });
      }
    }
    for (const a of ts.spectators ?? []) if (a.kind === 'stand' && a.footprint?.length > 2) this.stands.push(a.footprint);
  }

  /** The trackside's name for the barrier here, if any. */
  kindAt(x: number, z: number) {
    this.index();
    let best = 2.5, kind = '';
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of this.kinds.get(key(Math.floor(x / 4) + i, Math.floor(z / 4) + j)) ?? []) {
      const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; kind = p.kind; }
    }
    return kind;
  }

  /** Whether this spot lies inside a grandstand. */
  inStand(x: number, z: number) {
    this.index();
    for (const F of this.stands) {
      let inside = false;
      for (let i = 0, j = F.length - 1; i < F.length; j = i++) {
        const [xi, zi] = F[i]!, [xj, zj] = F[j]!;
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }

  /** Measures every unmeasured tile around the given spots. */
  cover(spots: { x: number; y: number; z: number }[]) {
    const want = new Map<number, number>();
    for (const p of spots) for (const [ox, oz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]] as const) {
      const k = key(Math.floor((p.x + ox) / TILE), Math.floor((p.z + oz) / TILE));
      if (!this.done.has(k) && !want.has(k)) want.set(k, p.y);
    }
    if (!want.size) return;
    const t0 = performance.now(), box = new THREE.Box3();
    for (const [k, y] of want) {
      this.done.add(k);
      const i = Math.floor(k / 65536) - 32768, j = (k % 65536) - 32768;
      box.expandByPoint(new THREE.Vector3(i * TILE, y - 10, j * TILE)); box.expandByPoint(new THREE.Vector3(i * TILE + TILE, y + 10, j * TILE + TILE));
    }
    const solid: THREE.Mesh[] = [], fence: THREE.Mesh[] = [];
    const take = (o: THREE.Object3D, isFence: boolean) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      if (isFence) { fence.push(m); return; }
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
      if (!SKIP.test(m.name) && mat && !mat.transparent && mat.colorWrite) solid.push(m);
    };
    // Trackside chunks hide with distance, so their visibility says nothing.
    const ts = this.ts;
    for (const l of ['solid', 'detail', 'feature']) for (const o of ts?.layers?.[l] ?? []) o.traverse((m) => take(m, false));
    for (const o of ts?.layers?.fence ?? []) o.traverse((m) => take(m, true));
    for (const o of this.ctx.race?.root.children ?? []) if (/^lookdev-(trial|stretch)/.test(o.name)) o.traverse((m) => take(m, /fence/i.test(m.name)));
    this.ledges.measure(solid, fence, (x, z) => want.get(key(Math.floor(x / TILE), Math.floor(z / TILE))) ?? null, box);
    this.ms += performance.now() - t0;
  }
}
