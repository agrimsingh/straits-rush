import { area, cleanRing, distToRing, obbPoint, pointInPoly, rayRing, safeInset, simplify } from '../../core/geom';
import type { Sink } from '../../core/sink';
import type { OBB, Part, Vec2, Vec3 } from '../../core/types';

const cache = new WeakMap<Vec2[], OBB[]>();

/** Axis-snapped coordinates: clusters of vertex positions, falling back to an even grid. */
function axis(vals: number[], half: number): number[] {
  vals.sort((a, b) => a - b);
  const out: number[] = [-half];
  const tol = Math.max(0.5, half / 18);
  for (const v of vals) if (v - out[out.length - 1] > tol && half - v > tol) out.push(v);
  out.push(half);
  // subdivide long runs so slanted outlines still yield rectangles
  const res: number[] = [];
  const maxStep = half / 5;
  for (let i = 0; i < out.length - 1; i++) { const d = out[i + 1] - out[i], k = Math.ceil(d / maxStep); for (let j = 0; j < k; j++) res.push(out[i] + (d * j) / k); }
  res.push(half);
  return res;
}

/** Split a footprint into overlapping rectangles, largest first, each carrying one pitched roof. */
export function wings(part: Part): OBB[] {
  const hit = cache.get(part.poly);
  if (hit) return hit;
  const o = part.obb, fill = part.area / (4 * o.hu * o.hv);
  const res: OBB[] = [];
  if (fill > 0.9 && !part.holes.length) res.push(fill > 0.96 ? o : { ...o, hu: o.hu * 0.985, hv: o.hv * 0.985 });
  else if (o.hv > 1.5) {
    const ring = simplify(part.poly, 0.6);
    const L = (q: Vec2): Vec2 => { const x = q[0] - o.c[0], z = q[1] - o.c[1]; return [x * o.u[0] + z * o.u[1], x * o.v[0] + z * o.v[1]]; };
    const loc = ring.map(L), hol = part.holes.map((h) => simplify(h, 0.6).map(L));
    const all = loc.concat(...hol);
    let us = axis(all.map((q) => q[0]), o.hu), vs = axis(all.map((q) => q[1]), o.hv);
    if (us.length > 40) us = Array.from({ length: 33 }, (_, i) => -o.hu + (i * o.hu) / 16);
    if (vs.length > 32) vs = Array.from({ length: 25 }, (_, i) => -o.hv + (i * o.hv) / 12);
    const nu = us.length - 1, nv = vs.length - 1;
    const inside = new Uint8Array(nu * nv), used = new Uint8Array(nu * nv);
    const ins = (u: number, v: number) => pointInPoly(u, v, loc, hol);
    let total = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1], mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, a = Math.min(0.7, (u1 - u0) * 0.3), b = Math.min(0.7, (v1 - v0) * 0.3);
      if (ins(mu, mv) && (ins(u0 + a, v0 + b) || ins(u1 - a, v1 - b)) && (ins(u0 + a, v1 - b) || ins(u1 - a, v0 + b))) { inside[j * nu + i] = 1; total += (u1 - u0) * (v1 - v0); }
    }
    let left = total;
    const H = new Float32Array(nu), top = new Int32Array(nu);
    for (let k = 0; k < 7 && left > total * 0.06; k++) {
      let best = 0, bi0 = 0, bi1 = 0, bj0 = 0, bj1 = 0;
      H.fill(0);
      for (let j = 0; j < nv; j++) {
        const dv = vs[j + 1] - vs[j];
        for (let i = 0; i < nu; i++) {
          const q = j * nu + i, ok = inside[q] && !used[q];
          if (!ok) H[i] = 0; else { if (!H[i]) top[i] = j; H[i] += dv; }
        }
        for (let i = 0; i < nu; i++) {
          if (!H[i]) continue;
          let lo = top[i];
          for (let e = i; e < nu && H[e]; e++) {
            if (top[e] > lo) lo = top[e];
            const w = us[e + 1] - us[i], d = vs[j + 1] - vs[lo], m = Math.min(w, d);
            if (m < 2.5) continue;
            const sc = w * d * (1 + Math.min(m, 10) * 0.08);
            if (sc > best) { best = sc; bi0 = i; bi1 = e + 1; bj0 = lo; bj1 = j + 1; }
          }
        }
      }
      if (!best) break;
      const colOk = (i: number) => { for (let j = bj0; j < bj1; j++) if (!inside[j * nu + i]) return false; return true; };
      const rowOk = (j: number) => { for (let i = bi0; i < bi1; i++) if (!inside[j * nu + i]) return false; return true; };
      // run the wing into earlier ones so hips interlock at the corner
      if (us[bi1] - us[bi0] >= vs[bj1] - vs[bj0] * 0.8) { while (bi0 > 0 && colOk(bi0 - 1)) bi0--; while (bi1 < nu && colOk(bi1)) bi1++; }
      else { while (bj0 > 0 && rowOk(bj0 - 1)) bj0--; while (bj1 < nv && rowOk(bj1)) bj1++; }
      for (let j = bj0; j < bj1; j++) for (let i = bi0; i < bi1; i++) { const q = j * nu + i; if (!used[q]) { used[q] = 1; left -= (us[i + 1] - us[i]) * (vs[j + 1] - vs[j]); } }
      const c = obbPoint(o, (us[bi0] + us[bi1]) / 2, (vs[bj0] + vs[bj1]) / 2), hu = (us[bi1] - us[bi0]) / 2, hv = (vs[bj1] - vs[bj0]) / 2;
      res.push(hu >= hv ? { c, u: o.u, v: [-o.u[1], o.u[0]], hu, hv } : { c, u: [-o.u[1], o.u[0]], v: [-o.u[0], -o.u[1]], hu: hv, hv: hu });
    }
    res.sort((a, b) => b.hu * b.hv - a.hu * a.hv);
    if (left > total * 0.45) res.length = 0;
  }
  cache.set(part.poly, res);
  return res;
}

