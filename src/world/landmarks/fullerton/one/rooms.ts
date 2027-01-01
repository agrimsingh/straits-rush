// Furnished rooms behind clear glass, their shopfronts and the instanced furniture sets.
import type { Surface } from '../../_kit/kit';
import { curtain, spill, type Ctx } from './facade';
import { L, hash, lerp, type Room, type Side } from './layout';
import { DOWN, at, face, type Face, type Mesh, type P } from './mesh';

/** Outward-facing frame of one side of a room. */
export function sideFace(r: Room, s: Side): Face {
  switch (s) {
    case 'e': return face([r.s0, r.o1], [r.s1, r.o1]);
    case 'w': return face([r.s1, r.o0], [r.s0, r.o0]);
    case 'n': return face([r.s1, r.o1], [r.s1, r.o0]);
    case 's': return face([r.s0, r.o0], [r.s0, r.o1]);
  }
}
export const SIDES: Side[] = ['w', 'e', 's', 'n'];
export const SIGN_Y = 3.12;

export function shopfront(c: Ctx, r: Room, i: number) {
  const { m, M } = c;
  for (const s of r.open) {
    const f0 = sideFace(r, s), f = { ...f0, u0: f0.o[0] + f0.o[1] };
    if (!m.near) {
      m.with({ glow: r.lit, phase: i * 0.37 }, () => m.rect(M.glassLow, f, 0, f.L, 0, L.ceil));
      continue;
    }
    const main = s === r.open[0], n = Math.max(1, Math.round(f.L / 2.6)), door = Math.floor(n / 2);
    curtain(c, f, 0, f.L, L.floor, L.ceil, {
      bay: 2.6, row: 1.4, grid: 0, depth: 0.14, glass: M.clear,
      pane: (k, j) => (j === 0 && k !== door && (k + i) % 4 === 3 && r.kind !== 3 ? M.spandrel : M.clear),
    });
    const w = f.L / n, a = door * w, mid = a + w / 2;
    // Double door with pulls.
    m.fbox(M.dark, f, mid - 0.03, mid + 0.03, 0.05, 2.8, 0, 0.06, 'btd');
    for (const k of [-1, 1]) m.fbox(M.steel, f, mid + k * 0.14 - 0.02, mid + k * 0.14 + 0.02, 0.9, 1.6, 0.04, 0.12, 'b');
    m.fbox(M.dark, f, a, a + w, 0.05, 0.2, 0, 0.05, 'bd');
    m.fbox(M.stone, f, 0, f.L, -1, 0.08, -0.1, 0.2, 'bd');
    if (main && r.sign !== undefined) {
      const sw = Math.min(5.2, f.L - 1);
      m.fbox(M.signs[i % 4], f, f.L / 2 - sw / 2, f.L / 2 + sw / 2, SIGN_Y - 0.3, SIGN_Y + 0.3, 0.16, 0.26, '');
    }
    spill(c, f, 0.5, f.L - 0.5, 0.4, 3.0, 1.15 * r.lit, 2.8);
  }
  if (m.near) interior(c, r, i);
}

