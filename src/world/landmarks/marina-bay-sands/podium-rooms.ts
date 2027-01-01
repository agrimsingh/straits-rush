// Furnished rooms behind the Bayfront glazing. Built in a bay frame: +x along the front, +z outward.
import { rng, type MeshBuilder, type Surface } from '../_kit/kit';
import { FLOOR, LOW, POT_H, potsOf, type Bay } from './podium-front';
import { bx, cb, hexTint, wallUV, wx, wy, wz, type P2 } from './podium-geo';
import type { FrontMats } from './podium-mats';

type R = () => number;
const pick = <T>(r: R, a: readonly T[]) => a[Math.floor(r() * a.length)];
const WOODS = [0x6a4a30, 0x8a6444, 0x3e2c20, 0xa08060];
const CLOTH = [0x7a4a3c, 0x46584f, 0xa08a68, 0x50586a, 0xc0b4a0, 0x66545a, 0x707868];
const GOODS = [0x2a2420, 0x946a48, 0xd0c8b8, 0x7a3a32, 0x3a4658, 0xb09a68];

/** One room's shell and contents. */
class Room {
  /** Neutral lamp light for the furnishings. */
  cool = false;
  constructor(readonly b: MeshBuilder, readonly F: FrontMats, readonly q: Bay, readonly r: R, readonly y: number, readonly h: number) {}
  o(c: number, fn: (s: Surface) => void, cloth = false) { this.b.shade({ tint: hexTint(c) }, () => fn(this.cool ? this.F.objCool : cloth ? this.F.cloth : this.F.obj)); }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'kb', cloth = false) { this.o(c, (s) => cb(this.b, s, x, this.y + y, z, w, h, d, skip), cloth); }
  cyl(c: number, x: number, y: number, z: number, rad: number, h: number, seg = 8, rTop?: number) { this.o(c, (s) => this.b.cylinder(s, x, this.y + y, z, rad, h, seg, { rTop })); }

  shell(wall: Surface, back: Surface, floor: Surface, ceil: Surface, z = this.q.z) {
    const { b, q, y, h } = this, k = q.back;
    wz(b, back, q.x0, q.x1, y, y + h, k, 1, y);
    wx(b, wall, k, z, y, y + h, q.x0, 1, y);
    wx(b, wall, k, z, y, y + h, q.x1, -1, y);
    wy(b, floor, q.x0, q.x1, k, z, y + 0.01);
    wy(b, ceil, q.x0, q.x1, k, z, y + h, -1);
  }
  /** Free floor spans beside the entrance recess. */
  wings(): [number, number][] {
    const q = this.q;
    return ([[q.x0 + 0.6, q.ex - q.ew - 0.5], [q.ex + q.ew + 0.5, q.x1 - 0.6]] as [number, number][]).filter(([a, c]) => c - a > 1.2);
  }
  row(a: number, c: number, step: number, fn: (x: number, i: number) => void) {
    const n = Math.max(1, Math.floor((c - a) / step));
    for (let i = 0; i < n; i++) fn(a + ((i + 0.5) * (c - a)) / n, i);
  }
  chair(x: number, z: number, c: number, side: number) {
    this.box(c, x, 0.4, z, 0.46, 0.08, 0.46, 'b', true);
    this.box(c, x + side * 0.21, 0.48, z, 0.07, 0.45, 0.46, 'b', true);
    this.box(0x2a2420, x, 0, z, 0.06, 0.4, 0.06, 'ktb');
  }
  table(x: number, z: number, top: number, seat: number) {
    this.box(top, x, 0.72, z, 0.85, 0.05, 0.85, '');
    this.box(0x2a2420, x, 0, z, 0.08, 0.72, 0.08, 'ktb');
    this.chair(x - 0.7, z, seat, -1); this.chair(x + 0.7, z, seat, 1);
    if (this.r() < 0.6) cb(this.b, this.cool ? this.F.glowNeutral : this.F.glowWarm, x, this.y + 0.77, z, 0.1, 0.14, 0.1);
    this.b.detail('ultra', (d) => {
      const m = new Room(d, this.F, this.q, this.r, this.y, this.h);
      for (const s of [-1, 1]) { m.cyl(0xe0dcd4, x + s * 0.25, 0.77, z, 0.12, 0.015, 8); m.cyl(0xc8c0b0, x + s * 0.2, 0.77, z + 0.22, 0.035, 0.14, 6); }
    }, { light: 'none' });
  }
  pendant(x: number, z: number, drop: number, s = this.F.glowWarm, rad = 0.2) {
    const top = this.y + this.h, y = top - drop;
    this.o(0x201c18, (m) => cb(this.b, m, x, y, z, 0.025, drop, 0.025, 'ktb'));
    this.b.cylinder(s, x, y - 0.25, z, rad, 0.28, 6, { rTop: rad * 0.6, top: false, bottom: true });
  }
  sofa(x: number, z: number, w: number, c: number) {
    this.box(c, x, 0.1, z, w, 0.35, 0.9, 'kb', true);
    this.box(c, x, 0.45, z - 0.33, w, 0.45, 0.24, 'kb', true);
    for (const s of [-1, 1]) this.box(c, x + s * (w / 2 - 0.1), 0.45, z + 0.1, 0.2, 0.2, 0.7, 'kb', true);
    this.b.detail('high', (d) => {
      const m = new Room(d, this.F, this.q, this.r, this.y, this.h);
      for (const s of [-1, 1]) m.box(s < 0 ? 0xb0a088 : 0x5a5048, x + s * w * 0.25, 0.45, z - 0.15, 0.42, 0.36, 0.12, 'kb', true);
      m.box(0x6a5e52, x, 0.012, z + 0.8, w + 0.8, 0.01, 2.4, 'kb', true);
    }, { light: 'none' });
  }
  counter(x: number, z: number, w: number, c: number, lit = true) {
    this.box(c, x, 0, z, w, 1.0, 0.7);
    this.box(0xd8d0c4, x, 1.0, z, w + 0.1, 0.06, 0.8, 'k');
    if (lit) wz(this.b, this.F.glowSoft, x - w / 2 + 0.1, x + w / 2 - 0.1, this.y + 0.86, this.y + 0.92, z + 0.36);
  }
  /** Pot for foliage drawn by the vegetation system. */
  pot(x: number, z: number) {
    this.cyl(0x5a5650, x, 0, z, 0.3, POT_H, 12, 0.4);
    this.cyl(0x2a241c, x, POT_H, z, 0.36, 0.01, 12);
  }
  art(x: number, y: number, z: number, w: number, h: number) {
    this.box(0x2a2622, x, y - 0.06, z + 0.04, w + 0.12, h + 0.12, 0.08);
    const y0 = this.y + y;
    this.b.quad(this.F.art, [x - w / 2, y0, z + 0.09], [x + w / 2, y0, z + 0.09], [x + w / 2, y0 + h, z + 0.09], [x - w / 2, y0 + h, z + 0.09], [0, 0, 1, 1]);
  }
  /** Wayfinding totem. */
  totem(x: number, z: number) {
    this.box(0x34383c, x, 0, z, 0.8, 2.1, 0.15, 'b');
    this.b.shade({ glow: 0.35 }, () => wz(this.b, this.F.glowSoft, x - 0.3, x + 0.3, this.y + 0.9, this.y + 1.9, z + 0.085));
    for (let i = 0; i < 5; i++) wz(this.b, this.F.void, x - 0.22, x + 0.05 + (i % 3) * 0.08, this.y + 1.05 + i * 0.16, this.y + 1.1 + i * 0.16, z + 0.09);
  }
}

