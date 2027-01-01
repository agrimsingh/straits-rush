// The landing on the water: spaced buoys leading in and a pair of slim beacons at the touchdown.
import { buoy, float, guard, lattice, pontoon, sock, spar } from './craft';
import { LAMP, METAL, PAINT, PRINT, Xf, add, norm, sub, type Pen, type V3 } from './geo';
import { TO } from './plan';
import { DARK, cable, flightCase, framed, galv, steel } from './props';
import type { Site } from './site';

const GOLD = 0xcc9a36, GLOW = 0xf0c060;

export function layLanding(S: Site) {
  const { t, open, w } = S, gl = t.data.glides[0], water = t.data.water.find((q) => q.path === 0);
  if (!gl || !water || Math.abs(water.s0 - gl.s1) > 20) return;
  const s0 = water.s0, end = Math.min(TO, gl.landing1 + 8), hw = S.hw(s0 + 5);
  const W = (s: number, o: number): V3 => { const p = S.P(s, o); p[1] = water.y; return p; };
  const ok = (p: V3, r: number) => w.afloat(p[0], p[2], r);
  const face = (p: V3, s: number, turn = 0.6) => {
    const a = norm(sub(W(s - 40, 0), p)), b = norm(sub(W(s, 0), p));
    return Xf.facing(p, a[0] * turn + b[0] * (1 - turn), a[2] * turn + b[2] * (1 - turn));
  };
  const c = S.chunk('landing', 180, 900, false), fwd = S.dir(s0), wind: V3 = [fwd[2] * 0.8 + fwd[0] * 0.6, 0, -fwd[0] * 0.8 + fwd[2] * 0.6];
  // The floating edge of the course takes the first three metres.
  const gateAt = s0 + 6, off = hw + 8;
  const mark = (s: number, o: number, k: number) => {
    const q = W(s, o);
    if (ok(q, 2)) S.draw(c, face(q, s, 0.8), (g) => (open ? buoy(g, k, GOLD) : float(g, 0.75 * k, 1.7 * k, GOLD)), water.y);
  };

  for (const side of [1, -1]) {
    const p = W(gateAt, side * off);
    if (ok(p, 5)) S.draw(c, face(p, gateAt, 0.75), (g) => (open ? beaconTower(g, wind) : beaconSpar(g, wind)), water.y);
    // Funnel of marks leading in under the last of the descent, with open water between them.
    for (let i = 0; i < 6; i++) { const u = i / 6; mark(s0 - 110 + u * 104, side * (hw + 3 + (1 - u) * 14), i % 2 ? 1.3 : 1.6); }
    for (let s = gateAt + 20; s < end - 4; s += 20) mark(s, side * (S.hw(s) + 6), 1.2);
  }
}

/** Lamp head of a beacon. */
function head(g: Pen, y: number) {
  steel(g, DARK).lathe([[0.7, 0], [0.7, 0.2], [0.4, 0.25]], 0, y, 0, g.n(10, 6));
  g.m(LAMP, GLOW).lathe([[0.4, 0.25], [0.4, 1.0], [0.25, 1.2]], 0, y, 0, g.n(12, 6));
  g.m(PAINT, DARK).lathe([[0.5, 1.2], [0.5, 1.3], [0.01, 1.6]], 0, y, 0, g.n(12, 6));
}

/** Open lattice beacon on a pontoon, with a low marshal deck. */
function beaconTower(g: Pen, wind: V3) {
  pontoon(g, 6.5, 6.5, 0.7);
  guard(g, 6.1, 6.1, 0.7);
  g.in(g.f.at(0, 0.7, 0), () => {
    const f = g.f, H = 13;
    lattice(g, 0, H, 3.0, 1.2, 0xd0d0ca, 0xa85a48);
    g.m(METAL, 0x7c8084, 0.6, 0.4).cbox(0, 3.4, 0, 4, 0.15, 4, 0, true);
    guard(g, 3.9, 3.9, 3.55);
    g.m(PAINT, GOLD).cbox(0, 3.55, 1.98, 4, 0.2, 0.04);
    framed(g, 4.2, 1.33, 1.6, 'landing', { z: 1.6, t: 0.06, frame: DARK });
    framed(g, 2.2, 2.2, 6, 'down', { z: 1.25, t: 0.06, frame: DARK });
    g.m(PAINT, GOLD).cbox(0, H - 1.4, 0, 1.5, 0.8, 1.5);
    head(g, H);
    galv(g).rod(f.p(0.6, H, 0), f.p(0.6, H + 3.2, 0), 0.05, 4);
    sock(g, add(f.p(0.6, H + 3, 0), norm(wind), 0.3), [wind[0], -0.15, wind[2]], 3.2, 0xc06a40);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) cable(g, f.p(x * 2.9, 0.1, z * 2.9), f.p(x * 0.8, 9, z * 0.8), 0.04);
    flightCase(g, -2.2, 0, -2.2);
  });
}

/** White tubular beacon mast on a round float, stayed to its rim. */
function beaconSpar(g: Pen, wind: V3) {
  const f = g.f, H = 13, seg = g.n(20, 10);
  g.m(PAINT, 0x6a6e72, 0.6).lathe([[3, -0.5], [3.1, 0.5], [2.8, 0.8], [0.01, 0.85]], 0, 0, 0, seg, { ao: (v) => 0.6 + 0.4 * v });
  g.m(PAINT, GOLD, 0.6).lathe([[3.13, 0.25], [3.13, 0.5]], 0, 0, 0, seg);
  spar(g, f.p(0, 0.8, 0), f.p(0, H, 0), 0.75, 0.4);
  for (const y of [3.2, H - 3.4, H - 1.6]) g.m(PAINT, GOLD).rod(f.p(0, y, 0), f.p(0, y + 0.9, 0), 0.8 - (0.35 * y) / H, g.n(10, 6), true);
  head(g, H);
  g.m(PAINT, DARK).box(-1.2, 6.4, 0.6, 1.2, 8.8, 0.7, 0, true);
  g.sign('down', PRINT).panel(-1.12, 6.48, 1.12, 8.72, 0.72);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI; spar(g, f.p(Math.sin(a) * 2.5, 0.8, Math.cos(a) * 2.5), f.p(0, 5, 0), 0.14, 0.12); }
  framed(g, 3.6, 1.14, 1.6, 'landing', { z: 1.9, t: 0.06, frame: DARK });
  for (const x of [-1.2, 1.2]) galv(g).rod(f.p(x, 0.8, 1.85), f.p(x, 1.6, 1.85), 0.06, 4);
  galv(g).rod(f.p(0.5, H, 0), f.p(0.5, H + 3, 0), 0.05, 4);
  sock(g, add(f.p(0.5, H + 2.8, 0), norm(wind), 0.3), [wind[0], -0.15, wind[2]], 3, 0xc06a40);
}
