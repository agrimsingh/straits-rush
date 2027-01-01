// Relights the roofs of the photographic streetscape: each lamp throws its own pool across a finely
// divided soffit, braces stand darker against it, and the outer edge stays dim.
import { STRIDE, type Buf, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { Roof } from '../bayfront-photo/hook';
import { L, type Pen } from '../bayfront-photo/kit';
import { MODE } from '../bayfront-photo/material';
import type { Street } from '../bayfront-photo/scene';

export interface RoofLook {
  /** Light on the soffit between lamps and at each lamp. */
  base: number; peak: number;
  /** Reach of a pool across and along the roof, in metres. */
  reach: number; spread: number;
  /** Light on the outer fascia, and on the braces relative to the soffit. */
  rim: number; arm: number;
  /** Light on columns and on the paving beneath. */
  col: number; pave: number;
}

const WARM: V = [1.0, 0.97, 0.92];
const COOL: V = [1.0, 0.96, 0.9];
/** Marks vertices whose light is authored here; the bake skips negative shares. */
const OWN = -1;

interface Strip { x0: number; x1: number; z: number; k: number; /** Stretch of the pool across the roof. */ w?: number }
type Field = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number;
interface Relit { r: Roof; strips: Strip[]; y: number }

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Local coordinates of a world point in a frame whose x and z are level and unit. */
function local(f: Xf, x: number, y: number, z: number): V {
  const dx = x - f.o[0], dz = z - f.o[2];
  const lx = dx * f.x[0] + dz * f.x[2], lz = dx * f.z[0] + dz * f.z[2];
  return [lx, y - f.o[1] - lx * f.x[1] - lz * f.z[1], lz];
}
const turn = (f: Xf, a: Float32Array, i: number): V => [a[i + 3]! * f.x[0] + a[i + 5]! * f.x[2], a[i + 4]!, a[i + 3]! * f.z[0] + a[i + 5]! * f.z[2]];
const put = (a: Float32Array, i: number, e: number, t: V = WARM) => { a[i + 16] = e * t[0]; a[i + 17] = e * t[1]; a[i + 18] = e * t[2]; };

/** Writes authored light into every vertex from `from` on. */
function paint(g: Pen, from: number, f: Xf, field: Field) {
  const a = g.b.a;
  for (let i = from * STRIDE; i < g.b.n * STRIDE; i += STRIDE) {
    if (a[i + 15] === MODE.glow) continue;
    const [x, y, z] = local(f, a[i]!, a[i + 1]!, a[i + 2]!), [nx, ny, nz] = turn(f, a, i);
    put(a, i, field(x, y, z, nx, ny, nz)); a[i + 19] = OWN;
  }
}

/** Drops the triangles of a vertex range that match. */
function drop(b: Buf, v0: number, v1: number, gone: (i: number, t: number) => boolean) {
  let o = 0;
  for (let t = 0; t < b.ni; t += 3) {
    const v = b.idx[t]!;
    if (v >= v0 && v < v1 && gone(v * STRIDE, t)) continue;
    b.idx[o++] = v; b.idx[o++] = b.idx[t + 1]!; b.idx[o++] = b.idx[t + 2]!;
  }
  b.ni = o;
}

/** Share of lamplight at a point, 0 far from every lamp and 1 beside one. */
function pool(strips: readonly Strip[], x: number, z: number, reach: number, spread: number) {
  let dark = 1;
  for (const s of strips) {
    const dx = Math.max(0, s.x0 - x, x - s.x1) / spread;
    if (dx > 3) continue;
    const d = Math.hypot(dx, (z - s.z) / (reach * (s.w ?? 1)));
    dark *= 1 - Math.min(1, s.k) * Math.exp(-d * d * 1.2);
  }
  return 1 - dark;
}
const lit = (R: RoofLook, e: number) => R.base + (R.peak - R.base) * e;
const shade = (R: RoofLook, e: number) => R.base * 0.85 + (R.peak - R.base) * e * R.arm;

/** Downward-facing grid with continuous texture coordinates. */
function under(g: Pen, x0: number, z0: number, x1: number, z1: number, y: number, step: number) {
  const nu = Math.max(1, Math.ceil((x1 - x0) / step)), nv = Math.max(1, Math.ceil((z1 - z0) / step)), base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const x = x0 + ((x1 - x0) * i) / nu, z = z0 + ((z1 - z0) * j) / nv;
    g.v(x, y, z, 0, -1, 0, x, z, 1);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i; g.quadIdx(q, q + 1, q + nu + 2, q + nu + 1); }
}

