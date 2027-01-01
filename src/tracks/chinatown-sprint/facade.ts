import type { LocalLightDesc } from '../../render/lighting/shared';
import { clearanceMask, type Track } from '../../sim/track';
import type { BuildingIndex } from '../../world/buildings/api';
import { SIGN, at, child, frame, P, up, type F, type Mesh, type V } from './kit';
import { pick, rng, shopfront, table } from './props';
import type { Site } from './street';

const pos = (p: V) => ({ x: p[0], y: p[1], z: p[2] });
const yawOf = (f: F) => Math.atan2(f.s, f.c);

/** Raised planting bed with a low granite kerb; the vegetation layer fills it. */
export function bed(g: Mesh, f: F, w: number, d: number, seed: number, rich: boolean, h = 0.4) {
  const R = rng(Math.abs(seed) + 3);
  g.contact(at(f, 0, 0, 0), w * 0.65, d * 0.9, yawOf(f), 0.6);
  g.m(0x8a8680, P.stone).prism(f, 0, -0.3, 0, w, h + 0.3, d, 0.12, 0.6);
  g.m(0x3a2e24, P.gravel).quad(at(f, -w / 2 + 0.15, h + 0.01, d / 2 - 0.15), at(f, w / 2 - 0.15, h + 0.01, d / 2 - 0.15), at(f, w / 2 - 0.15, h + 0.01, -d / 2 + 0.15), at(f, -w / 2 + 0.15, h + 0.01, -d / 2 + 0.15));
  const n = Math.max(1, Math.round(w / (rich ? 0.9 : 1.2))), main = pick(['ixora', 'broadleaf-cluster', 'heliconia', 'ti-plant'], R());
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / n, p = at(f, x, h - 0.02, (R() - 0.5) * d * 0.3);
    if (g.plants) g.plants.push({ species: i % 3 === 1 ? 'ornamental-grass' : main, position: p, height: 0.9 + R() * 0.4, crown: 1.3 });
    else g.m(0x3e5a2a, P.leaf).lathe(p, [[0.3, 0], [0.5, 0.35], [0.3, 0.7], [0, 0.8]], 7);
  }
}

/** Slim dark street lamp. Returns the position of its head. */
export function lampPost(g: Mesh, p: V, H = 4.2): V {
  g.contact(p, 0.5);
  g.m(0x2c2e2e, P.iron).lathe(up(p, -0.3), [[0.14, 0], [0.12, 0.9], [0.07, 1.1], [0.055, H + 0.1]], 8);
  g.m(0xfff0dc, P.glow, 3).lathe(up(p, H - 0.2), [[0.08, 0], [0.17, 0.3], [0.17, 0.45]], 8);
  g.m(0x2c2e2e, P.iron).lathe(up(p, H + 0.25), [[0.24, 0], [0.2, 0.08], [0, 0.16]], 8);
  return up(p, H - 0.3);
}

/** Canvas awning projecting `out` from the wall at height y. */
export function awning(g: Mesh, f: F, x: number, y: number, w: number, out: number, col: number, z = 0) {
  const a = at(f, x - w / 2, y, z), b = at(f, x + w / 2, y, z), c = at(f, x + w / 2, y - out * 0.4, z + out), d = at(f, x - w / 2, y - out * 0.4, z + out);
  g.m(col, P.awning, 0.03);
  g.quad(d, c, b, a, at(f, x, y - 5, z)); g.quad(d, c, b, a, at(f, x, y + 5, z), 0.6, 0.6);
  g.panel(f, x, y - out * 0.4 - 0.22, z + out, w, 0.22); g.panel(f, x, y - out * 0.4 - 0.22, z + out, w, 0.22, -1);
  g.m(0x333333, P.iron); for (const s of [-1, 1]) g.beam(at(f, x + s * (w / 2 - 0.1), y - 0.7, z), at(f, x + s * (w / 2 - 0.1), y - out * 0.4, z + out), 0.03, 0.03, 3);
}

