// Extra trim and furnishing for the high and ultra tiers, added through b.detail() so the baked
// geometry and its lightmap stay the same on every tier.
import * as THREE from 'three';
import type { Surface } from '../../_kit/kit';
import type { Ctx, Sites } from './facade';
import { BEDS, CLAD, CLAD_FULL, DROP, HOSE_WALL, L, PORTALS, ROOMS, TENANCIES, TERRACE_O, hash, lerp, type Room } from './layout';
import { DOWN, UP, at, face, fn, type Face, type Mesh, type P } from './mesh';
import { SIGN_Y, sideFace, sideOf } from './rooms';

export const newSites = (): Sites => ({ mullions: [], transoms: [], lamps: [], vents: [], blocks: [] });

/** Raised pressure caps on mullions and transoms, drip lips on blades, rims on fittings. */
function trim({ m, M }: Ctx, s: Sites) {
  for (const { f, u, y0, y1, d, hw } of s.mullions) {
    const w = hw * 0.45, o = d + 0.035;
    m.quad(M.cap, at(f, u - w, y0, d), at(f, u, y0, o), at(f, u, y1, o), at(f, u - w, y1, d), fn(f, -0.6));
    m.quad(M.cap, at(f, u, y0, o), at(f, u + w, y0, d), at(f, u + w, y1, d), at(f, u, y1, o), fn(f, 0.6));
  }
  for (const { f, u0, u1, y, d, blade } of s.transoms) {
    if (blade) {
      m.fbox(M.steel, f, u0, u1, y - 0.09, y - 0.05, d - 0.03, d, 'bt');
      for (let u = u0 + 1.5; u < u1 - 0.5; u += 3) m.fbox(M.dark, f, u - 0.03, u + 0.03, y - 0.16, y - 0.05, 0.05, d * 0.7, 'bt');
    } else m.rect(M.dark, f, u0, u1, y - 0.008, y + 0.008, d + 0.006);
  }
  for (const { p, r } of s.lamps) {
    const [x, y, z] = p;
    m.tube(M.steel, [[x, y - 0.07, z], [x, y, z]], (t) => (t ? r * 1.7 : r * 1.35), 6);
  }
  for (const { f, u0, u1, y0, y1 } of s.vents) {
    // Folded lips on every louvre blade and a deeper centre mullion, inside the block's own outline.
    const n = Math.max(2, Math.round((y1 - y0) / 0.135)), h = (y1 - y0) / n, mid = (u0 + u1) / 2;
    for (let i = 0; i < n; i++) m.fbox(M.blade, f, u0, u1, y0 + i * h + 0.005, y0 + i * h + 0.035, -0.07, -0.035, 'blr');
    m.fbox(M.blade, f, mid - 0.07, mid + 0.07, y0, y1, -0.1, 0.0, 'btd');
  }
  for (const { f, u0, u1, y0, y1, band } of s.blocks) {
    // Chamfered cassette faces standing proud of the base blocks, so the reveals read deeper.
    const e = 0.07, d = band ? 0.05 : 0.08;
    const q = (u: number, y: number, z: number) => at(f, u, y, z);
    const o = [q(u0, y0, 0), q(u1, y0, 0), q(u1, y1, 0), q(u0, y1, 0)];
    const ex = band ? 0 : e, i = [q(u0 + ex, y0 + e, d), q(u1 - ex, y0 + e, d), q(u1 - ex, y1 - e, d), q(u0 + ex, y1 - e, d)];
    const N = [fn(f, 0, -1), fn(f, 1), fn(f, 0, 1), fn(f, -1)];
    for (let k = 0; k < 4; k += band ? 2 : 1) m.quad(M.cladBlock, o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k], N[k]);
    m.rect(band ? M.clad : M.cladBlock, f, u0 + ex, u1 - ex, y0 + e, y1 - e, d);
  }
}