/** Beam along z, cut into lengths so light varies along it. */
function across(g: Pen, x: number, w: number, top: number, z0: number, d0: number, z1: number, d1: number, n = 6) {
  const a = x - w / 2, b = x + w / 2;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, p = z0 + (z1 - z0) * t0, q = z0 + (z1 - z0) * t1;
    const hp = top - (d0 + (d1 - d0) * t0), hq = top - (d0 + (d1 - d0) * t1);
    g.quad([b, hq, q], [b, hp, p], [b, top, p], [b, top, q]);
    g.quad([a, hp, p], [a, hq, q], [a, top, q], [a, top, p]);
    g.quad([a, hp, p], [b, hp, p], [b, hq, q], [a, hq, q]);
  }
}

/** Sloping strut in the yz plane. */
function strut(g: Pen, x: number, w: number, h: number, y0: number, z0: number, y1: number, z1: number, n = 4) {
  const l = Math.hypot(y1 - y0, z1 - z0), oy = ((z1 - z0) / l) * h / 2, oz = (-(y1 - y0) / l) * h / 2;
  const P = (t: number, sx: number, s: number): V => [x + sx * w / 2, y0 + (y1 - y0) * t + s * oy, z0 + (z1 - z0) * t + s * oz];
  const C: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) {
    const [ax, as] = C[c]!, [bx, bs] = C[(c + 1) % 4]!;
    g.quad(P(i / n, ax, as), P(i / n, bx, bs), P((i + 1) / n, bx, bs), P((i + 1) / n, ax, as));
  }
}

function lampStrip(g: Pen, s: Strip, y: number, em: number) {
  g.glow(0xfff3e4, em).bx(s.x0, y - 0.035, s.z - 0.07, s.x1, y - 0.005, s.z + 0.07, 4);
}