/** Sign standing out from the wall, readable along the street. */
export function blade(g: Mesh, f: F, x: number, y: number, seed: number, z = 0) {
  const c = child(f, x, y, z + 0.5, Math.PI / 2);
  g.m(0x2a2420, P.lacquer).box(c, 0, 0, 0, 0.62, 1.5, 0.1);
  g.m(0x222222, P.iron); for (const yy of [0.2, 1.3]) g.beam(at(f, x, y + yy, z), at(f, x, y + yy, z + 0.25), 0.04, 0.04, 3);
  // Only the middle of the atlas row, which holds one character.
  g.sign(SIGN.blade + (seed % SIGN.bladeN), 1.2);
  for (const s of [1, -1]) {
    const n: V = [c.s * s, 0, c.c * s], q = (u: number, v: number) => g.vert(at(c, s * u * 0.56 - s * 0.28, 0.47 + v * 0.56, s * 0.06), n, 0.5 + (u - 0.5) * 0.2, 0.1 + v * 0.8);
    const i = q(0, 0); q(1, 0); q(1, 1); q(0, 1); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
}

/** One window in a reveal: frame, glazing and a pair of closed or open louvred leaves. */
function win(g: Mesh, f: F, x: number, y: number, w: number, h: number, leaf: number, lit: number, rich: boolean, d = 0.2) {
  if (lit > 0) {
    g.m(0xffd0a0, P.window, lit).panel(f, x, y, 0.03, w, h);
    g.m(leaf, P.wood).box(f, x, y, 0.06, 0.05, h, 0.05, 1, 0);
    g.m(leaf, P.shutters); for (const s of [-1, 1]) g.box(f, x + s * (w * 0.75 + 0.02), y, d + 0.03, w / 2, h, 0.05, 1, 0);
  } else {
    g.m(leaf, P.shutters).panel(f, x, y, 0.06, w, h);
    g.m(leaf, P.wood, 0, 0.8).box(f, x, y, 0.08, 0.06, h, 0.04, 1, 0);
    if (rich) g.box(f, x, y + h * 0.45, 0.08, w, 0.07, 0.04, 1, 0);
  }
  if (rich) { g.m(leaf, P.wood, 0, 0.8); for (const s of [-1, 1]) g.box(f, x + s * (w / 2 - 0.03), y, 0.08, 0.06, h, 0.05, 1, 0); }
}

/** Wall band with real openings. */
function pierced(g: Mesh, f: F, W: number, H: number, xs: number[], w: number, sill: number, h: number, wall: number, d = 0.2) {
  g.m(wall, P.plaster);
  g.box(f, 0, 0, d / 2, W, sill, d, 0.85, 1); g.box(f, 0, sill + h, d / 2, W, H - sill - h, d, 0.85, 2);
  let x0 = -W / 2;
  for (const x of [...xs, W / 2 + w / 2]) { const x1 = x - w / 2; if (x1 - x0 > 0.01) g.box(f, (x0 + x1) / 2, sill, d / 2, x1 - x0, h, d, 0.9, 0); x0 = x + w / 2; }
}

/** Frame on a building edge with +z outward. */
function edgeFrame(e: { a: readonly number[]; b: readonly number[]; n: readonly number[] }, y: number): F {
  return frame([(e.a[0] + e.b[0]) / 2, y, (e.a[1] + e.b[1]) / 2], Math.atan2(e.n[0], e.n[1]));
}

export const NANYANG = 'w172769069';
/** Where the corner house stands: `f` on its Smith Street wall, `end` the side of x that faces South Bridge Road. */
export interface CornerLot { f: F; w: number; d: number; end: number; rec: number }
/** Takes over the body of the corner house. `old` draws the rose one. */
export type CornerHouse = (lot: CornerLot, old: (g: Mesh) => void) => void;
const TINSING = ['w172768842', 'w172768852', 'w172768855'];

/**
 * 268 South Bridge Road, the three-storey corner house of Nanyang Old Coffee: rose render, black
 * louvred shutters, a hipped clay roof and an open ground floor. It is rebuilt on the clear part of its lot.
 * `house` may replace the building; its lights, footprint and the street lamp stay.
 */
export function nanyang(g: Mesh, track: Track, index: BuildingIndex, site: Site, lights: LocalLightDesc[], house?: CornerHouse): { f: F; w: number; d: number } | null {
  const b = index.resolved(NANYANG), e = b?.parts[0]?.edges.find((q) => q.ctx.street === 'Smith Street');
  if (!b || !e) return null;
  const mask = clearanceMask(track), rich = site.rich, R = rng(268);
  const lot = edgeFrame(e, b.groundY), D0 = 5.4;
  let back = 0;
  for (; back < 2.5; back += 0.1) { let ok = true; for (let i = 0; i <= 12; i++) { const p = at(lot, (i / 12 - 0.5) * e.len, 0, -back); if (mask.distance(p[0], p[2], 10) < 0.9) { ok = false; break; } } if (ok) break; }
  const f = child(lot, 0, 0, -back, 0), W = e.len, D = D0 - back + 0.2;
  const ROSE = 0xc0607a, DEEP = 0xa84a62, BLACK = 0x26282a, GF = 4.4, FH = 4.5, H = GF + 2 * FH, REC = Math.min(1.5, D * 0.4);
  const C = at(f, 0, H / 2, -D / 2), Q = (x: number, y: number, z: number) => at(f, x, y, z);
  // Which end faces South Bridge Road.
  const end = at(f, W / 2, 0, 0)[0] > at(f, -W / 2, 0, 0)[0] ? 1 : -1;
  const faces: [F, number][] = [[f, W], [child(f, W / 2, 0, -D / 2, Math.PI / 2), D], [child(f, -W / 2, 0, -D / 2, -Math.PI / 2), D]];
  const nb = 5, bw = W / nb;
  for (let i = 0; i < nb; i += 2) lights.push({ position: pos(Q(-W / 2 + bw * (i + 0.5), 3.2, 0.8)), preset: 'shop', color: 0xffe0c0, range: 14 });
  const old = (g: Mesh) => {
  g.cover = 0.1; g.fill = 0.35;
  g.m(ROSE, P.plaster);
  g.quad(Q(-W / 2, -0.5, -D), Q(W / 2, -0.5, -D), Q(W / 2, H, -D), Q(-W / 2, H, -D), C, 0.7, 1);
  g.quad(Q(-W / 2, GF, -REC), Q(W / 2, GF, -REC), Q(W / 2, GF, 0), Q(-W / 2, GF, 0), C, 0.6, 0.6);
  g.m(0x9a6450, P.clay).quad(Q(-W / 2, 0.08, 0), Q(W / 2, 0.08, 0), Q(W / 2, 0.08, -REC), Q(-W / 2, 0.08, -REC), up(C, -20));
  g.m(0x8a8680, P.stone).box(f, 0, -0.4, 0.05, W, 0.48, 0.12, 1, 1);
  for (let i = 0; i <= nb; i++) {
    const x = Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, -W / 2 + i * bw));
    g.m(DEEP, P.plaster).prism(f, x, -0.3, -0.3, 0.6, GF + 0.3, 0.6, 0.06, 0.6);
    g.contact(Q(x, 0.08, -0.3), 0.7);
  }
  for (let i = 0; i < nb; i++) {
    const x = -W / 2 + bw * (i + 0.5), front = (x * end) > 0;
    g.cover = 0.7; g.fill = 0.7;
    shopfront(g, child(f, x, 0.05, -REC, 0), bw, GF - 0.05, DEEP, BLACK, 30 + i, rich && front, Math.max(1.2, D - REC - 0.5), { kind: 5, sign: SIGN.nanyang });
    g.m(0xffe8c8, P.glow, 3).box(f, x, GF - 0.06, -REC / 2, 0.5, 0.05, 0.3, 1, 2);
    g.cover = 0.1; g.fill = 0.35;
    g.m(DEEP, P.plaster).box(f, x, GF - 0.7, -0.15, bw, 0.7, 0.3, 0.8, 2);
    if (i % 2 === 0 || front) awning(g, f, x, GF - 0.75, bw - 0.8, 0.75, 0x2a2826, 0);
    if (rich) table(g, child(f, x + 0.6, 0.08, -REC / 2 - 0.1, 0), i, true, 2, 0.6);
  }
  g.cover = 0.1; g.fill = 0.35;
  faces.forEach(([s, sw], k) => {
    g.m(ROSE, P.plaster).quad(at(s, -sw / 2, GF, 0), at(s, sw / 2, GF, 0), at(s, sw / 2, H, 0), at(s, -sw / 2, H, 0), C, 0.85, 1);
    if (k) {
      g.m(DEEP, P.plaster).quad(at(s, -sw / 2, -0.5, 0), at(s, sw / 2, -0.5, 0), at(s, sw / 2, GF, 0), at(s, -sw / 2, GF, 0), C, 0.6, 0.95);
      if ((k === 1 ? 1 : -1) === end) {
        g.m(0xffd0a0, P.window, 1.3).panel(s, 0, 0.5, 0.03, sw - 1.4, 2.6);
        g.m(BLACK, P.wood); for (const x of [-0.5, 0.5]) g.box(s, x, 0.5, 0.06, 0.07, 2.6, 0.06, 1, 0);
        g.sign(SIGN.nanyang, 1.0).panel(s, 0, 3.4, 0.04, sw - 0.6, 0.7);
      }
    }
    const n = k ? 1 : 8, xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (sw / n));
    for (let l = 0; l < 2; l++) {
      const c = child(s, 0, GF + l * FH, 0, 0);
      pierced(g, c, sw, FH, xs, 1.25, 1.1, 2.6, ROSE);
      for (const x of xs) win(g, c, x, 1.1, 1.25, 2.6, BLACK, R() < 0.3 ? 0.9 + R() * 0.6 : 0, rich);
      g.m(ROSE, P.plaster, 0, 1.08);
      g.box(c, 0, 0, 0.24, sw + 0.1, 0.22, 0.12);
      for (let i = 0; i <= n; i += k ? 1 : 2) g.box(c, Math.max(-sw / 2 + 0.2, Math.min(sw / 2 - 0.2, -sw / 2 + (i * sw) / n)), 0.2, 0.26, 0.4, FH - 0.2, 0.14, 1, 0);
      if (l === 0) g.sign(SIGN.nanyangZh, 0.5).panel(c, k ? 0 : end * (bw * 1.5), 0.28, 0.22, k ? sw - 0.8 : 4, 0.75);
    }
    g.m(ROSE, P.plaster, 0, 1.08).box(s, 0, H - 0.35, 0.3, sw + 0.6, 0.35, 0.3);
  });
  // Round hanging sign at the corner.
  const rc = child(f, end * (W / 2 - 1), 6.2, 0.7, Math.PI / 2);
  g.m(BLACK, P.iron).beam(Q(end * (W / 2 - 1), 6.75, 0.2), Q(end * (W / 2 - 1), 6.75, 0.8), 0.05);
  for (const s of [1, -1]) { g.m(BLACK, P.iron).disc(rc, 0, 0, s * 0.04, 0.5, 14, s); g.m(0xe8e0d0, P.lacquer, 0.5).disc(rc, 0, 0, s * 0.05, 0.42, 14, s); }
  // Hipped clay roof.
  g.cover = 0; g.fill = 0.1;
  const o = 0.8, rh = 1.8, a = Q(-W / 2 - o, H, o), bb = Q(W / 2 + o, H, o), c = Q(W / 2 + o, H, -D - 0.2), d = Q(-W / 2 - o, H, -D - 0.2);
  const r0 = Q(-W / 2 + 2.5, H + rh, -D / 2), r1 = Q(W / 2 - 2.5, H + rh, -D / 2);
  g.m(0x7a4a3c, P.roof).quad(a, bb, r1, r0, C); g.quad(c, d, r0, r1, C); g.tri(bb, c, r1, C); g.tri(d, a, r0, C);
  g.m(0x4a3028, P.wood).quad(a, bb, c, d, up(C, 20), 0.6, 0.6);
  g.m(0x5a3a30, P.stone).beam(r0, r1, 0.25, 0.2);
  };
  if (house) house({ f, w: W, d: D, end, rec: REC }, old); else old(g);
  g.cover = 0;
  // Street lighting over the South Bridge junction, which the city's lamps leave dim, carried by a column at the kerb.
  const js = track.data.paths[0].anchors['smith-in'] - 14, jq = track.sampleAt(0, js);
  for (const [ds, side] of [[4, -1], [-5, -1], [0, 1], [5, 1]]) {
    const q = track.pointAt(0, js + ds, side * (jq.halfWidth + 1.1));
    if (site.occupied(q.x, q.z) || mask.distance(q.x, q.z, 5) < 0.8) continue;
    const o: V = [q.x, site.ground(q.x, q.z, q.y), q.z], c = track.pointAt(0, js + ds, 0), lf = frame(o, Math.atan2(c.x - o[0], c.z - o[2]));
    g.fill = 0.4; g.contact(o, 0.5);
    g.m(0x6e5a40, P.iron).lathe(up(o, -0.3), [[0.16, 0], [0.14, 1.1], [0.09, 1.3], [0.065, 8.3]], 8);
    const arm = [at(lf, 0, 7.9, 0), at(lf, 0, 8.5, 0.2), at(lf, 0, 8.8, 0.8), at(lf, 0, 8.75, 1.5), at(lf, 0, 8.5, 1.9)];
    for (let i = 0; i < 4; i++) g.beam(arm[i], arm[i + 1], 0.08, 0.08, 3);
    g.m(0x1c1c1c, P.iron).lathe(at(lf, 0, 8.2, 1.9), [[0.32, 0], [0.05, 0.32]], 8);
    g.m(0xfff0dc, P.glow, 4).lathe(at(lf, 0, 7.7, 1.9), [[0.12, 0], [0.25, 0.5]], 8);
    break;
  }
  lights.push({ position: track.pointAt(0, js, 0, 9), preset: 'street', intensity: 70, range: 26 });
  g.fill = 0; g.cover = 0;
  return { f, w: W, d: D };
}