/** Place setting, glass and candle on each table. */
function settings({ m, M }: Ctx, seats: THREE.Matrix4[][]) {
  const v = new THREE.Vector3();
  seats.forEach((list, set) => {
    const h = [0.76, 0.75, 0.5][set];
    const spots: [number, number][] = set === 0 ? [[-0.3, -0.24], [0.3, 0.24], [0.3, -0.24]]
      : set === 1 ? [[0.2, 0.04], [-0.2, 0.02]] : [[0.18, 0.1], [-0.12, -0.16]];
    for (const mat of list) {
      const P_ = (x: number, y: number, z: number): P => { v.set(x, h + y, z).applyMatrix4(mat); return [v.x, v.y, v.z]; };
      for (const [x, z] of spots) {
        if (set < 2) m.disc(M.seatStone, P_(x, 0.012, z), 0.12, 6, false);
        const g = P_(x + 0.15, 0, z * 0.45);
        m.tube(M.seatStone, [g, [g[0], g[1] + 0.11, g[2]]], (t) => (t ? 0.035 : 0.025), 3);
      }
      const c = P_(0, 0, 0);
      m.tube(M.seatLamp, [c, [c[0], c[1] + 0.1, c[2]]], 0.035, 4);
    }
  });
}

function plant(m: Mesh, pot: Surface, leaf: Surface, p: P, s = 1) {
  const [x, y, z] = p;
  m.tube(pot, [[x, y, z], [x, y + 0.45 * s, z]], (t) => (t ? 0.24 : 0.17) * s, 8);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4, r = (0.25 + 0.2 * hash(k + x)) * s, top = y + (0.9 + 0.7 * hash(k * 3 + z)) * s;
    const cx = Math.cos(a), cz = Math.sin(a), w = 0.09 * s;
    const b: P = [x, y + 0.45 * s, z], mid: P = [x + cx * r * 0.5, lerp(y, top, 0.75), z + cz * r * 0.5], tip: P = [x + cx * r, top, z + cz * r];
    const l: P = [mid[0] - cz * w, mid[1], mid[2] + cx * w], rr: P = [mid[0] + cz * w, mid[1], mid[2] - cx * w];
    m.poly(leaf, [b, l, tip, rr], UP); m.poly(leaf, [b, l, tip, rr], DOWN);
  }
}

function bottle(m: Mesh, s: Surface, p: P, h: number) {
  m.tube(s, [p, [p[0], p[1] + h, p[2]]], (t) => (t ? 0.02 : 0.045), 3);
}

