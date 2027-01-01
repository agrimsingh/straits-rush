import type * as THREE from 'three';
import { Scan, type Cell } from './assets';
import { Mesh, Rng, SOLID, UP, arc, perp, scale3, scanCode, v3, type C3, type V } from './mesh';

export interface Model { name: string; lods: THREE.BufferGeometry[]; tris: number[]; height: number; radius: number; tall: boolean }

interface Branch { pts: V[]; rad: number[]; order: number; phase: number }
interface Clump { c: V; r: V; d: V; phase: number; tone: C3 }

export interface TreeSpec {
  seed: number; trunk: number; girth: number; limbs: number; spread: number; rise: number; limbLen: number;
  lean?: number; droop: number; clump: number; flat: number; density: number; bark: C3; tone: C3;
  near: Cell[]; mid: Cell[]; far: Cell[]; card: number; epiphytes?: Cell[];
  /** Stems rising from the base, and hanging aerial roots. */
  stems?: number; roots?: number;
}

const along = (b: Branch, t: number) => {
  const f = Math.min(0.9999, Math.max(0, t)) * (b.pts.length - 1), i = Math.floor(f);
  return { p: b.pts[i].clone().lerp(b.pts[i + 1], f - i), r: b.rad[i] + (b.rad[i + 1] - b.rad[i]) * (f - i), d: b.pts[i + 1].clone().sub(b.pts[i]).normalize() };
};

function grow(R: Rng, o: V, d: V, len: number, r0: number, r1: number, n: number, order: number, phase: number, up: number, wob: number): Branch {
  const pts = [o.clone()], rad = [r0], dir = d.clone().normalize();
  for (let i = 1; i <= n; i++) {
    dir.addScaledVector(R.dir(), wob); dir.y += up / n; dir.normalize();
    pts.push(pts[i - 1].clone().addScaledVector(dir, len / n));
    rad.push(r0 + (r1 - r0) * Math.pow(i / n, 0.8));
  }
  return { pts, rad, order, phase };
}

/** Voxel density of the crown, used to bake sky visibility into vertices. */
class Density {
  g: Float32Array; N = 28; o: V; s: V;
  constructor(cl: Clump[]) {
    const lo = v3(1e9, 1e9, 1e9), hi = v3(-1e9, -1e9, -1e9);
    for (const c of cl) { lo.min(c.c.clone().sub(c.r)); hi.max(c.c.clone().add(c.r)); }
    lo.addScalar(-1); hi.addScalar(1);
    this.o = lo; this.s = hi.sub(lo).divideScalar(this.N);
    const N = this.N; this.g = new Float32Array(N * N * N);
    for (const c of cl) {
      const a = c.c.clone().sub(c.r).sub(lo).divide(this.s).floor(), b = c.c.clone().add(c.r).sub(lo).divide(this.s).ceil();
      for (let z = Math.max(0, a.z); z < Math.min(N, b.z); z++) for (let y = Math.max(0, a.y); y < Math.min(N, b.y); y++) for (let x = Math.max(0, a.x); x < Math.min(N, b.x); x++) {
        const dx = (lo.x + (x + 0.5) * this.s.x - c.c.x) / c.r.x, dy = (lo.y + (y + 0.5) * this.s.y - c.c.y) / c.r.y, dz = (lo.z + (z + 0.5) * this.s.z - c.c.z) / c.r.z;
        const q = dx * dx + dy * dy + dz * dz;
        if (q < 1.2) this.g[(z * N + y) * N + x] += 0.9 * (1.2 - q);
      }
    }
  }
  at(x: number, y: number, z: number) {
    const N = this.N, i = Math.floor((x - this.o.x) / this.s.x), j = Math.floor((y - this.o.y) / this.s.y), k = Math.floor((z - this.o.z) / this.s.z);
    return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? 0 : this.g[(k * N + j) * N + i];
  }
  vis(p: V) {
    const st = Math.max(this.s.x, this.s.y);
    let sum = 0;
    const D = [[0, 1, 0, 2], [0.8, 0.6, 0, 1], [-0.8, 0.6, 0, 1], [0, 0.6, 0.8, 1], [0, 0.6, -0.8, 1], [0.7, 0.1, 0.7, 0.7], [-0.7, 0.1, -0.7, 0.7], [0.7, 0.1, -0.7, 0.7], [-0.7, 0.1, 0.7, 0.7]];
    let w = 0;
    for (const [x, y, z, k] of D) {
      let acc = 0;
      for (let i = 1; i < 12; i++) acc += this.at(p.x + x * i * st, p.y + y * i * st, p.z + z * i * st);
      sum += k * Math.exp(-acc * st * 0.22); w += k;
    }
    return sum / w;
  }
}

