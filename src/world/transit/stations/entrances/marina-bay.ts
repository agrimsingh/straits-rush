/** Marina Bay Exit 2: a honeycomb of cushion canopies on branching steel trees, over escalators and a reflecting pool. */
import { exitBox, fill, pills, rrect, text, trainIcon, type Atlas, type UV } from '../../kit/atlas';
import { Build, M, lit, paper } from '../../kit/build';
import { MeshBuf, P, type Surf, type V3 } from '../../kit/mesh';
import { board, dirSign, drawDest } from '../../kit/signs';
import type { NetStation } from '../../network';
import { Frame } from '../../walk';
import { CELLS, DECK, HEX, LIFT, MB2, POOL, WELL } from './site';

export const PAT_WATER = 64, PAT_FILM = 65, PAT_PAVE = 66, PAT_SHAFT = 67;
const PI = Math.PI, Y = 0.06, RIM = 6.4, FORK = 4.0, RISE = 0.8;

const tube: Surf = { c: 0xa9aaa6, p: P.flat, r: 0.45, m: 0.25 };
const node: Surf = { c: 0x80827f, r: 0.45, m: 0.4 };
const film: Surf = { c: 0xe4e8ea, p: PAT_FILM, r: 0.35 };
const pave: Surf = { c: 0xb3aa9b, p: PAT_PAVE, r: 0.7 };
const band: Surf = { c: 0x86827b, p: PAT_PAVE, r: 0.6 };
const slate: Surf = { c: 0x3c3e42, p: P.stone, r: 0.35 };
const coping: Surf = { c: 0x2c2e31, p: P.granite, r: 0.18 };
const water: Surf = { c: 0x2a2c28, p: PAT_WATER, r: 0.05 };
const inox: Surf = { c: 0xb4b7b8, p: P.brushed, r: 0.32, m: 0.85 };
const pane: Surf = { c: 0x6f918c, r: 0.05, e: 0.22 * 8 };
const step: Surf = { c: 0x8d9094, p: P.tread, r: 0.5, m: 0.3 };

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const up = (a: V3, d: number): V3 => [a[0], a[1] + d, a[2]];

function header(A: Atlas, st: NetStation): UV {
  return A.add('mb2head', 900, 96, (g, w, h) => {
    fill(g, '#1d3a5c', 0, 0, w, h);
    rrect(g, '#f2b21b', 18, 18, 116, 60, 30); rrect(g, '#1d3a5c', 23, 23, 64, 50, 25); trainIcon(g, 56, 48, 32); text(g, 'MRT', 110, 49, 17, '#111', { a: 'center' });
    const pw = pills(g, ['NS27', 'TE20', 'CC33'], 230, 48, 34);
    text(g, st.name, 230 + pw + 24, 51, 54, '#fff', { w: 600, max: 330 });
    exitBox(g, '2', w - 96, 48, 64);
  });
}
function timetable(A: Atlas): UV {
  return A.add('mb2times', 192, 224, (g, w, h) => {
    fill(g, '#f3f3ef', 0, 0, w, h); fill(g, '#f2c014', 0, 0, w, 34); fill(g, '#f2c014', 0, h - 14, w, 14);
    text(g, 'First and Last Train', 10, 18, 15, '#111');
    for (let i = 0; i < 14; i++) { fill(g, i % 2 ? '#e2e4e4' : '#f7f7f5', 8, 42 + i * 11.5, w - 16, 11.5); fill(g, '#555', 14, 46 + i * 11.5, 60 + ((i * 37) % 30), 3); for (let k = 0; k < 3; k++) fill(g, '#777', 118 + k * 22, 46 + i * 11.5, 14, 3); }
  });
}