/** Pre-function foyer: open floor, columns, benches and wayfinding. */
function foyer(m: Room) {
  const { q, F, r, b } = m, cx = (q.x0 + q.x1) / 2, w = q.x1 - q.x0, d = q.z - q.back;
  m.shell(F.wallFoyer, F.backFoyer, F.floorFoyer, F.ceilFoyer);
  for (const s of [-0.28, 0.28]) m.cyl(0x9a968e, cx + s * w, 0, q.z - d * 0.55, 0.35, m.h, 12);
  // a lit feature panel and a hanging light line give the depth something to read against
  const fx = cx + (q.i % 2 ? 0.3 : -0.3) * w;
  b.shade({ glow: 0.35 }, () => wz(b, F.glowSoft, fx - 0.9, fx + 0.9, FLOOR + 0.8, FLOOR + 3.4, q.back + 0.04));
  b.shade({ glow: 0.5 }, () => bx(b, F.glowSoft, q.x0 + 1, LOW - 0.9, q.z - d * 0.4, q.x1 - 1, LOW - 0.84, q.z - d * 0.4 + 0.08, 't'));
  const kind = (q.i + q.hall) % 3;
  if (kind === 0) {
    m.counter(cx, q.back + 1.2, Math.min(4, w - 4), 0x5a4a3c, false);
    m.art(cx, 1.8, q.back, 3.2, 1.8);
  } else if (kind === 1) {
    for (const s of [-1, 1]) m.box(0x4a4440, cx + s * w * 0.25, 0, q.back + 0.6, 2.4, 0.45, 0.6, 'kb', true);
    m.totem(q.ex + q.ew + 0.9, q.z - 2.4);
  } else {
    // lift doors
    for (const s of [-1.3, 1.3]) {
      m.box(0x8a8c8c, cx + s, 0, q.back + 0.05, 1.5, 2.6, 0.1);
      m.box(0x2a2a2a, cx + s, 0, q.back + 0.1, 0.03, 2.6, 0.02);
      cb(b, F.glowSoft, cx + s, m.y + 2.8, q.back + 0.06, 0.4, 0.12, 0.05);
    }
    m.box(0x8a8478, cx, 0, q.back + 0.02, 6, 3.4, 0.04);
  }
  if (r() > 0.5) m.box(0x6a5a4a, q.x1 - 2.2, 0, q.z - 2.2, 2.0, 0.45, 0.6, 'b');
  // ceiling rafts
  for (let z = q.z - 1.5; z > q.back + 1; z -= 3) m.o(0x8a867e, (s) => bx(b, s, q.x0, LOW - 0.3, z - 0.3, q.x1, LOW, z + 0.3, 'lrt'));
}