function shelter(r: Roof, R: RoofLook): Relit {
  const { g, roof, half, front, back, H, n, bay } = r, b = g.b;
  const y = H + 0.14;
  // The soffit, arms, spine and lamps are rebuilt; fascia, caps and plates stay, without the fine joints.
  drop(b, r.v1, r.v2, (i) => {
    const A = b.a, mode = A[i + 15], layer = A[i + 12];
    if (layer === L.soffit || mode === MODE.glow) return true;
    if (layer === L.clad && near(A[i + 19]!, 0.4)) return true;
    if (layer === L.plain && near(A[i + 19]!, 0.5)) return true;
    return layer === L.steel && mode === MODE.metal && local(roof, A[i]!, A[i + 1]!, A[i + 2]!)[1] > y - 0.1;
  });

  // As on the real canopy the main lamps run along the rear edge and wash across the soffit; a shorter
  // lamp in each bay lights the front.
  const cols = Array.from({ length: n }, (_, i) => -half + (i + 0.5) * bay);
  const strips: Strip[] = [], zr = -back + 0.5, zf = front * 0.68;
  for (let i = 0; i <= n; i++) {
    const c = -half + i * bay, end = i === 0 || i === n, j = 0.88 + 0.12 * hash(i, half);
    const mid = end ? c + (i ? -1 : 1) * bay * 0.24 : c, len = bay * (end ? 0.12 : 0.24);
    strips.push({ x0: mid - len, x1: mid + len, z: zr, k: j, w: 2.1 });
    strips.push({ x0: mid - len * 0.6, x1: mid + len * 0.6, z: zf, k: 0.9 * j, w: 0.85 });
  }
  const light = (x: number, z: number) => pool(strips, x, z, R.reach, R.spread);
  const soffit: Field = (x, _y, z) => {
    let d = Math.min(z + back - 0.1, front - 0.1 - z, half - 0.1 - Math.abs(x));
    for (const c of cols) d = Math.min(d, Math.abs(x - c) - 0.1);
    return lit(R, light(x, z)) * (0.75 + 0.25 * smooth(0, 0.6, d));
  };
  const member: Field = (x, yy, z, nx, ny) => {
    // Faces turned toward a lamp catch it; undersides stay in shade.
    const e = light(Math.abs(nx) > 0.5 ? x + Math.sign(nx) * 0.8 : x, z);
    return shade(R, e) * (ny < -0.5 ? 0.75 : 0.85 + 0.25 * smooth(y - 0.6, y, yy));
  };

  g.in(roof, () => {
    let v = b.n;
    g.tex(L.soffit, 0xffffff, 0.1);
    under(g, -half + 0.1, -back + 0.1, half - 0.1, front - 0.1, y, 0.4);
    paint(g, v, roof, soffit);
    v = b.n;
    // A shallow spine over the columns and a pair of angled braces at each.
    g.tex(L.clad, 0xe4e0d8, 0.15).slab(-half + 0.1, H + 0.07, -0.12, half - 0.1, y, 0.12, 0.8, 4);
    for (const x of cols) {
      g.bx(x - 0.23, H - 0.12, -0.23, x + 0.23, y, 0.23, 4);
      strut(g, x, 0.18, 0.18, H - 0.5, 0.2, y - 0.07, front - 0.4);
      strut(g, x, 0.18, 0.18, H - 0.42, -0.2, y - 0.07, -back + 0.3, 3);
    }
    paint(g, v, roof, member);
    for (const s of strips) lampStrip(g, s, y, s.z < 0 ? 3.2 : 2.8);
  });
  return { r, strips, y };
}

function link(r: Roof, R: RoofLook): Relit {
  const { g, f, half, x0, x1, front: hw, H, n, bay } = r, b = g.b;
  const y = H + 0.08;
  drop(b, r.v1, r.v2, (i, t) => {
    const A = b.a, mode = A[i + 15], layer = A[i + 12];
    if (layer === L.soffit || mode === MODE.glow) return true;
    if (layer === L.steel && mode === MODE.metal) return true;
    if (layer !== L.clad || !near(A[i + 19]!, 0.6)) return false;
    // Cross members: triangles lying across the walkway above the columns.
    let lo = Infinity, hi = -Infinity, zl = Infinity, zh = -Infinity;
    for (let k = 0; k < 3; k++) {
      const o = b.idx[t + k]! * STRIDE, [x, h, z] = local(f, A[o]!, A[o + 1]!, A[o + 2]!);
      if (h < H - 0.15) return false;
      lo = Math.min(lo, x); hi = Math.max(hi, x); zl = Math.min(zl, z); zh = Math.max(zh, z);
    }
    return hi - lo < 0.2 && zh - zl > 1;
  });
  const strips: Strip[] = [];
  for (let k = 0; k < n; k++) {
    const c = -half + (k + 0.5) * bay;
    strips.push({ x0: c - 0.8, x1: c + 0.8, z: 0, k: 0.85 + 0.15 * hash(k, f.o[0]), w: 1.3 });
  }
  const light = (x: number, z: number) => pool(strips, x, z, R.reach, R.spread);
  const ribs: number[] = []; for (let x = -half; x <= half + 0.01; x += bay / 3) ribs.push(x);
  const soffit: Field = (x, _y, z) => {
    let d = Math.abs(Math.abs(z) - (hw - 0.45)) - 0.08;
    for (const e of ribs) d = Math.min(d, Math.abs(x - e) - 0.05);
    return lit(R, light(x, z)) * (0.7 + 0.3 * smooth(0, 0.4, d));
  };
  const member: Field = (x, _y, z, nx, ny) => {
    const e = light(Math.abs(nx) > 0.5 ? x + Math.sign(nx) * 0.6 : x, z);
    return shade(R, e) * (ny < -0.5 ? 0.75 : 1);
  };
  g.in(f, () => {
    let v = b.n;
    g.tex(L.soffit, 0xffffff, 0.15); under(g, x0, -hw + 0.1, x1, hw - 0.1, y, 0.4);
    paint(g, v, f, soffit);
    v = b.n; g.tex(L.clad, 0xd8d4cc, 0.15);
    ribs.forEach((x, i) => { const d = i % 3 ? 0.13 : 0.24; across(g, x, i % 3 ? 0.1 : 0.18, y, -hw + 0.12, d, hw - 0.12, d); });
    paint(g, v, f, member);
    for (const s of strips) {
      lampStrip(g, s, y, 3.6);
      // A short strip under the front beam in each bay reads from across the road.
      g.glow(0xfff1e0, 2.4).bx(s.x0, H - 0.21, hw - 0.5, s.x1, H - 0.16, hw - 0.4, 4);
    }
  });
  return { r, strips, y };
}

