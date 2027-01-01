/**
 * Quieter race dressing from the end of Upper Hokien Street through the turn onto New Bridge Road
 * (river-RUN s 420–540). Open railings replace the bannered barriers in front of the planted beds, a low
 * painted wall and smaller chevron signs mark the outside of the turn, and the spectators of the two
 * roofed grandstands watch from low open terraces, so the foot of the Furama hotel stays in view.
 */
import type { CrowdSpot } from '../../../crowds/api';
import { I, M, Rng, S, Xf, cross, dot, scaleHex, sub, type G, type V } from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';

/** Station from which the quieter dressing applies. */
const FROM = 420;
/** Galvanised railing along the approach. */
const RAIL = 0x9a9ea2, RAIL_H = 1.05;
/** Stations where the solid wall starts on the left and on the right. */
const WALL_L = 494, WALL_R = 511;
const WALL_H = 0.8, BAND = 0.3, CONCRETE = 0x86847f, PAINT = [0xa03a30, 0xb8b6ae], TOP_RAIL = 1.2;
/** Chevron signs: stations, size, lower edge, metres outside the edge, and how far back they face. */
const SIGNS = [498, 507, 515, 523, 531], SIGN_W = 2.8, SIGN_H = 0.9, SIGN_Y = 2.6, SIGN_E = 1.0, BACK = 24;
const INK: [number, number] = [0x1c1c1c, 0xe0aa18];
const GAP = 0.66, RUN = 0.85, DECK = 0x7c7a76;

/** [s0, s1, side, metres outside the edge, rows, height of the first row, rise per row]. */
type Terrace = [number, number, number, number, number, number, number];
const TERRACES: Terrace[] = [
  [494.5, 502, 1, 1.3, 3, 0.2, 0.4],
  [502.5, 509.5, 1, 1.1, 1, 0, 0],
  [510.5, 537, 1, 1.3, 3, 0.2, 0.4],
  [516, 534, -1, 1.3, 2, 0.1, 0.35],
];

const UP: V = [0, 1, 0];
function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), toward) >= 0) g.quadW(a, b, c, d, ao0, ao1);
  else g.quadW(b, a, d, c, ao0, ao1);
}

/** Right-pointing chevrons in a box of the current frame; `z` gives the depth at each height. */
function chevrons(g: G, x0: number, x1: number, y0: number, y1: number, n: number, ink: [number, number], z: (y: number) => number, em: number) {
  const q = (a: number, b: number, c: number, d: number, lo: number, hi: number, o: number) =>
    g.quad([a, lo, z(lo) + o], [b, lo, z(lo) + o], [c, hi, z(hi) + o], [d, hi, z(hi) + o]);
  g.m(S.flat, ink[0], em * 0.2, 0.55); q(x0, x1, x1, x0, y0, y1, 0);
  const w = x1 - x0, h = y1 - y0, p = (w * 0.9) / n, t = p * 0.32, d = Math.min(p * 0.45, h * 0.42), lo = y0 + h * 0.14, hi = y1 - h * 0.14, mid = (lo + hi) / 2;
  g.m(S.flat, ink[1], em, 0.5);
  for (let i = 0; i < n; i++) {
    const x = x0 + w * 0.05 + i * p + (p - t - d) / 2;
    q(x, x + t, x + t + d, x + d, lo, mid, 0.008);
    q(x + d, x + t + d, x + t, x, mid, hi, 0.008);
  }
}

/** Ground outside the corridor: its height above the road, or null over the canal. */
export type Footing = (x: number, z: number) => number | null;

export class Corner {
  private r = new Rng(510);
  private n = 0;
  private seats: { q: CrowdSpot; k: number }[] = [];
  private held: [number, number, number][] = [];
  constructor(private site: Site, private foot: Footing) {}

  has(s: number) { return s >= FROM; }

  /** One module of the edge, in the frame the earlier barrier used. */
  edge(g: G, s: number, side: number, w: number) {
    if (s >= (side > 0 ? WALL_L : WALL_R)) this.wall(g, w);
    else this.railing(g, w);
  }