function dining(m: Room) {
  const { q, F, r } = m, wood = pick(r, WOODS), seat = pick(r, CLOTH), top = pick(r, [0xd8d0c0, 0x5a3c28, 0x2e2a28]);
  m.shell(F.wallSlats, r() < 0.5 ? F.wallBar : F.wallSlats, F.floorWood, F.ceilDark);
  for (const [a, c] of m.wings()) m.row(a, c, 2.3, (x) => { m.table(x, q.z - 1.3, top, seat); m.pendant(x, q.z - 1.3, 2.4); });
  const mid = (q.z - q.ed + q.back) / 2 + 0.3;
  if (q.z - q.ed - q.back > 3.5) m.row(q.x0 + 0.8, q.x1 - 0.8, 2.6, (x, i) => { m.table(x, mid, top, seat); if (i % 2 === 0) m.pendant(x, mid, 2.2); });
  m.counter((q.x0 + q.x1) / 2, q.back + 1.1, (q.x1 - q.x0) * 0.6, wood);
  // timber ceiling rafts
  for (let z = q.z - 1; z > q.back + 0.5; z -= 1.6) bx(m.b, F.ceilDark, q.x0, LOW - 0.35, z - 0.08, q.x1, LOW, z + 0.08, 'lrt');
}

function boutique(m: Room) {
  const { q, F, r } = m, acc = pick(r, GOODS);
  m.shell(F.wallShelf, F.wallShelf, F.floorPale, F.ceilStrip);
  for (const [a, c] of m.wings()) m.row(a, c, 1.7, (x, i) => {
    if (i % 2 === 0) {
      // display vitrine
      m.box(0x3a3430, x, 0, q.z - 1.0, 0.6, 1.0, 0.6, 'b');
      m.box(pick(r, GOODS), x, 1.0, q.z - 1.0, 0.25, 0.22, 0.15, 'b');
      m.box(0x6e6252, x, 1.5, q.z - 1.0, 0.62, 0.04, 0.62, '');
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0x6e6252, x + u * 0.29, 1.0, q.z - 1.0 + v * 0.29, 0.025, 0.5, 0.025, 'tb');
    } else {
      const h = 0.5 + r() * 0.6;
      m.box(0xd8d2c8, x, 0, q.z - 1.1, 0.7, h, 0.7);
      m.box(pick(r, GOODS), x, h, q.z - 1.1, 0.4, 0.3, 0.2, 'b');
    }
  });
  const mid = (q.z - q.ed + q.back) / 2;
  m.row(q.x0 + 1, q.x1 - 1, 3.4, (x, i) => {
    if (i % 2) {
      // clothes rail
      m.box(0x8a7a60, x, 1.55, mid, 1.8, 0.04, 0.04, '');
      for (const s of [-0.9, 0.9]) m.box(0x8a7a60, x + s, 0, mid, 0.04, 1.55, 0.04, 'ktb');
      for (let k = 0; k < 7; k++) m.box(pick(r, GOODS), x - 0.7 + k * 0.23, 0.6 + r() * 0.3, mid, 0.08, 0.75, 0.5, 'b', true);
    } else {
      m.counter(x, mid, 1.8, acc, false);
      for (let k = -1; k <= 1; k++) m.box(pick(r, GOODS), x + k * 0.55, 1.06, mid, 0.3, 0.25, 0.18, 'b');
    }
  });
  const cx = (q.x0 + q.x1) / 2;
  m.box(0xc8c0b4, cx, 0.6, q.back + 0.05, 3.6, 3.2, 0.1);
  m.art(cx, 1.3, q.back + 0.1, 2.6, 1.8);
}

