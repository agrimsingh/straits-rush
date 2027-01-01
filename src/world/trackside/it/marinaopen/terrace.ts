// A low open terrace for the stands beside Temasek Avenue.
import { I, type Xf } from '../../../lookdev/stretch/dress/geo';
import { Line, cloth, galv, paint, rail, rod, type Yard } from '../causeway-b/kit';

export const DEPTH = 2.4;
const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'watch'];

/** Two low steps of spectators with only rails around them, so what lies behind stays in view. */
export function terrace(Y: Yard, f: Xf, w: number, side: number, brand: string, y = 0.8) {
  const g = Y.g, R = Y.rng, h = w / 2, up = Line.up(side), n = Math.max(1, Math.round(w / 3)), mid = -DEPTH / 2, top = y + 0.4;
  g.f = f;
  for (let i = 0; i < n; i++) {
    const a = -h + (w * i) / n, b = a + w / n, skip = 8 | (i ? 2 : 0) | (i < n - 1 ? 1 : 0);
    g.flat(0x5a5e63, 0.6).top(a, mid, b, 0, y, 0.8); g.top(a, -DEPTH, b, mid, top, 0.8);
    g.flat(0x3a3e44, 0.7).panel(a, y, b, top, mid, 0.6, 0.9);
    paint(g, 0x2b3139).bx(a, -0.8, -DEPTH, b, y - 0.01, 0, skip | 4, 0.7);
    g.back(a, y - 0.01, b, top, -DEPTH);
  }
  for (const x of [-h, h]) paint(g, 0x2b3139).bx(x - 0.01, y - 0.01, -DEPTH, x + 0.01, top, mid, 60);
  const k = Math.max(1, Math.round(w / 4)), kw = w / k;
  for (let i = 0; i < k; i++) cloth(g, Y.img(brand), -h + i * kw + 0.1, 0.05, -h + (i + 1) * kw - 0.1, y - 0.05, 0.02, { em: 0.08, sag: 0 });
  for (const [z, at] of [[-0.6, y], [mid - 0.6, top]] as const) {
    for (let x = -h + 0.5; x < h - 0.4; x += R.r(0.62, 0.9)) {
      if (R.p(0.85)) Y.person(f, x, at, z + R.r(-0.15, 0.15), R.r(-0.3, 0.3) + up * 0.4, R.pick(POSES));
    }
  }
  galv(g, 0xa9adb1);
  rail(g, [-h, y, -0.04], [h, y, -0.04], 1.0, false);
  rail(g, [-h, top, -DEPTH + 0.04], [h, top, -DEPTH + 0.04], 1.0, false);
  for (const x of [-h, h]) { rod(g, [x, y + 1.0, -0.04], [x, top + 1.0, -DEPTH + 0.04], 0.03); rod(g, [x, y + 0.5, -0.04], [x, top + 0.5, -DEPTH + 0.04], 0.025); }
  for (let x = -h + 4; x < h; x += 9) Y.lamp(f.p(x, top + 3, 2), 24, 12);
  g.f = I;
}
