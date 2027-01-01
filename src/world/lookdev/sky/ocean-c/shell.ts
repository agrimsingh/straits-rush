import * as THREE from 'three';
import { BAND, BASE, CENTRE, CROWN, FLOOR, GROUND, KIND, PLANT, PODIUM, SCREEN, WING_FLOORS, outward, plan, roofAt, yOf } from './plan';
import type { P2, Run } from './plan';

type V3 = [number, number, number];
type H = (p: P2) => number;
const flat = (y: number): H => () => y;

/** Per-vertex facade data: s along the wall, height above the lobby, depth below the roof line, kind. */
class Mesh {
  pos: number[] = []; nrm: number[] = []; fac: number[] = []; aux: number[] = []; idx: number[] = [];
  kind = 0; ao = 1; relief = 0; face = 0; top: H = flat(1e3);

  v(p: V3, n: V3, s: number, ao = this.ao): number {
    this.pos.push(p[0] - CENTRE[0], p[1], p[2] - CENTRE[1]);
    this.nrm.push(n[0], n[1], n[2]);
    this.fac.push(s, p[1] - BASE, Math.min(400, this.top([p[0], p[2]]) - p[1]), this.kind);
    this.aux.push(ao, this.relief, this.face);
    return this.pos.length / 3 - 1;
  }

  /** Quad a-b-c-d, wound to face along the first vertex normal. */
  quad(a: number, b: number, c: number, d: number) {
    const P = this.pos, g = (i: number, j: number, k: number) => P[i * 3 + k]! - P[j * 3 + k]!;
    const ux = g(c, a, 0), uy = g(c, a, 1), uz = g(c, a, 2), vx = g(d, b, 0), vy = g(d, b, 1), vz = g(d, b, 2);
    const dot = (uy * vz - uz * vy) * this.nrm[a * 3]! + (uz * vx - ux * vz) * this.nrm[a * 3 + 1]! + (ux * vy - uy * vx) * this.nrm[a * 3 + 2]!;
    if (dot >= 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('oFac', new THREE.Float32BufferAttribute(this.fac, 4));
    g.setAttribute('oAux', new THREE.Float32BufferAttribute(this.aux, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const off = (r: Run, i: number, d: number, y: number): V3 => [r.pts[i]![0] + r.nrm[i]![0] * d, y, r.pts[i]![1] + r.nrm[i]![1] * d];
const n3 = (r: Run, i: number, k = 1): V3 => [r.nrm[i]![0] * k, 0, r.nrm[i]![1] * k];

/** Vertical strip along a run. */
function wall(m: Mesh, r: Run, lo: H, hi: H, d = 0, k = 1, aoLo = 1, aoHi = 1) {
  let a = -1, b = -1;
  for (let i = 0; i < r.pts.length; i++) {
    const p = r.pts[i]!, y0 = lo(p), y1 = Math.max(y0, hi(p)), ao = (r.ao?.[i] ?? 1) * m.ao;
    const c = m.v(off(r, i, d, y0), n3(r, i, k), r.s[i]!, ao * aoLo), e = m.v(off(r, i, d, y1), n3(r, i, k), r.s[i]!, ao * aoHi);
    if (i) m.quad(a, c, e, b);
    a = c; b = e;
  }
}

/** Horizontal or sloping strip between two offsets. */
function shelf(m: Mesh, r: Run, h: H, d0: number, d1: number, up: number, rise = 0) {
  let a = -1, b = -1;
  for (let i = 0; i < r.pts.length; i++) {
    const y = h(r.pts[i]!), n = r.nrm[i]!, t = rise / Math.max(0.01, d0 - d1), l = Math.hypot(1, t);
    const N: V3 = [(n[0] * t) / l, up / l, (n[1] * t) / l];
    const c = m.v(off(r, i, d0, y), N, r.s[i]!), e = m.v(off(r, i, d1, y + rise * up), N, r.s[i]!);
    if (i) m.quad(a, c, e, b);
    a = c; b = e;
  }
}

function cap(m: Mesh, ring: P2[], h: H, up = 1) {
  const pts = ring.map((p) => new THREE.Vector2(p[0], p[1]));
  const c = ring[0]!, e = 1;
  const gx = (h([c[0] + e, c[1]]) - h([c[0] - e, c[1]])) / 2, gz = (h([c[0], c[1] + e]) - h([c[0], c[1] - e])) / 2;
  const N = new THREE.Vector3(-gx, 1, -gz).normalize().multiplyScalar(up);
  const base = m.pos.length / 3;
  for (const p of ring) m.v([p[0], h(p), p[1]], [N.x, N.y, N.z], p[0] + p[1]);
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
    const A = ring[i!]!, B = ring[j!]!, C = ring[k!]!;
    const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
    if (ny * up > 0) m.idx.push(base + i!, base + j!, base + k!); else m.idx.push(base + i!, base + k!, base + j!);
  }
}

const ringOf = (runs: Run[]): P2[] => runs.flatMap((r) => r.pts.slice(0, -1));

function straight(a: P2, b: P2, s0 = 0): Run {
  const n = outward(a, b);
  return { pts: [a, b], nrm: [n, n], s: [s0, s0 + Math.hypot(b[0] - a[0], b[1] - a[1])] };
}

function prism(m: Mesh, ring: P2[], y0: number, y1: number, side: number, top: number = KIND.roof) {
  let area = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; area += p[0] * q[1] - q[0] * p[1]; });
  const R = area > 0 ? [...ring].reverse() : ring;
  m.kind = side;
  let s = 0;
  R.forEach((p, i) => { const r = straight(p, R[(i + 1) % R.length]!, s); s = r.s[1]!; wall(m, r, flat(y0), flat(y1)); });
  m.kind = top; cap(m, R, flat(y1));
}

function box(m: Mesh, c: P2, u: P2, hu: number, hv: number, y0: number, y1: number, side: number) {
  const v: P2 = [-u[1], u[0]], at = (i: number, j: number): P2 => [c[0] + u[0] * hu * i + v[0] * hv * j, c[1] + u[1] * hu * i + v[1] * hv * j];
  prism(m, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], y0, y1, side);
}

function column(m: Mesh, c: P2, r: number, y0: number, y1: number, n: number) {
  const pts: P2[] = [], nrm: P2[] = [], s: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (-i / n) * Math.PI * 2, d: P2 = [Math.cos(a), Math.sin(a)];
    pts.push([c[0] + d[0] * r, c[1] + d[1] * r]); nrm.push(d); s.push(i);
  }
  wall(m, { pts, nrm, s }, flat(y0), flat(y1));
}