function lounge(m: Room) {
  const { q, F, r } = m, c1 = pick(r, CLOTH), c2 = pick(r, CLOTH), wood = pick(r, WOODS);
  m.shell(F.wallDark, F.wallBar, F.floorWood, F.ceilDark);
  for (const [a, c] of m.wings()) m.row(a, c, 3.2, (x) => {
    m.sofa(x, q.z - 2.0, Math.min(2.2, c - a), c1);
    m.cyl(wood, x, 0, q.z - 1.0, 0.45, 0.45);
    cb(m.b, F.glowWarm, x, m.y + 0.45, q.z - 1.0, 0.16, 0.2, 0.16);
    m.pendant(x, q.z - 1.4, 1.8, F.glowWarm, 0.3);
  });
  const cx = (q.x0 + q.x1) / 2, w = (q.x1 - q.x0) * 0.7;
  m.counter(cx, q.back + 1.4, w, wood);
  m.row(cx - w / 2, cx + w / 2, 1.1, (x) => { m.cyl(c2, x, 0.7, q.back + 2.2, 0.2, 0.08, 6); m.box(0x8a7a60, x, 0, q.back + 2.2, 0.05, 0.7, 0.05, 'ktb'); });
  for (let y = 1.1; y < 3; y += 0.5) m.box(wood, cx, y, q.back + 0.15, w, 0.04, 0.3, 'k');
}

function lobby(m: Room) {
  const { q, F, r, b } = m, c = pick(r, CLOTH), cx = (q.x0 + q.x1) / 2;
  if (q.hall === 1) {
    // dim casino vestibule
    m.shell(F.wallDark, F.wallGallery, F.floorPale, F.ceilDark);
    for (const s of [-0.3, 0.3]) m.cyl(0x6a645c, cx + s * (q.x1 - q.x0), 0, q.back + 2.5, 0.4, m.h, 10);
    return;
  }
  m.shell(F.wallStone, F.wallGallery, F.floorPale, F.ceil);
  m.counter(cx, q.back + 1.3, Math.min(5, q.x1 - q.x0 - 3), 0x4a3a2c);
  for (const [a, e] of m.wings()) {
    const x = (a + e) / 2;
    if (e - a > 2.4) { m.sofa(x, q.z - 2.2, 2.2, c); m.box(0x3a3028, x, 0, q.z - 1.1, 1.2, 0.4, 0.6); }
  }
  m.art(cx, 1.7, q.back, 3.4, 2.0);
  // chandelier cluster
  const z = (q.z - q.ed + q.back) / 2;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = 0.3 + (i / 9) * 1.3;
    m.pendant(cx + Math.cos(a) * d, z + Math.sin(a) * d * 0.7, 0.8 + (1 - i / 9) * 0.9, F.glowWarm, 0.12);
  }
  // cove
  bx(b, F.glowSoft, q.x0 + 0.5, LOW - 0.5, q.back + 0.3, q.x1 - 0.5, LOW - 0.44, q.back + 0.4, 'kt');
}