/** Honeycomb roof. */
function canopy(o: MeshBuf, lamps: V3[]) {
  const corner = (c: [number, number], k: number, r = HEX, y = RIM): V3 => { const a = (k * PI) / 3; return [c[0] + Math.cos(a) * r, y, c[1] + Math.sin(a) * r]; };
  const seen = new Set<string>(), key = (p: V3) => `${p[0].toFixed(1)},${p[2].toFixed(1)}`;
  CELLS.forEach((c, ci) => {
    const [x, z] = c;
    o.cyl(tube, x, -0.3, z, 0.2, FORK + 0.5, 12);
    o.cyl(node, x, 0, z, 0.25, 0.16, 12, true);
    o.tube(node, [x, FORK - 0.1, z], [x, FORK + 0.35, z], 0.23, 10, true, 0.16);
    for (let k = 0; k < 6; k++) {
      const a = corner(c, k), b = corner(c, k + 1);
      // branching strut with a knee and a tie back to the rim
      const knee = corner(c, k, HEX * 0.56, RIM - 0.95), foot: V3 = [x, FORK, z];
      o.tube(tube, foot, knee, 0.1, 7, false, 0.085);
      o.tube(tube, knee, up(a, -0.05), 0.085, 7, false, 0.07);
      const mid = lerp(a, b, 0.5), k2 = corner(c, k + 1, HEX * 0.56, RIM - 0.95);
      o.tube(tube, knee, k2, 0.06, 5); o.tube(tube, knee, mid, 0.05, 5); o.tube(tube, k2, mid, 0.05, 5);
      o.cbox(node, knee[0], knee[1] - 0.11, knee[2], 0.22, 0.22, 0.22, '');
      // curved rib under the cushion
      const rib: V3[] = [];
      for (let i = 0; i <= 6; i++) { const t = i / 6, r = HEX * (1 - t) + 0.01; rib.push(corner(c, k, r, RIM + 0.05 + RISE * 0.55 * Math.sin((t * PI) / 2))); }
      o.pipe(tube, rib, 0.05, 5);
      const e = [key(a), key(b)].sort().join('|');
      if (!seen.has(e)) {
        seen.add(e);
        o.tube(tube, a, b, 0.13, 8);
        o.tube(node, up(lerp(a, b, 0.04), 0.22), up(lerp(a, b, 0.96), 0.22), 0.045, 4);
        for (let i = 1; i < 6; i++) { const p = lerp(a, b, i / 6); o.cbox(node, p[0], p[1], p[2], 0.05, 0.22, 0.05, 'yY'); }
      }
      if (!seen.has(key(a))) { seen.add(key(a)); o.cyl(node, a[0], a[1] - 0.16, a[2], 0.2, 0.32, 8, true); }
      // floodlight on the trunk
      if (k % 2 === ci % 2) {
        const p = corner(c, k, 0.55, FORK - 0.5), q = corner(c, k, 0.75, FORK - 0.3);
        o.tube(node, [x, FORK - 0.55, z], p, 0.025, 4); o.tube(node, p, q, 0.09, 6, true);
        o.disc(M.lamp, q[0], q[1] + 0.06, q[2], 0.07, 6);
      }
    }
    o.cyl(node, x, RIM + RISE * 0.55 - 0.05, z, 0.14, 0.16, 6, true);
    // cushion: six sectors, both faces
    for (let k = 0; k < 6; k++) {
      const a = corner(c, k, HEX - 0.02, RIM + 0.16), b = corner(c, k + 1, HEX - 0.02, RIM + 0.16);
      for (const [h, flip] of [[RISE, true], [RISE * 0.62, false]] as [number, boolean][]) {
        o.grid(film, 5, 5, (u, v) => {
          const t = Math.min(v, 0.995), p = lerp(lerp(a, b, u), [x, a[1], z], t);
          const edge = Math.sin(PI * u) * Math.sin(PI * Math.min(1, t * 1.4)) * 0.12;
          return [p[0], p[1] + h * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) + edge, p[2]];
        }, [1, 1], flip);
      }
    }
    if (ci % 2 === 0) lamps.push([x + 1.5, 4.2, z]);
  });
}

