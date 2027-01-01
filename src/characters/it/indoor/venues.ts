/** The walkable venues whose visitors this layer dresses, and what each part of them is for. Node-safe. */
import * as DF from '../../../world/interiors/venues/flower-dome/frame';
import * as TF from '../../../world/interiors/venues/buddha-tooth/frame';
import * as TL from '../../../world/interiors/venues/buddha-tooth/layout';
import * as GF from '../../../world/interiors/venues/national-gallery/frame';
import * as GL from '../../../world/interiors/venues/national-gallery/layout';
import * as MF from '../../../world/interiors/venues/the-shoppes/frame';
import * as ML from '../../../world/interiors/venues/the-shoppes/layout';
import type { Venue } from './ids';

/**
 * What lies in front of someone standing in a venue.
 * `front` a shop window, `goods` things to handle, `rail` a balustrade, `hall` a tall space, `art` a painting,
 * `shelf` books, `desk` a service counter, `altar` the shrine, `niche` a side shrine, `bed` planting, `open` nothing in particular.
 */
export type Spot = 'front' | 'goods' | 'rail' | 'hall' | 'art' | 'shelf' | 'desk' | 'altar' | 'niche' | 'bed' | 'open';

interface Frame { x: number; z: number; h: number; base: number }
const FRAMES: Record<Venue, Frame> = {
  mall: { x: MF.OX, z: MF.OZ, h: MF.HEADING, base: MF.VOLUME?.floorY ?? 4 },
  museum: { x: GF.OX, z: GF.OZ, h: GF.HEADING, base: GF.baseFrom(() => 4) },
  temple: { x: TF.OX, z: TF.OZ, h: TF.HEADING, base: TF.VOLUME?.floorY ?? 4.3 },
  dome: { x: DF.OX, z: DF.OZ, h: 0, base: DF.VOLUME?.floorY ?? 4 },
};

export function toLocal(v: Venue, x: number, y: number, z: number): [number, number, number] {
  const f = FRAMES[v], c = Math.cos(f.h), s = Math.sin(f.h), a = x - f.x, b = z - f.z;
  return [a * c - b * s, y - f.base, a * s + b * c];
}
export function toWorld(v: Venue, x: number, y: number, z: number): [number, number, number] {
  const f = FRAMES[v], c = Math.cos(f.h), s = Math.sin(f.h);
  return [f.x + x * c + z * s, f.base + y, f.z - x * s + z * c];
}

const KIOSKS: [number, number][] = [[-3.6, 66.5], [3.2, 86], [-1.2, 93]];
const DIRECTORIES: [number, number, number][] = [[-1.5, ML.F0, 27.5], [7.6, ML.F0, 117.2], [-1.5, ML.F1, 24]];

