/**
 * Distant level shared by every model: one fixed topology whose vertices are read per model
 * from the data texture, so all distant traffic is a single draw.
 */
import type { Hull } from './hull';
import { M, Mesh, mix, norm, sub, type V3 } from './kit';
import { G } from './parts';
import type { ModelDef } from './spec';

type Field = (x: number, y: number, z: number) => number;
const TUB = [0, 0.1, 0.2, 0.5, 0.8, 0.9, 1];
const CAB = [0, 0.1, 0.3, 0.7, 0.9, 1];
/** Ring samples as [share of half width, share of height] targets seen from the core. */
const TUB_A: [number, number][] = [[0.92, 0.03], [1, 0.6], [0.88, 0.98], [0, 1]];
const CAB_A: [number, number][] = [[1, 0], [0.78, 0.93], [0, 1]];

function out(f: Field, o: V3, d: V3, max = 20): V3 {
  let a = 0, b = 0.04;
  if (f(o[0], o[1], o[2]) > 0) return [o[0], o[1], o[2]];
  while (b < max && f(o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b) < 0) { a = b; b += 0.06; }
  for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) < 0) a = m; else b = m; }
  return [o[0] + d[0] * a, o[1] + d[1] * a, o[2] + d[2] * a];
}

/** Half shell lofted between z0 and z1; the end rings close onto the centre plane. */
function loft(m: Mesh, h: Hull | null, f: Field, st: number[], ring: [number, number][], z0: number, z1: number, lo: (z: number) => number, cab: boolean, reach: number) {
  const R = ring.length, P: V3[] = [], N: V3[] = [];
  const section = (z: number): V3[] => {
    const y0 = lo(z), y1 = Math.max(y0 + 0.02, out(f, [0, y0 + 0.01, z], [0, 1, 0])[1]);
    const yc = cab ? y0 + 0.01 : mix(y0, y1, 0.5);
    const w = out(f, [0, yc, z], [1, 0, 0])[0];
    return ring.map(([u, v]) => {
      const t: V3 = [u * w, mix(y0, y1, v), z];
      if (u === 0) return [0, y1, z];
      if (cab && v === 0) return [w, y0, z];
      return out(f, [0, yc, z], norm(sub(t, [0, yc, z])));
    });
  };
  st.forEach((t, i) => {
    if (!h) { for (let j = 0; j < R; j++) { P.push([0, 0.5, 0]); N.push([0, 1, 0]); } return; }
    const L = z1 - z0, front = t < 0.5, sg = front ? -1 : 1;
    const depth = Math.min(t, 1 - t) * L, zc = front ? z0 + reach : z1 - reach;
    const end = i === 0 || i === st.length - 1;
    if (end || depth < reach) {
      const sec = section(zc), yc = cab ? lo(zc) + 0.01 : mix(lo(zc), sec[R - 1][1], 0.5);
      const k = depth / reach;
      sec.forEach((q, j) => {
        // fan from the core toward the end, so the corners stay rounded
        const o: V3 = [0, yc, zc], d = sub(q, o);
        const ang = (1 - k) * Math.PI / 2, l = Math.hypot(d[0], d[1]) || 1;
        const dir = norm([(d[0] / l) * Math.cos(ang), (d[1] / l) * Math.cos(ang), sg * Math.sin(ang)]);
        const p = end ? out(f, [0, mix(yc, q[1], 0.85), zc], [0, 0, sg]) : out(f, o, dir);
        let n = h.grad(p[0], p[1], p[2], f);
        if (end || j === R - 1) { p[0] = 0; n = norm([0, n[1], n[2]]); }
        P.push(p); N.push(n);
      });
    } else {
      section(mix(z0, z1, t)).forEach((p, j) => {
        let n = h.grad(p[0], p[1], p[2], f);
        if (j === R - 1) n = norm([0, n[1], n[2]]);
        P.push(p); N.push(n);
      });
    }
  });
  m.use(M.skin);
  for (const s of [1, -1]) {
    const base = m.count;
    P.forEach((p, k) => { const n = N[k]; m.v(s * p[0], p[1], p[2], s * n[0], n[1], n[2], cab || !h ? 0 : h.rake(p[1], p[2]), cab ? 1 : 0, k % R === 0 ? 0.7 : 1); });
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < R - 1; j++) {
      const a = base + i * R + j, b = a + R, c = b + 1, d = a + 1;
      if (s < 0) m.idx.push(a, b, c, a, c, d); else m.idx.push(a, c, b, a, d, c);
    }
  }
}