/** Shelves with modelled bottles, bar slats, ceiling battens, slatted screens and plants. */
function furnish({ m, M }: Ctx, r: Room, i: number) {
  const y = r.y ?? L.floor, h = r.h ?? L.ceil - L.floor, f = sideFace(r, r.open[0]);
  const D = r.open[0] === 'w' || r.open[0] === 'e' ? r.o1 - r.o0 : r.s1 - r.s0, Wd = f.L;
  const B = (s: Surface, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = 'd') => m.fbox(s, f, u0, u1, y + y0, y + y1, -d1, -d0, skip);
  const bw = Math.min(Wd - 2, 8), b0 = (Wd - bw) / 2 + (hash(i) - 0.5) * (Wd - bw - 1.5), b1 = b0 + bw;
  const retail = r.kind === 1 && r.sign === 5;
  m.with({ glow: r.lit, phase: r.y ?? 0 }, () => {
    for (let k = 0; k < 3; k++) {
      const sy = 1.26 + k * 0.42;
      if (sy > h - 0.5) break;
      B(M.inWood, b0, b1, sy - 0.03, sy, D - 0.48, D - 0.32, 'b');
      for (let u = b0 + 0.2, j = 0; u < b1 - 0.15; u += 0.3, j++) {
        const g = Math.floor(j / 4) + k * 7 + i;
        if (hash(g + 0.3) < 0.3) continue;
        bottle(m, M.inBottle[Math.floor(hash(g) * 3)], at(f, u, y + sy, -(D - 0.41)), 0.24 + 0.08 * hash(g + 1));
      }
    }
    if (!retail) {
      for (let u = b0 + 0.1; u < b1 - 0.05; u += 0.3) B(M.inWood, u, u + 0.14, 0.08, 0.86, D - 1.94, D - 1.9, 'btd');
      m.tube(M.inTop, [at(f, b0, y + 0.22, -(D - 2.1)), at(f, b1, y + 0.22, -(D - 2.1))], 0.025, 4);
      for (let u = b0 + 0.5; u < b1 - 0.3; u += 0.9) {
        const c = at(f, u, y + 0.3, -(D - 2.47));
        m.tube(M.inDark, [c, [c[0], c[1] + 0.03, c[2]]], 0.17, 5);
      }
      // Slatted screen beside the entrance.
      const su = i % 2 ? 0.9 : Wd - 0.9;
      if (Wd > 7) for (let d = 0.5; d < 2.2; d += 0.14) B(M.inWood, su - 0.03, su + 0.03, 0, Math.min(2.2, h - 0.4), d, d + 0.05, 'td');
    }
    if (r.y !== undefined) { upperRoom({ m, M, lights: [] }, r, i); return; }
    // Battens across the ceiling.
    for (let d = 1.0; d < D - 0.6; d += 0.8) B(M.inWood, 0.1, Wd - 0.1, h - 0.12, h, d, d + 0.08, 'tlr');
    for (const [k, u] of [[-1, 0.45], [1, Wd - 0.45]]) if (!r.open.includes(sideOf(f, k))) plant(m, M.inDark, M.inLeaf, at(f, u, y, -0.5), h < 3 ? 0.8 : 1);
    // Small downlights in the bulkhead.
    for (let u = 0.8; u < Wd - 0.5; u += 1.6) m.disc(M.inLamp, at(f, u, y + h - 0.36, -0.38), 0.07, 6);
    // Timber fins on the back wall beside the bar.
    if (!retail) for (const [a, b] of [[0.3, b0 - 2.2], [b1 + 2.1, Wd - 0.3]]) for (let u = a; u < b; u += 0.2) B(M.inWood, u, u + 0.07, 0.95, h - 0.3, D - 0.08, D - 0.02, 'btd');
    // Dado rail on closed walls.
    for (const s of ['w', 'e', 's', 'n'] as const) if (!r.open.includes(s)) {
      const g = sideFace(r, s);
      m.fbox(M.inDark, g, 0, g.L, y + 0.9, y + 0.95, -0.06, 0, 'f');
    }
  });
}

/** Larger furnishings in the upper rooms: banquettes along the glass, hanging shades, curtains, tall plants and shelving. */
function upperRoom({ m, M }: Ctx, r: Room, i: number) {
  const y = r.y!, h = r.h!, f = sideFace(r, r.open[0]), D = r.o1 - r.o0, Wd = f.L;
  const B = (s: Surface, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = 'd') => m.fbox(s, f, u0, u1, y + y0, y + y1, -d1, -d0, skip);
  const seat = M.inSeat[(r.kind + 1) % 4];
  const bw = Math.min(Wd - 2, 8), b0 = (Wd - bw) / 2 + (hash(i) - 0.5) * (Wd - bw - 1.5), b1 = b0 + bw;
  // Drum shades over the front of the room.
  for (let u = 2.0; u < Wd - 1.5; u += 3.4) {
    const p = at(f, u, y + h - 0.75, -2.6);
    m.tube(M.inLamp, [p, [p[0], p[1] + 0.3, p[2]]], 0.32, 10, true);
    B(M.inDark, u - 0.015, u + 0.015, h - 0.45, h, 2.585, 2.615, 'td');
  }
  // Folded curtains gathered at intervals.
  for (let u = 0.3, k = 0; u < Wd - 1.2; u += 6.5, k++) {
    const w = 0.7 + 0.6 * hash(i + k);
    m.patch(M.inTop, 10, 1, (a, v) => at(f, u + a * w, y + lerp(0.05, h - 0.35, v), -0.3 - 0.06 * Math.sin(a * Math.PI * 5)), fn(f));
  }
  // Sideboards and open shelving on the back wall beside the bar.
  for (const [a, b] of [[0.4, b0 - 2.3], [b1 + 2.2, Wd - 0.4]]) {
    if (b - a < 1.2) continue;
    B(M.inWood, a, b, 0, 0.8, D - 0.5, D - 0.02, 'bd');
    for (let k = 0; k < 3; k++) {
      const sy = 1.2 + k * 0.5;
      if (sy > h - 0.6) break;
      B(M.inWood, a, b, sy, sy + 0.05, D - 0.4, D - 0.02, 'b');
      for (let u = a + 0.15, j = 0; u < b - 0.5; u += 0.55, j++) {
        const g = hash(i * 7 + k * 3 + j + a);
        if (g < 0.25) continue;
        B(g < 0.6 ? seat : M.inTop, u, u + 0.2 + 0.2 * g, sy + 0.05, sy + 0.2 + 0.18 * hash(g * 9), D - 0.35, D - 0.08, 'bd');
      }
    }
  }
  // Banquette backs along the glass in alternate stretches.
  for (let u = 1.8, k = 0; u < Wd - 4; u += 6.8, k++) {
    B(seat, u, u + 2.6, 0, 0.45, 0.45, 1.0);
    B(seat, u, u + 2.6, 0.45, 0.95, 0.45, 0.62);
    for (let j = 0; j < 3; j++) B(M.inSeat[(k + j) % 4], u + 0.3 + j * 0.8, u + 0.75 + j * 0.8, 0.45, 0.85, 0.62, 0.75);
  }
  for (let u = 5.4; u < Wd - 0.8; u += 6.8) plant(m, M.inDark, M.inLeaf, at(f, u, y, -0.7), h < 3 ? 1.1 : 1.35);
  // A slatted divider in long rooms.
  if (Wd > 12) for (let d = 3.3; d < D - 0.1; d += 0.22) B(M.inWood, Wd * 0.72 - 0.04, Wd * 0.72 + 0.04, 0, h, d, d + 0.1, 'td');
}