/** Sloped polygon (triangle or quad) with u along the eave a->b and v up the slope. */
export function slope(g: Sink, a: Vec3, b: Vec3, c: Vec3, d?: Vec3, aoLo = 1, aoHi = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-8) return;
  nx /= l; ny /= l; nz /= l;
  const ul = Math.hypot(ux, uz) || 1, ex = ux / ul, ez = uz / ul, k = 1 / Math.max(0.3, Math.abs(ny));
  const off = (a[0] * ex + a[2] * ez) % 97;
  const P = (p: Vec3, ao: number) => { const x = p[0] - a[0], z = p[2] - a[2]; return g.vtx(p[0], p[1], p[2], nx, ny, nz, off + x * ex + z * ez, Math.abs(ny) > 0.3 ? Math.abs(z * ex - x * ez) * k : p[1] - a[1], ao); };
  const i = P(a, aoLo); P(b, aoLo); P(c, aoHi); g.tri(i, i + 1, i + 2);
  if (d) { P(d, aoHi); g.tri(i, i + 2, i + 3); }
}

/** Raised capping along a ridge or hip. */
function capping(g: Sink, a: Vec3, b: Vec3, w = 0.22) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz); if (l < 0.2) return;
  const px = (-dz / l) * w, pz = (dx / l) * w;
  const A: Vec3 = [a[0], a[1] + 0.16, a[2]], B: Vec3 = [b[0], b[1] + 0.16, b[2]];
  const A1: Vec3 = [a[0] + px, a[1] - 0.12, a[2] + pz], B1: Vec3 = [b[0] + px, b[1] - 0.12, b[2] + pz];
  const A2: Vec3 = [a[0] - px, a[1] - 0.12, a[2] - pz], B2: Vec3 = [b[0] - px, b[1] - 0.12, b[2] - pz];
  tri2(g, A1, B1, B, A); tri2(g, B2, A2, A, B);
}
/** Upward-facing quad regardless of winding. */
export function tri2(g: Sink, a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (ny >= 0) g.quad(a, b, c, d); else g.quad(b, a, d, c);
}

export interface RoofLook { roof: () => void; ridge: () => void; gable: () => void; under: () => void; fascia: () => void; vent: () => void }

