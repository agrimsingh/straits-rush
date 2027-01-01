// The jump on the promenade as a rise in granite paving: a dark deck with pale chevrons between pale flanks.
import * as THREE from 'three';
import { rampHeight } from '../../../../sim/track/ramp';
import type { Ramp } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Geo, UP, clamp, cross, dot, lerp, mul, norm, smooth, sub, type Mat, type V3 } from '../../geo';
import type { TracksideCut } from '../../types';
import { LAND, M, Pen, shadeStrip } from '../stunts/kit';
import type { Out } from '../stunts/ramp';

/** Height of the promenade paving over the route. */
const FLOOR = 0.03;
/** In the paving's pattern, `y` 4.5 is the middle of a wide dark band and 0 to 3.5 is plain pale stone. */
const DARK = 4.5, PALE = 0.2;

class Pave {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; idx: number[] = [];
  /** Grid over [0,1]^2 facing `out`. `uv` gives across, along and the half width the edge shading reads. */
  grid(nu: number, nv: number, fn: (u: number, v: number) => V3, uv: (u: number, v: number) => V3, out: V3 = UP) {
    const e = 0.02, nAt = (u: number, v: number) => norm(cross(sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)))));
    const s = dot(nAt(0.5, 0.5), out) < 0 ? -1 : 1, base = this.pos.length / 3, w = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      this.pos.push(...fn(u, v)); this.nor.push(...mul(nAt(u, v), s)); this.uv.push(...uv(u, v));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * w + i;
      if (s > 0) this.idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); else this.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPave', new THREE.Float32BufferAttribute(this.uv, 3));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

export interface Rise { pave: THREE.BufferGeometry; kit: Out; /** The kit's hatched threshold before the jump. */ hatch: TracksideCut }