/** Door closers, manifestation bands and sign brackets. */
function fronts({ m, M }: Ctx, r: Room) {
  for (const s of r.open) {
    const f = sideFace(r, s), n = Math.max(1, Math.round(f.L / 2.6)), w = f.L / n, door = Math.floor(n / 2);
    for (let k = 0; k < n; k++) {
      const a = k * w;
      if (k === door) {
        for (const e of [a + 0.06, a + w - 0.12]) m.fbox(M.dark, f, e, e + 0.06, 0.05, 2.8, 0, 0.06, 'btd');
        m.fbox(M.dark, f, a, a + w, 2.74, 2.82, 0, 0.07, 'b');
        for (const sg of [-1, 1]) m.fbox(M.steel, f, a + w / 2 + sg * 0.35 - 0.15, a + w / 2 + sg * 0.35 + 0.15, 2.64, 2.72, 0.02, 0.1, 'b');
      } else for (let u = a + 0.2; u < a + w - 0.2; u += 0.25) m.rect(M.frame, f, u, u + 0.04, 1.0, 1.04, 0.012);
    }
    if (s === r.open[0] && r.sign !== undefined) {
      const sw = Math.min(5.2, f.L - 1);
      for (const sg of [-1, 1]) { const u = f.L / 2 + sg * (sw / 2 - 0.4); m.fbox(M.steel, f, u - 0.03, u + 0.03, SIGN_Y - 0.2, SIGN_Y + 0.2, 0, 0.16, 'fb'); }
      m.fbox(M.dark, f, f.L / 2 - sw / 2 - 0.03, f.L / 2 + sw / 2 + 0.03, SIGN_Y + 0.3, SIGN_Y + 0.34, 0.14, 0.32, 'b');
    }
  }
}