export function tree(name: string, S: TreeSpec, detail: number): Model {
  const R = new Rng(S.seed);
  const br: Branch[] = [], cl: Clump[] = [];
  const lean = S.lean ?? 0;
  const trunk = grow(R, v3(0, -0.6, 0), v3(lean, 1, 0), S.trunk + 0.6, S.girth, S.girth * 0.6, 10, 0, 0, 0, 0.07);
  br.push(trunk);
  const trunks = [trunk];
  for (let i = 1; i < (S.stems ?? 1); i++) {
    const a = (i / (S.stems! - 1)) * 6.283 + R.r(-0.4, 0.4);
    trunks.push(grow(R, v3(Math.cos(a) * 0.3, -0.6, Math.sin(a) * 0.3), v3(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3), (S.trunk + 0.6) * R.r(0.8, 1.1), S.girth * 0.85, S.girth * 0.5, 10, 0, 0, 0.1, 0.06));
    br.push(trunks[i]);
  }
  const tone = (): C3 => { const k = R.r(0.85, 1.15), y = R.r(-0.08, 0.1); return [S.tone[0] * k * (1 + y), S.tone[1] * k, S.tone[2] * k * (1 - y)]; };
  const addClump = (c: V, d: V, k: number, phase: number) => {
    const r = S.clump * k * R.r(0.75, 1.25);
    c = c.clone(); c.y = Math.max(c.y, S.trunk * 0.85 + r * S.flat * 0.6);
    cl.push({ c, r: v3(r, r * S.flat, r * R.r(0.85, 1.15)), d: d.clone(), phase, tone: tone() });
  };
  const a0 = R.r(0, 6.28);
  for (let i = 0; i < S.limbs; i++) {
    const a = a0 + (i / S.limbs) * 6.283 + R.r(-0.35, 0.35);
    const from = trunks.length > 1 ? along(trunks[i % trunks.length], R.r(0.75, 0.99)) : along(trunk, i === 0 ? 0.99 : 0.6 + 0.4 * (i / S.limbs) * R.r(0.8, 1));
    const sp = S.spread * R.r(0.8, 1.2) * (i === 0 ? 0.45 : 1);
    const d = v3(Math.cos(a) * sp + lean, S.rise, Math.sin(a) * sp);
    const L = S.limbLen * R.r(0.8, 1.15), ph = R.next();
    d.x *= 0.6; d.z *= 0.6;
    const limb = grow(R, from.p.clone().addScaledVector(from.d, -0.5), d, L, from.r * 0.7, 0.06, 9, 1, ph, -1.0 * S.spread, 0.13);
    for (let k = 0; k < (S.roots ?? 0); k++) {
      const f = along(limb, R.r(0.25, 0.6)), thick = k === 0;
      br.push({ pts: [f.p.clone(), v3(f.p.x + 0.1, f.p.y * 0.5, f.p.z), v3(f.p.x, thick ? -0.5 : f.p.y * R.r(0.3, 0.7), f.p.z + 0.1)], rad: thick ? [0.16, 0.12, 0.18] : [0.04, 0.03, 0.02], order: thick ? 1 : 2, phase: 0 });
    }
    limb.rad[0] *= 1.25; limb.rad[1] *= 1.08;
    br.push(limb);
    const nb = 6;
    for (let j = 0; j < nb; j++) {
      const t = 0.3 + (j / nb) * 0.68, f = along(limb, t);
      const side = perp(f.d).multiplyScalar(j % 2 ? 1 : -1);
      const d2 = f.d.clone().addScaledVector(side, R.r(0.6, 1.1)).add(v3(0, R.r(0.05, 0.5), 0)).normalize();
      const L2 = L * (0.62 - t * 0.35) * R.r(0.8, 1.2);
      const b2 = grow(R, f.p, d2, L2, Math.max(0.05, f.r * 0.6), 0.025, 5, 2, ph + R.r(-0.1, 0.1), -S.droop, 0.16);
      br.push(b2);
      addClump(b2.pts[5], d2, 1, b2.phase);
      for (let k = 0; k < 3; k++) {
        const g = along(b2, 0.35 + k * 0.22);
        const d3 = g.d.clone().addScaledVector(R.dir(), 0.8).add(v3(0, 0.35, 0)).normalize();
        const b3 = grow(R, g.p, d3, L2 * R.r(0.35, 0.55), Math.max(0.025, g.r * 0.55), 0.012, 3, 3, b2.phase, -S.droop, 0.2);
        br.push(b3);
        addClump(b3.pts[3], d3, 0.8, b2.phase);
      }
    }
    addClump(limb.pts[9], limb.pts[9].clone().sub(limb.pts[8]).normalize(), 1.15, ph);
  }
  const den = new Density(cl);
  const centre = v3(); for (const c of cl) centre.add(c.c); centre.divideScalar(cl.length);
  let H = 0, RAD = 0;
  for (const c of cl) { H = Math.max(H, c.c.y + c.r.y); RAD = Math.max(RAD, Math.hypot(c.c.x, c.c.z) + c.r.x); }

  const lods: THREE.BufferGeometry[] = [], tris: number[] = [];
  for (let lod = 0; lod < 3; lod++) {
    const m = new Mesh(), Q = new Rng(S.seed * 7 + lod);
    m.code = scanCode(Scan.Bark); m.tint = S.bark;
    for (const b of br) {
      if (b.order > 3 - lod) continue;
      const seg = [[14, 8, 5, 3], [8, 5, 3, 3], [5, 3, 3, 3]][lod][b.order];
      const step = lod === 0 ? 1 : 2;
      const keep = b.pts.map((_, i) => i).filter((i) => i % step === 0 || i === b.pts.length - 1);
      const pts = keep.map((i) => b.pts[i]);
      m.phase = b.phase;
      m.tube(pts, keep.map((i) => Math.max(b.rad[i], lod ? 0.03 * lod : 0.012)), seg, {
        flare: b.order === 0 ? (S.stems ? 0.3 : 0.9) : 0, lobes: 5,
        sway: pts.map((p) => Math.min(1, Math.max(0, (p.y - S.trunk * 0.8) / H)) * 0.25),
        ao: pts.map((p) => 0.35 + 0.65 * den.vis(p)),
      });
    }
    if (S.epiphytes && lod === 0) {
      for (const b of br) if (b.order === 1) for (let e = 0; e < 3; e++) {
        const f = along(b, Q.r(0.3, 0.7)), c = f.p.clone().add(v3(0, f.r * 0.8, 0));
        m.tint = [0.9, 1, 0.8]; m.phase = b.phase;
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4, d = v3(Math.cos(a), Q.r(0.5, 1.2), Math.sin(a)).normalize();
          m.card(Q.pick(S.epiphytes), c, d, UP, Q.r(0.7, 1.1), () => d.clone().add(UP).normalize(), { bend: -0.3, ao0: 0.4, ao1: 0.8, sway0: 0.1, sway1: 0.2 });
        }
      }
    }
    const cells = [S.near, S.mid, S.far][lod];
    const size = S.card * [0.85, 1.25, 2.1][lod];
    for (const c of cl) {
      const area = c.r.x * c.r.z + c.r.x * c.r.y * 2;
      const n = Math.max(lod === 2 ? 1 : 2, Math.round((area * S.density * (lod === 0 ? detail : 1) * [6.5, 5, 4.5][lod]) / (size * size)));
      m.phase = c.phase;
      for (let i = 0; i < n; i++) {
        const u = Q.dir();
        if (u.y < -0.5) u.y *= 0.6;
        const shell = Q.r(0.45, 0.95);
        const p = c.c.clone().add(v3(u.x * c.r.x, u.y * c.r.y, u.z * c.r.z).multiplyScalar(shell));
        const d = u.clone().addScaledVector(c.d, 0.5).addScaledVector(Q.dir(), 0.45);
        d.y -= S.droop * 0.3; d.normalize();
        const face = u.clone().addScaledVector(UP, 0.7).addScaledVector(Q.dir(), 0.6).normalize();
        const cs = size * Q.r(0.8, 1.25);
        const vis = den.vis(p);
        const ao = 0.18 + 0.82 * Math.min(1, vis * 1.15);
        const k = Q.r(0.85, 1.15);
        m.tint = scale3(c.tone, k);
        const sway = 0.12 + 0.2 * Math.min(1, Math.hypot(p.x, p.z) / RAD);
        const cell = Q.pick(cells);
        if (lod > 0) {
          const nrmF = (q: V) => q.clone().sub(c.c).divide(c.r).normalize().multiplyScalar(0.5).addScaledVector(q.clone().sub(centre).multiply(v3(1, 1.6, 1)).normalize(), 0.5).addScaledVector(UP, 0.25).normalize();
          m.facing(cell, p, cs, Q.r(-1.2, 1.2), nrmF, ao, sway);
          continue;
        }
        const base = p.clone().addScaledVector(d, -cs * (0.5 - cell.pivot[1]));
        const nrm = (q: V) => {
          const a = q.clone().sub(c.c).divide(c.r).normalize(), b = q.clone().sub(centre).multiply(v3(1, 1.6, 1)).normalize();
          return a.multiplyScalar(0.55).addScaledVector(b, 0.45).addScaledVector(UP, 0.25).normalize();
        };
        m.card(cell, base, d, face, cs, nrm, { fold: lod === 0 ? 0.16 : 0, bend: lod === 0 ? -0.18 : lod === 1 ? -0.15 : 0, segs: lod === 0 ? 2 : 1, ao0: ao * 0.8, ao1: Math.min(1, ao * 1.1), sway0: sway * 0.8, sway1: sway });
      }
    }
    lods.push(m.build()); tris.push(m.tris);
  }
  return { name, lods, tris, height: H, radius: RAD, tall: true };
}

