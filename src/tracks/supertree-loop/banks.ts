// Earth embankments that carry the ground up to the raised garden stretches, so planting and lawn
// meet the path at its own level and the deck's side walls disappear.
import * as THREE from 'three';
import { cross, dot, Mesh3, norm, sub, UP, type V } from './mesh';
import { bankOf } from './plan';
import { MAT } from './shading';
import { walled, type Site } from './site';

const STEP = 2.5;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Cheap smooth variation in 0..1. */
export const wobble = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + 0.25 * Math.sin(z * 0.13 + x * 0.05 + 1.7);

interface Station { shore: boolean; flush: boolean; s: number; o: V; out: V; top: number; flat: number; width: number; k: number; bed: number; crown: number }
interface Run { path: number; side: number; st: Station[]; x0: number; x1: number; z0: number; z1: number }

export class Banks {
  private runs: Run[] = [];
  readonly meshes: Mesh3[] = [];
  private cells = new Map<number, { r: Run; s: number }[]>();
  private static key(x: number, z: number) { return Math.floor(x / 32) * 4096 + Math.floor(z / 32); }

  constructor(private S: Site, readonly raw: (x: number, z: number) => number) {
    for (const p of S.t.data.paths) if (p.id !== 'cut') for (const side of [1, -1]) this.survey(p.index, side);
    for (const r of this.runs) for (let x = Math.floor(r.x0 / 32); x <= Math.floor(r.x1 / 32); x++) for (let z = Math.floor(r.z0 / 32); z <= Math.floor(r.z1 / 32); z++) {
      const k = x * 4096 + z, cx = x * 32 + 16, cz = z * 32 + 16;
      const near = r.st.reduce((a, b) => (Math.hypot(b.o[0] - cx, b.o[2] - cz) < Math.hypot(a.o[0] - cx, a.o[2] - cz) ? b : a));
      if (Math.hypot(near.o[0] - cx, near.o[2] - cz) > 45) continue;
      const l = this.cells.get(k), e = { r, s: near.s };
      if (l) l.push(e); else this.cells.set(k, [e]);
    }
  }

  private blocked(path: number, x: number, z: number, y: number) {
    const S = this.S;
    if (S.info?.waterAt?.(x, z) != null || S.info?.inBuilding?.(x, z, 0.5)) return true;
    if (S.onGrove(x, z, 0.5)) return true;
    return S.nearOther(path, x, y, z, 1.5, 8);
  }

  private survey(path: number, side: number) {
    const S = this.S, p = S.t.data.paths[path], n = Math.floor(p.length / STEP), all: (Station | null)[] = [];
    for (let i = 0; i <= n; i++) {
      const s = Math.min(p.length, i * STEP), q = S.t.sampleAt(path, s), b = bankOf(q);
      if (!b || !walled(q, side)) { all.push(null); continue; }
      const o = S.beside(path, s, side, 0), l = S.left(path, s), out: V = [l[0] * side, 0, l[2] * side];
      const at = (d: number): [number, number] => [o[0] + out[0] * d, o[2] + out[2] * d];
      const drop = o[1] - this.raw(...at(2));
      if (drop < -0.3 || drop > 6) { all.push(null); continue; }
      const want = Math.min(b.reach, b.flat + 4 + Math.max(0, drop) * 3.6) * (0.85 + 0.3 * wobble(o[0], o[2]));
      let width = 0;
      for (let d = 1.5; d <= want + 0.01; d += 1.5) { if (this.blocked(path, ...at(d), o[1])) break; width = d; }
      if (width < 3) { all.push(null); continue; }
      // Keep the inside of tight bends from folding over itself.
      if (q.curvature * side > 0.005) width = Math.min(width, Math.max(3, 0.6 / Math.abs(q.curvature) - q.halfWidth));
      all.push({ shore: q.style === 'lakecross', flush: !!b.flush, s, o, out, top: o[1] + b.lift, flat: Math.min(b.flat, width * 0.4), width, k: 1, bed: b.bed, crown: b.crown });
    }
    for (let i = 0; i <= n;) {
      if (!all[i]) { i++; continue; }
      let j = i;
      while (j <= n && all[j]) j++;
      const st = all.slice(i, j) as Station[];
      i = j;
      // Land touches the boardwalk only briefly, so banks there rise sooner.
      const short = st.some((a) => a.shore) && st.length < 16;
      if (st.length < (short ? 4 : 6)) continue;
      // Ease the width along the run and taper both ends into the ground.
      const w = st.map((a, k) => Math.min(...st.slice(Math.max(0, k - 3), k + 4).map((c) => c.width)));
      const sm = (key: 'flat' | 'top' | 'bed' | 'crown') => { const v = st.map((_, k) => { const r = st.slice(Math.max(0, k - 4), k + 5); return r.reduce((a, c) => a + c[key], 0) / r.length; }); st.forEach((a, k) => (a[key] = v[k])); };
      st.forEach((a, k) => { const r = w.slice(Math.max(0, k - 3), k + 4); a.width = Math.min(a.width, r.reduce((x, y) => x + y, 0) / r.length); a.k = ss(0, short ? 2 : 5, Math.min(k, st.length - 1 - k)); });
      sm('flat'); sm('bed'); sm('crown');
      const xs = st.flatMap((a) => [a.o[0], a.o[0] + a.out[0] * a.width]), zs = st.flatMap((a) => [a.o[2], a.o[2] + a.out[2] * a.width]);
      this.runs.push({ path, side, st, x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 });
    }
  }

