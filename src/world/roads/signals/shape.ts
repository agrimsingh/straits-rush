// Geometry helpers on top of MeshBuilder. Front faces look toward -Z; the viewer's right is -X.
import { MeshBuilder, type MeshData } from '../kit/mesh';

/** Palette as sRGB tints over the 'paint' surface. */
export const COL = {
  pole: 0x5a6066, head: 0x2a2c2f, board: 0x202224, black: 0x26282a, white: 0xf0f0ea,
};

/** Quad in the XY plane facing -Z. */
export function front(m: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number) {
  m.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]);
}
/** Quad in the XY plane facing +Z. */
export function back(m: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number) {
  m.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
}

/** Extrude an outline in XY (counter-clockwise seen from +Z) between z0 (front) and z1 (back). */
export function slab(m: MeshBuilder, ring: number[][], z0: number, z1: number, caps: 'both' | 'back' | 'front' | 'none' = 'both', sides = true) {
  const n = ring.length;
  if (sides) for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    m.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1]);
  }
  const cap = (z: number, nz: number) => {
    const k = m.vertexCount;
    for (const p of ring) m.v(p[0], p[1], z, 0, 0, nz, p[0], p[1]);
    for (let i = 1; i < n - 1; i++) nz > 0 ? m.tri(k, k + i, k + i + 1) : m.tri(k, k + i + 1, k + i);
  };
  if (caps === 'both' || caps === 'front') cap(z0, -1);
  if (caps === 'both' || caps === 'back') cap(z1, 1);
}

export function roundRect(cx: number, cy: number, w: number, h: number, r: number, seg = 2): number[][] {
  const out: number[][] = [], x = w / 2 - r, y = h / 2 - r;
  if (r <= 0) return [[cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2], [cx - w / 2, cy - h / 2]];
  [[x, -y, -1], [x, y, 0], [-x, y, 1], [-x, -y, 2]].forEach(([ox, oy, q]) => {
    for (let i = 0; i <= seg; i++) { const a = (q + i / seg) * Math.PI / 2; out.push([cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r]); }
  });
  return out;
}

export function ngon(cx: number, cy: number, r: number, n: number, rot = 0): number[][] {
  return Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
}

/** Open cylindrical cowl over a lens at (cx, cy), projecting toward -Z from z. Double sided. */
export function hood(m: MeshBuilder, cx: number, cy: number, r: number, depth: number, z: number, seg = 5) {
  const a0 = -0.12 * Math.PI, a1 = 1.12 * Math.PI;
  for (const sgn of [1, -1]) {
    const k = m.vertexCount, ao = m.ao;
    if (sgn < 0) m.ao = ao * 0.55;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a);
      const len = depth * (0.35 + 0.65 * Math.max(0, s));
      m.v(cx + c * r, cy + s * r, z, c * sgn, s * sgn, 0, a * r, 0);
      m.v(cx + c * r, cy + s * r, z - len, c * sgn, s * sgn, 0, a * r, len);
      if (i < seg) { const q = k + i * 2; if (sgn > 0) { m.tri(q, q + 1, q + 3); m.tri(q, q + 3, q + 2); } else { m.tri(q, q + 3, q + 1); m.tri(q, q + 2, q + 3); } }
    }
    m.ao = ao;
  }
}

/** Rear body of a housing that narrows toward +Z. */
export function housing(m: MeshBuilder, cy: number, w: number, h: number, z0: number, z1: number, inset: number) {
  const A = (sx: number, sy: number) => [sx * w / 2, cy + sy * h / 2, z0], B = (sx: number, sy: number) => [sx * (w / 2 - inset), cy + sy * (h / 2 - inset), z1];
  m.quad(A(1, -1), A(1, 1), B(1, 1), B(1, -1));
  m.quad(A(-1, 1), A(-1, -1), B(-1, -1), B(-1, 1));
  m.quad(A(1, 1), A(-1, 1), B(-1, 1), B(1, 1));
  m.quad(A(-1, -1), A(1, -1), B(1, -1), B(-1, -1));
  m.quad(B(-1, -1), B(1, -1), B(1, 1), B(-1, 1));
}

const templates = new Map<string, MeshData>();
export function template(key: string, make: (m: MeshBuilder) => void): MeshData {
  let t = templates.get(key);
  if (!t) { const m = new MeshBuilder(); make(m); templates.set(key, (t = m.build())); }
  return t;
}

/** World offset of a local (x, z) point under heading h. */
export const wx = (h: number, x: number, z: number) => x * Math.cos(h) + z * Math.sin(h);
export const wz = (h: number, x: number, z: number) => -x * Math.sin(h) + z * Math.cos(h);

/** Vertical post with grime darkening at the foot. */
export function post(m: MeshBuilder, x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, tint: number, grime = true) {
  const k = m.vertexCount;
  m.use('paint', tint);
  if (grime && h > 1.2) {
    const rm = r0 + ((r1 - r0) * 0.5) / h;
    const a = m.use('paint', tint);
    a.r *= 0.8; a.g *= 0.72; a.b *= 0.62;
    m.cyl(x, y - 0.15, z, r0, rm, 0.65, seg, false);
    m.use('paint', tint).cyl(x, y + 0.5, z, rm, r1, h - 0.5, seg, true);
  } else m.cyl(x, y - 0.15, z, r0, r1, h + 0.15, seg, h > 0);
  m.groundAO(k, y, 0.9, 0.6);
}

/** Rectangular mount bracket between head and pole. */
export function bracket(m: MeshBuilder, y: number, z0: number, z1: number) {
  m.box(0, y - 0.04, (z0 + z1) / 2, 0.1, 0.08, z1 - z0, true);
}

export function stamp(m: MeshBuilder, t: MeshData, x: number, y: number, z: number, heading: number, k = 1, tint = 0xffffff) {
  m.use(0, tint).place(x, y, z, heading, k).append(t);
  m.reset();
}