export function stoneRise(ctx: Ctx, pi: PathInfo, r: Ramp): Rise {
  const q = ctx.frameAt(pi, r.s - 0.5), hw = r.width / 2, d = r.offset, L = r.length, s0 = r.s - L, s1 = r.s - 0.02;
  const room = (b: number, sg: number) => Math.min(b, Math.max(0, Ctx.edge(q, sg) - (sg * d + hw) - 0.1));
  const bl = room(r.bevelL ?? 0, 1), br = room(r.bevelR ?? 0, -1);
  const shape = { ...r, bevelL: bl, bevelR: br };
  const NR = 36, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (y: number, x: number, h = 0): V3 => {
    const u = y / L;
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const hgt = (x: number, y: number) => rampHeight(shape, clamp(y / L, 0, 1), x);
  // The foot and the outer edges sink into the walk.
  const T = (x: number, y: number, h = 0) => { const k = hgt(x, y); return G(y, x, FLOOR - 0.004 + 0.014 * smooth(0, 0.06, k) + k + h); };
  const fwd = norm(sub(G(L, 0), G(0, 0))), left = norm(sub(G(L / 2, 1), G(L / 2, 0)));
  const P = new Pave(), kit: Out = { near: new Geo(), far: new Geo(), decal: new Geo(), shade: new Geo() };
  // The promenade paving starts where the water ends, so the slabs line up with it.
  const along = s0 - (ctx.track.water?.[0]?.s1 ?? s0), wide = 100, n = 14;

  // Dark deck laid in courses across the rise.
  const courses = 8;
  for (let k = 0; k < courses; k++) {
    const y0 = (k / courses) * L, y1 = ((k + 1) / courses) * L;
    P.grid(4, 2, (u, v) => T(lerp(-hw, hw, u), lerp(y0, y1, v)), (u, v) => [lerp(-hw, hw, u) + k * 3.1, DARK - 0.55 + v * 1.1, wide]);
  }
  const flanks: [number, number][] = [];
  if (bl > 0.1) flanks.push([hw, hw + bl]);
  if (br > 0.1) flanks.push([-hw - br, -hw]);
  for (const [a, b] of flanks) P.grid(6, n, (u, v) => T(lerp(a, b, u), v * L), (u, v) => [d + lerp(a, b, u), along + v * L, wide]);
  // Retaining wall under the lip.
  for (const [a, b] of [[-hw, hw] as [number, number], ...flanks]) P.grid(5, 1, (u, v) => { const x = lerp(a, b, u); return v ? T(x, L) : G(L, x, -0.2); }, (u, v) => [lerp(a, b, u), PALE + v * 1.0, wide], fwd);

  const lanes = 3, lw = (hw * 2) / lanes;
  for (const fine of [true, false]) {
    const p = new Pen(fine ? kit.near : kit.far, LAND, 3, fine), k = fine ? 12 : 5;
    const paint = M.mark(0xd8d4c8, 0.05), ochre = M.mark(0xb08c48, 0.04), kerb = M.mark(0xa8a49c, 0), e = 0.015;
    const strip = (x0: number, x1: number, y0: number, y1: number, m: Mat, nv = k, h = e) => p.grid(1, nv, (u, v) => T(lerp(x0, x1, u), lerp(y0, y1, v), h), m, UP, (u, v) => [lerp(x0, x1, u), lerp(y0, y1, v) + 2]);
    for (const sg of [-1, 1]) {
      // Low kerb along each side of the deck.
      const a = sg * (hw - 0.2) - 0.2, b = a + 0.4, kh = (y: number) => 0.02 + 0.08 * smooth(0, 3, y);
      p.grid(1, k, (u, v) => T(lerp(a, b, u), v * L, kh(v * L)), kerb, UP, (u, v) => [v * L, u * 0.4 + 1]);
      for (const [x, o] of [[a, -1], [b, 1]] as const) p.grid(k, 1, (u, v) => T(x, u * L, v ? kh(u * L) : -0.08), kerb, mul(left, o), (u, v) => [u * L, 1 + v * 0.15], (_u, v) => 0.6 + 0.4 * v);
      strip(sg * (hw - 0.75) - 0.1, sg * (hw - 0.75) + 0.1, 0.5, L - 0.7, paint);
    }
    strip(-hw + 0.4, hw - 0.4, L - 0.55, L - 0.1, ochre, 1);
    p.quad(T(-hw, L, 0.1), T(hw, L, 0.1), T(hw, L, -0.05), T(-hw, L, -0.05), fwd, kerb);
    for (let c = 0; c < lanes; c++) for (let j = 0; j < 3; j++) {
      const cx = -hw + lw * (c + 0.5), y = 1.2 + j * 2.3, w = 1.3, rise = 1.05, th = 0.5;
      for (const sg of [-1, 1]) p.grid(fine ? 4 : 2, 1, (u, v) => T(cx + sg * w * (1 - u), y + rise * u + th * v, e), paint, UP, (u, v) => [u * w, v * th]);
    }
    // A row of short bars before the foot, in place of the kit's hatching.
    for (let x = -hw + 0.4; x < hw - 0.5; x += 1.2) p.quad(G(-2.2, x, FLOOR + 0.012), G(-2.2, x + 0.6, FLOOR + 0.012), G(-1.6, x + 0.6, FLOOR + 0.012), G(-1.6, x, FLOOR + 0.012), UP, ochre);
  }
  shadeStrip(kit.shade, [G(L, -hw - br, FLOOR - 0.03), G(L, hw + bl, FLOOR - 0.03)], [G(L + 1.4, -hw - br, FLOOR - 0.03), G(L + 1.4, hw + bl, FLOOR - 0.03)], 1.1);

  const box = new THREE.Box3();
  for (const y of [-3.5, -0.5]) for (const x of [-hw - 0.5, hw + 0.5]) for (const h of [-1, 1]) box.expandByPoint(new THREE.Vector3(...G(y, x, h)));
  return { pave: P.build(), kit, hatch: { layers: ['decal'], box, hit: (x, y, z) => box.containsPoint(new THREE.Vector3(x, y, z)) } };
}
