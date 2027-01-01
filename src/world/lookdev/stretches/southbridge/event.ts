import type { CrowdSpot } from '../../../crowds/api';
import { M, S, Xf, len, lerp, sub, type G} from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';
import { RANGE, across, along } from './frame';
import { onPatch } from './road';
import type { Ground } from './street';

const YELLOW = 0xc8962a;

/** Frame for one module on the corridor edge, +z toward the road. */
function edge(site: Site, G0: Ground, a: number, b: number, side: number, e: number): [Xf, number] {
  const R = site.route, p = R.out(a, side, e), q = R.out(b, side, e), m = lerp(p, q, 0.5), c = R.p((a + b) / 2, 0), d = sub(q, p);
  let nx = -d[2], nz = d[0]; if (nx * (c[0] - m[0]) + nz * (c[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
  m[1] = G0.y(m[0], m[2]) + (onPatch(along(m[0], m[2]), across(m[0], m[2])) ? 0.02 : 0.15);
  return [Xf.facing(m, nx, nz), len(d)];
}

/** Yellow steel crowd-control barrier of the kind used for parades in Chinatown. */
function barrier(site: Site, g: G, w: number) {
  const h = w / 2 - 0.04;
  g.m(M.paint, YELLOW);
  g.bx(-h, 1.02, -0.025, h, 1.07, 0.025); g.bx(-h, 0.2, -0.02, h, 0.24, 0.02, 8);
  for (const x of [-h, h]) { g.bx(x - 0.025, 0, -0.025, x + 0.025, 1.07, 0.025, 12); g.bx(x - 0.03, 0, -0.3, x + 0.03, 0.03, 0.3, 8); }
  const st = site.hi ? 0.16 : 0.3;
  for (let x = -h + st; x < h - 0.08; x += st) g.quad2([x - 0.015, 0.24, 0], [x + 0.015, 0.24, 0], [x + 0.015, 1.02, 0], [x - 0.015, 1.02, 0]);
}

/** Red and white water-filled barrier marking the outside of a corner. */
function block(g: G, w: number, i: number) {
  const h = w / 2 - 0.03;
  g.m(S.flat, i % 2 ? 0xd8d6d0 : 0xb02a24, 0, 0.5);
  g.bx(-h, 0, -0.25, h, 0.3, 0.25, 8, 0.6);
  g.quad([-h, 0.3, 0.25], [h, 0.3, 0.25], [h, 0.85, 0.1], [-h, 0.85, 0.1]); g.quad([h, 0.3, -0.25], [-h, 0.3, -0.25], [-h, 0.85, -0.1], [h, 0.85, -0.1]);
  g.top(-h, -0.1, h, 0.1, 0.85);
  g.quad([h, 0.3, 0.25], [h, 0.3, -0.25], [h, 0.85, -0.1], [h, 0.85, 0.1]); g.quad([-h, 0.3, -0.25], [-h, 0.3, 0.25], [-h, 0.85, 0.1], [-h, 0.85, -0.1]);
}

/** Takes over the barriers and chevron boards when another layer replaces them. */
export interface Handover {
  piece(s: number, side: number, f: Xf, w: number, corner: boolean): G;
  board(s: number, side: number, left: boolean, f: Xf): G;
}

/** Reflective chevron board on weighted posts, raised above the heads of the crowd. */
function board(site: Site, G0: Ground, s: number, side: number, left: boolean, other?: Handover) {
  site.at(s); let g = site.g('barrier'); const R = site.route;
  const p = R.out(s, side, 1.6), c = R.p(s - 30, 0);
  p[1] = G0.y(p[0], p[2]);
  g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  if (other) g = other.board(s, side, left, g.f);
  for (const x of [-1.3, 1.3]) { g.metal(0x8a8c8e, 0.5).rod([x, 0, -0.08], [x, 3.0, -0.08], 0.05, 6); g.flat(0x2a2a2a).box(x, 0, -0.08, 0.5, 0.3, 0.5); }
  g.flat(0x333333).bx(-1.84, 1.86, -0.05, 1.84, 3.08, 0);
  g.board(site.img(left ? 'chevL' : 'chevR', 0), 0.45).panel(-1.8, 1.9, 1.8, 3.04, 0.005);
  for (const x of [-1.6, 1.6]) g.glow(0xffa020, 6).ball(x, 3.2, 0, 0.1, 6);
}

/** Chevron boards: [s, side, points left]. */
const BOARDS: [number, number, boolean][] = [[430, -1, true], [441, -1, true], [452, -1, true], [462, -1, true], [657, 1, false], [666, 1, false], [676, 1, false], [686, 1, false]];
const GANTRY = 575;

/** Event hardware and spectators along the stretch. `posts` are [a, d] of street furniture to keep clear. Returns the spectator spots. */
export function buildEvent(site: Site, G0: Ground, posts: { a: number; d: number }[] = [], baked?: (s: number, side: number) => 'open' | 'bare' | null, other?: Handover): CrowdSpot[] {
  const R = site.route, keep = site.people; site.people = [];
  site.seed(2026); const r = site.rng;
  const corner = (s: number, side: number) => (side < 0 && s > 424 && s < 466) || (side > 0 && s > 650);
  for (const side of [1, -1]) {
    let i = 0;
    for (let s = RANGE.s0 + 1; s < RANGE.s1 - 2; s += 2.4, i++) {
      site.at(s); let g = site.g('barrier');
      const meet = baked?.(s + 1.2, side); if (meet === 'open') continue;
      const [f, w] = edge(site, G0, s, s + 2.4, side, 0.3); g.f = f;
      if (other) g = other.piece(s, side, f, w, corner(s, side));
      if (corner(s, side)) block(g, w, i);
      else {
        barrier(site, g, w);
        if (Math.floor(i / 3) % 4 === 1 && !meet) g.img(site.img('race', Math.floor(i / 12) + (side > 0 ? 3 : 0)), 0.12, S.atlas, 0xc8c8c8).quad2([-w / 2 + 0.1, 0.32, 0.04], [w / 2 - 0.1, 0.32, 0.04], [w / 2 - 0.1, 0.98, 0.04], [-w / 2 + 0.1, 0.98, 0.04]);
      }
      if (i % 5 === 0) g.glow(0xffa030, 5).box(-w / 2 + 0.1, corner(s, side) ? 0.85 : 1.07, 0, 0.1, 0.12, 0.1);
      // Banner on a weighted pole.
      if (i % 9 === 4 && !corner(s, side)) {
        const b = f.p(0, 0, -0.25);
        if (!G0.solid(b[0], b[2])) g.in(f.at(0, 0, -0.25), () => {
          g.flat(0x2a2a2a).cyl(0, 0, 0, 0.03, 4.4, 6); g.bx(-0.02, 4.3, 0, 0.02, 4.34, 0.7);
          g.in(g.f.at(0, 2.3, 0.38, Math.PI / 2), () => g.img(site.img('flag', i), 0.35, S.atlas, 0xd0d0d0).quad2([-0.32, 0, 0], [0.32, 0, 0], [0.32, 2.0, 0], [-0.32, 2.0, 0]));
        });
      }
    }
    // Loose groups of spectators behind the barriers, thickest on the corners.
    const stand = (s: number, back: number): Xf | null => {
      if (s > RANGE.s1 - 1 || Math.abs(s - GANTRY) < 1.2) return null;
      for (const e of [back, 0.85]) {
        const [f] = edge(site, G0, s, s + 1, side, e), [x, , z] = f.o, a = along(x, z), d = across(x, z);
        if (a > 168 && a < 177 && d < 4) return null;
        if (G0.solid(x, z) || posts.some((p) => Math.abs(p.a - a) < 0.5 && Math.abs(p.d - d) < 0.5)) continue;
        return f;
      }
      return null;
    };
    // Turn a little toward the karts coming up the road.
    const toward = side > 0 ? -0.35 : 0.35;
    const fan = (s: number, back: number) => { const f = stand(s, back); if (f) site.person(f, 0, 0, toward + r.r(-0.3, 0.3), r.pick(['cheer', 'clap', 'cheer', 'watch', 'photo', 'clap'])); };
    for (let s = RANGE.s0 + 2 + r.r(0, 2); s < RANGE.s1 - 3;) {
      // Crowds gather deepest where the karts turn.
      const busy = s < 470 || s > 625, rows = busy ? (s < 470 || side < 0 ? 3 : 2) : 1, n = (busy ? 10 : 6) + r.i(7);
      let u = s;
      for (let k = 0; k < n; k++) {
        fan(u, r.r(0.95, 1.15));
        if (rows > 1 || k % 3 === 1) fan(u + 0.35, r.r(1.6, 1.8));
        if (rows > 2 && r.p(0.7)) fan(u + r.r(-0.1, 0.2), r.r(2.3, 2.6));
        u += r.r(0.68, 0.9);
      }
      const gap = busy ? r.r(1, 2.5) : r.r(2.5, 6);
      const m = gap > 3.5 && r.p(0.35) ? stand(u + gap / 2 - 0.5, 0.85) : null;
      if (m) site.person(m, 0, 0, toward, 'work', { style: 'staff' });
      s = u + gap;
    }
  }
  for (const [s, side, left] of BOARDS) board(site, G0, s, side, left, other);

  // Banner gantry over the straight.
  site.at(GANTRY);
  const g = site.g('overhead'), s = GANTRY, X = R.edge(s, 1) + 0.9, H = 6.6; g.f = R.across(s);
  g.metal(0xa8acb0, 0.45);
  for (const sx of [-1, 1]) { for (const o of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) g.rod([sx * X + o, 0, z], [sx * X + o, H + 0.9, z], 0.035, 5); }
  for (const y of [H - 0.8, H + 0.8]) for (const z of [-0.18, 0.18]) g.rod([-X, y, z], [X, y, z], 0.035, 5);
  g.flat(0x2a2a2a); for (const sx of [-1, 1]) g.box(sx * X, 0, 0, 0.9, 0.4, 0.9);
  g.board(site.img('gantry', 0), 0.5, 0xc8c8c8); g.panel(-X + 0.4, H - 0.75, X - 0.4, H + 0.75, 0.22); g.back(-X + 0.4, H - 0.75, X - 0.4, H + 0.75, -0.22);
  for (const x of [-4, 0, 4]) { g.glow(0xfff0e0, 8).box(x, H - 1.0, 0.3, 0.5, 0.15, 0.3, 0); site.lamp(g.f.p(x, H - 2.5, 1.5), 0xfff0e0, 30, 12); }

  const fans = site.people; site.people = keep;
  return fans;
}
