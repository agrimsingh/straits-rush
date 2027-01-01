// Wear on the tarmac roads lays under a race: a rubbered racing line, grime along the barriers and repairs.
import { clamp, hash, inRect, lerp, rng, smooth, wrapAngle } from '../kit/geom';
import { zoneAt, ZONES } from '../materials/zones';
import type { Cell, RaceField } from '../race/field';
import { R_HALF, R_LEFT, R_LX, R_LZ, R_RIGHT, R_S, R_SLOPE, R_X, R_Y, R_Z, ROW, type RaceRibbon } from '../race/spec';
import { D } from './decals';
import type { Col, Row, Sink } from './dense';
import { GUTTER_W, K } from './kinds';
import { raceField } from './road';

interface Line { n: number; line: Float32Array; brake: Float32Array; turn: Float32Array }
const lines = new WeakMap<RaceRibbon, Line>();

/** Racing line (metres left of centre) and braking effort per row, derived from curvature. */
export function racingLine(r: RaceRibbon): Line {
  const hit = lines.get(r);
  if (hit) return hit;
  const R = r.rows, n = R.length / ROW, closed = !!r.closed;
  const at = (i: number) => (closed ? ((i % (n - 1)) + (n - 1)) % (n - 1) : clamp(i, 0, n - 1));
  const gap = Math.max(0.5, (R[(n - 1) * ROW + R_S] - R[R_S]) / Math.max(1, n - 1));
  const steps = (m: number) => Math.max(1, Math.round(m / gap));
  const head = (i: number) => { const o = at(i) * ROW; return Math.atan2(R[o + R_LZ], R[o + R_LX]); };
  const k = steps(6), raw = new Float32Array(n);
  // Heading grows clockwise seen from above, so a left turn lowers it.
  for (let i = 0; i < n; i++) raw[i] = -wrapAngle(head(i + k) - head(i - k)) / (2 * k * gap);
  const blur = (src: Float32Array, m: number, shift = 0) => {
    const w = steps(m), sh = Math.round(shift / gap), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -w; j <= w; j++) s += src[at(i + sh + j)]; out[i] = s / (2 * w + 1); }
    return out;
  };
  const near = blur(raw, 14), wide = blur(raw, 55), ahead = blur(raw.map(Math.abs), 15, 35);
  const line = new Float32Array(n), brake = new Float32Array(n), turn = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const hw = R[i * ROW + R_HALF];
    // Inside at the apex, outside on the way in and out.
    const t = clamp((near[i] * 1.6 - wide[i] * 0.9) * 70, -1, 1);
    line[i] = t * Math.max(0, hw - 3.2) * 0.8;
    turn[i] = clamp(Math.abs(near[i]) * 60, 0, 1);
    brake[i] = clamp((ahead[i] - Math.abs(near[i])) * 120, 0, 1);
  }
  const out = { n, line: blur(line, 8), brake: blur(brake, 10), turn };
  lines.set(r, out);
  return out;
}

