// Bakes the per-face coordinates and slot settings used by `finish`.
import { MeshoptEncoder } from 'meshoptimizer';
import type { Vec3 } from '../../core/types';
import type { HeroBuilding, HeroMesh, HeroSurface, HeroWindow } from '../api';
import type { HeroChunk, HeroLodHeader } from '../format';
import { FACE_UNIT, MAX_PROBES, resolveFinish } from '../reflections';
import type { HeroFinish, HeroFinishExtra, HeroProbe } from '../reflections';
import { sculptClaims } from '../sculpt/bake';
import { Bvh } from './bvh';
import { soup } from './mesh';
import type { Geo, Table } from './mesh';
import { frame } from './relief';

type Add = (b: Uint8Array) => [number, number];
const q = (v: number) => Math.max(0, Math.min(65535, Math.round(v * FACE_UNIT)));

/** Coordinates of every vertex on the quad it belongs to, in metres along the quad's own edges. */
export function faceCoords(g: Geo, m: HeroMesh): Uint16Array {
  const out = new Uint16Array(g.slot.length * 4);
  g.faces.forEach((F, fi) => {
    const f = m.faces[fi];
    if (f.count !== 6) return;
    const a = m.idx[f.start], I = m.idx, s = f.start;
    if (I[s + 1] !== a + 1 || I[s + 2] !== a + 2 || I[s + 3] !== a || I[s + 4] !== a + 2 || I[s + 5] !== a + 3) return;
    const P = (k: number) => [m.pos[(a + k) * 3], m.pos[(a + k) * 3 + 1], m.pos[(a + k) * 3 + 2]];
    const n = a * 3;
    // Facets of smooth shells are not panels. `emit` flattens their normals, so restore them.
    if (Math.abs(m.nrm[n] - m.nrm[n + 3]) + Math.abs(m.nrm[n + 1] - m.nrm[n + 4]) + Math.abs(m.nrm[n + 2] - m.nrm[n + 5]) + Math.abs(m.nrm[n] - m.nrm[n + 9]) + Math.abs(m.nrm[n + 1] - m.nrm[n + 10]) + Math.abs(m.nrm[n + 2] - m.nrm[n + 11]) > 1e-3) {
      const o = P(0), b = P(1), d = P(3), U = [0, 1, 2].map((k) => b[k] - o[k]), W = [0, 1, 2].map((k) => d[k] - o[k]);
      const uu = U[0] ** 2 + U[1] ** 2 + U[2] ** 2 || 1, ww = W[0] ** 2 + W[1] ** 2 + W[2] ** 2 || 1;
      for (let i = F.v0; i < F.v1; i++) {
        const r = [0, 1, 2].map((k) => g.pos[i * 3 + k] - o[k]);
        const s = (r[0] * U[0] + r[1] * U[1] + r[2] * U[2]) / uu, t = (r[0] * W[0] + r[1] * W[1] + r[2] * W[2]) / ww;
        const v = [0, 1, 2].map((k) => (m.nrm[n + k] * (1 - s) + m.nrm[n + 3 + k] * s) * (1 - t) + (m.nrm[n + 9 + k] * (1 - s) + m.nrm[n + 6 + k] * s) * t), l = Math.hypot(...v) || 1;
        for (let k = 0; k < 3; k++) g.nrm[i * 3 + k] = v[k] / l;
      }
      return;
    }
    // The shader's tangent frame, so it can recover the face centre from any vertex.
    const [T, B] = frame([m.nrm[n], m.nrm[n + 1], m.nrm[n + 2]]), o = P(0);
    const loc = (x: number, y: number, z: number) => { x -= o[0]; y -= o[1]; z -= o[2]; return [x * T[0] + y * T[1] + z * T[2], x * B[0] + y * B[1] + z * B[2]]; };
    const L = [0, 1, 2, 3].map((k) => loc(P(k)[0], P(k)[1], P(k)[2]));
    const x0 = Math.min(...L.map((l) => l[0])), y0 = Math.min(...L.map((l) => l[1]));
    const w = Math.max(...L.map((l) => l[0])) - x0, h = Math.max(...L.map((l) => l[1])) - y0;
    if (w < 0.01 || h < 0.01 || w > 250 || h > 250) return;
    for (let i = F.v0; i < F.v1; i++) {
      const l = loc(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]);
      out.set([q(l[0] - x0), q(l[1] - y0), q(w), q(h)], i * 4);
    }
  });
  return out;
}

/** Packs mirror (0..100) and weather (0..400) into one spare channel; 0 in either means unset. */
function finishSlot(s: HeroSurface) {
  const m = s.mirror === undefined ? 0 : 1 + Math.round(100 * Math.min(1, Math.max(0, s.mirror)));
  const w = s.weather === undefined ? 0 : 1 + Math.round(100 * Math.min(4, Math.max(0, s.weather)));
  return m + 128 * w;
}

const GROUND = new Set(['lobby', 'shop', 'cafe', 'restaurant', 'kopitiam']);