export function model(name: string, tall: boolean, fn: (m: Mesh, R: Rng, lod: number) => void, seed = 1): Model {
  const lods: THREE.BufferGeometry[] = [], tris: number[] = [];
  for (let lod = 0; lod < 2; lod++) { const m = new Mesh(); fn(m, new Rng(seed), lod); lods.push(m.build()); tris.push(m.tris); }
  const b = lods[0].boundingBox!;
  return { name, lods, tris, height: b.max.y, radius: Math.max(b.max.x, b.max.z, -b.min.x, -b.min.z), tall };
}

export const outward = (c: V, up = 0.8) => (p: V) => p.clone().sub(c).normalize().addScaledVector(UP, up).normalize();

/** Rosette of arching leaves on stalks. */
export function rosette(name: string, cells: Cell[], far: Cell[], o: { n: number; len: number; stalk: number; el: [number, number]; droop: number; wide?: number; tone?: C3; vee?: number; stem?: C3 }, seed: number) {
  return model(name, false, (m, R, lod) => {
    const nrm = outward(v3(0, -0.3, 0), 0.9);
    if (lod) { crossCards(m, R, far, (o.len + o.stalk) * 1.15, o.tone ?? [1, 1, 1]); return; }
    for (let i = 0; i < o.n; i++) {
      const k = i / o.n, az = i * 2.39996 + R.r(-0.2, 0.2), el = o.el[1] + (o.el[0] - o.el[1]) * k + R.r(-0.1, 0.1);
      const d = v3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
      let base = v3(Math.cos(az) * 0.06, -0.03, Math.sin(az) * 0.06);
      m.phase = R.next();
      if (o.stalk > 0) {
        const sd = v3(d.x * 0.6, d.y + 0.5, d.z * 0.6).normalize();
        const sp = arc(base, sd, o.stalk * R.r(0.7, 1.2), 0.3, 3);
        m.code = SOLID; m.tint = o.stem ?? [0.08, 0.12, 0.04];
        m.tube(sp, [0.018, 0.015, 0.012, 0.01], 3, { ao: [0.3, 0.4, 0.5, 0.6], sway: [0, 0.01, 0.02, 0.03] });
        base = sp[3];
      }
      const cell = R.pick(cells), L = o.len * R.r(0.75, 1.2), w = (L * cell.sizeM[0]) / cell.sizeM[1] * 0.5 * (o.wide ?? 1);
      const sp = arc(base, d, L, o.droop * R.r(0.8, 1.2), 5);
      m.tint = scale3(o.tone ?? [1, 1, 1], R.r(0.8, 1.15));
      m.ribbon(sp, v3(-Math.sin(az), 0, Math.cos(az)), () => w, cell, nrm, { vee: o.vee ?? 0.25, ao0: 0.35, ao1: 1, sway0: 0.02, sway1: 0.08 });
    }
  }, seed);
}