export function raceWear(o: Sink) {
  const { ctx } = o, field = raceField(ctx.clear);
  if (!field || !field.touches(ctx.rect, 30)) return;
  const rich = ctx.quality === 'high' || ctx.quality === 'ultra', ultra = ctx.quality === 'ultra';
  const decals = !ctx.lod && ctx.quality !== 'low';
  field.ribbons.forEach((rb, ri) => {
    if (rb.cover || rb.rows.length < ROW * 3) return;
    const R = rb.rows, L = racingLine(rb), n = L.n;
    const S = (i: number) => R[i * ROW + R_S], H = (i: number) => R[i * ROW + R_HALF];
    const P = (i: number, d: number) => { const q = i * ROW; return [R[q + R_X] + R[q + R_LX] * d, R[q + R_Y] + R[q + R_SLOPE] * d, R[q + R_Z] + R[q + R_LZ] * d]; };
    const row = (i: number, d0: number, d1: number, v: number, c: Col, ok = true): Row => {
      const a = P(i, d0), b = P(i, d1);
      return { x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2], v, c, ok };
    };
    const near = (i: number) => inRect(ctx.rect, R[i * ROW + R_X], R[i * ROW + R_Z], 40);
    const fade = (i: number) => (rb.closed ? 1 : Math.min(smooth(0, 8, S(i) - S(0)), smooth(0, 8, S(n - 1) - S(i))));
    const seed = hash(Math.round(R[0]), Math.round(R[2]));

    // Ribbons along the route, in fixed strides so tiles agree.
    const stride = Math.max(1, Math.round((ctx.lod ? 16 : 5) / Math.max(0.5, (S(n - 1) - S(0)) / (n - 1))));
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i += stride) idx.push(i);
    idx.push(n - 1);
    const half = 2.6;
    o.strip(K.line, half, -half, half, idx.map((i) => row(i, L.line[i] - half, L.line[i] + half, S(i), [fade(i), L.brake[i], L.turn[i], seed], near(i))));
    if (!ctx.lod) for (const side of [1, -1]) {
      o.strip(K.gutter, 0, 0, GUTTER_W, idx.map((i) => {
        const e = side > 0 ? R[i * ROW + R_LEFT] : R[i * ROW + R_RIGHT], d = side * (Math.min(e, H(i) + 1.2) - 0.1);
        const q = P(i, d + side * 1.5), open = field.heightAt(q[0], q[2], q[1], 1.5, own(ri, i, n)) !== null;
        return row(i, d, d - side * GUTTER_W * 1.3, S(i) + side * 31, [0.9 * fade(i), 0, 0, 0.5], near(i) && !open);
      }));
    }
    if (!decals) return;

    const find = (s: number) => { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S(m) <= s) lo = m; else hi = m; } return lo; };
    const quad = (kind: number, p: number, s0: number, s1: number, d0: number, d1: number, c: Col, u: [number, number] = [0, 1], v: [number, number] = [0, 1]) => {
      if (s0 < S(0) + 2 || s1 > S(n - 1) - 2) return;
      const im = find((s0 + s1) / 2), m = P(im, (d0 + d1) / 2);
      if (!ctx.owns(m[0], m[2]) || Math.max(Math.abs(d0), Math.abs(d1)) > H(im) + 0.3) return;
      if (covered(field, ri, im, n, m)) return;
      const segs = Math.max(1, Math.ceil((s1 - s0) / 4)), rows: Row[] = [];
      for (let q = 0; q <= segs; q++) {
        const t = q / segs, s = lerp(s0, s1, t), i = find(s), w = clamp((s - S(i)) / Math.max(1e-3, S(i + 1) - S(i)), 0, 1);
        const a = row(i, d0, d1, 0, c), b = row(i + 1, d0, d1, 0, c);
        rows.push({ x0: lerp(a.x0, b.x0, w), y0: lerp(a.y0, b.y0, w), z0: lerp(a.z0, b.z0, w), x1: lerp(a.x1, b.x1, w), y1: lerp(a.y1, b.y1, w), z1: lerp(a.z1, b.z1, w), v: lerp(v[0], v[1], t), c, ok: true });
      }
      o.strip(kind, p, u[0], u[1], rows, true);
    };
    const decal = (d: number, s: number, l: number, w: number, len: number, k: number, flip = false) =>
      quad(K.decal, d, s - len / 2, s + len / 2, l - w / 2, l + w / 2, [k, 0.1, 0, 0], flip ? [1, 0] : [0, 1]);
    const panel = (s: number, len: number, l: number, w: number, tone: number, sd: number) =>
      quad(K.panel, 0, s, s + len, l - w / 2, l + w / 2, [w / 2, len / 2, tone, sd], [-w / 2, w / 2], [-len / 2, len / 2]);

    // One independent draw per 20 m cell.
    // Higher tiers do not make the tarmac look more damaged.
    const more = ultra ? 1.2 : rich ? 1.1 : 1;
    for (let c = Math.floor(S(0) / 20); c * 20 < S(n - 1); c++) {
      const i0 = find(c * 20 + 10);
      if (!inRect(ctx.rect, R[i0 * ROW + R_X], R[i0 * ROW + R_Z], 50)) continue;
      // Seeded by world position, so no two stretches share a layout.
      const r = rng(Math.floor(hash(Math.round(R[i0 * ROW + R_X] * 4), Math.round(R[i0 * ROW + R_Z] * 4)) * 4294967296)), Z = ZONES[zoneAt(R[i0 * ROW + R_X], R[i0 * ROW + R_Z])];
      const times = (x: number) => { const e = x * more; return Math.floor(e) + (r() < e % 1 ? 1 : 0); };
      const spot = () => { const s = c * 20 + r() * 20, i = find(s); return { s, i, hw: H(i), ln: L.line[i] }; };
      const any = (hw: number, m: number) => (r() * 2 - 1) * Math.max(0, hw - m);
      for (let q = times(0.35 * Z.repairs); q > 0; q--) { const p = spot(); panel(p.s, 1.5 + r() * 4, any(p.hw, 2), 1 + r() * 2, r() * 0.1, r()); }
      // resurfaced runs follow the 3.5 m lanes of the tarmac shader
      if (r() < 0.12 * Z.repairs) { const p = spot(); panel(p.s, 8 + r() * 16, (Math.floor(any(p.hw, 2.2) / 3.5) + 0.5) * 3.5, 3.4, 0.06 + r() * 0.08, r()); }
      if (r() < 0.15 * Z.repairs) { const p = spot(); panel(p.s, 1 + r() * 0.6, 0, p.hw * 2 - 0.6, 0.08 + r() * 0.08, r()); }
      for (let q = times(0.4 * Z.cracks); q > 0; q--) {
        const p = spot(), d = [D.crack, D.crack2, D.sealed, D.sealed][Math.floor(r() * 4)];
        if (r() < 0.5) { const len = 3 + r() * 4, l = any(p.hw, len / 2); quad(K.decal, d + 32, p.s - 0.7, p.s + 0.7, l - len / 2, l + len / 2, [0.5, 0.1, 0, 0]); }
        else decal(d, p.s, any(p.hw, 1), 1.4, 6 + r() * 5, 0.55, r() < 0.5);
      }
      for (let q = times(0.25 * Z.cracks); q > 0; q--) { const p = spot(); decal(Z.age > 1 && r() < 0.4 ? D.fatigue : D.ravel, p.s, any(p.hw, 1.5), 1.6, 2.5 + r() * 1.5, 0.45, r() < 0.5); }
      for (let q = times(0.5 * Z.grime); q > 0; q--) { const p = spot(); decal(D.oil, p.s, any(p.hw, 1.5), 1.4 + r(), 2 + r() * 2, 0.5 + r() * 0.3, r() < 0.5); }
      if (r() < 0.35) { const p = spot(), z = 1.05; decal(r() < 0.6 ? D.manhole : r() < 0.5 ? D.manhole2 : D.hatch, p.s, any(p.hw, 1.5), z, z, 0.85); }
      // rubber laid down under braking and through bends
      const hot = Math.max(L.brake[i0], L.turn[i0] * 0.7);
      for (let q = times(0.1 + 1.2 * hot); q > 0; q--) {
        const p = spot(), len = 8 + r() * 8, l = clamp(p.ln + (r() - 0.5) * 4, -p.hw + 1.6, p.hw - 1.6);
        decal(r() < 0.7 ? D.skid : D.skid2, p.s, l, 2.9, len, 0.3 + 0.25 * hot + r() * 0.15);
      }
    }
  });
}

const own = (ri: number, i: number, n: number) => (q: Cell) => q.ribbon === ri && (Math.abs(q.i - i) < 12 || Math.abs(q.i - i) > n - 12);
/** Another ribbon lies on top here. */
function covered(field: RaceField, ri: number, i: number, n: number, m: number[]) {
  const h = field.heightAt(m[0], m[2], m[1], 1, own(ri, i, n));
  return h !== null && h > m[1] + 0.002;
}
