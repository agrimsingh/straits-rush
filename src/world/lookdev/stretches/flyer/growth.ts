// Trees and planting grown from generated foliage cut-outs. Crowns are open: separate tufts on
// visible limbs, with no solid core behind them.
import { G, Rng, STRIDE, add, cross, lerp, norm, sub, type Buf, type V } from '../../stretch/dress/geo';
import { T, reach, type Fixture } from './light';

const UP: V = [0, 1, 0];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const LEAF = { fine: 0, broad: 4, cluster: 8, frond: 11, shrub: 13 };

export class Growth {
  g = new G();
  constructor(readonly r: Rng, readonly hi: boolean) {}

  /** One card. Its normal leans away from `core` so the crown shades as a volume. */
  card(layer: number, c: V, rt: V, up: V, core: V, tint: V, ao: number) {
    const g = this.g, n0 = norm(cross(rt, up)), f = this.r.p(0.5) ? 1 : 0;
    g.m(T.leaf + layer, 0xffffff); g.col = tint;
    const i = g.b.n;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = add(add(c, rt, x), up, y);
      g.vw(p, norm(add(add(norm(sub(p, core)), n0, 0.25), UP, 0.2)), f ? 0.5 - x / 2 : 0.5 + x / 2, 0.5 - y / 2, ao * (y > 0 ? 1 : 0.85));
    }
    g.quadIdx(i, i + 1, i + 2, i + 3);
  }
  tuft(layer: number, c: V, n: V, size: number, core: V, tint: V, ao: number) {
    const nn = norm(n), r0 = norm(cross(Math.abs(nn[1]) > 0.95 ? [1, 0, 0] : UP, nn)), u0 = cross(nn, r0), a = this.r.r(-0.8, 0.8);
    this.card(layer, c, mul(add(mul(r0, Math.cos(a)), u0, Math.sin(a)), size), mul(add(mul(u0, Math.cos(a)), r0, -Math.sin(a)), size), core, tint, ao);
  }
  tone(k = 1): V { const s = k * this.r.r(0.8, 1.15), w = this.r.r(0.9, 1.2); return [s * w, s, s * 1.25]; }

  /** Street tree. `open` gives the pruned, many-limbed form seen along this road. */
  tree(w: G, p: V, h: number, R: number, open: boolean) {
    const r = this.r, base = open ? LEAF.fine : LEAF.broad, tone = this.tone();
    w.m(T.bark, 0x6a645c, 0, 0.9);
    const rad = 0.1 + h * 0.016, fork = h * (open ? r.r(0.3, 0.38) : r.r(0.36, 0.44)), lean: V = [r.r(-0.4, 0.4), 0, r.r(-0.4, 0.4)];
    const top = add(add(p, UP, fork), lean);
    w.tubeW([add(p, UP, -0.4), add(p, UP, 0.5), add(lerp(p, top, 0.55), [r.r(-0.1, 0.1), 0, r.r(-0.1, 0.1)]), add(top, UP, 0.4)], (t) => rad * (1.5 - 0.8 * t), this.hi ? 8 : 5);
    const ry = (h - fork) * 0.5, C = add(add(p, UP, h - ry * 1.05), lean);
    const limbs = 5, a0 = r.r(0, 6.28), tufts: { c: V; s: number }[] = [];
    for (let i = 0; i < limbs; i++) {
      const a = a0 + (i / limbs) * 6.283 + r.r(-0.4, 0.4), q = r.r(0.35, 0.55);
      const knee: V = [C[0] + Math.cos(a) * R * q, C[1] - ry * r.r(0.2, 0.6), C[2] + Math.sin(a) * R * q];
      const from = add(top, UP, -r.r(0, 0.7));
      w.tubeW([from, add(lerp(from, knee, 0.5), UP, 0.3), knee], (t) => rad * (0.6 - 0.25 * t), this.hi ? 5 : 4);
      for (let j = 0; j < (open ? 3 : 2); j++) {
        const b = a + (j - 1) * 0.6 + r.r(-0.2, 0.2), e = r.r(0.6, 1.0);
        const c: V = [C[0] + Math.cos(b) * R * e, C[1] + ry * r.r(-0.35, 0.75), C[2] + Math.sin(b) * R * e];
        w.tubeW([knee, c], (t) => rad * (0.32 - 0.24 * t), 3);
        tufts.push({ c, s: R * (open ? r.r(0.3, 0.4) : r.r(0.45, 0.55)) });
      }
    }
    for (let j = 0; j < 3; j++) {
      const b = a0 + j * 2.1, c: V = [C[0] + Math.cos(b) * R * 0.3, C[1] + ry * r.r(0.5, 0.85), C[2] + Math.sin(b) * R * 0.3];
      w.tubeW([top, c], (t) => rad * (0.4 - 0.32 * t), 3);
      tufts.push({ c, s: R * (open ? 0.28 : 0.42) });
    }
    for (const { c, s } of tufts) {
      const core = add(lerp(c, C, 0.5), UP, -s * 0.4), k = r.r(0.7, 1.25), tt = mul(tone, k);
      const ao = Math.max(0.55, Math.min(1.1, 0.7 + (Math.hypot(c[0] - C[0], c[2] - C[2]) / R) * 0.4));
      const y0 = r.r(0, 3.14), mid = open ? LEAF.cluster + r.i(2) : LEAF.cluster + 2;
      for (let i = 0; i < 2; i++) { const y = y0 + i * 1.57; this.tuft(mid, c, [Math.cos(y), r.r(-0.2, 0.3), Math.sin(y)], s * 1.05, core, tt, ao * 0.9); }
      this.tuft(mid, c, [r.r(-0.4, 0.4), 1, r.r(-0.4, 0.4)], s * 0.9, core, tt, ao);
      const n = this.hi ? 9 : 4;
      for (let i = 0; i < n; i++) {
        const th = r.r(0, 6.283), ph = Math.acos(r.r(-0.6, 1)), d: V = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
        const q = add(c, [d[0] * s * 0.75, d[1] * s * 0.6, d[2] * s * 0.75]);
        this.tuft(base + r.i(4), q, [d[0] + r.r(-0.8, 0.8), d[1] * 0.5 + r.r(-0.5, 0.5), d[2] + r.r(-0.8, 0.8)], s * r.r(0.5, 0.75) * (this.hi ? 1 : 1.3), core, mul(tt, r.r(0.85, 1.15)), ao);
      }
    }
  }

  palm(w: G, p: V, h: number) {
    const r = this.r, top = add(p, [r.r(-0.3, 0.3), h, r.r(-0.3, 0.3)]), tone = this.tone(1.1);
    w.m(T.bark, 0x8a847a, 0, 0.9).tubeW([add(p, UP, -0.3), lerp(p, top, 0.5), top], (t) => 0.24 - 0.08 * t, 6);
    const n = this.hi ? 12 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r.r(-0.2, 0.2), L = r.r(2.6, 3.4), o: V = [Math.cos(a), 0, Math.sin(a)], side: V = [-o[2], 0, o[0]];
      const lift = i % 2 ? 0.5 : -0.1, dir = norm(add(o, UP, lift)), c = add(top, dir, L * 0.45);
      this.card(LEAF.frond + 1, c, mul(norm(add(side, UP, 0.5)), L * 0.4), mul(dir, L * 0.5), add(top, UP, -1), tone, 1);
    }
  }

  shrub(p: V, s: number, layer = LEAF.shrub + this.r.i(4)) {
    const t = this.tone(1.1), core = add(p, UP, -s * 0.2), y0 = this.r.r(0, 3.14);
    for (let i = 0; i < 3; i++) {
      const y = y0 + i * 1.047, hh = s * 0.5;
      this.card(layer, add(p, UP, hh * 0.92), [Math.cos(y) * hh * 1.2, 0, Math.sin(y) * hh * 1.2], [0, hh, 0], core, t, 1);
    }
  }
}