/** Light level and lamp colour of a room. */
export const roomLight = (q: Bay) => ({ glow: q.ground === 'lobby' ? (q.hall === 1 ? 0.7 : 1.1) : q.ground === 'foyer' ? 0.55 + 0.4 * ((q.r * 7.7) % 1) : 0.6 + 0.5 * ((q.r * 7.7) % 1), phase: Math.floor(q.r * 40) / 10 });

export function groundRoom(b: MeshBuilder, F: FrontMats, q: Bay) {
  const m = new Room(b, F, q, rng(`room${q.hall}-${q.i}`), FLOOR, LOW - FLOOR);
  const fn = { dining, boutique, lounge, lobby, foyer, louvre: lobby, lightbox: lobby }[q.ground];
  b.shade(roomLight(q), () => { fn(m); for (const [x, z] of potsOf(q)) m.pot(x, z); });
}

/** Rooms behind the promenade glazing: dim restaurants to the south, boutiques and brighter restaurants to the north. */
export function promenadeRoom(b: MeshBuilder, F: FrontMats, q: Bay, [l0, r0, r1, l1]: P2[], open: [boolean, boolean]) {
  const r = rng(`prom${q.i}`), m = new Room(b, F, q, r, FLOOR, 4.7), cx = q.w / 2;
  // The shell follows the wedge between neighbouring modules; the corners are in the bay frame.
  const shell = (wall: Surface, back: Surface, floor: Surface, ceil: Surface) => {
    const mid: P2 = [(l0[0] + r1[0]) / 2, (l0[1] + r1[1]) / 2], top = FLOOR + 4.7;
    const side = (s: Surface, a: P2, c: P2) => wallUV(b, s, a, c, FLOOR, top, [mid[0] - (a[0] + c[0]) / 2, 0, mid[1] - (a[1] + c[1]) / 2], 0, undefined, 0, 4.7);
    if (!open[0]) side(wall, l0, l1);
    if (!open[1]) side(wall, r0, r1);
    side(back, l1, r1);
    b.cap(floor, [l0, r0, r1, l1], FLOOR + 0.01);
    b.cap(ceil, [l0, r0, r1, l1], top, true);
  };
  const phase = Math.floor(r() * 40) / 10, zb = Math.max(l1[1], r1[1]) + 0.1;
  if (q.ground === 'boutique') {
    // Five fit-outs, each at its own brightness.
    const kind = (q.i * 3 + Math.floor(q.i / 5)) % 5, level = [1.7, 0.9, 1.35, 0.6, 1.5, 1.1][(q.i * 7) % 6] * (0.9 + 0.2 * r());
    b.shade({ glow: level, phase }, () => {
      const acc = pick(r, GOODS);
      if (kind === 0) {
        // lit shelving and plinths
        shell(F.wallBright, F.wallBright, F.floorPale, F.ceilStrip);
        m.row(q.x0 + 0.8, q.x1 - 0.8, 2.2, (x, i) => {
          const h = i % 2 ? 0.8 : 1.1;
          m.box(0xd8d4cc, x, 0, -1.4, 0.9, h, 0.6, 'b');
          m.box(pick(r, GOODS), x, h, -1.4, 0.4, 0.3, 0.22, 'b');
        });
        m.counter(cx, zb + 2.2, 2.6, acc, false);
        for (const x of [q.x0 + 1.6, q.x1 - 1.6]) {
          wz(b, F.wallBright, x - 0.9, x + 0.9, FLOOR, FLOOR + 3.2, -3.4, 1, FLOOR);
          for (const s of [-1, 1]) wx(b, F.wallBright, -3.8, -3.4, FLOOR, FLOOR + 3.2, x + s * 0.9, s, FLOOR);
        }
      } else if (kind === 1) {
        // fashion: clothes rails around a central table
        shell(F.wallPale, F.wallPale, F.floorPale, F.ceil);
        for (const [x, z] of [[q.x0 + 1.5, -2.6], [q.x1 - 1.5, -3.4], [cx, zb + 0.8]]) {
          m.box(0x6e6252, x, 1.6, z, 2.0, 0.04, 0.04, '');
          for (const s of [-1, 1]) m.box(0x6e6252, x + s, 0, z, 0.04, 1.6, 0.04, 'tb');
          for (let k = 0; k < 8; k++) { const len = 0.7 + r() * 0.5; m.box(pick(r, GOODS), x - 0.85 + k * 0.24, 1.55 - len, z, 0.1, len, 0.5, 'b', true); }
        }
        m.box(0xc8c0b4, cx, 0, -1.5, 1.6, 0.8, 0.8, 'b');
        for (const s of [-0.4, 0.4]) m.box(pick(r, GOODS), cx + s, 0.8, -1.5, 0.4, 0.12, 0.3, 'b');
        m.art(cx, 2.2, zb, 2.6, 1.6);
      } else if (kind === 2) {
        // jeweller: dark room with a row of lit vitrines
        shell(F.wallDark, F.wallMid, F.floorCool, F.ceilDark);
        m.row(q.x0 + 0.6, q.x1 - 0.6, 1.8, (x) => {
          m.box(0x2e2a28, x, 0, -1.6, 0.7, 1.0, 0.6, 'b');
          b.shade({ glow: level * 0.6 }, () => cb(b, F.glowNeutral, x, FLOOR + 1.0, -1.6, 0.6, 0.03, 0.5));
          m.box(0x8a7a60, x, 1.5, -1.6, 0.7, 0.05, 0.6, '');
          for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0x8a7a60, x + u * 0.33, 1.0, -1.6 + v * 0.28, 0.025, 0.5, 0.025, 'tb');
          m.pendant(x, -1.6, 2.2, F.glowNeutral, 0.12);
        });
        m.counter(cx, -4.2, q.w * 0.5, 0x3a3430);
      } else if (kind === 3) {
        // timber-lined salon with a lounge
        shell(F.wallSlats, F.wallShelf, F.floorWood, F.ceil);
        m.sofa(cx, -3.2, 2.4, pick(r, CLOTH));
        m.cyl(0xd0c8bc, cx, 0, -1.9, 0.6, 0.45, 12);
        for (const s of [-1, 1]) { const h = 0.9 + r() * 0.4; m.cyl(0x8a7a68, cx + s * 2.2, 0, -1.3, 0.35, h, 10); m.box(acc, cx + s * 2.2, h, -1.3, 0.3, 0.3, 0.2, 'b'); }
        m.pendant(cx, -2.2, 1.6, F.glowWarm, 0.4);
      } else {
        // gallery-like store: one feature screen and stepped displays
        shell(F.wallMid, F.wallPale, F.floorCool, F.ceilStrip);
        const x = r() < 0.5 ? q.x0 + 1.8 : q.x1 - 1.8, o = x < cx ? 1 : -1;
        m.box(0xbcb8b0, x, 0, -2.2, 2.4, 3.4, 0.3, 'b');
        m.art(x, 0.9, -2.05, 1.8, 2.0);
        for (let k = 0; k < 3; k++) { m.box(0xd8d4cc, x + o * (2.2 + k * 0.8), 0, -1.6 - k * 0.9, 0.7, 0.5 + k * 0.35, 0.7, 'b'); m.box(pick(r, GOODS), x + o * (2.2 + k * 0.8), 0.5 + k * 0.35, -1.6 - k * 0.9, 0.35, 0.3, 0.2, 'b'); }
        m.counter(cx, zb + 1.2, 2.4, acc);
      }
      b.detail('high', (d) => {
        const k = new Room(d, F, q, r, FLOOR, 4.7);
        for (const s of [-1, 1]) for (let y = 0.8; y < 3; y += 0.55) k.box(0x8a847a, cx + s * 2.3, y, zb + 0.2, 1.4, 0.04, 0.4, 'k');
      }, { light: 'none' });
    });
    return;
  }
  const south = q.i < 32, unit = Math.floor(q.i / 3), v = ((unit * 0.618) % 1);
  m.cool = true;
  b.shade({ glow: south ? 0.2 + 0.45 * v * v : 1.2 + 0.5 * v, phase }, () => {
    if (south) {
      const seat = [0x4a4c50, 0x6a6c68, 0x3c4248, 0x7a766e][unit % 4];
      shell(F.wallCool, F.wallCool, F.floorCool, F.ceilCool);
      m.row(q.x0 + 0.4, q.x1 - 0.4, 2.4, (x, i) => {
        m.table(x, -1.5, 0xd8d8d4, seat);
        if ((i + q.i) % 2) m.table(x, -4, 0x8a8884, seat);
        b.shade({ glow: 1.6 }, () => m.pendant(x, (i + q.i) % 2 ? -4 : -1.5, 2.2, F.glowNeutral, 0.18));
      });
      m.counter(cx, zb + 1.1, q.w * 0.6, 0x4a4a4c, false);
      // lit shelves of a back bar
      if (q.i < 12 || q.i >= 15) b.shade({ glow: 0.4 + 0.6 * v }, () => {
        for (const y of [1.5, 1.95, 2.4]) wz(b, F.glowNeutral, cx - q.w * 0.25, cx + q.w * 0.25, FLOOR + y, FLOOR + y + 0.1, zb + 0.05);
      });
      // a cross screen in each restaurant catches light for views along the walk
      if (q.i % 3 === 1) {
        m.box(0x5c5c5a, cx, 0, -4.6, 0.2, 3.0, 3.0, 'b');
        b.shade({ glow: 0.9 }, () => cb(b, F.glowNeutral, cx, FLOOR + 2.6, -4.6, 0.24, 0.12, 2.6, 'tb'));
      }
      // The blue strip shows in one restaurant only.
      if (q.i >= 12 && q.i < 15) b.shade({ glow: 1 }, () => {
        wz(b, F.glowBlue, Math.max(q.x0, l1[0]) + 0.1, Math.min(q.x1, r1[0]) - 0.1, FLOOR + 2.6, FLOOR + 2.9, zb + 0.05);
        cb(b, F.glowBlue, cx, FLOOR + 2.6, -3.2, 0.12, 0.3, 3.6, '');
      });
    } else {
      // northern restaurants: rows of tables in front of a banquette
      const seat = pick(r, CLOTH);
      shell(F.wallDine, v < 0.4 ? F.wallBar : F.wallBright, F.floorCool, F.ceilDine);
      m.box(seat, cx, 0, -5.4, q.w - 2, 0.45, 0.6, 'b', true);
      m.box(seat, cx, 0.45, -5.65, q.w - 2, 0.6, 0.15, 'b', true);
      m.row(q.x0 + 0.6, q.x1 - 0.6, 2.3, (x, i) => { m.table(x, -1.4, 0xd8d0c0, seat); m.table(x, -3.8, 0x6a5040, seat); m.pendant(x, i % 2 ? -3.8 : -1.4, 2.1, F.glowNeutral, 0.22); });
      m.box(0x5a5652, q.x0 + 1, 0, -4.8, 0.25, 2.6, 1.6, 'b');
    }
  });
}