export class FinishBake {
  private grid = new Set<number>();
  private extra: Required<HeroFinishExtra> = { see: [], transmit: [], surf: [] };
  constructor(readonly finish: HeroFinish, table: Table) {
    table.finish = finishSlot;
    // vS5 of plain surfaces: screen opacity, wash height and falloff, mullion flag
    // Other modes replace them: 2 shaft, 3 joints, 4 contact shadow. Bounce and joint strength ride above the mode.
    table.finishMore = (s) => {
      const clear = s.mat === 'glass-clear', up = (k: number) => 8 * Math.round(50 * Math.min(4, Math.max(0, k)));
      const b = clear ? 0 : up(s.bounce ?? 0);
      if (clear && s.contact) return [s.contact[0], s.contact[1], 0, 4];
      if (s.shaft && !clear) return [s.shaft[0], s.shaft[1], 0, 2];
      if (s.joints) {
        const [x, y, w = 0.015, k = 0.5] = s.joints;
        // width in millimetres and strength in fiftieths share one float
        return [x, y, Math.round(w * 1000) + 1000 * Math.round(50 * Math.min(1, Math.max(0, k))), 3 + b];
      }
      return [clear ? Math.min(1, Math.max(0, s.screen ?? 0)) : 0, s.wash?.[0] ?? 0, s.wash ? Math.max(0.1, s.wash[1]) : 0, (s.mullion && finish.mullions ? 1 : 0) + b];
    };
    const more = table.finishMore, X = this.extra;
    const entry = (list: number[], row: number[]) => ({ key: row.join(','), keep: (slot: number) => { list.push(slot, ...row); } });
    table.finishExtra = (o, v) => {
      if (v[3] >= 200) { const see = (o as HeroWindow).see; return see === undefined ? undefined : entry(X.see, [Math.round(Math.min(4, Math.max(0, see)) * 50) / 50]); }
      const s = o as HeroSurface;
      if (s.mat === 'glass-clear') return s.transmit && !s.contact && !s.screen ? entry(X.transmit, [parseInt(s.transmit.slice(1), 16) || 0]) : undefined;
      if (!finish.combine) return undefined;
      const wash = s.wash ? [s.wash[0], Math.max(0.1, s.wash[1])] : [0, 0];
      if (v[15] > 0.5) return s.wash ? entry(X.surf, [0, 0, 0, 0, ...wash]) : undefined;
      const claimed = sculptClaims(s), beside = !!s.wash && !!(s.joints || s.shaft);
      if (!claimed && !beside) return undefined;
      // `sculpt` supplies the bounce of the surfaces it claims
      const row = more(beside ? { ...s, wash: undefined, bounce: claimed ? 0 : s.bounce } : { ...s, bounce: 0 });
      if (claimed && !row.some((q) => q !== 0)) return undefined;
      return entry(X.surf, [...row, ...(beside ? wash : [0, 0])]);
    };
    if (finish.mullions) table.finishWin = (w: HeroWindow, slot) => { if (w.mullion ?? !GROUND.has(w.room)) this.grid.add(slot); return slot; };
  }
  chunk(c: HeroChunk, g: Geo, m: HeroMesh, add: Add) {
    const f = faceCoords(g, m);
    c.faces = add(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(f.buffer), g.slot.length, 8));
    return c;
  }
  /** Call before the table is final; `done` records what the table gathered. */
  header(h: HeroLodHeader) { h.finish = { ...this.finish, probes: (this.finish.probes ?? []).slice(0, MAX_PROBES) }; }
  done(h: HeroLodHeader) {
    if (this.grid.size) h.mullions = [...this.grid];
    const X = Object.fromEntries(Object.entries(this.extra).filter(([, l]) => l.length));
    if (Object.keys(X).length) h.finishExtra = X;
  }
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * One probe for a building's glazing. Glazing all around is served from the middle, with the building hidden;
 * glazing on one side from just in front of it. `reach` is the typical distance to the neighbours.
 */