/** Light each leaf vertex from the fixtures around it, plus spill from the lit circuit. */
export function bakeLeaves(b: Buf, lights: Fixture[], spill: (x: number, y: number, z: number) => V) {
  const a = b.a, p: V = [0, 0, 0];
  for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
    p[0] = a[i]; p[1] = a[i + 1]; p[2] = a[i + 2];
    const sp = spill(p[0], p[1], p[2]);
    let e = 0;
    for (const l of lights) {
      const dx = l.p[0] - p[0], dz = l.p[2] - p[2];
      if (dx * dx + dz * dz > l.range * l.range) continue;
      const dy = l.p[1] - p[1], d = Math.hypot(dx, dy, dz) || 1;
      const nd = Math.max(0, ((dx * a[i + 3] + dy * a[i + 4] + dz * a[i + 5]) / d + 0.35) / 1.35);
      e += reach(l, p) * l.k * nd * nd;
    }
    // Facing the circuit (sp is the direction toward it, scaled by strength).
    const facing = Math.max(0.12, 0.45 + 1.2 * (a[i + 3] * sp[0] + a[i + 5] * sp[2]) / (Math.hypot(sp[0], sp[2]) || 1));
    const v = (e / (1 + e * 0.5) + sp[1] * facing) * a[i + 11];
    a[i + 16] = v; a[i + 17] = v * 0.99; a[i + 18] = v * 0.97;
  }
}