/**
 * 203–207 South Bridge Road, the Tin Sing Goldsmiths block: white walls, ochre pilasters with green
 * capitals, mint shutters, a green string course and red lettering on the gable over the side lane.
 * Applied over the city's shells of the same houses.
 */
function tinsing(g: Mesh, index: BuildingIndex, site: Site, lights: LocalLightDesc[]) {
  const b = index.resolved(TINSING[2]), part = b?.parts[0];
  const e = part?.edges.find((q) => !q.ctx.abut && q.len > 15);
  if (!b || !part || !e) return;
  const rich = site.rich, W = e.len, H = part.y1 - b.groundY - (Number(part.p.roofH) || 2.3), GF = 4.5;
  const f = child(edgeFrame(e, b.groundY), 0, 0, 0.12, 0);
  const WHITE = 0xe2ded4, OCHRE = 0xd8a030, MINT = 0x6ab0a0, GREEN = 0x2a5a4a;
  // The front of the house is at the west end.
  const west = at(f, W / 2, 0, 0)[0] < at(f, -W / 2, 0, 0)[0] ? 1 : -1;
  const pier = (s: F, x: number, top: number, cap: boolean) => {
    g.m(OCHRE, P.plaster).prism(s, x, -0.4, 0.25, 0.6, top + 0.4, 0.5, 0.05, 0.65);
    g.m(cap ? GREEN : OCHRE, P.plaster, 0, 1.05).box(s, x, top - 0.9, 0.28, 0.74, cap ? 0.45 : 0.18, 0.56);
  };
  g.cover = 0.1; g.fill = 0.4;
  const nb = 6, bw = W / nb, xs: number[] = [];
  for (let i = 0; i < nb; i++) for (const o of [-0.65, 0.65]) xs.push(-W / 2 + bw * (i + 0.5) + o);
  const c = child(f, 0, GF, 0, 0), wh = Math.min(1.7, H - GF - 1.1);
  pierced(g, c, W, H - GF, xs, 1.0, 0.7, wh, WHITE, 0.22);
  for (const x of xs) win(g, c, x, 0.7, 1.0, wh, MINT, 0, rich, 0.22);
  g.m(0xa89a94, P.plaster).box(f, 0, -0.4, 0.05, W, GF + 0.4, 0.1, 0.6, 0);
  for (let i = 0; i <= nb; i++) pier(f, Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, -W / 2 + i * bw)), H - 0.7, i === (west > 0 ? nb : 0));
  g.m(GREEN, P.lacquer).box(f, 0, GF - 0.05, 0.3, W + 0.1, 0.2, 0.4);
  g.m(WHITE, P.plaster).box(f, 0, GF - 0.55, 0.2, W, 0.5, 0.3, 0.8, 2); g.box(f, 0, H - 0.2, 0.25, W + 0.2, 0.25, 0.4);
  for (let i = 0; i < nb; i++) {
    const x = -W / 2 + bw * (i + 0.5);
    if (x * west > W / 2 - bw) {
      g.m(0x5a2a20, P.wood).box(f, x, 0.1, 0.14, bw - 1.0, 3.2, 0.1, 1, 0);
      g.m(0xffd8a8, P.window, 1.2).panel(f, x, 0.5, 0.2, bw - 1.4, 2.4);
    } else if (i % 2) g.m(0x6a4a3a, P.wood).box(f, x, 1.4, 0.12, 0.9, 1.0, 0.06, 1, 0);
  }
  // Gable carrying the name.
  const gx = west * (W / 2 - 7.5), gw = 7, gh = 3.4;
  g.m(WHITE, P.plaster);
  g.tri(at(f, gx - gw, H, 0.22), at(f, gx + gw, H, 0.22), at(f, gx, H + gh, 0.22), at(f, gx, H, -3));
  g.tri(at(f, gx - gw, H, -0.3), at(f, gx + gw, H, -0.3), at(f, gx, H + gh, -0.3), at(f, gx, H, 3));
  g.box(f, gx, H - 0.2, 0.3, 9.6, 1.2, 0.3, 1, 0);
  g.sign(SIGN.tinsing, 0.5).panel(f, gx, H - 0.15, 0.46, 9.4, 1.1);
  g.m(0x9a5a40, P.roof); for (const s of [-1, 1]) g.beam(at(f, gx + s * gw, H, 0), at(f, gx, H + gh, 0), 0.7, 0.18);
  // Three bays on South Bridge Road over the city's five-foot way. The face stands in front of the
  // city's eaves, which reach about 1.2 m out.
  TINSING.forEach((id, k) => {
    const fr = index.frontages(id)[0];
    if (!fr) return;
    const s = frame([fr.center[0], b.groundY, fr.center[2]], Math.atan2(fr.normal[0], fr.normal[1])), w = fr.width, top = H + 0.9, z = 1.05;
    const u = child(s, 0, GF, z, 0), wx = [-w * 0.17, w * 0.17];
    pierced(g, u, w, top - GF, wx, Math.min(1.0, w * 0.24), 0.9, 1.8, WHITE, 0.2);
    for (const x of wx) win(g, u, x, 0.9, Math.min(1.0, w * 0.24), 1.8, MINT, 0, rich);
    // The corner bay wraps round to meet the side wall.
    const ext = k === 2 ? 0.34 : 0.05, bx = ext / 2, bw2 = w + ext;
    g.m(WHITE, P.plaster).box(s, bx, 3.75, (z - 0.3) / 2, bw2, GF - 3.75, z + 0.7, 0.8, 2);
    g.box(s, bx, GF, (z - 0.5) / 2, bw2, top - GF, z + 0.5, 0.9, 1);
    g.box(s, w / 2 + bx, GF, z + 0.1, ext, top - GF, 0.2, 0.9, 1);
    if (k === 2) g.m(GREEN, P.lacquer).box(s, w / 2 + ext, GF - 0.05, (z - 0.3) / 2, 0.5, 0.2, z + 0.9);
    g.m(GREEN, P.lacquer).box(s, 0, GF - 0.05, z + 0.2, w, 0.2, 0.3);
    g.m(WHITE, P.plaster).box(s, 0, top - 0.15, z + 0.15, w, 0.2, 0.4);
    g.sign(k === 0 ? SIGN.tinsingFront : SIGN.tinsing, 0.5).panel(s, 0, GF + 3.0, z + 0.22, w - 1.0, 0.75);
    if (k === 1) {
      g.m(WHITE, P.plaster).tri(at(s, -w / 2, top, z + 0.2), at(s, w / 2, top, z + 0.2), at(s, 0, top + 1.8, z + 0.2), at(s, 0, top, -3));
      g.tri(at(s, -w / 2, top, z - 0.1), at(s, w / 2, top, z - 0.1), at(s, 0, top + 1.8, z - 0.1), at(s, 0, top, 4));
      g.m(OCHRE, P.plaster); for (const d of [-1, 1]) g.beam(at(s, (d * w) / 2, top, z + 0.2), at(s, 0, top + 1.8, z + 0.2), 0.3, 0.2);
    }
    const o = child(s, 0, 0, z - 0.15, 0);
    const post = (x: number) => pier(o, x, top, true);
    post(-w / 2 + 0.3);
    if (k === 2) {
      post(w / 2);
      win(g, child(s, w / 2 + ext, GF, 0.4, Math.PI / 2), 0, 0.9, 0.7, 1.8, MINT, 0, rich);
      // Hanging board with the four characters stacked.
      const v = child(s, -w / 2 + 0.75, GF + 0.3, z + 0.6, Math.PI / 2);
      g.m(0x8a3a2c, P.lacquer, 0.1).box(v, 0, 0, 0, 0.7, 2.5, 0.1);
      g.sign(SIGN.tinsingZh, 0.5);
      for (const d of [1, -1]) for (let i = 0; i < 4; i++) {
        const n: V = [v.s * d, 0, v.c * d], q = (a: number, h: number) => g.vert(at(v, d * (a - 0.5) * 0.58, 1.85 - i * 0.6 + h * 0.58, d * 0.06), n, (i + 0.1 + a * 0.8) / 4, 0.1 + h * 0.8);
        const j = q(0, 0); q(1, 0); q(1, 1); q(0, 1); g.idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
      }
    }
    if (k === 1) lights.push({ position: pos(at(s, 0, 3, z + 0.9)), preset: 'shop', range: 12 });
  });
  g.fill = 0; g.cover = 0;
}

/** Dresses the city's shells of the Tin Sing block unless an authored building replaces them. */
export function dressFacades(g: Mesh, index: BuildingIndex, skip: Set<string>, site: Site, lights: LocalLightDesc[]) {
  if (!TINSING.some((id) => skip.has(id))) tinsing(g, index, site, lights);
}