  private railing(g: G, w: number) {
    const h = w / 2 - 0.02, top = RAIL_H, lo = 0.16;
    g.metal(RAIL, 0.45);
    g.bx(-h, top - 0.055, -0.028, h, top, 0.028, 0);
    g.bx(-h, lo, -0.02, h, lo + 0.04, 0.02, 0);
    for (const x of [-h, h - 0.05]) g.bx(x, 0, -0.025, x + 0.05, top, 0.025, 12);
    const k = Math.round(w / (this.site.hi ? 0.16 : 0.26));
    for (let i = 1; i < k; i++) { const x = -h + (2 * h * i) / k; g.quad2([x - 0.014, lo, 0], [x + 0.014, lo, 0], [x + 0.014, top, 0], [x - 0.014, top, 0]); }
    g.m(S.rubber, 0x1e1e1e);
    for (const x of [-h + 0.35, h - 0.35]) g.box(x, 0, 0, 0.12, 0.07, 0.45);
  }

  private wall(g: G, w: number) {
    const i = this.n++, h = w / 2 - 0.012, H = WALL_H, b = H - BAND, d = 0.28, t = 0.1, knee = 0.3;
    const z = (y: number) => 0.17 + (t - 0.17) * ((y - knee) / (H - knee));
    g.m(M.concrete, scaleHex(CONCRETE, this.r.r(0.92, 1.04)), 0, 0.85);
    g.mould(-h, h, 0, 0, [[d, -0.25], [d, 0.1], [0.17, knee], [z(b), b], [-z(b), b], [-0.17, knee], [-d, 0.1], [-d, -0.25]]);
    g.m(M.paint, PAINT[i % 2], 0, 0.7);
    g.mould(-h, h, 0, 0, [[z(b), b], [t, H - 0.03], [t - 0.03, H], [-t + 0.03, H], [-t, H - 0.03], [-z(b), b]]);
    const T = TOP_RAIL;
    g.metal(RAIL, 0.45);
    g.bx(-h - 0.02, T - 0.05, -0.025, h + 0.02, T, 0.025, 0);
    g.bx(-h, H, -0.025, -h + 0.05, T, 0.025, 12);
    const k = Math.round(w / (this.site.hi ? 0.18 : 0.3));
    for (let j = 1; j < k; j++) { const x = -h + (2 * h * j) / k; g.quad2([x - 0.013, H, 0], [x + 0.013, H, 0], [x + 0.013, T, 0], [x - 0.013, T, 0]); }
    this.site.blob(g.f, 0, 0, w, 0.65, 0.5);
  }

  /** Keeps the seats of a grandstand left out, so its spectators can be moved. */
  stand(g: G, w: number, rows: number) {
    const h = w / 2;
    for (let k = 0; k < rows; k++) for (let x = -h + 0.5; x < h - 0.4; x += 0.95) this.site.person(g.f.at(0, 1.5 + k * 0.5, 0), x, -k * 0.85 - 0.5, 0, 'sit', { seat: 0.42, style: 'spectator' });
  }

  /** Chevron signs and terraces. */
  dress() {
    const site = this.site, R = site.route;
    for (const s of SIGNS) {
      site.at(s); const g = site.g('barrier');
      const p = R.out(s, 1, SIGN_E), c = R.p(s - BACK, 0);
      g.f = Xf.facing(p, c[0] - p[0], c[2] - p[2]);
      const w = SIGN_W / 2, y0 = SIGN_Y, y1 = y0 + SIGN_H;
      for (const x of [-w * 0.65, w * 0.65]) {
        g.metal(0x80848a, 0.5).rod([x, -0.2, -0.07], [x, y1 - 0.05, -0.07], 0.045, 6);
        g.m(M.concrete, 0x7a7874).box(x, -0.2, -0.07, 0.36, 0.4, 0.4);
        const q = g.f.p(x, 0, -0.07); this.held.push([q[0], q[2], 0.45]);
      }
      g.flat(0x3a3c3e).bx(-w - 0.03, y0 - 0.03, -0.04, w + 0.03, y1 + 0.03, 0, 0);
      chevrons(g, -w, w, y0, y1, 3, INK, () => 0.006, 0.25);
    }
    for (const T of TERRACES) this.terrace(T);
  }