/** Corner guards, services and a hose reel inside the drop-off. */
function dropOff({ m, M }: Ctx) {
  const { s0, s1, back } = DROP;
  for (const [p, q] of PORTALS) for (const [x, sg] of [[p, 1], [q, -1]]) {
    m.box(M.dark, x, x + sg * 0.03, 0, 1.2, L.clad, L.clad + 0.8, 'td');
    for (let k = 0; k < 3; k++) m.box(M.paint, x, x + sg * 0.04, 0.15 + k * 0.4, 0.3 + k * 0.4, L.clad, L.clad + 0.8, 'td');
  }
  for (const x of [-50.5, -44.5]) for (const dx of [-0.36, 0.36]) for (const z of [-6.21, -5.49]) m.box(M.steel, x + dx - 0.05, x + dx + 0.05, 0, 1.1, z - 0.05, z + 0.05, 'd');
  // Conduits under the slab.
  for (const z of [-5.0, -4.8]) m.tube(M.steel, [[s0, 4.68, z], [s1, 4.68, z]], 0.04, 5);
  for (let x = s0 + 1; x < s1; x += 3) m.box(M.dark, x - 0.02, x + 0.02, 4.62, 4.8, -5.1, -4.7, 't');
  // Entrance doors in the lobby front.
  const f: Face = face([s1, back], [s0, back]);
  for (const [p, q] of PORTALS) {
    const u = s1 - (p + q) / 2;
    for (const sg of [-1, 1]) {
      m.fbox(M.steel, f, u + sg * 0.12 - 0.02, u + sg * 0.12 + 0.02, 0.9, 1.7, 0.02, 0.1, 'b');
      m.fbox(M.dark, f, u + sg * 1.0 - 0.04, u + sg * 1.0 + 0.04, 0.18, 2.6, 0, 0.08, 'btd');
    }
    m.fbox(M.dark, f, u - 1.04, u + 1.04, 2.6, 2.7, 0, 0.08, 'b');
    m.floor(M.dark, s1 - u - 1, s1 - u + 1, back - 1.2, back - 0.1, 0.19);
  }
}

/** Menu stands, fans, service stations, hanging signs and screens on the terraces. */
function terraces({ m, M }: Ctx) {
  TENANCIES.forEach(({ s0, s1, cover, tint }, i) => {
    const mid = (s0 + s1) / 2, x = mid - 0.95, z = TERRACE_O - 1.0, y = 0.12;
    m.post(M.dark, x, z, y, 1.0, 0.025, 5);
    m.disc(M.dark, [x, 0.14, z], 0.2, 8, false);
    m.beam(M.wood, [x, 0.95, z + 0.15], [x, 1.3, z - 0.15], 0.45, 0.03, UP, true);
    m.quad(M.white, [x - 0.17, 1.0, z + 0.14], [x + 0.17, 1.0, z + 0.14], [x + 0.17, 1.27, z - 0.09], [x - 0.17, 1.27, z - 0.09], [0, 1, 1]);
    // Service station at one end, stocked with glasses and bottles.
    const sx = s0 + 0.35;
    m.box(M.wood, sx - 0.25, sx + 0.25, y, y + 0.95, 15.6, 17.0);
    m.box(M.white, sx - 0.28, sx + 0.28, y + 0.95, y + 1.0, 15.57, 17.03, '');
    for (let k = 0; k < 6; k++) m.tube(k % 2 ? M.white : M.signs[1], [[sx, y + 1.0, 15.75 + k * 0.22], [sx, y + 1.0 + (k % 2 ? 0.14 : 0.3), 15.75 + k * 0.22]], 0.05, 5, true);
    // Fans on posts and a lit hanging sign.
    for (const [px, sg] of [[s0 + 0.3, 1], [s1 - 0.3, -1]]) {
      const pz = TERRACE_O - 0.9;
      if (cover !== 'festoon') m.post(M.dark, px, pz, y, 3.0, 0.05, 5);
      const c: P = [px + sg * 0.25, 2.45, pz - 0.2];
      m.beam(M.dark, [px, 2.45, pz], c, 0.05);
      const e: P = [c[0] + sg * 0.08, 2.4, c[2] - 0.08];
      m.tube(M.cap, [c, e], (t) => (t ? 0.22 : 0.1), 14, true);
      m.tube(M.dark, [e, [e[0] + sg * 0.03, 2.38, e[2] - 0.03]], 0.08, 6, true);
    }
    const hx = lerp(s0, mid, 0.5);
    if (cover === 'awning' || cover === 'pergola') {
      m.box(M.dark, hx - 0.7, hx + 0.7, 2.3, 2.7, 17.9, 17.98, '');
      m.box(M.lantern, hx - 0.62, hx + 0.62, 2.36, 2.64, 17.89, 17.99, 'tdns');
      for (const k of [-0.5, 0.5]) m.box(M.dark, hx + k - 0.01, hx + k + 0.01, 2.7, 3.05, 17.93, 17.95, 'td');
    }
    // Open slatted screens between neighbouring terraces.
    for (let o = 14.7; o < 18.8; o += 0.18) m.box(M.screen, s1 - 0.04, s1, y, y + 1.1, o, o + 0.09, 'd');
    m.box(M.dark, s1 - 0.05, s1 + 0.01, y + 0.8, y + 0.84, 14.7, 18.8, '');
    // Stacked chairs and a folded parasol by the shopfront.
    const cx = s1 - 0.6;
    for (let k = 0; k < 4; k++) {
      m.box(M.dark, cx - 0.22, cx + 0.22, y + 0.45 + k * 0.09, y + 0.5 + k * 0.09, 13.9, 14.35, '');
      m.box(M.dark, cx - 0.22, cx + 0.22, y + 0.5 + k * 0.09, y + 0.9 + k * 0.09, 13.88 + k * 0.02, 13.92 + k * 0.02, 'd');
    }
    m.box(M.dark, cx - 0.18, cx + 0.18, y, y + 0.45, 13.95, 14.3, 'td');
    if (cover === 'festoon' || cover === 'pergola') {
      m.tube(i % 2 ? M.canvas : M.awnings[tint], [[s0 + 0.4, y, 14.2], [s0 + 0.4, 1.3, 14.2], [s0 + 0.4, 2.3, 14.2], [s0 + 0.4, 2.7, 14.2]], (t) => [0.04, 0.16, 0.2, 0.03][Math.round(t * 3)], 8);
    }
  });
}