/** Short return closing the end of a projecting band. */
function endCap(m: Mesh, r: Run, i: number, y0: number, y1: number, d: number, sign: number) {
  const n = r.nrm[i]!, N: V3 = [n[1] * sign, 0, -n[0] * sign];
  m.quad(m.v(off(r, i, 0, y0), N, r.s[i]!), m.v(off(r, i, d, y0), N, r.s[i]!), m.v(off(r, i, d, y1), N, r.s[i]!), m.v(off(r, i, 0, y1), N, r.s[i]!));
}

/** One storey's projecting aluminium band with a chamfered nose. */
function ledge(m: Mesh, r: Run, f: number, d: number, fine: boolean) {
  const y0 = yOf(f), y1 = y0 + BAND * FLOOR, ch = fine ? 0.35 : 0;
  m.kind = KIND.band; wall(m, r, flat(y0 + ch), flat(y1 - ch * 0.6), d);
  m.kind = KIND.soffit; shelf(m, r, flat(y0 + ch), d, 0, -1, ch);
  m.kind = KIND.lip; shelf(m, r, flat(y1 - ch * 0.6), d, 0, 1, ch * 0.6);
  if (fine) { m.kind = KIND.band; endCap(m, r, 0, y0, y1, d, -1); endCap(m, r, r.pts.length - 1, y0, y1, d, 1); }
}

/** Vertical fin standing off the wall at station i. */
function fin(m: Mesh, r: Run, i: number, y0: number, y1: number, d: number, w: number) {
  const n = r.nrm[i]!, t: P2 = [n[1], -n[0]], p = r.pts[i]!;
  const at = (a: number, b: number, y: number): V3 => [p[0] + t[0] * a + n[0] * b, y, p[1] + t[1] * a + n[1] * b];
  for (const k of [-1, 1]) {
    const N: V3 = [t[0] * k, 0, t[1] * k];
    m.quad(m.v(at(k * w, 0, y0), N, 0), m.v(at(k * w, d, y0), N, 0), m.v(at(k * w, d, y1), N, 0), m.v(at(k * w, 0, y1), N, 0));
  }
  const N: V3 = [n[0], 0, n[1]];
  m.quad(m.v(at(-w, d, y0), N, 0), m.v(at(w, d, y0), N, 0), m.v(at(w, d, y1), N, 0), m.v(at(-w, d, y1), N, 0));
}