export function autoProbe(m: HeroMesh, ground: number, far: ArrayLike<number>): HeroProbe | null {
  const G: { c: Vec3; n: Vec3; a: number }[] = [], clear: number[] = [];
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (u: Vec3, v: Vec3): Vec3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const own = soup(m, [], (q, n) => {
    const a = Math.hypot(...cross(sub(q[1], q[0]), sub(q[3], q[0])));
    if (a > 0 && Math.abs(n[1]) < 0.7) G.push({ c: [0, 1, 2].map((k) => (q[0][k] + q[2][k]) / 2) as Vec3, n, a });
  }, clear);
  for (let i = 0; i < clear.length; i += 9) {
    const p = [0, 3, 6].map((k) => clear.slice(i + k, i + k + 3) as Vec3), x = cross(sub(p[1], p[0]), sub(p[2], p[0])), l = Math.hypot(...x);
    if (l > 1e-6 && Math.abs(x[1] / l) < 0.7) G.push({ c: [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3) as Vec3, n: x.map((v) => v / l) as Vec3, a: l / 2 });
  }
  let A = 0; const C: Vec3 = [0, 0, 0], N = [0, 0];
  for (const g of G) { A += g.a; for (let k = 0; k < 3; k++) C[k] += g.c[k] * g.a; N[0] += g.n[0] * g.a; N[1] += g.n[2] * g.a; }
  let lo = Infinity, hi = -Infinity;
  if (A < 4) {
    // no glazing: serve polished metal from the middle of the building
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < own.length; i++) { b[i % 3] = Math.min(b[i % 3], own[i]); b[3 + (i % 3)] = Math.max(b[3 + (i % 3)], own[i]); }
    if (!own.length) return null;
    for (let k = 0; k < 3; k++) C[k] = (b[k] + b[k + 3]) / 2;
    lo = b[1]; hi = b[4]; N[0] = N[1] = 0; A = 1; G.length = 0;
  } else {
    for (let k = 0; k < 3; k++) C[k] /= A;
    for (const g of G) { lo = Math.min(lo, g.c[1]); hi = Math.max(hi, g.c[1]); }
  }
  const bvh = new Bvh(far), side = Math.hypot(N[0], N[1]) / A, one = side > 0.7, nl = Math.hypot(N[0], N[1]) || 1, f = [N[0] / nl, N[1] / nl];
  const inside = (p: Vec3) => bvh.cast(p[0], p[1], p[2], 0, 1, 0, 400) < 400 && bvh.back;
  // Stay above street clutter where the glazing allows.
  const y = Math.max(C[1], Math.min(hi, ground + 12), ground + 3);
  let pos: Vec3 = [C[0], y, C[2]];
  if (one) {
    const front = Math.max(...G.map((g) => (g.c[0] - C[0]) * f[0] + (g.c[2] - C[2]) * f[1]));
    pos = [C[0] + f[0] * (front + 2), y, C[2] + f[1] * (front + 2)];
  }
  if (inside(pos)) {
    // an L-shaped plan can put the middle inside a neighbour
    const alt = G.slice().sort((a, b) => b.a - a.a).slice(0, 200).map((g) => [g.c[0] + g.n[0] * 2, Math.max(g.c[1], ground + 3), g.c[2] + g.n[2] * 2] as Vec3).find((p) => !inside(p));
    if (alt) pos = alt;
  }
  // Typical distance to the neighbours over the height of the glazing.
  let ext = 10;
  for (const g of G) ext = Math.max(ext, Math.hypot(g.c[0] - pos[0], g.c[2] - pos[2]));
  const hits: number[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    if (one && dx * f[0] + dz * f[1] < 0.2) continue;
    for (const v of [0.2, 0.5, 0.8]) { const t = bvh.cast(pos[0], Math.max(ground + 6, lo + (hi - lo) * v), pos[2], dx, 0, dz, 300); if (t < 300) hits.push(t); }
  }
  hits.sort((a, b) => a - b);
  const reach = Math.min(250, Math.max(hits.length > 6 ? hits[hits.length >> 1] * 1.2 : 200, 50, ext * 2.5));
  return { pos: pos.map(r1) as Vec3, reach: Math.round(reach), near: 1, upright: true, ...(one ? { facing: [+f[0].toFixed(3), +f[1].toFixed(3)] as [number, number] } : {}) };
}

/** Resolves each building's finish once. Buildings of one site that leave probes to the baker share the tallest one's. */
export class FinishSites {
  private done = new Map<HeroBuilding, HeroFinish | undefined>();
  private shared = new Map<string, HeroProbe[]>();
  constructor(private all: HeroBuilding[], private siteOf: Map<HeroBuilding, string>, private mesh: (h: HeroBuilding) => HeroMesh) {}
  get(h: HeroBuilding, ground: number, far: ArrayLike<number>) {
    if (this.done.has(h)) return this.done.get(h);
    const f = resolveFinish(h.finish);
    if (f && !f.probes) {
      const site = this.siteOf.get(h) ?? h.id;
      let list = this.shared.get(site);
      if (!list) {
        list = [];
        const top = (m: HeroMesh) => { let t = -Infinity; const s = soup(m); for (let i = 1; i < s.length; i += 3) t = Math.max(t, s[i]); return t; };
        const group = this.all.filter((o) => (this.siteOf.get(o) ?? o.id) === site && resolveFinish(o.finish) && !resolveFinish(o.finish)!.probes).map((o) => { const m = this.mesh(o); return { o, m, t: top(m) }; }).sort((a, b) => b.t - a.t);
        for (const { o, m } of group) {
          const p = autoProbe(m, ground, far); if (!p) continue;
          const near = list.find((q) => Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]) < 60 && !q.facing);
          if (!near) list.push(p);
          this.own.set(o, near ?? p);
        }
        this.shared.set(site, list);
      }
      const p = this.own.get(h); f.probes = p ? [p] : [];
    }
    this.done.set(h, f);
    return f;
  }
  private own = new Map<HeroBuilding, HeroProbe>();
}