  private static height(a: Station, d: number, x: number, z: number, g: number) {
    const fall = 1 - ss(a.flat, a.width, d);
    // A soft crown just behind the kerb, as on made-up garden banks.
    const crown = a.crown * (0.4 + 0.8 * wobble(x * 1.7, z * 1.7)) * ss(a.flush ? 1.5 : 0.5, a.flat + 1.5, d);
    return g + (Math.max(0, a.top - g) + crown) * fall * a.k;
  }

  /** Height of the made ground at a point. */
  at(x: number, z: number) {
    const g = this.raw(x, z);
    let y = g;
    for (const { r, s } of this.cells.get(Banks.key(x, z)) ?? []) {
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      const l = this.S.t.locateOn(r.path, x, g, z, s);
      if ((l.offset > 0 ? 1 : -1) !== r.side || l.outside <= 0) continue;
      const u = (l.s - r.st[0].s) / STEP;
      if (u < 0 || u >= r.st.length - 1) continue;
      const i = Math.floor(u), t = u - i, a = r.st[i], b = r.st[i + 1], m = (k: 'top' | 'flat' | 'width' | 'k' | 'crown') => a[k] + (b[k] - a[k]) * t;
      const c = { ...a, top: m('top'), flat: m('flat'), width: m('width'), k: m('k'), crown: m('crown') };
      if (l.outside < c.width) y = Math.max(y, Banks.height(c, l.outside, x, z, g));
    }
    return y;
  }

  /** Level the ground where onlookers stand, so the bank does not bury their feet. */
  clearCrowds() {
    for (const r of this.runs) {
      const id = this.S.t.data.paths[r.path].id;
      for (const c of this.S.crowds) {
        if (c.path !== id || c.side !== r.side) continue;
        const a = Math.min(c.s0, c.s1), b = Math.max(c.s0, c.s1);
        for (const st of r.st) {
          const k = ss(2, 10, Math.max(a - st.s, st.s - b));
          st.crown *= k; st.top -= 0.12 * (1 - k);
        }
      }
    }
  }