/** Upper storeys between y0 and y1. */
export function upperRooms(b: MeshBuilder, F: FrontMats, q: Bay, y0: number, y1: number, levels: number) {
  const r = rng(`up${q.hall}-${q.i}`), h = (y1 - y0) / levels, cx = (q.x0 + q.x1) / 2, w = q.x1 - q.x0;
  for (let l = 0; l < levels; l++) {
    // Whole runs of a storey switch together, and lit rooms vary widely.
    const y = y0 + l * h, run = Math.sin(Math.floor((q.i + l) / 2) * 12.9 + q.hall * 7.1 + l * 3.3) * 0.5 + 0.5, on = run > 0.35;
    const v = r();
    const m = new Room(b, F, q, r, y, h - 0.3);
    b.shade({ glow: on ? 0.35 + 0.9 * v * v : 0.08, phase: Math.floor(r() * 40) / 10 }, () => {
      m.shell(F.wallUp, F.wallGallery, F.floorPale, F.ceil);
      if (l) { wy(b, F.ceil, q.x0, q.x1, q.back, q.z, y - 0.3, -1); }
      if (!on) return;
      const d = q.z - q.back, z = q.z - d * 0.45;
      // columns and a few pieces of furniture
      for (const s of [-0.25, 0.25]) m.cyl(0xc8c0b4, cx + s * w, 0, z - 0.8, 0.3, h - 0.3, 8);
      const c = pick(r, CLOTH);
      if (r() < 0.5) m.row(q.x0 + 1, q.x1 - 1, 3.5, (x) => m.table(x, q.z - 1.6, 0xcfc6b8, c));
      else m.row(q.x0 + 1, q.x1 - 1, 4, (x) => { m.sofa(x, q.z - 2.4, 2.2, c); m.box(0x3a3028, x, 0, q.z - 1.3, 1.2, 0.4, 0.6); });
      if (r() < 0.55) {
        const drop = 1 + r() * 3, a = q.x0 + r() * w * 0.4;
        wz(b, F.blind, a, Math.min(q.x1, a + 4 + r() * 3), y + h - 0.3 - drop, y + h - 0.3, q.z - 0.25);
      }
    });
  }
}