/** Shell and furnishing of a room. */
export function interior(c: Ctx, r: Room, i: number) {
  const { m, M } = c;
  const y = r.y ?? L.floor, h = r.h ?? L.ceil - L.floor, top = y + h;
  const upper = r.y !== undefined, ceil = upper ? M.upCeil : M.inCeil;
  const wall = upper ? M.upWall : M.inWalls[r.kind], seat = M.inSeat[(r.kind + (i >> 2)) % 4];
  const f = sideFace(r, r.open[0]);
  const D = r.open[0] === 'w' || r.open[0] === 'e' ? r.o1 - r.o0 : r.s1 - r.s0, Wd = f.L;
  const B = (s: Surface, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = 'd') => m.fbox(s, f, u0, u1, y + y0, y + y1, -d1, -d0, skip);
  m.with({ glow: r.lit, phase: r.y ?? 0 }, () => {
    m.floor(r.kind === 3 || r.kind === 2 ? M.inTile : M.inFloor, r.s0, r.s1, r.o0, r.o1, y);
    m.floor(ceil, r.s0, r.s1, r.o0, r.o1, top, true);
    for (const s of SIDES) if (!r.open.includes(s)) {
      const g = sideFace(r, s);
      m.rect(wall, g, 0, g.L, y, top, 0, true);
      m.rect(M.inWood, g, 0, g.L, y, y + 0.9, -0.02, true);
    }
    // Ceiling beams and a dropped bulkhead along the glass.
    B(ceil, 0, Wd, h - 0.35, h, 0.05, 0.7, 'ft');
    for (let u = 2.5; u < Wd - 1; u += 3.2) B(r.kind % 2 ? M.inWood : upper ? M.inDark : ceil, u - 0.12, u + 0.12, h - 0.25, h, 0.7, D, 'fbt');
    B(M.inLamp, 0.4, Wd - 0.4, h - 0.06, h - 0.02, D - 0.5, D - 0.42, 't');
    if (upper) for (let u = 1.2; u < Wd - 1; u += 2.4) m.quad(M.inLamp, at(f, u, top - 0.02, -1.1), at(f, u + 0.12, top - 0.02, -1.1), at(f, u + 0.12, top - 0.02, -(D - 1)), at(f, u, top - 0.02, -(D - 1)), DOWN);

    // Back wall: bar or retail shelving.
    const bw = Math.min(Wd - 2, 8), b0 = (Wd - bw) / 2 + (hash(i) - 0.5) * (Wd - bw - 1.5), b1 = b0 + bw;
    B(M.inDark, b0 - 0.1, b1 + 0.1, 1.0, 2.75, D - 0.3, D, 'b');
    m.rect(M.inShelf, f, b0, b1, y + 1.15, y + 2.6, -(D - 0.32));
    B(M.inLamp, b0, b1, 2.62, 2.68, D - 0.4, D - 0.3, 'bt');
    const retail = r.kind === 1 && r.sign === 5;
    if (retail) {
      for (let u = 1.5; u < Wd - 2; u += 2.8) for (const d of [2.6, 5.0]) {
        B(M.inTop, u, u + 1.4, 0, 0.75, d, d + 0.8);
        B(seat, u + 0.2, u + 0.7, 0.75, 1.05, d + 0.2, d + 0.6);
        B(M.inWood, u + 0.85, u + 1.25, 0.75, 0.95, d + 0.25, d + 0.6);
      }
      for (const u of [0.05, Wd - 0.5]) { B(M.inWood, u, u + 0.45, 0, 2.2, 1.5, D - 1.5); }
    } else {
      B(M.inWood, b0, b1, 0, 1.05, D - 1.9, D - 1.3);
      B(M.inTop, b0 - 0.05, b1 + 0.05, 1.05, 1.11, D - 2.05, D - 1.25, '');
      m.rect(M.inLamp, f, b0 + 0.1, b1 - 0.1, y + 0.9, y + 0.95, -(D - 1.91));
      for (let u = b0 + 0.5; u < b1 - 0.3; u += 0.9) {
        B(M.inDark, u - 0.03, u + 0.03, 0, 0.72, D - 2.5, D - 2.44, 'td');
        B(seat, u - 0.18, u + 0.18, 0.72, 0.8, D - 2.65, D - 2.29, '');
      }
      // Banquette along a closed side.
      const left = !r.open.includes(sideOf(f, -1)), right = !r.open.includes(sideOf(f, 1));
      const run = Math.min(D - 3.2, 4.5);
      if (run > 1.5) for (const [ok, u, k] of [[left, 0, 1], [right, Wd, -1]] as [boolean, number, number][]) {
        if (!ok || (k < 0 && left && r.kind % 2)) continue;
        const U = (a: number, b: number): [number, number] => (k > 0 ? [u + a, u + b] : [u - b, u - a]);
        B(seat, ...U(0.02, 0.6), 0, 0.45, 1.0, 1.0 + run);
        B(seat, ...U(0.02, 0.18), 0.45, 1.1, 1.0, 1.0 + run);
        for (let d = 1.3; d < 0.6 + run; d += 1.5) {
          B(M.inTop, ...U(0.75, 1.45), 0.72, 0.76, d, d + 0.8, '');
          B(M.inDark, ...U(1.07, 1.13), 0, 0.72, d + 0.37, d + 0.43, 'td');
        }
      }
      // Dining sets.
      const rot = Math.atan2(-f.t[1], f.t[0]);
      const span = Wd - 3.6, nx = Math.max(1, Math.floor(span / (upper && Wd > 12 ? 3.4 : 2.6)) + 1);
      for (let d = 1.5, row = 0; d < D - 3.0; d += 2.5, row++) for (let k = 0; k < nx; k++) {
        const j = i * 13 + row * 5 + k;
        if (nx > 2 && hash(j + 0.5) < 0.15) continue;
        const u = (nx === 1 ? Wd / 2 : lerp(2.3, Wd - 2.3, k / (nx - 1))) + (hash(j) - 0.5) * 0.5;
        const p = at(f, u, y, -(d + (hash(j + 7) - 0.5) * 0.4));
        const set = (i + r.kind + (hash(j + 3) < 0.3 ? 1 : 0)) % 3;
        m.seat(p[0], y, p[2], rot + (r.kind === 2 ? Math.PI / 2 : 0) + (hash(j + 11) - 0.5) * (set ? 1.2 : 0.3), set);
        pendant(m, M.inDark, M.inLamp, p[0], top, p[2], Math.min(1.1, h - 2.1), r.kind);
      }
      // A column in deeper rooms and a screen.
      if (Wd > 11 && !upper) B(M.inWalls[3], Wd * 0.5 - 0.25 + 1.2, Wd * 0.5 + 0.25 + 1.2, 0, h, D * 0.45, D * 0.45 + 0.5, 'td');
      if (upper && Wd > 12) for (const t of [0.3, 0.72]) B(M.inWalls[1], Wd * t - 0.25, Wd * t + 0.25, 0, h, 2.7, 3.2, 'td');
      if (upper) {
        // Doorways and timber panels break up the pale back wall.
        for (let u = 1.0; u < Wd - 2; u += 5.5) {
          if (u + 2.2 > b0 - 2.2 && u < b1 + 2.1) continue;
          m.rect(hash(u + i) < 0.5 ? M.inDark : M.inWalls[1], f, u, u + (hash(u + i) < 0.5 ? 1.1 : 2.2), y, y + Math.min(2.4, h - 0.3), -(D - 0.03));
        }
      }
    }
    if (i % 3 === 0 && b0 > 2.2) { B(M.inDark, b0 - 2.0, b0 - 0.5, 1.4, 2.3, D - 0.08, D, 'b'); m.rect(M.inScreen, f, b0 - 1.95, b0 - 0.55, y + 1.45, y + 2.25, -(D - 0.09)); }
    else if (b1 < Wd - 2.2) { B(M.inWood, b1 + 0.6, b1 + 1.9, 1.2, 2.3, D - 0.05, D, 'b'); m.rect(seat, f, b1 + 0.7, b1 + 1.8, y + 1.3, y + 2.2, -(D - 0.06)); }
  });
}