/** Rebuilds the undersides of every roof now and returns the pass that relights the rest after the bake. */
export function relight(st: Street, R: RoofLook) {
  const done = st.roofs.map((r) => (r.kind === 'shelter' ? shelter(r, R) : link(r, R)));
  return (b: Buf) => {
    for (const { r, strips, y } of done) {
      if (r.g.b !== b) continue;
      const a = b.a, { H, front, back } = r, can = r.kind === 'shelter';
      const wide = (x: number, z: number) => pool(strips, x, z, R.reach * 2.2, R.spread * 1.8);
      for (let v = r.v0; v < r.v2; v++) {
        const i = v * STRIDE, layer = a[i + 12], rc = a[i + 19]!;
        if (a[i + 15] === MODE.glow) continue;
        const [x, h, z] = local(r.roof, a[i]!, a[i + 1]!, a[i + 2]!), [nx, ny, nz] = turn(r.roof, a, i);
        const was = a[i + 16]!;
        if (v < r.v1) {
          if (layer === L.pave) put(a, i, R.pave * (0.5 + 0.9 * wide(x, z)) + 0.12 * Math.min(was, 1.5));
          continue;
        }
        if (layer === L.signs) continue;
        if (near(rc, can ? 0.5 : 0.8)) {
          // The fascia takes only street light, with a faint wash from below at each lamp.
          const inward = (nz < -0.5 && z > front - 0.2) || (nz > 0.5 && z < -back + 0.2);
          if (inward) put(a, i, shade(R, pool(strips, x, z, R.reach, R.spread)));
          else put(a, i, R.rim * (0.85 + 0.25 * clamp(was)) + 0.12 * wide(x, z) * (1 - smooth(H, H + 0.4, h)), COOL);
          continue;
        }
        if (layer === L.wall || (layer === L.conc && h < 1.5 && z < -back)) { put(a, i, R.pave * (0.4 + 0.6 * wide(x, z))); continue; }
        if (rc < 0.99) {
          if (!can && h > H - 0.2) {
            put(a, i, shade(R, pool(strips, x, z, R.reach, R.spread)) * (ny < -0.5 ? 0.75 : 1));
            continue;
          }
          // Columns: the faces turned to the lamps are lit, the others fall into shade.
          const side = can ? 0.6 + 0.4 * clamp(0.6 + nx * 0.5 + nz * 0.1) : 0.6 + 0.4 * clamp(0.55 - Math.sign(z) * nz * 0.35 + nx * 0.4);
          const toward = wide(x + nx * 0.8, z + nz * 0.8);
          put(a, i, R.col * side * (0.7 + 0.55 * smooth(0, y, h)) * (0.75 + 0.4 * toward));
          continue;
        }
        // Furniture under the roof.
        const k = Math.min(1, (0.35 + 0.6 * wide(x, z)) / Math.max(was, 0.01));
        a[i + 16] *= k; a[i + 17] *= k; a[i + 18] *= k;
      }
    }
  };
}