export function detail(c: Ctx, sites: Sites, seats: THREE.Matrix4[][]) {
  trim(c, sites);
  settings(c, seats);
  ROOMS.forEach((r, i) => { furnish(c, r, i); if (r.y === undefined) fronts(c, r); });
  dropOff(c);
  terraces(c);
}

// ---------- ultra only ----------

/** Gaskets beside the mullions, projecting transom noses and a drip edge under the coping. */
function fineTrim({ m, M }: Ctx, s: Sites) {
  for (const { f, u, y0, y1, hw } of s.mullions) for (const k of [-1, 1]) {
    const a = u + k * hw, b = a + k * 0.018;
    m.rect(M.dark, f, Math.min(a, b), Math.max(a, b), y0, y1 - 0.1, 0.008);
  }
  for (const { f, u0, u1, y, d, blade } of s.transoms) if (!blade) m.fbox(M.cap, f, u0, u1, y + 0.01, y + 0.035, d, d + 0.05, 'blr');
  for (const [s0, s1, h] of CLAD) {
    const full = CLAD_FULL.find(([a]) => a >= s0 && a < s1)!;
    const [a, b] = full[0] === s0 ? [full[1], s1] : [s0, full[0]];
    const f = face([b, L.clad], [a, L.clad]);
    for (let u = 0; u < f.L - 0.01; u += 2) m.fbox(M.steel, f, u, Math.min(u + 2, f.L), h - 0.06, h - 0.02, 0.06, 0.085, 'btlr');
  }
  // Latches and hinges on the hose cabinets.
  const wall = face([HOSE_WALL[1], L.clad], [HOSE_WALL[0], L.clad]);
  for (let i = 0; i < 5; i++) {
    const u = 1.6 + i * 0.85, y0 = i === 4 ? 0.55 : 0.85;
    m.fbox(M.steel, wall, u + 0.61, u + 0.65, (y0 + 1.5) / 2 - 0.05, (y0 + 1.5) / 2 + 0.05, 0.06, 0.09);
    for (const y of [y0 + 0.08, 1.38]) m.fbox(M.steel, wall, u + 0.01, u + 0.04, y, y + 0.07, 0.06, 0.08);
  }
}