/** Which room side lies at the left (-1) or right (+1) end of face f. */
export function sideOf(f: Face, k: number): Side {
  const x = f.t[0] * k, z = f.t[1] * k;
  return Math.abs(x) > 0.5 ? (x > 0 ? 'n' : 's') : z > 0 ? 'e' : 'w';
}

function pendant(m: Mesh, cord: Surface, lamp: Surface, x: number, top: number, z: number, drop: number, kind: number) {
  const y = top - drop;
  m.box(cord, x - 0.012, x + 0.012, y, top, z - 0.012, z + 0.012, 'tdew');
  m.box(cord, x - 0.012, x + 0.012, y, top, z - 0.012, z + 0.012, 'tdns');
  if (kind % 2) { m.tube(lamp, [[x, y - 0.22, z], [x, y, z]], (t) => (t ? 0.08 : 0.24), 8); m.disc(lamp, [x, y - 0.22, z], 0.24, 8); }
  else m.bulb(lamp, [x, y - 0.12, z], 0.15);
}

/** Round top on a pedestal. */
function roundTable(m: Mesh, top: Surface, metal: Surface, r: number, h: number) {
  m.tube(top, [[0, h - 0.04, 0], [0, h, 0]], r, 12);
  m.disc(top, [0, h, 0], r, 12, false); m.disc(top, [0, h - 0.04, 0], r, 12);
  m.post(metal, 0, 0, 0, h - 0.04, 0.04, 6);
  m.tube(metal, [[0, 0, 0], [0, 0.05, 0]], (t) => (t ? 0.08 : 0.25), 8);
}