function pool(o: MeshBuf) {
  const [x0, z0, x1, z1] = POOL, H = 0.85, t = 0.5;
  for (const [a, b, c, d] of [[x0, z0, x1, z0 + t], [x0, z1 - t, x1, z1], [x0, z0 + t, x0 + t, z1 - t], [x1 - t, z0 + t, x1, z1 - t]]) {
    o.box(slate, a, -0.3, b, c, H - 0.06, d, 'yY');
    o.box(coping, a - 0.02, H - 0.06, b - 0.02, c + 0.02, H, d + 0.02);
  }
  o.floor(water, x0 + t, z0 + t, x1 - t, z1 - t, H - 0.12);
  // overflow weir along the south side
  o.box(coping, x0 + t, H - 0.3, z1 - t - 0.5, x1 - t, H - 0.1, z1 - t - 0.42, 'y');
  for (let x = x0 + 1.5; x < x1 - 1; x += 3.4) o.panel({ c: 0xffe2b0, p: P.glow, e: 1.6 }, x, 0.3, z1 + 0.01, 0.3, 0.1, 0);
  for (let z = z0 + 2; z < z1 - 1; z += 3.4) o.panel({ c: 0xffe2b0, p: P.glow, e: 1.6 }, x1 + 0.01, 0.3, z, 0.3, 0.1, PI / 2);
  o.cbox(inox, x0 + 4.2, 0, z1 + 0.08, 0.4, 1.0, 0.16);
  // bubblers
  for (let i = 0; i < 5; i++) { const x = x0 + 2 + i * 2.4; o.tube({ c: 0xcfd6d6, r: 0.2 }, [x, H - 0.12, z0 + 1.4], [x, H + 0.12, z0 + 1.4], 0.09, 6, true, 0.03); }
}

/** Glazed balustrade with heavy stainless posts. */
function balustrade(o: MeshBuf, g: MeshBuf, ax: number, az: number, bx: number, bz: number, h = 1.25) {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 1.6));
  g.wall(pane, ax, az, bx, bz, Y + 0.08, Y + h);
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  o.box(inox, x0 - 0.05, Y, z0 - 0.05, x1 + 0.05, Y + 0.1, z1 + 0.05, 'y');
  o.box({ c: 0xd8dcdc, r: 0.4 }, x0 - 0.012, Y + 0.95, z0 - 0.012, x1 + 0.012, Y + 1.05, z1 + 0.012, 'yY');
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, tall = i % 2 === 0;
    o.cyl(inox, x, Y, z, tall ? 0.09 : 0.04, tall ? h + 0.2 : h, tall ? 10 : 6, true);
  }
}

/** Sign gantry across the end of the well. */
function gantry(o: MeshBuf, uv: UV, cx: number, z: number, w: number, y: number) {
  o.at(cx, 0, z, 0, () => {
    for (const s of [-1, 1]) { o.cyl(inox, (s * w) / 2, Y, 0, 0.1, y + 0.3, 10, true); o.cyl(inox, (s * w) / 2, Y, 0, 0.15, 0.05, 10, true); }
    o.box(inox, -w / 2, y - 0.3, -0.07, w / 2, y + 0.3, 0.07);
    o.panel(lit(0.5), 0, y, 0.075, w - 0.3, 0.5, 0, uv); o.panel(lit(0.5), 0, y, -0.075, w - 0.3, 0.5, PI, uv);
  });
}

