// Boost pads on water: a low mat of linked floats between moored booms.
import type { Pad } from '../../contract';
import type { Ctx, PathInfo } from '../../ctx';
import { Frame, UP, hashStr, lerp, lin, mul, type Mat, type V3 } from '../../geo';
import { pool } from '../../props';
import { contact, trail } from '../../water/parts';
import { arc } from '../stunts/kit';
import { Patch } from '../stunts-d/kit';
import { CUE } from '../stunts-d/shader';
import type { Art } from './art';
import { K, TEAL, both, type Look, type Out, type Rig } from './kit';

/** Cylindrical floats strung along a line. */
function floats(b: Rig, at: (y: number, h: number) => V3, y0: number, y1: number, r: number, cols: Mat[], unit = 1.1) {
  const n = Math.max(1, Math.round((y1 - y0) / unit)), u = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * u + 0.06, c = a + u - 0.12, m = b.vary(cols[i % cols.length]!, 0.12);
    if (b.fine) {
      const prof = (k: number) => arc(r * k, r * 0.35, 8, -0.6);
      b.sweep([at(a, 0), at(a + 0.08, 0)], prof(0.8), m, { caps: true, smooth: true });
      b.sweep([at(a + 0.08, 0), at(c - 0.08, 0)], prof(1), m, { caps: true, smooth: true });
      b.sweep([at(c - 0.08, 0), at(c, 0)], prof(0.8), m, { caps: true, smooth: true });
    } else b.sweep([at(a, 0), at(c, 0)], arc(r, r * 0.35, 4, -0.4), m, { caps: true });
  }
  if (b.fine) b.t(at(y0, r * 0.35), at(y1, r * 0.35), 0.03, K.rubber(), 4);
}

/** Low marker buoy with a lamp. */
function mark(b: Rig, c: V3, col: number, s = 1) {
  const f = Frame.at(c, 0, s), body = K.poly(col), white = K.poly(0xdcdad2);
  b.turn(f, [[0.42, -0.3, 0.48, 0.15, body], [0.52, 0.15, 0.52, 0.25, K.rubber()], [0.46, 0.25, 0.3, 0.45, body], [0.3, 0.45, 0.2, 0.95, body], [0.2, 0.95, 0.18, 1.1, white], [0.18, 1.1, 0.16, 1.25, body], [0.16, 1.25, 0.01, 1.27, body]], 12);
  b.beacon(f.p(0, 1.26, 0), 0x40c8a8, false, 0.9 * s);
}

export function buildFloat(ctx: Ctx, pi: PathInfo, pad: Pad, k: Look, art: Art, o: Out) {
  const q = ctx.sample(pi, pad.s), hw = Math.min(pad.width / 2, q.halfWidth), L = pad.length;
  const P = new Patch(ctx, pi, pad.s - L / 2, pad.s + L / 2, pad.offset, 1), wy = q.pos.y;
  const S = (x: number, y: number, h: number): V3 => { const p = P.at(x, y, 0); return [p[0], wy + h, p[2]]; };
  const room = (sg: number) => q.halfWidth - (sg * pad.offset + hw);
  const seed = hashStr(`${ctx.track.id}:${pad.id}`);
  const yellow = K.poly(0xb89848), white = K.poly(0xc4c2ba), grey = K.poly(0x4a4e54, 1);

  both(o, k, art, seed, (b) => {
    // Linked float modules, awash at the ends.
    const H = 0.2, toe = 1.6;
    b.set(hw, L, CUE.boost);
    b.grid(2, 4, (u, v) => S(lerp(-hw, hw, u), v * L, H), K.mat(0x50565e), UP, (u, v) => [lerp(-hw, hw, u), v * L]);
    b.use();
    for (const [y, e] of [[0, -toe], [L, toe * 0.7]] as const) {
      const n = b.fine ? Math.round(hw * 2 / 0.75) : 1, w = (hw * 2) / n;
      for (let i = 0; i < n; i++) {
        const x0 = -hw + i * w + 0.015, x1 = x0 + w - 0.03;
        b.quad(S(x0, y, H), S(x1, y, H), S(x1, y + e, -0.12), S(x0, y + e, -0.12), UP, b.vary(grey, 0.15), [0, 0, w, 0, w, 1.6, 0, 1.6]);
      }
    }
    for (const sg of [-1, 1]) {
      b.quad(S(sg * hw, 0, -0.2), S(sg * hw, L, -0.2), S(sg * hw, L, H), S(sg * hw, 0, H), mul(P.left(L / 2), sg), grey);
      const X = sg * (hw + 0.26);
      floats(b, (y, h) => S(X, y, h - 0.04), -0.6, L + 0.6, 0.26, [yellow, yellow, white]);
      if (b.fine) for (let y = 1; y < L; y += 2.2) b.box(P.frame(sg * (hw - 0.15), y, H + 0.03), 0, 0, 0, 0.2, 0.06, 0.3, k.galv);
      for (let y = 0.8; y < L - 0.5; y += 2.2) b.led(S(sg * (hw - 0.3), y, H + 0.01), S(sg * (hw - 0.3), y + 1.0, H + 0.01), P.left(y), 0.14, UP, K.led(TEAL, 0.8), y);
      // Tall marks only toward the edge of the course; karts pass on the open side.
      if (room(sg) > 1.4 && (room(sg) < 4 || sg * pad.offset > 0)) { mark(b, S(sg * (hw + 1.0), 0.5, 0), 0xb89848, 0.8); mark(b, S(sg * (hw + 1.0), L, 0), 0xb89848, 0.8); }
    }
  }, wy);
  for (const sg of [-1, 1]) trail(o.decal, [S(sg * (hw + 0.3), -1, 0), S(sg * (hw + 0.3), L + 1, 0)], 0.3, 1.0, 1.0);
  trail(o.decal, [S(-hw, -0.9, 0), S(hw, -0.9, 0)], 0.3, 0.9, 0.9);
  for (const sg of [-1, 1]) if (room(sg) > 1.6) { const f = Frame.at(S(sg * (hw + 1.2), 0.8, 0), 0); contact(o.decal, f, 0.5, 0.5, 0.8, 1, 1); }
  pool(o.fx, S(0, L / 2, 0.15), Math.max(hw, L / 2) * 1.2, lin(TEAL), 0.04, 4);
}