/** Napkins, a carafe and chair stretchers. */
function fineSettings({ m, M }: Ctx, seats: THREE.Matrix4[][]) {
  const v = new THREE.Vector3();
  seats.forEach((list, set) => {
    const h = [0.76, 0.75, 0.5][set];
    for (const mat of list) {
      const Q = (x: number, y: number, z: number): P => { v.set(x, y, z).applyMatrix4(mat); return [v.x, v.y, v.z]; };
      const c = Q(-0.08, h, 0.12);
      m.tube(M.seatStone, [c, [c[0], c[1] + 0.14, c[2]], [c[0], c[1] + 0.22, c[2]]], (t) => (t > 0.9 ? 0.02 : 0.04), 5);
      if (set === 0) {
        m.quad(M.seatCloth, Q(-0.42, h + 0.014, 0.12), Q(-0.18, h + 0.014, 0.12), Q(-0.18, h + 0.014, 0.36), Q(-0.42, h + 0.014, 0.36), UP);
        for (const z of [-0.32, 0.32]) m.beam(M.seatMetal, Q(-0.52, 0.68, z), Q(0.52, 0.68, z), 0.03, 0.06);
      }
      if (set === 2) for (let k = 0; k < 3; k++) {
        const a = k * 2.094, cx = Math.cos(a), cz = Math.sin(a);
        m.beam(M.seatWeave, Q(cx * 1.0 - cz * 0.17, 0.52, cz * 1.0 + cx * 0.17), Q(cx * 1.0 + cz * 0.17, 0.52, cz * 1.0 - cx * 0.17), 0.1, 0.26);
      }
    }
  });
}

/** Fuller shelves, cushions, wall sconces and roller blinds. */
function fineFurnish({ m, M }: Ctx, r: Room, i: number) {
  const y = r.y ?? L.floor, h = r.h ?? L.ceil - L.floor, f = sideFace(r, r.open[0]);
  const D = r.open[0] === 'w' || r.open[0] === 'e' ? r.o1 - r.o0 : r.s1 - r.s0, Wd = f.L;
  const B = (s: Surface, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = 'd') => m.fbox(s, f, u0, u1, y + y0, y + y1, -d1, -d0, skip);
  const bw = Math.min(Wd - 2, 8), b0 = (Wd - bw) / 2 + (hash(i) - 0.5) * (Wd - bw - 1.5), b1 = b0 + bw;
  const retail = r.kind === 1 && r.sign === 5, seat = M.inSeat[(r.kind + (i >> 2) + 1) % 4];
  m.with({ glow: r.lit, phase: r.y ?? 0 }, () => {
    for (let k = 0; k < 3; k++) {
      const sy = 1.26 + k * 0.42;
      if (sy > h - 0.5) break;
      for (let u = b0 + 0.35, j = 0; u < b1 - 0.15; u += 0.3, j++) {
        const g = Math.floor(j / 4) + k * 7 + i;
        bottle(m, M.inBottle[Math.floor(hash(g) * 3)], at(f, u, y + sy, -(D - 0.41)), 0.2 + 0.1 * hash(g + j));
      }
    }
    if (!retail) {
      for (let u = b0 + 0.7; u < b1 - 0.3; u += 1.8) bottle(m, M.inTop, at(f, u, y + 1.11, -(D - 1.6)), 0.16);
      const left = !r.open.includes(sideOf(f, -1)), right = !r.open.includes(sideOf(f, 1)), run = Math.min(D - 3.2, 4.5);
      if (run > 1.5) for (const [ok, u, k] of [[left, 0, 1], [right, Wd, -1]] as [boolean, number, number][]) {
        if (!ok || (k < 0 && left && r.kind % 2)) continue;
        const U = (a: number, b: number): [number, number] => (k > 0 ? [u + a, u + b] : [u - b, u - a]);
        for (let d = 1.3; d < 0.6 + run; d += 1.5) {
          B(seat, ...U(0.18, 0.32), 0.45, 0.85, d + 0.2, d + 0.6);
          B(M.inDark, ...U(0.02, 0.12), 1.75, 1.95, d + 0.33, d + 0.47, '');
          m.bulb(M.inLamp, at(f, u + k * 0.2, y + 1.85, -(d + 0.4)), 0.07);
        }
      }
    }
    // Roller blinds drawn to different depths.
    const n = Math.max(1, Math.round(Wd / 2.6)), w = Wd / n;
    for (let k = 0; k < n; k++) {
      const drop = 0.2 + 0.7 * hash(i * 5 + k * 1.7);
      if (r.y !== undefined && hash(i + k * 3.1) < 0.6) continue;
      if (r.y === undefined && k === Math.floor(n / 2)) continue;
      B(M.inTop, k * w + 0.1, (k + 1) * w - 0.1, h - 0.35 - drop, h - 0.35, 0.2, 0.22, 'tlr');
    }
  });
}

