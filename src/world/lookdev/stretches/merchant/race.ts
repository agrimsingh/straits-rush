import type { CrowdSpot } from '../../../crowds/api';
import { handover } from '../../../trackside/it/street-b/plan';
import { G, Rng, Xf, type Rect, type V } from '../../stretch/dress/geo';
import type { Run } from './layout';
import { K, type SignId } from './material';

/** Barrier runs: from, to, side, metres behind the kerb. */
const SPANS: [number, number, number, number][] = [[596, 642, -1, 0.5], [612, 660, 1, 1.0], [674, 692, 1, 1.0], [764, 800, 1, 1.0], [828, 846, 1, 1.0], [814, 834, -1, 0.9]];
const BOARDS: SignId[] = ['brand', 'kopi', 'squall', 'brand', 'tide', 'bande', 'palm'];
const POSES = ['cheer', 'cheer', 'clap', 'watch', 'cheer', 'photo', 'clap', 'watch'];
const STEEL = 0xa4a8ac;

/** Bleachers: from, to, side, metres behind the kerb. */
export const STANDS: [number, number, number, number][] = [[676, 688, -1, 3.2], [752, 764, -1, 3.6], [808, 822, 1, 3.0]];

export const inZone = (s: number, side: number) => SPANS.some(([a, b, sd]) => sd === side && s > a - 1.5 && s < b + 1.5);

export interface Race { g: G; fans: CrowdSpot[]; marshals: CrowdSpot[] }