/** Double-height atrium behind a portal. */
export function atrium(b: MeshBuilder, F: FrontMats, q: Bay, top: number) {
  const r = rng(`atrium${q.hall}-${q.i}`), cx = (q.x0 + q.x1) / 2, w = q.x1 - q.x0, h = top - FLOOR;
  const m = new Room(b, F, q, r, FLOOR, h);
  b.shade({ glow: 1.1, phase: Math.floor(q.r * 40) / 10 }, () => {
    m.shell(F.wallUp, F.wallUp, F.floorPale, F.ceilStrip);
    wz(b, F.wallGallery, q.x0, q.x1, FLOOR, FLOOR + 5, q.back + 0.03, 1, FLOOR);
    // feature wall of lit fins
    for (let i = 0; i < 9; i++) {
      const x = cx + (i - 4) * (w / 12), len = 5 + 3 * Math.sin((i / 8) * Math.PI);
      cb(b, F.glowSoft, x, 8, q.back + 0.1, 0.12, len, 0.15);
    }
    // mezzanine balcony
    const y = 7.2, e = q.back + 2.2;
    m.o(0xc8c0b4, (s) => bx(b, s, q.x0, y - 0.5, q.back, q.x1, y, e, 'klr'));
    wz(b, F.glowSoft, q.x0, q.x1, y - 0.56, y - 0.5, e - 0.05);
    m.box(0x8a7a60, cx, y - FLOOR + 1.05, e, w, 0.06, 0.06, 'lr');
    for (let x = q.x0 + 0.5; x < q.x1; x += 1.5) m.box(0x8a7a60, x, y - FLOOR, e, 0.05, 1.05, 0.05, 'ktb');
    m.counter(cx, q.back + 1.0, Math.min(4.5, w - 3), 0x4a3a2c);
    for (const [x, z] of potsOf(q)) m.pot(x, z);
    for (const s of [-1, 1]) {
      m.cyl(0xcfc8bc, cx + s * (w / 2 - 1.2), 0, q.z - q.ed - 0.6, 0.4, h, 10);
    }
    // hanging light sculpture
    const z = (q.z + e) / 2;
    for (let i = 0; i < 24; i++) {
      const a = i * 0.7, d = 1.8 - i * 0.05, yy = top - 3 - i * 0.3;
      b.ellipsoid(F.glowWarm, [cx + Math.cos(a) * d, yy, z + Math.sin(a) * d * 0.6], [0.13, 0.22, 0.13], 6, 4);
    }
  });
}