/** Chair with a round seat and a curved back, facing the table at the origin. */
function chair(m: Mesh, seat: Surface, metal: Surface, a: number, dist: number, o: { h?: number; r?: number; back?: number; wrap?: number } = {}) {
  const h = o.h ?? 0.45, r = o.r ?? 0.22, back = o.back ?? 0.4, wrap = o.wrap ?? 1.3;
  const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
  m.tube(seat, [[x, h - 0.06, z], [x, h, z]], r, 8);
  m.disc(seat, [x, h, z], r, 8, false);
  for (let k = 0; k < 4; k++) {
    const b = a + 0.785 + (k * Math.PI) / 2, cx = Math.cos(b), cz = Math.sin(b);
    m.tube(metal, [[x + cx * r * 0.95, 0, z + cz * r * 0.95], [x + cx * r * 0.7, h - 0.05, z + cz * r * 0.7]], 0.018, 3);
  }
  const n = 5;
  for (const side of [1, -1]) {
    const rr = r + side * 0.015;
    m.patch(seat, n, 1, (u, v): P => { const b = a + (u * 2 - 1) * wrap, q = rr + v * 0.05; return [x + Math.cos(b) * q, h + 0.02 + v * back, z + Math.sin(b) * q]; }, [Math.cos(a) * side, 0, Math.sin(a) * side]);
  }
}

/** Table with four chairs, drawn instanced. */
function diningSet(c: Ctx, m: Mesh) {
  const { seatWood: wood, seatMetal: metal, seatWeave: weave } = c.M;
  m.box(wood, -0.6, 0.6, 0.72, 0.76, -0.4, 0.4, '');
  for (const x of [-0.52, 0.52]) for (const z of [-0.32, 0.32]) m.box(metal, x - 0.025, x + 0.025, 0, 0.72, z - 0.025, z + 0.025, 'td');
  for (const x of [-0.3, 0.3]) for (const k of [-1, 1]) chair(m, weave, metal, Math.atan2(k * 0.66, x), Math.hypot(x, 0.66));
}

/** Bistro table for two. */
function bistroSet(c: Ctx, m: Mesh) {
  const { seatStone, seatMetal: metal, seatWood } = c.M;
  roundTable(m, seatStone, metal, 0.36, 0.75);
  for (const a of [0.2, Math.PI + 0.1]) chair(m, seatWood, metal, a, 0.58, { r: 0.2, back: 0.38, wrap: 1.0 });
}

/** Low lounge table with three tub chairs. */
function loungeSet(c: Ctx, m: Mesh) {
  const { seatWood, seatMetal: metal, seatCloth } = c.M;
  roundTable(m, seatWood, metal, 0.4, 0.5);
  for (let k = 0; k < 3; k++) chair(m, seatCloth, metal, k * 2.094, 0.82, { h: 0.4, r: 0.3, back: 0.36, wrap: 1.9 });
}

export const SETS = [diningSet, bistroSet, loungeSet];
