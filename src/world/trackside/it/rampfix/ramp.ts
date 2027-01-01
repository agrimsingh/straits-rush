// A garden ramp: a paved rise that carries the path up between two grassed banks. The surface follows the
// simulated ramp, and the banks stay flush so that karts can drive over them.
import { rampHeight } from '../../../../sim/track/ramp';
import type { Ramp } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { UP, clamp, hashStr, lerp, lin, mul, norm, rng, shade, smooth, sub, type V3 } from '../../geo';
import { glow } from '../../props';
import { shadeStrip } from '../stunts/kit';
import { Build, cuts, type At } from '../stunts2/kit';
import type { Out } from '../stunts2/ramp';
import type { Kind } from '../stunts2/shader';
import type { Bank, Bed, GardenLook } from './flag';

interface Look { kind: Kind; deck: number; tw: number; tl: number; kerb: number; turf: number; strips: boolean; fill: number; wash: number; glow: number }
/** A ramp's geometry with the banks that the ground cover dresses. */
export type Grown = Out & { bed?: Bed };
const LOOKS: Record<GardenLook, Look> = {
  // Smooth concrete in the tone of the path, yellow markings, grass banks with a strip of ground cover.
  path: { kind: 'concrete', deck: 0x7e786f, tw: 3.2, tl: 3, kerb: 0x968f84, turf: 0x58683e, strips: false, fill: 0.14, wash: 0.2, glow: 0.4 },
  // Stone paving with dark riding strips and white chevrons, banks planted across their width.
  paved: { kind: 'stone', deck: 0x8c8478, tw: 1.5, tl: 1.1, kerb: 0x86817a, turf: 0x46532f, strips: true, fill: 0.24, wash: 0.4, glow: 0.55 },
};
const WARM = 0xffd8a0;

/** `cuts` without the empty pieces it can leave. */
const lay = (a: number, b: number, size: number, shift = 0) => cuts(a, b, size, shift).filter(([u, v]) => v - u > 0.1);