  private under: number[] = [];
  /** Undrawn copy of the bank surface under the kit's spectator lines. */
  footing() {
    if (!this.under.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.under, 3)); g.computeBoundingBox();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); m.name = 'supertree-footing';
    return m;
  }

  private tris = new Map<number, number[]>();
  private index([a, b, c, d]: V[], flip: boolean) {
    for (const t of flip ? [[a, d, c], [a, c, b]] : [[a, b, c], [a, c, d]]) {
      const xs = t.map((p) => p[0]), zs = t.map((p) => p[2]), v = t.flat();
      for (let i = Math.floor(Math.min(...xs) / 8); i <= Math.floor(Math.max(...xs) / 8); i++) for (let j = Math.floor(Math.min(...zs) / 8); j <= Math.floor(Math.max(...zs) / 8); j++) {
        const k = i * 65536 + j, l = this.tris.get(k);
        if (l) l.push(...v); else this.tris.set(k, [...v]);
      }
    }
  }

  /** Height of the built bank surface at a point, or -Infinity where there is none. */
  surface(x: number, z: number) {
    let y = -Infinity;
    const T = this.tris.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8));
    if (!T) return y;
    for (let i = 0; i < T.length; i += 9) {
      const ax = T[i], az = T[i + 2], bx = T[i + 3] - ax, bz = T[i + 5] - az, cx = T[i + 6] - ax, cz = T[i + 8] - az;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-9) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / det, v = (bx * (z - az) - bz * (x - ax)) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      y = Math.max(y, T[i + 1] + u * (T[i + 4] - T[i + 1]) + v * (T[i + 7] - T[i + 1]));
    }
    return y;
  }

  build() {
    for (const r of this.runs) {
      // Lawn that meets the path flush is seen up close, so it keeps the finer mesh on every tier.
      const fine = this.S.rich || r.st.some((a) => a.flush);
      const id = this.S.t.data.paths[r.path].id, lines = this.S.crowds.filter((c) => c.kind === 'line' && c.path === id && c.side === r.side);
      const cols = fine ? [0, 0.08, 0.18, 0.3, 0.42, 0.55, 0.7, 0.85, 1] : [0, 0.15, 0.35, 0.6, 1], every = fine ? 1 : 2;
      for (let i0 = 0; i0 < r.st.length - 1; i0 += 80) {
        const rows: Station[] = [];
        const i1 = Math.min(r.st.length - 1, i0 + 80);
        for (let i = i0; i < i1; i += every) rows.push(r.st[i]);
        rows.push(r.st[i1]);
        const P = rows.map((a) => cols.map((c, j): V => {
          // The first column tucks under the kerb and the last sinks into the terrain.
          const d = j === 0 ? (a.flush ? 0.04 : 0.1) : c * a.width, x = a.o[0] + a.out[0] * d, z = a.o[2] + a.out[2] * d, g = this.raw(x, z);
          return [x, Banks.height(a, d, x, z, g) + 0.04 - (j === cols.length - 1 || a.k === 0 ? 0.3 : 0), z];
        }));
        const g = new Mesh3(), C = cols.length;
        rows.forEach((a, i) => cols.forEach((c, j) => {
          const du = sub(P[Math.min(i + 1, rows.length - 1)][j], P[Math.max(i - 1, 0)][j]), dv = sub(P[i][Math.min(j + 1, C - 1)], P[i][Math.max(j - 1, 0)]);
          let n = norm(cross(du, dv));
          if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
          const d = c * a.width, p = P[i][j];
          // Mulch under the beds, lawn beyond.
          const bed = a.bed > 0.1 ? 1 - ss(a.bed - 0.8, a.bed + 0.8, d + (wobble(p[0] * 2, p[2] * 2) - 0.5) * 2) : 0;
          g.use(MAT.ground, 0xffffff, bed, 0.5).vert(p, n, p[0], p[2]);
        }));
        const up = dot(cross(sub(P[1][0], P[0][0]), sub(P[1][1], P[0][0])), UP) > 0;
        g.grid(0, rows.length, C, !up);
        for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < C - 1; j++) {
          const q = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]];
          this.index(q, !up);
          if (lines.some((c) => rows[i].s > Math.min(c.s0, c.s1) - 6 && rows[i].s < Math.max(c.s0, c.s1) + 6))
            for (const k of up ? [0, 1, 2, 0, 2, 3] : [0, 3, 2, 0, 2, 1]) this.under.push(...q[k]);
        }
        // Close the inner edge down to the terrain, so no gap shows under the bank.
        for (let i = 0; i < rows.length - 1; i++) {
          const a = P[i][0], b = P[i + 1][0], o = rows[i].out;
          const foot = (p: V): V => [p[0], Math.min(p[1], this.raw(p[0], p[2])) - 0.3, p[2]];
          g.use(MAT.ground, [0.55, 0.5, 0.45], 1, 0.5).face(a, b, foot(b), foot(a), [-o[0], 0, -o[2]]);
        }
        this.meshes.push(g);
      }
    }
  }
}