/** Ribs, valances and cappings outdoors. */
function fineTerraces({ m, M }: Ctx) {
  const o1 = TERRACE_O;
  for (const { s0, s1, cover } of TENANCIES) {
    const mid = (s0 + s1) / 2, n = Math.max(1, Math.round((s1 - s0) / 5)), w = (s1 - s0) / n;
    for (const [a, b] of [[s0, mid - 1.3], [mid + 1.3, s1]]) for (let x = a; x < b - 0.01; x += 2) m.box(M.granite, x, Math.min(x + 2, b), 0.54, 0.62, o1 - 0.08, o1 + 0.03, 'wlr');
    if (cover === 'awning') for (let k = 0; k < n; k++) {
      const a = s0 + k * w + 0.15, b = a + w - 0.3;
      m.box(M.frame, a, b, 3.36, 3.5, L.glassE, L.glassE + 0.18, 'w');
      for (const t of [0.33, 0.66]) { const x = lerp(a, b, t); m.beam(M.steel, [x, 3.41, L.glassE], [x, 2.71, o1 - 0.2], 0.03); }
    } else if (cover === 'pergola') for (let k = 0; k <= n; k++) {
      const x = lerp(s0 + 0.2, s1 - 0.2, k / n);
      m.box(M.steel, x - 0.12, x + 0.12, 0.12, 0.16, o1 - 0.95, o1 - 0.71);
    } else if (cover === 'festoon') for (let k = 0; k <= n; k++) {
      const x = lerp(s0 + 0.3, s1 - 0.3, k / n);
      m.tube(M.dark, [[x, 0.12, o1 - 0.9], [x, 0.3, o1 - 0.9]], (t) => (t ? 0.06 : 0.14), 6);
    } else for (let x = s0 + 2.2; x < s1 - 1.5; x += 4.2) {
      m.tube(M.dark, [[x, 0.12, 17.4], [x, 0.2, 17.4]], 0.28, 8, true);
      for (let k = 0; k < 8; k++) {
        const e = (j: number, dy: number): P => [x + Math.cos((j / 8) * Math.PI * 2) * 1.7, 2.4 + dy, 17.4 + Math.sin((j / 8) * Math.PI * 2) * 1.7];
        const q: P[] = [e(k, 0), e(k + 1, 0), e(k + 1, -0.15), e(k, -0.15)], o: P = [q[0][0] + q[1][0] - 2 * x, 0, q[0][2] + q[1][2] - 34.8];
        m.poly(M.canvas, q, o); m.poly(M.canvas, q, [-o[0], 0, -o[2]]);
        m.beam(M.wood, [x, 2.0, 17.4], [lerp(x, q[0][0], 0.5), 2.62, lerp(17.4, q[0][2], 0.5)], 0.025);
      }
    }
  }
  for (const [a, b, o] of BEDS) for (const k of [-1, 1]) m.box(M.granite, a - 0.04, b + 0.04, 0.5, 0.58, o + k * 0.64, o + k * 0.74, '');
}

/** Second layer of detail for the ultra tier, on top of detail(). */
export function fineDetail(c: Ctx, sites: Sites, seats: THREE.Matrix4[][]) {
  fineTrim(c, sites);
  fineSettings(c, seats);
  ROOMS.forEach((r, i) => fineFurnish(c, r, i));
  fineTerraces(c);
}