export function crossCards(m: Mesh, R: Rng, cells: Cell[], h: number, tone: C3, n = 3) {
  const nrm = outward(v3(0, -h * 0.2, 0), 0.8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI + R.r(0, 0.5), f = v3(Math.cos(a), 0.25, Math.sin(a));
    const c = R.pick(cells);
    m.tint = tone; m.phase = R.next();
    m.card(c, v3(0, h * c.pivot[1] - 0.05, 0), v3(f.x * -0.15, 1, f.z * -0.15).normalize(), f, h, nrm, { ao0: 0.4, ao1: 1, sway0: 0, sway1: 0.05 });
  }
}

export function shrub(name: string, cells: Cell[], far: Cell[], r: number, h: number, n: number, tone: C3, seed: number) {
  return model(name, false, (m, R, lod) => {
    const c = v3(0, h * 0.45, 0), nrm = outward(v3(0, h * 0.2, 0), 0.5);
    const N = lod ? 7 : n, size = lod ? r * 1.5 : r * 0.85;
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / N) * 1.25, a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y));
      const u = v3(Math.cos(a) * q, y, Math.sin(a) * q);
      const lump = 0.8 + 0.2 * Math.sin(a * 1.7 + seed);
      const p = c.clone().add(v3(u.x * r, u.y * h * 0.55, u.z * r).multiplyScalar(lump * R.r(0.7, 0.95)));
      const cell = R.pick(lod ? far : cells), s = size * R.r(0.85, 1.2);
      const face = u.clone().addScaledVector(R.dir(), 0.5).addScaledVector(UP, 0.3).normalize();
      const d = u.clone().addScaledVector(UP, 0.6).addScaledVector(perp(u), R.r(-0.6, 0.6)).normalize();
      if (Math.abs(d.dot(face)) > 0.8) d.copy(perp(face)).addScaledVector(UP, 0.5).normalize();
      m.tint = scale3(tone, R.r(0.85, 1.15)); m.phase = R.next();
      const ao = 0.35 + 0.65 * Math.min(1, Math.max(0, p.y / h));
      m.card(cell, p.addScaledVector(d, -s * (0.5 - cell.pivot[1])), d, face, s, nrm, { fold: lod ? 0 : 0.2, bend: lod ? 0 : -0.15, ao0: ao * 0.8, ao1: ao, sway0: 0.02, sway1: 0.05 });
    }
  }, seed);
}