/** What someone at a world position, facing `yaw`, is looking at. */
export function spotAt(v: Venue, X: number, Y: number, Z: number, yaw: number, group = ''): Spot {
  if (v === 'dome') return 'bed';
  const [x, y, z] = toLocal(v, X, Y, Z), h = yaw - FRAMES[v].h, dx = -Math.sin(h), dz = -Math.cos(h);
  switch (v) {
    case 'temple':
      if (z > TL.ZV) return x < -6 ? 'desk' : 'open';
      return Math.abs(dx) > 0.7 && Math.abs(x) > 6.5 ? 'niche' : z < -4 ? 'altar' : 'hall';
    case 'mall': {
      if (group.endsWith('-shops')) return 'goods';
      if (y < 2) {
        if (KIOSKS.some(([a, b]) => Math.hypot(a - x, b - z) < 2.6)) return 'goods';
        if (Math.hypot(x + 6.6, z - 121.6) < 2.6) return 'desk';
        if (Math.hypot(x - 4.5, z - 30) < 4.8) return 'art';
      } else if (ML.inVoid(x + dx * 1.3, z + dz * 1.3)) return 'rail';
      return Math.abs(x) > 8.6 && dx * Math.sign(x) > 0.5 ? 'front' : 'open';
    }
    case 'museum': {
      const zone = GL.zoneAt(x, y, z);
      if (zone === 'g1' || zone === 'g2') return 'art';
      if (zone === 'lib') { const r = Math.hypot(x - GL.LIB.x, z - GL.LIB.z); return r > 6.3 || (r > 3.5 && r < 4.2) ? 'shelf' : 'hall'; }
      if (zone === 'spine') return 'art';
      if (zone === 'corr') return 'open';
      if (zone === 'lobby' && GL.inBox(GL.VOID, x + dx * 0.8, z + dz * 0.8)) return 'rail';
      if (zone === 'atrium') {
        if ((y > -1 && Math.hypot(x + 25, z + 16.5) < 2.5) || (y < -1 && Math.hypot(x + 12.3, z - 2.1) < 1.5)) return 'desk';
        if (y > 8 && dz > 0.6) return 'rail';
        if (y > -1 && y < 2 && x < -20 && x > -22.5 && dx > 0.6) return 'rail';
        if (y < -1 && x < -17.5 && dx < -0.6 && (Math.abs(z + 10.5) < 1.5 || Math.abs(z - 3) < 1.5)) return 'art';
      }
      if (zone === 'court' && y > 8 && x > 5 && dx > 0.6) return 'rail';
      if (zone === 'court' && Math.hypot(x - 33.5, z + 5) < 3.2) return 'art';
      return 'hall';
    }
    default: { const never: never = v; return never; }
  }
}

/** Heading from a world position toward the centrepiece of the conservatory's flower field, and the metres to its edge, when standing around it. */
export function centrepiece(X: number, Z: number): [number, number] | null {
  const [x, , z] = toLocal('dome', X, 0, Z), dx = -70 - x, dz = -58 - z, d = Math.hypot(dx, dz);
  return d < 9.5 ? [Math.atan2(-dx, -dz), d - 5] : null;
}

/** Whether a world position lies in one of the museum's two painting galleries, where every place is laid out by hand. */
export function inGallery(v: Venue, X: number, Y: number, Z: number) {
  if (v !== 'museum') return false;
  const zone = GL.zoneAt(...toLocal(v, X, Y, Z));
  return zone === 'g1' || zone === 'g2';
}

/** A place where one more visitor, or a small party, may stand. World space. */
export interface Extra {
  x: number; y: number; z: number; yaw: number; n: number; spot: Spot;
  seat?: number; staff?: boolean;
  /** Kneels on a cushion; `bench` when a prayer bench stands in front. */
  kneel?: boolean; bench?: boolean;
  /** 0..1, the order in which places fill. */
  rank: number;
  /** Beside a walkway: where the walkway runs, and which side to look for a place on. */
  side?: [number, number];
}