function box(m: Mesh, mat: number, col: number, c: V3, s: V3, group = 0) {
  m.group = group; m.use(mat, col);
  const [x0, x1, y0, y1, z0, z1] = [c[0] - s[0] / 2, c[0] + s[0] / 2, c[1] - s[1] / 2, c[1] + s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2];
  const q = (a: V3, b: V3, c2: V3, d: V3, n: V3) => {
    const i = m.count;
    m.v(...a, ...n, 0, 0); m.v(...b, ...n, 1, 0); m.v(...c2, ...n, 1, 1); m.v(...d, ...n, 0, 1);
    m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
  q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
  q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
  m.group = 0;
}

const none: Field = () => 1;
const NIL: V3 = [0, 0.5, 0], ZERO: V3 = [0, 0, 0];

/** Builds the proxy of one model. Every model yields the same vertex count and indices. */
export function farMesh(def: ModelDef): Mesh {
  const m = new Mesh(), h = def.hull ?? null;
  // low dark skirt standing in for the wheels
  const skirt = () => {
    const w0 = def.wheels[0], w1 = def.wheels[def.wheels.length - 1], x = Math.abs(w0.x) + w0.w / 2;
    box(m, M.dark, 0x111111, [0, w0.r * 0.6, (w0.z + w1.z) / 2], [x * 1.8, w0.r * 1.2, w1.z - w0.z + w0.r * 1.2]);
  };
  if (h) {
    const o = h.o, inset = o.L > 8 ? 0.02 : 0.01;
    const py = (z: number) => { const s = h.s(z); return mix(h.floor(s), h.deck(s), 0.4); };
    const z0 = h.frontZ(0, py(h.z(0.5))) + inset, z1 = h.rearZ(0, py(h.z(o.L - 0.5))) - inset;
    const reach = h.hasCab ? 0.75 : o.L > 8 ? 1.0 : Math.min(1.7, (z1 - z0) * 0.4);
    const fit = (L: number, r: number, mid: number[]) => [0, 0.45 * r / L, r / L, ...mid, 1 - r / L, 1 - 0.45 * r / L, 1];
    loft(m, h, h.tub, fit(z1 - z0, reach, [0.5]), TUB_A, z0, z1, (z) => h.floor(h.s(z)) + 0.03, false, reach);
    if (h.hasCab) {
      const base = (z: number) => h.deck(h.s(z)) - 0.06;
      const mid = h.z((h.c0 + h.c1) / 2), y = base(mid);
      const a = out(h.cab, [0, y, mid], [0, 0, -1])[2], b = out(h.cab, [0, y, mid], [0, 0, 1])[2];
      const r = Math.min(1.15, (b - a) * 0.42);
      loft(m, h, h.cab, fit(b - a, r, []), CAB_A, a, b, base, true, r);
    } else loft(m, null, none, CAB, CAB_A, 0, 1, () => 0, true, 0.5);
    skirt();
    const top = def.roofFit;
    if (top) box(m, M.taxi, 0xffffff, [0, top[1] - 0.1, top[0]], [0.44, 0.2, 0.2], G.taxi); else box(m, M.taxi, 0xffffff, NIL, ZERO, G.taxi);
    for (let i = 0; i < 4; i++) { const c = def.cargo?.[i]; if (c) box(m, M.cargo, 0xffffff, [c[0], c[1], c[2]], [c[3], c[4], c[5]], c[6]); else box(m, M.solid, 0, NIL, ZERO); }
  } else {
    loft(m, null, none, TUB, TUB_A, 0, 1, () => 0, false, 0.5);
    loft(m, null, none, CAB, CAB_A, 0, 1, () => 0, true, 0.5);
    skirt();
    box(m, M.taxi, 0xffffff, NIL, ZERO, G.taxi);
    box(m, M.cloth2, 0xffffff, [0, 1.15, 0.16], [0.4, 0.48, 0.26]);
    box(m, M.gloss, 0xd0d0cc, [0, 1.48, 0.05], [0.24, 0.24, 0.28]);
    box(m, M.paint, 0xffffff, [0, 0.7, 0.1], [0.36, 0.45, 1.3]);
    box(m, M.cloth3, 0xffffff, [0, 1.15, 0.74], [0.48, 0.44, 0.44], G.extra);
  }
  return m;
}