function lift(o: MeshBuf, g: MeshBuf, A: Atlas) {
  const [x0, z0, x1, z1] = LIFT, H = 4.1, cx = (x0 + x1) / 2;
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) o.cbox(inox, x + (x < cx ? 0.12 : -0.12), Y, z + (z < 4 ? 0.12 : -0.12), 0.14, H, 0.14);
  for (const y of [0.1, 2.5, H - 0.1]) for (const [a, b, c, d] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) o.box(inox, a + 0.07, y, b + 0.07, c - 0.07 + (a === c ? 0.14 : 0), y + 0.1, d - 0.07 + (b === d ? 0.14 : 0));
  g.wall(pane, x0, z1, x1, z1, Y, H); g.wall(pane, x0, z0, x0, z1, Y, H); g.wall(pane, x1, z0, x1, z1, Y, H); g.wall(pane, x0, z0, x1, z0, 2.6, H);
  g.wall(pane, x0, z0, cx - 0.65, z0, Y, 2.5); g.wall(pane, cx + 0.65, z0, x1, z0, Y, 2.5);
  g.floor(pane, x0, z0, x1, z1, H);
  // car
  o.box(inox, x0 + 0.35, 2.45, z0 + 0.3, x1 - 0.35, 2.6, z1 - 0.35);
  o.floor(M.lamp, x0 + 0.8, z0 + 0.8, x1 - 0.8, z1 - 0.8, 2.44, true);
  o.box(M.darkMetal, x0 + 0.35, Y, z0 + 0.3, x1 - 0.35, 0.14, z1 - 0.35, 'y');
  o.box(inox, x0 + 0.4, 0.14, z1 - 0.42, x1 - 0.4, 2.45, z1 - 0.38); o.box(M.darkMetal, cx - 0.3, 2.6, z0 + 1.2, cx + 0.3, H, z0 + 1.3);
  for (const s of [-1, 1]) { o.cbox(inox, cx + s * 0.66, Y, z0 + 0.05, 0.1, 2.5, 0.14); o.box(inox, cx + s * 0.31 - 0.3, Y, z0 + 0.08, cx + s * 0.31 + 0.3, 2.3, z0 + 0.12, 'y'); }
  o.box(inox, cx - 0.7, 2.3, z0, cx + 0.7, 2.5, z0 + 0.12);
  o.box(M.black, cx - 0.82, 2.73, z0 - 0.01, cx + 0.82, 2.97, z0 + 0.03); o.panel(lit(0.6), cx, 2.85, z0 - 0.02, 1.6, 0.2, PI, dirSign(A, [{ i: 'lift', t: 'To trains' }]));
  o.tube(M.chrome, [x0 + 0.45, 0.95, z1 - 0.45], [x1 - 0.45, 0.95, z1 - 0.45], 0.025, 5);
  o.cbox(M.darkMetal, cx + 0.9, 1.0, z0 - 0.02, 0.12, 0.3, 0.04);
}