/** Places the venues' own crowds leave thin. */
export function extras(v: Venue): Extra[] {
  const out: Extra[] = [], h0 = FRAMES[v].h;
  const add = (x: number, y: number, z: number, dx: number, dz: number, n: number, spot: Spot, o: Partial<Extra> = {}) => {
    const [X, Y, Z] = toWorld(v, x, y, z), k = out.length;
    out.push({ x: X, y: Y, z: Z, yaw: h0 + Math.atan2(-dx, -dz), n, spot, rank: (k * 0.618034 + 0.13) % 1, ...o });
  };
  if (v === 'museum') {
    // In front of each hung work of the two galleries.
    const room = (B: GL.Box2, door: number, north: boolean, dark: boolean) => {
      const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, W = B.x1 - B.x0, D = B.z1 - B.z0;
      let k = dark ? 3 : 0;
      const walls: [number, number, number, number, number, number, boolean][] = [[cx, B.z0, 1, 0, 0, W, north], [cx, B.z1, -1, 0, 0, W, !north], [B.x0, cz, 0, -1, 1, D, false], [B.x1, cz, 0, 1, -1, D, false]];
      for (const [wx, wz, ax, az, nx, len, gap] of walls) {
        const cnt = Math.floor(len / 4), p = len / cnt, nz = nx ? 0 : ax;
        for (let i = 0; i < cnt; i++) {
          const u = -len / 2 + (i + 0.5) * p, x = wx + ax * u, z = wz + az * u;
          if (gap && Math.abs(x - door) < 1.6 + 1.8) continue;
          k++;
          const d = 1.7 + (k % 4) * 0.35, side = ((k * 7) % 5 - 2) * 0.25;
          add(x + nx * d + ax * side, GL.F0, z + nz * d + az * side, -nx, -nz, k % 4 === 1 || k % 9 === 2 ? 2 : 1, 'art');
        }
      }
      add(B.x0 + 6.5 + 2.1, GL.F0, cz - 0.6, -1, 0.1, 2, 'art', { rank: 0.05 });
      add(B.x0 + 15.5 + 2.3, GL.F0, cz + 0.4, -1, -0.1, 1, 'art');
      add(B.x0 + 11, GL.F0, cz + 0.8, 1, 0, 1, 'art', { seat: 0.42, rank: 0.1 });
    };
    room(GL.G1, GL.D_G1.x, true, false); room(GL.G2, GL.D_G2.x, false, true);
    // Readers at the free chairs of the library, and browsers at its shelves.
    const lib = (r: number, a: number, out: number, n: number, spot: Spot, o: Partial<Extra> = {}, y = GL.F1) =>
      add(GL.LIB.x + Math.cos(a) * r, y, GL.LIB.z + Math.sin(a) * r, Math.cos(a) * out, Math.sin(a) * out, n, spot, o);
    for (let q = 0; q < 4; q++) {
      const a0 = (q / 4) * Math.PI * 2 + 0.28, a1 = ((q + 1) / 4) * Math.PI * 2 - 0.28;
      for (let i = 0; i < 3; i++) lib(3.85, a0 + ((a1 - a0) * (i + 0.5)) / 3, -1, 1, 'shelf', { seat: 0.47, rank: 0.3 + ((q * 5 + i * 3) % 7) / 8 });
    }
    for (const i of [3, 7, 11, 13]) lib(6.7, (i / 16) * Math.PI * 2, 1, 1, 'shelf', { rank: 0.2 + i / 30 });
    lib(4.75, 1.2, -1, 1, 'hall'); lib(4.8, 5.2, -1, 1, 'hall'); lib(6.0, 2.4, -1, 1, 'hall', {}, GL.F1 + GL.LIB.mezz);
    // Under the canopy and in the courtyard.
    add(-16.8, GL.FB, -3.8, -0.5, 1, 2, 'hall'); add(-12.4, GL.FB, -8.6, -1, -0.4, 1, 'hall'); add(-18.0, GL.FB, 3.2, -1, 0, 2, 'art');
    add(-16.2, GL.FB, 0.4, -1, -0.4, 2, 'hall');
    add(-25.8, GL.F0, -9, 1, 0.2, 2, 'hall'); add(-20.9, GL.F0, 0, 1, 0, 1, 'rail'); add(-20.9, GL.F0, -12.5, 1, 0, 2, 'rail');
    add(-22.6, GL.F1, GL.B1.z1 - 0.6, 0, 1, 1, 'rail'); add(-16.5, GL.F1, GL.B1.z1 - 0.6, 0, 1, 2, 'rail');
    add(28, GL.F0, -11.5, -0.3, -1, 2, 'hall'); add(33.8, GL.F0, -2.6, -0.1, -1, 2, 'art'); add(24, GL.F0, -11.4, 0.2, -1, 1, 'hall'); add(32, GL.F0, -0.5, -1, -0.3, 1, 'hall');
    add(30.3, GL.F0, -10.5, 0, 1, 1, 'hall', { seat: 0.45 });
    add(-37, GL.F1, -4.2, 0.2, 1, 1, 'open'); add(-43, GL.F1, -7.0, -0.2, -1, 1, 'open');
    add(-65, GL.F1, 21.8, 0.3, -1, 2, 'hall'); add(-59.4, GL.F1, 20.2, -1, -0.5, 1, 'rail'); add(-69.8, GL.F1, 21.5, 1, -0.5, 1, 'hall');
  } else if (v === 'temple') {
    // Worshippers on the bowing cushions, and visitors along the side shrines.
    const { ROWS } = TL;
    add(0, 0.18, TL.OFFER.z1 + 1.35, 0, -1, 1, 'altar', { kneel: true, rank: 0 });
    add(-0.75, 0.18, 7.6, 0, -1, 1, 'altar', { kneel: true, rank: 0.1 }); add(0.75, 0.18, 7.6, 0, -1, 1, 'altar', { kneel: true, rank: 0.3 });
    for (let i = 0; i < ROWS.n; i++) for (const s of [-1, 1]) for (let k = 0; k < ROWS.seats; k++)
      add(TL.seatX(s, k), 0.11, ROWS.z0 + i * ROWS.step + 0.72, 0, -1, 1, 'altar', { kneel: true, bench: true, rank: 0.66 + ((i * 7 + k * 3 + s + 1) % 11) / 12 });
    add(-1.3, 0, -9.6, 0.15, -1, 1, 'altar', { rank: 0.05 }); add(0.9, 0, -9.9, -0.1, -1, 1, 'altar', { rank: 0.15 });
    add(7.85, 0, -8, 1, 0, 1, 'niche'); add(-7.85, 0, -9.5, -1, 0, 1, 'niche'); add(7.85, 0, -3.5, 1, 0.1, 1, 'niche'); add(-7.85, 0, 0.2, -1, 0, 1, 'niche');
    add(5.4, 0, 7.6, -0.2, -1, 2, 'hall', { rank: 0.2 }); add(-4.4, 0, 7.2, 0.3, -1, 1, 'hall');
    add(-8.6, 0, 14.4, 1, 0, 1, 'desk', { staff: true, rank: 0 }); add(-6.9, 0, 14.6, -1, 0, 1, 'desk', { rank: 0.2 });
  } else if (v === 'mall') {
    let k = 0;
    for (const s of ML.SLOTS) {
      k++;
      if (s.open) continue;
      const z = (s.z0 + s.z1) / 2 + ((k * 13) % 7 - 3) * 0.5;
      if (s.level && s.side < 0 && [32, 45, 64, 97, 104, 106, 108].some((q) => Math.abs(q - z) < 2.2)) continue;
      if (!s.level && s.side > 0 && z < 24) continue;
      add(s.x - s.side * 1.1, s.y, z - 1.2, s.side, 0, k % 3 ? 2 : 1, 'front');
      if (s.z1 - s.z0 > 8) add(s.x - s.side * 1.0, s.y, z + 1.8, s.side, 0.1, 1, 'front');
    }
    for (const [a, b] of KIOSKS) { add(a - 0.4, ML.F0, b - 1.3, 0, 1, 1, 'goods'); add(a + 1.75, ML.F0, b - 0.3, -1, 0, 1, 'goods'); add(a + 0.5, ML.F0, b + 1.35, 0, -1, 1, 'goods'); }
    for (const d of ML.VOIDS) for (let z = d.z0 + 4, i = 0; z < d.z1 - 4; z += 3.5, i++) {
      if ([52, 66, 86, 88].some((q) => Math.abs(q - z) < 2.2)) continue;
      const right = i % 2 === 1;
      add(right ? ML.voidV(d, z) + 0.6 : ML.voidC(d, z) - 0.6, ML.F1, z, right ? -1 : 1, 0, i % 3 ? 1 : 2, 'rail');
    }
    for (const [x, y, z] of DIRECTORIES) add(x + 0.1, y, z + 1.1, 0, -1, 1, 'front');
    add(5.6, ML.F0, 33.2, -0.3, -1, 2, 'art');
    add(-6.1, ML.F0, 121.6, 1, 0, 1, 'desk', { staff: true, rank: 0 });
  }
  return out;
}