/** Hip (ridge inset = depth), gable or truncated roof over a box. `trunc` > 0 stops the slope that far in and returns the plateau height. */
export function pitched(g: Sink, o: OBB, y: number, rh: number, mode: 'hip' | 'gable', eave: number, lod: number, L: RoofLook, trunc = 0, fancy = true, maxEave = 0.8): number {
  const fl = o.u[0] * o.v[1] - o.u[1] * o.v[0] < 0 ? -1 : 1;
  const Q = (u: number, v: number, h: number): Vec3 => [o.c[0] + o.u[0] * u + o.v[0] * v * fl, h, o.c[1] + o.u[1] * u + o.v[1] * v * fl];
  const run = trunc > 0 ? Math.min(trunc, o.hv) : o.hv, pitch = rh / run;
  eave = Math.min(eave, maxEave > 0.8 ? maxEave : 0.6 / pitch + 0.2);
  const W = o.hv + eave, Ln = o.hu + eave, ye = y - pitch * eave, yr = y + rh, Wi = o.hv - run;
  const R = mode === 'hip' ? Math.max(0.01, o.hu - run) : Ln;
  L.roof();
  slope(g, Q(Ln, -W, ye), Q(-Ln, -W, ye), Q(-R, -Wi, yr), Q(R, -Wi, yr), 0.92, 1);
  slope(g, Q(-Ln, W, ye), Q(Ln, W, ye), Q(R, Wi, yr), Q(-R, Wi, yr), 0.92, 1);
  if (mode === 'hip') {
    if (Wi > 0.01) { slope(g, Q(Ln, W, ye), Q(Ln, -W, ye), Q(R, -Wi, yr), Q(R, Wi, yr)); slope(g, Q(-Ln, -W, ye), Q(-Ln, W, ye), Q(-R, Wi, yr), Q(-R, -Wi, yr)); }
    else { slope(g, Q(Ln, W, ye), Q(Ln, -W, ye), Q(R, 0, yr)); slope(g, Q(-Ln, -W, ye), Q(-Ln, W, ye), Q(-R, 0, yr)); }
  } else {
    L.gable();
    const gu = o.hu - 0.01;
    if (Wi > 0.01) { g.quad(Q(gu, o.hv, y), Q(gu, -o.hv, y), Q(gu, -Wi, yr), Q(gu, Wi, yr)); g.quad(Q(-gu, -o.hv, y), Q(-gu, o.hv, y), Q(-gu, Wi, yr), Q(-gu, -Wi, yr)); }
    else {
      g.face3(Q(gu, o.hv, y), Q(gu, -o.hv, y), Q(gu, 0, yr)); g.face3(Q(-gu, -o.hv, y), Q(-gu, o.hv, y), Q(-gu, 0, yr));
      if (lod === 0 && o.hv > 3 && fancy) {
        L.vent();
        const s = o.hv * 0.22, h0 = y + rh * 0.3, h1 = y + rh * 0.62;
        for (const sg of [1, -1]) {
          const uu = sg * (gu + 0.04);
          g.quad(Q(uu, sg * s, h0), Q(uu, -sg * s, h0), Q(uu, -sg * s, h1), Q(uu, sg * s, h1));
        }
      }
    }
  }
  if (lod > 0) return yr;
  if (eave > 0.05) {
    const t = 0.22;
    L.under();
    g.quad(Q(-Ln, -W, ye - t), Q(Ln, -W, ye - t), Q(o.hu, -o.hv + 0.3, ye - t), Q(-o.hu, -o.hv + 0.3, ye - t), [0.8, 0.8, 0.45, 0.45]);
    g.quad(Q(Ln, W, ye - t), Q(-Ln, W, ye - t), Q(-o.hu, o.hv - 0.3, ye - t), Q(o.hu, o.hv - 0.3, ye - t), [0.8, 0.8, 0.45, 0.45]);
    if (mode === 'hip') {
      g.quad(Q(Ln, -W, ye - t), Q(Ln, W, ye - t), Q(o.hu - 0.3, o.hv, ye - t), Q(o.hu - 0.3, -o.hv, ye - t), [0.8, 0.8, 0.45, 0.45]);
      g.quad(Q(-Ln, W, ye - t), Q(-Ln, -W, ye - t), Q(-o.hu + 0.3, -o.hv, ye - t), Q(-o.hu + 0.3, o.hv, ye - t), [0.8, 0.8, 0.45, 0.45]);
    } else {
      // underside of the raking overhang
      for (const sg of [1, -1]) for (const sv of [1, -1]) {
        const a = Q(sg * o.hu, sv * W, ye), b = Q(sg * o.hu, sv * Wi, yr), c = Q(sg * Ln, sv * Wi, yr), d = Q(sg * Ln, sv * W, ye);
        sg * sv > 0 ? g.quad(a, b, c, d) : g.quad(d, c, b, a);
      }
    }
    L.fascia();
    const side = (u0: number, v0: number, u1: number, v1: number, y0: number, y1 = y0) => g.quad(Q(u0, v0, y0 - t), Q(u1, v1, y1 - t), Q(u1, v1, y1), Q(u0, v0, y0));
    side(Ln, -W, -Ln, -W, ye); side(-Ln, W, Ln, W, ye);
    if (mode === 'hip') { side(Ln, W, Ln, -W, ye); side(-Ln, -W, -Ln, W, ye); }
    else { side(Ln, W, Ln, Wi, ye, yr); side(Ln, -Wi, Ln, -W, yr, ye); side(-Ln, -W, -Ln, -Wi, ye, yr); side(-Ln, Wi, -Ln, W, yr, ye); }
  }
  if (fancy) {
    L.ridge();
    if (Wi < 0.01) capping(g, Q(-R, 0, yr), Q(R, 0, yr));
    if (mode === 'hip') for (const su of [1, -1]) for (const sv of [1, -1]) capping(g, Q(su * (Ln - 0.15), sv * (W - 0.15), ye + 0.1), Q(su * R, sv * Wi, yr), 0.18);
  }
  return yr;
}