/** One open parking deck. */
export function deck(b: MeshBuilder, F: FrontMats, q: Bay, y: number, h: number, k: number, x0: number, x1: number) {
  const r = rng(`deck${q.i}-${k}`);
  const lv = [0.9, 0.25, 1.1, 0.5, 0.12][(k + (q.i > 3 ? 2 : 0)) % 5];
  b.shade({ glow: lv, phase: k * 0.7 }, () => {
    wz(b, F.wallDeck, x0, x1, y, y + h, q.back, 1, y);
    wy(b, F.floorDeck, x0, x1, q.back, q.z, y);
    wy(b, F.ceilDeck, x0, x1, q.back, q.z, y + h, -1);
    b.shade({ tint: hexTint(0x8a8884) }, () => {
      cb(b, F.obj, (x0 + x1) / 2, y, q.z - 3, 0.7, h, 0.7, 'ktb');
      bx(b, F.obj, x0, y + h - 0.5, q.z - 3.3, x1, y + h, q.z - 2.7, 'lrt');
    });
    for (let x = x0 + 1.6; x < x1 - 1.2; x += 2.8) {
      if (r() < 0.55) continue;
      b.shade({ tint: hexTint(pick(r, [0x30343a, 0xb0b0b0, 0x6a6e74, 0x5a2020])) }, () => {
        cb(b, F.obj, x, y + 0.2, q.z - 5.8, 1.8, 0.75, 4.2);
        cb(b, F.obj, x, y + 0.95, q.z - 6, 1.5, 0.5, 2.2);
      });
    }
  });
}