  private terrace([a, b, side, e0, rows, y0, rise]: Terrace) {
    const site = this.site, R = site.route, e1 = e0 + rows * RUN, top = y0 + (rows - 1) * rise;
    site.at(a); const g = site.g('barrier'); g.f = I;
    const P = (s: number, e: number, h: number) => R.out(s, side, e, h);
    const built = top > 0.05;
    if (built) {
      const n = Math.max(1, Math.ceil((b - a) / 2.5)), st = (b - a) / n;
      for (let i = 0; i < n; i++) {
        const u = a + i * st, v = u + st, inward = sub(P(u, e0 - 1, 0), P(u, e0, 0)), out: V = [-inward[0], 0, -inward[2]];
        for (let k = 0; k < rows; k++) {
          const e = e0 + k * RUN, y = y0 + k * rise, lo = k ? y - rise : -0.4;
          g.m(M.concrete, scaleHex(DECK, 0.85)); face(g, P(u, e, lo), P(v, e, lo), P(v, e, y), P(u, e, y), inward, 0.6, 0.95);
          g.m(M.paving, DECK); face(g, P(u, e, y), P(v, e, y), P(v, e + RUN, y), P(u, e + RUN, y), UP, 1, 0.8);
        }
        g.m(M.concrete, scaleHex(DECK, 0.8)); face(g, P(u, e1, -0.4), P(v, e1, -0.4), P(v, e1, top), P(u, e1, top), out, 0.6, 0.95);
        if (top > 0.3) {
          g.metal(RAIL, 0.45);
          g.barW(P(u, e1 - 0.05, top + 1), P(v, e1 - 0.05, top + 1), 0.05);
          g.barW(P(u, e1 - 0.05, top + 0.5), P(v, e1 - 0.05, top + 0.5), 0.03);
          g.barW(P(u, e1 - 0.05, top), P(u, e1 - 0.05, top + 1), 0.05);
          if (i === n - 1) g.barW(P(v, e1 - 0.05, top), P(v, e1 - 0.05, top + 1), 0.05);
        }
      }
      g.m(M.concrete, scaleHex(DECK, 0.85));
      for (const [s, d] of [[a, -1], [b, 1]] as const) for (let k = 0; k < rows; k++) {
        const e = e0 + k * RUN, y = y0 + k * rise;
        face(g, P(s, e, -0.4), P(s, e + RUN, -0.4), P(s, e + RUN, y), P(s, e, y), sub(P(s + d, e, 0), P(s, e, 0)), 0.6, 0.95);
      }
    }
    for (let k = 0; k < rows; k++) {
      const e = e0 + (k + 0.5) * RUN, A = P(a, e, 0), B = P(b, e, 0), len = Math.hypot(B[0] - A[0], B[2] - A[2]);
      const step = (GAP * (b - a)) / Math.max(1, len);
      for (let s = a + step * (0.5 + (k % 2) * 0.5); s < b - step * 0.3; s += step * this.r.r(0.9, 1.15)) {
        const clump = 0.5 + 0.5 * Math.sin(s * 0.7 + side * 2 + k * 0.5);
        if (!this.r.p(0.75 + 0.4 * clump)) continue;
        const f = R.face(s, side, e + this.r.r(-0.1, 0.1));
        const [x, y, z] = f.o;
        if (!this.free(x, z)) continue;
        const up = built ? y0 + k * rise : this.foot(x, z);
        if (up === null) continue;
        const q: CrowdSpot = { pos: { x, y: y + up, z }, heading: f.heading(-side * 0.4 + this.r.r(-0.3, 0.3)), pose: 'watch', style: 'spectator' };
        // Front rows fill first, spread along the whole turn.
        this.seats.push({ q, k: k + this.r.r(0, 1.6) + (side < 0 ? 1 : 0) });
      }
    }
  }

  private free(x: number, z: number) { return !this.held.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r); }

  /** The settled crowd with the spectators around the turn moved onto the terraces. */
  crowd(fans: CrowdSpot[]): CrowdSpot[] {
    const R = this.site.route, y0 = R.p(500, 0)[1], mid = R.p(515, 0);
    const out: CrowdSpot[] = [];
    let moved = 0;
    for (const q of fans) {
      const { x, y, z } = q.pos;
      if (q.style === 'staff' || Math.hypot(x - mid[0], z - mid[2]) > 50) { out.push(q); continue; }
      if (y > y0 + 0.8) { moved++; continue; }
      const l = R.loc(x, z, 510), side = l.offset > 0 ? 1 : -1, e = Math.abs(l.offset) - R.edge(l.s, side);
      if ((side > 0 && l.s > 493.5) || TERRACES.some(([a, b, sd, e0, rows]) => sd === side && l.s > a - 0.5 && l.s < b + 0.5 && e < e0 + rows * RUN + 0.4)) { moved++; continue; }
      out.push(q);
    }
    const pick = [...this.seats].sort((m, n) => m.k - n.k).slice(0, moved);
    return [...out, ...pick.map((m) => m.q)];
  }
}