/** Event hardware along the stretch: crowd barriers with hoardings, corner blocks, chevrons, flags and spectators. */
export function buildRace(run: Run, rects: Record<SignId, Rect>, rich: boolean, want: number, free: (p: V) => boolean): Race {
  const g = new G(); g.q = rich ? 1 : 0.6;
  const out: Race = { g, fans: [], marshals: [] }, rng = new Rng(11);
  const use = (k: number, hex: number, em = 0, par = 0.7) => g.m(k, hex, em, par);
  const sign = (id: SignId, x0: number, y0: number, x1: number, y1: number, z: number) => { g.img(rects[id], 0.3, K.sign); g.panel(x0, y0, x1, y1, z); };
  /** Frame at the module midpoint with +z toward the road. */
  const mod = (a: number, b: number, side: number, e: number, h: number): [Xf, number] => {
    const p = run.out(a, side, e, h), q = run.out(b, side, e, h), c = run.p((a + b) / 2, 0);
    const m: V = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], dx = q[0] - p[0], dz = q[2] - p[2];
    let nx = -dz, nz = dx;
    if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
    return [Xf.facing(m, nx, nz), Math.hypot(dx, dz)];
  };
  const toward = (s: number, side: number, e: number, back: number, h = 0) => {
    const p = run.out(s, side, e, h), c = run.p(s - back, 0);
    return Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  };
  const fan = (s: number, side: number, e: number, h: number) => {
    const p = run.out(s, side, e, h), c = run.p(s - rng.r(0, 8), 0);
    if (!free(p) || !fenced.some(([a, b, sd]) => sd === side && s > a && s < b)) return;
    out.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - c[0], p[2] - c[2]) + rng.r(-0.25, 0.25), pose: POSES[rng.i(POSES.length)] });
  };

  // Galvanised crowd barriers, most carrying printed hoardings.
  let n = 0;
  const fenced: [number, number, number][] = [];
  for (const [a, b, side, e] of SPANS) {
    const count = Math.round((b - a) / 2.4), L = (b - a) / count;
    for (let i = 0; i < count; i++, n++) {
      const [f, w] = mod(a + i * L, a + (i + 1) * L, side, e, 0.16), h = w / 2 - 0.03;
      if (!free(f.o)) continue;
      fenced.push([a + i * L, a + (i + 1) * L, side]);
      g.in(f, () => {
        use(K.metal, STEEL);
        g.bx(-h, 1.05, -0.02, h, 1.1, 0.02, rich ? 0 : 11); g.bx(-h, 0.18, -0.02, h, 0.22, 0.02, rich ? 0 : 11);
        for (const x of [-h, h]) { g.bx(x - 0.02, 0.18, -0.02, x + 0.02, 1.1, 0.02, 12); g.bx(x - 0.03, 0, -0.35, x + 0.03, 0.04, 0.35, 8); }
        if (n % 6 === 5) {
          for (let x = -h + 0.15; x < h - 0.05; x += rich ? 0.15 : 0.3) { g.panel(x, 0.22, x + 0.025, 1.05, 0); g.back(x, 0.22, x + 0.025, 1.05, 0); }
        } else {
          sign(BOARDS[Math.floor(n / 3) % BOARDS.length]!, -h + 0.04, 0.2, h - 0.04, 1.08, 0.03);
          use(K.flat, 0x3a3c40); g.back(-h + 0.04, 0.2, h - 0.04, 1.08, 0.025);
        }
      });
    }
  }

  // Returns closing off both ends of each run.
  for (const [a, b, side, e] of SPANS) for (const s of [a, b]) {
    const p = run.out(s, side, e, 0.16), q = run.out(s, side, e + 2.6, 0.16), q0 = run.at(s);
    g.in(Xf.facing(p, q0.fx, q0.fz), () => {
      const x = (q[0] - p[0]) * g.f.x[0] + (q[2] - p[2]) * g.f.x[2], x0 = Math.min(0, x), x1 = Math.max(0, x);
      use(K.metal, STEEL); g.bx(x0, 1.05, -0.02, x1, 1.1, 0.02); g.bx(x0, 0.18, -0.02, x1, 0.22, 0.02);
      for (let u = x0; u <= x1; u += 0.25) { g.panel(u, 0.2, u + 0.03, 1.08, 0); g.back(u, 0.2, u + 0.03, 1.08, 0); }
    });
  }

  // Red and white impact blocks closing the outside of the junction.
  for (let s = 646, i = 0; s < 702; s += 2, i++) {
    const [f, w] = mod(s, s + 2, -1, 0.5, 0), h = w / 2 - 0.02;
    g.in(f, () => {
      use(K.flat, i % 2 ? 0xe4e2dc : 0xb8322a, 0, 0.6);
      g.bx(-h, 0, -0.3, h, 0.3, 0.3, 8, 0.7); g.bx(-h, 0.3, -0.18, h, 0.85, 0.18, 8);
    });
  }

  // Chevrons on the outside of both turns, raised over the barriers.
  const chevron = (s: number, side: number, e: number) => g.in(toward(s, side, e, 45), () => {
    use(K.metal, 0x8a8e92);
    for (const x of [-1.4, 1.4]) g.box(x, 0, -0.08, 0.08, 3.2, 0.08);
    use(K.flat, 0x222428); g.bx(-2.05, 1.5, -0.04, 2.05, 3.3, 0);
    sign(side < 0 ? 'chevL' : 'chevR', -2, 1.55, 2, 3.25, 0.01);
  });
  for (const s of [658, 668, 694, 704]) chevron(s, -1, 1.3);
  for (const s of [804, 815, 826]) chevron(s, 1, 0.7);

  const board = (s: number, side: number, id: SignId) => g.in(toward(s, side, 0.6, 60), () => {
    use(K.metal, 0x8a8e92); g.box(0, 0, -0.05, 0.07, 2.4, 0.07);
    use(K.flat, 0x55585c); g.bx(-0.6, 1.3, -0.03, 0.6, 2.5, 0);
    sign(id, -0.6, 1.3, 0.6, 2.5, 0.01);
  });
  board(608, 1, 'd50'); board(761, 1, 'd50');

  // Feather flags.
  for (let s = 566, i = 0; s < 850; s += 17, i++) {
    const side = i % 2 ? -1 : 1, e = side < 0 && s > 730 && s < 812 ? 2.4 : 0.5;
    const f = toward(s, side, e, 30);
    if (!free(f.o)) continue;
    g.in(f, () => {
      use(K.metal, 0x303236); g.cyl(0, 0, 0, 0.03, 4.4, 5); g.box(0, 0, 0, 0.5, 0.08, 0.5);
      const id = i % 3 ? 'flagA' : 'flagB';
      sign(id, 0.03, 2.0, 0.93, 4.4, 0); g.back(0.03, 2.0, 0.93, 4.4, -0.005);
    });
  }

  // Marshals at the turns.
  for (const [s, side, e] of [[700, -1, 1.6], [648, -1, 1.8], [848, 1, 1.5], [760, 1, 1.4]] as const) {
    const p = run.out(s, side, e, 0.15), c = run.p(s - 10, 0);
    out.marshals.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - c[0], p[2] - c[2]), pose: 'watch', pinned: true });
  }

  const seat = (): Partial<CrowdSpot> => {
    const r = rng.next();
    if (r < 0.25) return { pose: POSES[rng.i(POSES.length)] };
    return { pose: r < 0.6 ? 'sitCheer' : r < 0.72 ? 'sitphone' : r < 0.8 ? 'drink' : 'sit', seatHeight: 0.44 };
  };
  // Low bleachers.
  for (const [a, b, side, e] of STANDS) {
    const [f, w] = mod(a, b, side, e, 0), h = w / 2;
    if (!free(f.p(-h, 0, -2)) || !free(f.p(h, 0, -2))) continue;
    if (handover.on) handover.stands.push([a, b, side, e]);
    g.in(f, () => {
      for (let r = 0; r < 3; r++) {
        const y = 0.9 + r * 0.45, z = -r * 0.8;
        use(K.metal, 0x7c8084); g.bx(-h, -0.2, z - 0.8, h, y, z, 8, 0.6);
        use(K.flat, 0x2c4474); g.bx(-h, y + 0.38, z - 0.75, h, y + 0.44, z - 0.45);
        for (let x = -h + rng.r(0.4, 0.8); x < h - 0.3; x += rng.r(0.6, 0.85)) {
          if (rng.p(0.15)) continue;
          const at = seat(), p = f.p(x, y, z - (at.seatHeight ? 0.55 : 0.22));
          out.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading() + rng.r(-0.4, 0.4), ...at });
        }
      }
      use(K.metal, STEEL); g.bx(-h, 2.8, -2.42, h, 2.85, -2.37);
      for (let x = -h; x <= h + 0.01; x += w / 6) g.box(x, 1.8, -2.4, 0.05, 1.05, 0.05);
      for (let i = 0; i < 6; i++) sign(BOARDS[i]!, -h + (i * w) / 6, 0.1, -h + ((i + 1) * w) / 6, 0.9, 0.02);
    });
  }

  // Loose groups behind the barriers, filling further rows until the wanted number stand.
  const rows = SPANS;
  for (let row = 0; row < 4 && out.fans.length < want; row++) {
    for (const [a, b, side, e] of rows) {
      for (let s = a + rng.r(1, 2); s < b - 1.5;) {
        const size = 6 + rng.i(8);
        for (let i = 0; i < size && s < b - 1.2; i++, s += rng.r(0.6, 0.85)) fan(s, side, e + 0.5 + row * 0.75 + rng.r(0, 0.25), 0.18);
        s += rng.r(1, 3);
      }
    }
  }
  if (out.fans.length > want) out.fans = out.fans.filter((_, i, a) => Math.floor(((i + 1) * want) / a.length) > Math.floor((i * want) / a.length));
  if (handover.on) { handover.fans.push(...out.fans, ...out.marshals); out.g = new G(); }
  return out;
}