export function gardenRamp(ctx: Ctx, pi: PathInfo, r: Ramp, look: GardenLook, o: Grown) {
  const U = LOOKS[look];
  const q = ctx.frameAt(pi, r.s - 0.5), hw = r.width / 2, d = r.offset;
  // Keep the banks inside the barriers.
  const room = (b: number, sg: number) => { const w = Math.min(b, Math.max(0, Ctx.edge(q, sg) - (sg * d + hw) - 0.1)); return w < 0.4 ? 0 : w; };
  const bl = room(r.bevelL ?? 0, 1), br = room(r.bevelR ?? 0, -1);
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02, lift = ctx.lift + 0.03;

  const NR = 40, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (y: number, x: number, h = 0): V3 => {
    const u = y / L;
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const shape = { ...r, bevelL: bl, bevelR: br };
  const hgt = (x: number, y: number) => rampHeight(shape, clamp(y / L, 0, 1), x);
  // The foot of the rise meets the path without a step.
  const base = (y: number) => lerp(ctx.lift + 0.008, lift, smooth(0, 1.5, y));
  const T: At = (x, y, h) => G(y, x, base(y) + hgt(x, y) + h);
  const fwd = norm(sub(G(L, 0), G(0, 0))), left = norm(sub(G(L / 2, 1), G(L / 2, 0)));
  const seed = hashStr(String(r.id));
  const lanes = Math.max(1, Math.round(hw / 3)), lw = (hw * 2) / lanes;
  const kw = 0.3, studs = [0.2, 0.44, 0.69, 0.93].map((u) => u * L);

  o.fill = U.fill;
  o.lamps.push({ p: G(L * 0.45, 0, 6), r: 13, k: U.wash });
  for (const sg of [-1, 1]) for (const y of studs) o.lamps.push({ p: T(sg * (hw + 0.3), y, 0.7), r: 3.4, k: 0.8 });

  const banks: Bank[] = [];
  o.bed = { id: String(r.id), seed, look, length: L, centre: G(L / 2, 0), banks, lights: [-1, 1].flatMap((sg) => studs.map((y) => T(sg * (hw + 0.2), y, 0.5))) };

  for (const fine of [true, false]) {
    const b = new Build(fine ? o.near : o.far, false, fine), R = rng(seed);
    const deck = U.strips ? b.m({ k: U.kind, c: U.deck, paint: 'civic', size: [hw, L] }) : b.m({ k: U.kind, c: U.deck });
    const kerb = b.m({ k: 'stone', c: U.kerb }), band = b.m({ k: 'stone', c: 0x55524e }), wall = b.m({ k: 'stone', c: 0x6e6a63 });
    const turf = b.m({ k: 'turf', c: U.turf });
    const paint = shade(b.m({ k: 'rubber', c: 0xe0b040, r: 0.8 }), 1.3);
    const iron = b.m({ k: 'metal', c: 0x2e3032, m: 0.2, r: 0.6 }), stud = b.m({ k: 'lamp', c: WARM, p: 2.4 });

    // Paving between darker granite borders.
    const bw = U.strips ? 0 : 0.3, x1 = hw - kw - bw, ye = L - 0.35;
    if (fine) {
      b.patch(T, -hw, hw, 0.6, L, -0.03, b.m({ k: 'rubber', c: 0x4a4742 }), UP, 1, 8);
      lay(0, ye, U.tl).forEach(([a, c], i) => {
        for (const [u, v] of lay(-x1, x1, U.tw, i % 2 ? 0.5 : 0)) {
          b.slab(T, u, v, a, c, shade(deck, 0.97 + R() * 0.06), UP, { gap: 0.014, ch: 0.008, depth: 0.03, ny: Math.ceil((c - a) / 0.9), nx: Math.ceil((v - u) / 0.9) });
        }
      });
      for (const [u, v] of cuts(-hw + kw, hw - kw, 1.2)) b.slab(T, u, v, ye, L, kerb, UP, { gap: 0.015, ch: 0.02, depth: 0.15, h: 0.015 });
    } else b.patch(T, -x1, x1, 0, L, 0, deck, UP, 1, 6);
    if (bw) for (const sg of [-1, 1]) {
      const a = sg > 0 ? x1 : -x1 - bw;
      if (fine) for (const [y0, y1] of cuts(0, ye, 0.6)) b.slab(T, a, a + bw, y0, y1, band, UP, { gap: 0.012, ch: 0.008, depth: 0.03 });
      else b.patch(T, a, a + bw, 0, L, 0, band, UP, 1, 6);
    }

    // Painted lines and chevrons, laid out as on the earlier ramps.
    if (!U.strips) {
      const e = 0.012, px = x1 - 0.22;
      for (const sg of [-1, 1]) b.patch(T, sg * px - 0.09, sg * px + 0.09, 0.3, L - 0.8, e, paint, UP, 1, fine ? 12 : 5);
      b.patch(T, -px - 0.09, px + 0.09, L - 0.8, L - 0.48, e, paint, UP);
      for (let c = 0; c < lanes; c++) for (let k = 0; k < 3; k++) {
        const cx = -hw + lw * (c + 0.5), y = L * (0.28 + k * 0.23), w = Math.min(lw * 0.3, 1.7, px - 0.3 - Math.abs(cx)), rise = Math.min(1.15, w * 0.75);
        for (const sg of [-1, 1]) b.grid(fine ? 4 : 1, 1, (u, v) => T(cx + sg * w * u, y - rise * u + 0.36 * v, e), paint, UP, (u, v) => [cx + sg * w * u, y + 0.36 * v]);
      }
    }

    // Low kerbs with inset lights.
    for (const sg of [-1, 1]) {
      const a = sg > 0 ? hw - kw : -hw, c = a + kw, x = (a + c) / 2;
      if (fine) for (const [y0, y1] of cuts(0, L, 1.0)) b.slab(T, a, c, y0, y1, kerb, UP, { gap: 0.015, ch: 0.02, depth: 0.1, h: 0.03, ny: 2 });
      else b.patch(T, a, c, 0, L, 0.03, kerb, UP, 1, 6);
      for (const y of studs) {
        b.slab(T, x - 0.11, x + 0.11, y - 0.22, y + 0.22, iron, UP, { gap: 0, ch: 0.01, depth: 0.05, h: 0.06 });
        b.patch(T, x - 0.08, x + 0.08, y - 0.18, y + 0.18, 0.066, stud, UP);
        if (!fine) continue;
        b.quad(T(x - 0.09, y - 0.225, 0.02), T(x + 0.09, y - 0.225, 0.02), T(x + 0.09, y - 0.225, 0.062), T(x - 0.09, y - 0.225, 0.062), mul(fwd, -1), stud);
        glow(o.fx, T(x, y, 0.12), lin(WARM), 0.8, U.glow);
      }
    }

    // Grassed banks. Karts drive over them, so nothing stands proud of the surface.
    for (const sg of [-1, 1]) {
      const bev = sg > 0 ? bl : br, out = mul(left, sg);
      if (bev <= 0) {
        for (const [y0, y1] of cuts(0, L, 1.5)) b.quad(G(y0, sg * hw, -0.1), G(y1, sg * hw, -0.1), T(sg * hw, y1, 0), T(sg * hw, y0, 0), out, wall, [y0, 0, y1, 0, y1, hgt(sg * hw, y1), y0, hgt(sg * hw, y0)], 0.6, 1);
        continue;
      }
      const F: At = (a, y, h) => { const t = clamp(a / bev, 0, 1); return G(y, sg * (hw + a), lerp(base(y), ctx.lift + 0.012, t * t) + hgt(sg * (hw + a), y) + h); };
      // The outer corner at the foot is rounded off, where the bank is still flat.
      const rc = Math.min(1.2, bev * 0.8), ow = (y: number) => (y >= rc ? bev : bev - rc + Math.sqrt(Math.max(0, rc * rc - (rc - y) ** 2)));
      if (fine) banks.push({ side: sg, width: bev, at: F, outer: ow });
      const along = (v: number) => L * v * (0.5 + 0.5 * v);
      b.grid(fine ? 8 : 3, fine ? 16 : 6, (u, v) => F(u * ow(along(v)), along(v), 0), turf, UP, (u, v) => [u * ow(along(v)), along(v)], (u) => 1 - 0.15 * u);
      if (fine) {
        const rim = [F(0, 0.06, 0.025), ...Array.from({ length: 21 }, (_, i) => { const y = lerp(0.06, L, (i / 20) ** 1.6); return F(ow(y) - 0.06, y, 0.025); })];
        b.rail(rim, 0.13, 0.12, shade(kerb, 0.8), { ch: 0.015 });
        shadeStrip(o.shade, [G(L * 0.3, sg * (hw + bev - 0.1), ctx.lift - 0.03), G(L, sg * (hw + bev - 0.1), ctx.lift - 0.03)], [G(L * 0.3, sg * (hw + bev + 0.15), ctx.lift - 0.03), G(L, sg * (hw + bev + 0.6), ctx.lift - 0.03)], 0.8);
      }
      for (let k = 0; k < 5; k++) {
        const a0 = (k / 5) * bev, a1 = ((k + 1) / 5) * bev;
        b.quad(G(L, sg * (hw + a0), -0.2), G(L, sg * (hw + a1), -0.2), F(a1, L, 0), F(a0, L, 0), fwd, wall, [a0, 0, a1, 0, a1, H, a0, H], 0.6, 0.9);
      }
    }

    // Stone retaining wall under the lip.
    const top = lift + H, B: At = (x, h, e) => G(L + e, x, h);
    if (fine) {
      for (const [u, v] of cuts(-hw, hw, 1.2)) b.slab(B, u, v, -0.3, top - 0.1, wall, fwd, { depth: 0.1 });
      shadeStrip(o.shade, [G(L, -hw - br, ctx.lift), G(L, hw + bl, ctx.lift)], [G(L + 1.4, -hw - br, ctx.lift), G(L + 1.4, hw + bl, ctx.lift)], 1.2);
    } else b.patch(B, -hw, hw, -0.3, top, 0, wall, fwd);
  }
}