export function buildMarinaBay2(A: Atlas, st: NetStation, ground: number) {
  const B = new Build(new Frame(MB2.x, ground, MB2.z, MB2.h), A, 0);
  B.bakes.enclosure = () => 0;
  B.chunk('exterior');
  const o = B.o, g = B.g, lamps: V3[] = [];
  const [x0, z0, x1, z1] = WELL, cx = (x0 + x1) / 2;

  // paving
  B.slab(pave, ...DECK, Y, [WELL, POOL]);
  o.box(band, DECK[0], -0.4, DECK[1], DECK[2], Y, DECK[3], 'yY');
  o.floor(band, x0 - 0.6, z0 - 4, x1 + 0.6, z0, Y + 0.006);
  o.floor(M.tactile, x0 + 0.2, z0 - 3.2, x1 - 0.2, z0 - 2.7, Y + 0.012);
  o.floor(band, DECK[2] - 1.2, DECK[1], DECK[2], DECK[3], Y + 0.006);
  o.floor({ c: 0xc99a28, r: 0.6 }, DECK[0], -13.3, DECK[2] - 1.5, -13.15, Y + 0.01);
  o.floor({ c: 0x3a3b3c, p: P.slats, r: 0.5, m: 0.5 }, DECK[2] - 1.5, DECK[1], DECK[2] - 1.2, DECK[3], Y + 0.008);

  canopy(o, lamps);
  pool(o);
  lift(o, g, A);

  // well surround; the descent itself is traced in the shader
  o.floor({ c: 0xffffff, p: PAT_SHAFT, r: 1 }, ...WELL, Y);
  balustrade(o, g, x0 - 0.05, z0, x0 - 0.05, z1); balustrade(o, g, x1 + 0.05, z0, x1 + 0.05, z1); balustrade(o, g, x0 - 0.05, z1 + 0.05, x1 + 0.05, z1 + 0.05);
  const head = header(A, st);
  gantry(o, head, cx, z1 + 0.12, 5.2, 2.35);
  gantry(o, head, cx, z0 - 2.1, 5.5, 2.75);
  // information boards beside the entrance
  const boards = [board(A, 'map'), board(A, 'local'), timetable(A), board(A, 'map')];
  o.at(x0 - 0.35, 0, -3.5, -PI / 2, () => {
    boards.forEach((uv, i) => {
      const x = -1.95 + i * 1.3;
      o.box(inox, x - 0.6, 0.75, -0.05, x + 0.6, 2.2, 0.05);
      o.panel(lit(0.25), x, 1.47, -0.056, 1.08, 1.2, PI, uv); o.panel(lit(0.25), x, 1.47, 0.056, 1.08, 1.2, 0, uv);
      o.cbox(inox, x, Y, 0, 0.08, 0.75, 0.08);
    });
    for (const s of [-1, 1]) o.cyl(inox, s * 2.7, Y, 0, 0.1, 3.0, 10, true);
    o.box(inox, -2.7, 2.4, -0.07, 2.7, 3.0, 0.07);
    o.panel(lit(0.5), 0, 2.7, 0.075, 5.1, 0.5, 0, head); o.panel(lit(0.5), 0, 2.7, -0.075, 5.1, 0.5, PI, head);
  });
  // newel ends above the deck
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const lx = cx + (i - 1) * 1.7, xm = lx + s * 0.65, a = z0 - 1.15, b = z0 + 0.05;
    o.box(M.steel, lx + s * 0.5, Y, z0 - 1.9, lx + s * 0.85, Y + 0.25, b, 'y');
    B.slope(M.steel, lx + s * 0.5, lx + s * 0.85, b, Y + 0.25, b + 0.4, Y);
    if (s > 0) o.floor(step, lx - 0.5, z0 - 1.9, lx + 0.5, z0, Y + 0.015);
    g.wall(M.glass, xm, a, xm, b, Y + 0.25, Y + 0.98);
    o.pipe(M.rubber, [[xm, Y, b + 2.33], [xm, Y + 0.98, b], [xm, Y + 0.98, a], [xm, Y + 0.88, a - 0.24], [xm, Y + 0.68, a - 0.32], [xm, Y + 0.48, a - 0.24], [xm, Y + 0.38, a]], 0.045, 5);
  }
  const led = A.add('mb2led', 256, 36, (c, w, h) => drawDest(c, w, h, 'Welcome to Marina Bay'));
  o.at(x1 + 1.2, 0, z0 - 3.4, PI, () => {
    for (const s of [-0.7, 0.7]) o.cbox(inox, s, Y, 0, 0.08, 2.3, 0.08); o.box(M.black, -0.8, 2.3, -0.06, 0.8, 2.6, 0.06);
    o.panel(lit(1.2), 0, 2.45, 0.065, 1.5, 0.21, 0, led); o.panel(lit(1.2), 0, 2.45, -0.065, 1.5, 0.21, PI, led);
  });
  for (const z of [-2, 2.5]) o.panel(paper, x1 + 0.07, 1.0, z, 0.3, 0.3, PI / 2, board(A, 'noentry'));
  // bollards along the road edge
  for (let z = DECK[1] + 1; z < POOL[1]; z += 2.2) { o.cyl(inox, DECK[2] - 0.5, Y, z, 0.09, 0.9, 8, true); o.cyl(M.black, DECK[2] - 0.5, 0.75, z, 0.095, 0.06, 8); }
  return { B, lamps };
}