/** Fallback slope ring that follows an irregular outline. */
export function skirtRoof(g: Sink, part: Part, y: number, rh: number, depth: number, L: RoofLook, eave: number, lod: number) {
  const ring = cleanRing(simplify(part.poly, 0.5), 0.4);
  let d = depth;
  for (const h of part.holes) { let m = Infinity; for (const q of h) m = Math.min(m, distToRing(q[0], q[1], ring)); d = Math.min(d, m * 0.45); }
  const inner = safeInset(ring, d);
  const h = Math.min(rh, d * 0.7), out = eave > 0 ? safeInset(ring, -eave) : ring, yo = y - (h / d) * eave;
  const V = (q: Vec2, yy: number): Vec3 => [q[0], yy, q[1]];
  L.roof();
  for (let i = 0; i < out.length; i++) { const j = (i + 1) % out.length; slope(g, V(out[i], yo), V(out[j], yo), V(inner[j], y + h), V(inner[i], y + h)); }
  for (const hl of part.holes) if (area(hl) > 20) {
    const hr = cleanRing(hl, 0.4), hi = safeInset(hr, d);
    for (let i = 0; i < hr.length; i++) { const j = (i + 1) % hr.length; slope(g, V(hr[i], y), V(hr[j], y), V(hi[j], y + h), V(hi[i], y + h)); }
    g.cap(inner, y + h, [hi]);
    break;
  }
  if (!part.holes.some((q) => area(q) > 20)) g.cap(inner, y + h);
  if (eave > 0 && lod === 0) { L.under(); g.cap(out, yo - 0.05, [], true); L.fascia(); g.walls(out, yo - 0.2, yo); }
}

/** Depth of the solid behind point s on an edge. */
export function depthBehind(part: Part, x: number, z: number, nx: number, nz: number) {
  let d = rayRing(x - nx * 0.05, z - nz * 0.05, -nx, -nz, part.poly);
  for (const h of part.holes) d = Math.min(d, rayRing(x - nx * 0.05, z - nz * 0.05, -nx, -nz, h));
  return d === Infinity ? 0 : d;
}