function shaft(m: Mesh, runs: Run[], floors: number, top: H, lod: number) {
  const d = 0.5;
  m.top = top;
  for (const r of runs) {
    if (r.hidden) continue;
    m.face = r.face ?? 0;
    m.kind = KIND.office; m.relief = lod === 0 ? 1 : 0;
    if (lod === 0) {
      wall(m, r, flat(BASE), flat(yOf(floors)));
      m.relief = 0; wall(m, r, flat(yOf(floors)), top);
      for (let f = 0; f < floors; f++) ledge(m, r, f, d, true);
    } else if (lod === 1) {
      // The two plant storeys sit back behind their framing bands.
      wall(m, r, flat(BASE), flat(yOf(PLANT)));
      wall(m, r, flat(yOf(PLANT)), flat(yOf(PLANT + 2)), -0.8);
      wall(m, r, flat(yOf(PLANT + 2)), top);
      m.kind = KIND.lip; shelf(m, r, flat(yOf(PLANT)), 0, -0.8, 1);
      m.kind = KIND.soffit; shelf(m, r, flat(yOf(PLANT + 2)), 0, -0.8, -1);
      ledge(m, r, 0, 0.5, false);
    } else wall(m, r, flat(BASE), top);
    m.relief = 0;
    // Coping along the roof line.
    m.kind = KIND.lip;
    wall(m, r, (p) => top(p) - 0.7, (p) => top(p) + 0.25, 0.18);
    if (lod < 2) { shelf(m, r, (p) => top(p) + 0.25, 0.18, -0.6, 1); m.kind = KIND.soffit; shelf(m, r, (p) => top(p) - 0.7, 0.18, 0, -1); }
    if (lod < 2) {
      // Corner posts give the hard edges of the plan a crisp line.
      m.kind = KIND.steel;
      const last = r.pts.length - 1;
      fin(m, r, 0, BASE, top(r.pts[0]!), 0.35, 0.3);
      if (lod === 0) { fin(m, r, last, BASE, top(r.pts[last]!), 0.35, 0.3); for (let i = 2; i < last - 1; i += 2) fin(m, r, i, yOf(PLANT), yOf(PLANT + 2), 0.3, 0.12); }
    }
  }
}

function lobby(m: Mesh, runs: Run[], lod: number) {
  m.top = flat(1e3);
  for (const r of runs) {
    if (r.hidden) continue;
    m.kind = KIND.lobby;
    if (lod === 2) { wall(m, r, flat(GROUND - 2), flat(BASE)); continue; }
    wall(m, r, flat(GROUND - 2), flat(BASE), -4);
    m.kind = KIND.soffit; shelf(m, r, flat(BASE), 0, -4, -1);
    m.kind = KIND.steel;
    const L = r.s[r.s.length - 1]! - r.s[0]!, n = Math.max(1, Math.round(L / 9));
    for (let k = 0; k < n; k++) {
      const want = r.s[0]! + ((k + 0.5) / n) * L;
      let i = 0; while (i < r.s.length - 2 && r.s[i + 1]! < want) i++;
      const t = (want - r.s[i]!) / (r.s[i + 1]! - r.s[i]!), a = off(r, i, -1, 0), b = off(r, i + 1, -1, 0);
      column(m, [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t], 0.6, GROUND - 1, BASE, lod === 0 ? 12 : 6);
    }
  }
}

/** The whole tower as one mesh. lod 0 near, 1 mid, 2 far. */
export function buildShell(lod: number): THREE.BufferGeometry {
  const m = new Mesh();
  const { main, wing } = plan([24, 16, 8][lod]!);
  const wingTop = flat(yOf(WING_FLOORS));
  shaft(m, main, CROWN, roofAt, lod);
  shaft(m, wing, WING_FLOORS - 1, wingTop, lod);
  lobby(m, main, lod); lobby(m, wing, lod);

  const ring = ringOf(main), deck: H = (p) => roofAt(p) - SCREEN * FLOOR * 0.8;
  m.top = roofAt;
  if (lod === 2) { m.kind = KIND.screen; cap(m, ring, (p) => roofAt(p) - 0.3); }
  else {
    // Open crown: the far side of the screen shows over a sunken plant deck.
    for (const r of main) { m.kind = KIND.screen; wall(m, r, (p) => deck(p) - 1, roofAt, -0.6, -1); }
    m.kind = KIND.roof; cap(m, ring, deck);
    const u: P2 = [0.9, -0.436];
    for (const [x, z, hu, hv, h] of [[-104, -14, 9, 6, 6], [-122, -4, 6, 5, 4.5], [-90, -21, 4, 3.5, 5]] as const) {
      const y = deck([x, z]); box(m, [x, z], u, hu, hv, y - 4, y + h, KIND.plant);
    }
  }
  m.top = wingTop;
  const wr = ringOf(wing);
  if (lod === 2) { m.kind = KIND.roof; cap(m, wr, wingTop); }
  else {
    for (const r of wing) if (!r.hidden) { m.kind = KIND.screen; wall(m, r, flat(yOf(WING_FLOORS - 1)), wingTop, -0.6, -1); }
    m.kind = KIND.roof; cap(m, wr, flat(yOf(WING_FLOORS - 1)));
  }
  m.top = flat(1e3);
  for (const p of PODIUM) prism(m, p.ring, p.y0, p.y1, KIND.podium);
  return m.build();
}
