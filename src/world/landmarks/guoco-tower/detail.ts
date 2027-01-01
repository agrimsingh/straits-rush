// Extra geometry for the high and ultra tiers, added through b.detail() so the medium bake stays valid.
import type { MeshBuilder } from '../_kit/kit';
import { BEAMS_X } from './cityroom';
import { BOX, cub, D_, DN, E_, F, hash, LT, member, N_, RT, S_, sides, SIDES, T_, UP, W_, Wall } from './geom';
import { M } from './mats';
import { CANOPY as C, HOTEL, hw, LOBBY, OF, PODIUM as P, RF, TREES, Y, zn, zo, ZS } from './plan';
import { span } from './shops';
import { ATRIUM, BAYS, FACES, isVehicle, PLANTERS, TABLES, TERRACES } from './site';

function shopDetail(b: MeshBuilder) {
  for (const bay of BAYS) {
    if (isVehicle(bay.kind) || bay.kind === 'hall') continue;
    const w = new Wall(b, ...FACES[bay.f]), [a, c] = span(w, bay.a, bay.c);
    const u0 = a + 0.5, u1 = c - 0.5, front = -bay.set, back = front - bay.d, top = bay.h - 0.9, mid = (u0 + u1) / 2;
    b.shade({ glow: 0.6, phase: 0.65 + 0.6 * hash(bay.i, 4) }, () => {
      // ceiling baffles
      for (let u = u0 + 0.6; u < u1 - 0.4; u += 0.8) w.box(M.inWood, u - 0.03, u + 0.03, top - 0.5, top - 0.05, back + 0.3, front - 0.3, 4 | LT | RT | F);
      // wall shelving on both sides
      for (const [u, s] of [[u0, 1], [u1, -1]]) for (let r = 0; r < 3; r++) {
        const y = 1.2 + r * 0.55, [l, rr] = s > 0 ? [u, u + 0.3] : [u - 0.3, u];
        w.box(M.inWood, l, rr, y, y + 0.04, back + 2.4, front - 0.8, BOX);
        for (let o = back + 2.5, k = 0; o < front - 1.1; o += 0.4, k++) {
          const h = hash(bay.i, r * 31 + k, s);
          if (h > 0.3) w.box(M.goods[Math.floor(h * 50) % 5], l + 0.04, rr - 0.04, y + 0.04, y + 0.2 + h * 0.2, o, o + 0.28, BOX);
        }
      }
      // framed pictures and a menu board
      for (const s of [-1, 1]) w.box(M.goods[(bay.i + (s > 0 ? 2 : 0)) % 5], mid + s * 2 - 0.6, mid + s * 2 + 0.6, 3.7, 4.5, back, back + 0.06, F | LT | RT | UP);
      if (bay.kind === 'cafe') for (let u = u0 + 1.5; u < u1 - 2; u += 0.9) {
        w.box(M.inFabric2, u - 0.18, u + 0.18, 0.75, 0.82, back + 2.3, back + 2.66, BOX);
        w.box(M.inDark, u - 0.03, u + 0.03, 0.1, 0.75, back + 2.45, back + 2.51, F | LT | RT);
      }
    });
  }
}

function frontDetail(b: MeshBuilder) {
  for (const bay of BAYS) {
    if (isVehicle(bay.kind) || bay.kind === 'hall') continue;
    const w = new Wall(b, ...FACES[bay.f]), [a, c] = span(w, bay.a, bay.c);
    const u0 = a + 0.5, u1 = c - 0.5, front = -bay.set, top = bay.h - 0.9, mid = (u0 + u1) / 2;
    // soffit slats and a drip edge on the fascia
    for (let u = u0 + 0.3; u < u1 - 0.2; u += 0.4) w.box(M.timber, u - 0.06, u + 0.06, top - 0.12, top, front + 0.1, 0.05, DN | LT | RT);
    w.box(M.lobbyFrame, u0, u1, top, top + 0.06, 0.15, 0.2, F | DN);
    // doormat and A-board outside
    w.h(M.foot, mid - 1.2, mid + 1.2, 0.115, front + 0.2, front + 1);
    if (bay.kind === 'cafe') w.box(M.timber, mid + 1.8, mid + 2.4, 0.1, 1.1, -0.5, -0.3, BOX);
  }
}

function lobbyDetail(b: MeshBuilder) {
  const w = new Wall(b, ...FACES.e), [t0, t1] = span(w, LOBBY.z0, LOBBY.z1), bw = (t1 - t0) / 3;
  b.shade({ glow: 0.8, phase: 1 }, () => {
    // recessed joints between the stone courses and downlights in the ceiling
    for (let i = 0; i < 3; i++) {
      const a = t0 + i * bw + 2, c = a + bw - 4;
      for (let y = 2; y < 10.5; y += 1.5) w.box(M.hallDark, a - 0.01, c + 0.01, y, y + 0.03, -LOBBY.d, -10.99, F | LT | RT);
    }
    for (let u = t0 + 2.25; u < t1 - 1; u += 3) for (let o = -10; o < -2; o += 2.5) w.h(M.lamp, u - 0.1, u + 0.1, LOBBY.h - 0.03, o - 0.1, o + 0.1, true);
  });
}

function towerDetail(b: MeshBuilder) {
  const N = sides(b, (y) => ({ x0: -hw(y), x1: hw(y), z0: zn(y), z1: ZS }), 100, 60, 0);
  const S = sides(b, (y) => ({ x0: -hw(y), x1: hw(y), z0: 7.6, z1: zo(y) }), 100, 60, 0);
  // transoms and shade brackets on the office faces
  for (const [s, y0, n] of [[N.n, Y.base, 18], [N.n, Y.mid1, 13], [S.s, Y.base, 30]] as const) for (let i = 0; i < n; i++) {
    const y = y0 + i * OF;
    s.bx(M.mullion, 0, 1, y + OF * 0.72 - 0.04, y + OF * 0.72 + 0.04, 0, 0.1, 5);
    for (let k = 1; k < 20; k++) s.bx(M.shadeUnder, k / 20 - 0.001, k / 20 + 0.001, y + OF - 0.4, y + OF - 0.12, 0, 0.6, 9);
  }
  // balustrade posts on the residential balconies
  for (const s of [N.s, N.n]) {
    const north = s.dir === 'n', d = north ? 2.4 : 3;
    const spans = north ? [[0.12, 0.24], [0.4, 0.49], [0.59, 0.68], [0.82, 0.94]] : [[0.03, 0.2], [0.33, 0.43], [0.56, 0.65], [0.79, 0.97]];
    for (const [a, c] of spans) for (let f = 0; f < 12; f++) for (let t = a; t <= c + 1e-4; t += (c - a) / 4) s.bx(M.mullion, t - 0.0005, t + 0.0005, Y.res0 + f * RF + 0.15, Y.res0 + f * RF + 1.25, d - 0.02, d + 0.04, 9);
  }
}

function groundDetail(b: MeshBuilder) {
  // coping on planters, bins and drain slots
  for (const [x0, z0, x1, z1, y, h] of PLANTERS) if (y < 1) {
    cub(b, M.timber, x0 - 0.05, y + h - 0.02, z0 - 0.05, x1 + 0.05, y + h + 0.05, z0 + 0.25, SIDES | T_ | D_);
    cub(b, M.timber, x0 - 0.05, y + h - 0.02, z1 - 0.25, x1 + 0.05, y + h + 0.05, z1 + 0.05, SIDES | T_ | D_);
  }
  for (const x of [-42, -18, 1]) {
    b.cylinder(M.lobbyFrame, x, 0.08, 55.5, 0.3, 0.9, 12);
    b.cylinder(M.shopFrame, x, 0.98, 55.5, 0.32, 0.08, 12);
  }
  for (let x = C.x0; x < C.x1; x += 0.5) cub(b, M.steel, x, 0.105, 33.4, x + 0.05, 0.105, 33.6, T_);
  // canopy glazing clamps
  for (let x = C.x0; x <= C.x1; x += 6) for (let z = C.z0; z <= C.z1; z += 3) cub(b, M.copperRib, x - 0.12, C.top - 0.4, z - 0.12, x + 0.12, C.top - 0.3, z + 0.12, SIDES | D_);
  // stiffeners on the main girders and bolts on the column bases
  for (const z of [TREES[0][1], TREES[1][1]]) for (let x = C.x0 + 2; x < C.x1; x += 3) cub(b, M.copperRib, x - 0.04, C.clear, z - 0.56, x + 0.04, C.clear + 0.9, z + 0.56, SIDES);
  for (const [x, z] of TREES) for (let k = 0; k < 8; k++) b.cylinder(M.steel, x + Math.cos(k * 0.785) * 0.95, 1, z + Math.sin(k * 0.785) * 0.95, 0.05, 0.1, 6);
  // handrails and posts on the terrace balustrades
  const S = new Wall(b, ...FACES.s);
  for (const [x0, x1, y0] of [...TERRACES, ATRIUM]) {
    const [a, c] = span(S, x0, x1);
    S.box(M.steel, a, c, y0 + 1.1, y0 + 1.16, -0.2, -0.1, F | UP | DN);
    for (let u = a + 1.5; u < c; u += 1.5) S.box(M.steel, u - 0.03, u + 0.03, y0, y0 + 1.1, -0.2, -0.1, F | LT | RT);
  }
}

/** Ultra: finer trim on the tower and hotel, tableware and denser shop dressing. */
function ultraDetail(b: MeshBuilder) {
  const N = sides(b, (y) => ({ x0: -hw(y), x1: hw(y), z0: zn(y), z1: ZS }), 100, 60, 0);
  const S = sides(b, (y) => ({ x0: -hw(y), x1: hw(y), z0: 7.6, z1: zo(y) }), 100, 60, 0);
  // transoms between the fins of the end walls
  for (const s of [N.e, N.w, S.e, S.w]) for (let i = 0; i < 32; i++) {
    const y = Y.base + i * OF;
    s.bx(M.mullion, 0, 1, y - 0.06, y + 0.06, 0, 0.14, 5);
  }
  // drip nosing along every sun shade
  for (const [s, y0, n, d] of [[N.n, Y.base + OF, 18, 0.9], [N.n, Y.mid1, 14, 0.9], [S.s, Y.base, 31, 1]] as const) for (let i = 0; i < n; i++) {
    const y = y0 + i * OF;
    s.bx(M.mullion, 0.01, 0.99, y - 0.2, y - 0.12, d - 0.06, d, 5);
  }
  // hotel balcony rails and dividers
  const H = sides(b, () => ({ x0: HOTEL.x0 + 1.2, x1: HOTEL.x1, z0: HOTEL.z0, z1: HOTEL.z1 }), 60, 38, 24);
  for (const [s, d] of [[H.n, 0.9], [H.s, 1.8]] as const) for (let i = 1; i < 19; i++) {
    const y = HOTEL.y0 + i * HOTEL.f;
    s.bx(M.mullion, 0.07, 0.96, y + 1.1, y + 1.16, d - 0.08, d - 0.02, 5);
    for (let k = 2; k < 18; k += 2) s.bx(M.hotSlab, k / 19 - 0.001, k / 19 + 0.001, y + 0.15, y + HOTEL.f - 0.15, 0, d - 0.1, 9);
  }
  // cups and plates on the café tables
  TABLES.forEach(([x, z], i) => {
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + hash(i) * 3, px = x + Math.sin(a) * 0.27, pz = z + Math.cos(a) * 0.27;
      b.cylinder(M.white, px, 0.84, pz, 0.1, 0.015, 10);
      b.cylinder(M.timber, px + 0.12, 0.84, pz, 0.035, 0.09, 8, { rTop: 0.045 });
    }
    b.cylinder(M.shopFrame, x, 0.08, z, 0.25, 0.03, 12);
  });
  // secondary purlins under the canopy glass
  for (let x = C.x0 + 1.5; x < C.x1; x += 3) cub(b, M.copperRib, x - 0.03, C.top - 0.15, C.z0, x + 0.03, C.top, C.z1, E_ | W_ | D_);
  // tie rods from the screen to the main girder
  for (let x = -11; x < C.x1 - 2; x += 8) member(b, M.screen, [x, 9, C.z1 - 3.4], [x, C.clear + 0.1, TREES[1][1]], 0.05, 0.05);
  // splice plates on the cross beams
  for (const x of BEAMS_X) for (let z = C.z0 + 6; z < C.z1; z += 8) cub(b, M.copperRib, x - 0.39, C.clear + 1.1, z - 0.3, x + 0.39, C.top - 0.5, z + 0.3, E_ | W_);
  // edge channels along the entrance canopy
  for (const z of [LOBBY.z0 - 1.5, LOBBY.z1 + 1.5]) cub(b, M.shopFrame, P.x1, 12.6, z - 0.14, P.x1 + 10, 12.9, z + 0.14, N_ | S_ | D_ | T_);
}

function ultraInteriors(b: MeshBuilder) {
  for (const bay of BAYS) {
    if (isVehicle(bay.kind) || bay.kind === 'hall') continue;
    const w = new Wall(b, ...FACES[bay.f]), [a, c] = span(w, bay.a, bay.c);
    const u0 = a + 0.5, u1 = c - 0.5, front = -bay.set, back = front - bay.d, top = bay.h - 0.9;
    b.shade({ glow: 0.6, phase: 0.65 + 0.6 * hash(bay.i, 4) }, () => {
      // track lights
      for (const o of [front - 2, back + 2]) {
        w.box(M.inDark, u0 + 0.5, u1 - 0.5, top - 0.7, top - 0.64, o, o + 0.06, F | DN);
        for (let u = u0 + 1; u < u1 - 0.8; u += 1.2) {
          const [x, , z] = w.p(u, 0, o);
          b.cylinder(M.inDark, x, top - 0.95, z, 0.06, 0.25, 8, { top: false });
          b.cylinder(M.lamp, x, top - 0.97, z, 0.05, 0.02, 8, { top: false, bottom: true });
        }
      }
      // skirting and a slatted feature strip on the side walls
      for (const [u, s] of [[u0, 1], [u1, -1]]) {
        w.e(M.inDark, u + s * 0.02, 0.1, 0.25, back, front, s);
        for (let o = back + 0.3; o < back + 2.2; o += 0.2) w.box(M.inWood, Math.min(u, u + s * 0.08), Math.max(u, u + s * 0.08), 0.25, 3.4, o, o + 0.08, F | LT | RT);
      }
      if (bay.kind === 'shop') for (const s of [-1, 1]) {
        // clothes rail
        const u = (u0 + u1) / 2 + s * (u1 - u0) * 0.25, o = back + 1.6;
        w.box(M.inDark, u - 0.9, u + 0.9, 1.7, 1.74, o, o + 0.04, BOX);
        for (const e of [-0.9, 0.86]) w.box(M.inDark, u + e, u + e + 0.04, 0.1, 1.7, o, o + 0.04, F | LT | RT);
        for (let k = 0; k < 10; k++) w.box(M.goods[(k + bay.i) % 5], u - 0.8 + k * 0.16, u - 0.72 + k * 0.16, 0.8 + hash(k, bay.i) * 0.2, 1.68, o - 0.22, o + 0.26, F | LT | RT | UP);
      }
    });
  }
  // ceiling baffles and lift doors in the lobby
  const w = new Wall(b, ...FACES.e), [t0, t1] = span(w, LOBBY.z0, LOBBY.z1);
  b.shade({ glow: 0.8, phase: 1 }, () => {
    for (let o = -10.5; o < -2; o += 1.25) w.box(M.hallCeil, t0, t1, LOBBY.h - 0.2, LOBBY.h, o, o + 0.1, F | DN);
    for (const u of [t0 + 10, t0 + 20]) for (let o = -LOBBY.d + 1; o < -12; o += 2.2) for (const s of [-1, 1]) w.e(M.steel, u + s * 1.97, 0.1, 2.8, o, o + 1.2, -s);
  });
}

/** Register the extra geometry for the high and ultra tiers. */
export function extraDetail(b: MeshBuilder) {
  b.detail('high', (d) => { shopDetail(d); lobbyDetail(d); towerDetail(d); }, { light: 'none' });
  b.detail('high', (d) => { frontDetail(d); groundDetail(d); });
  b.detail('ultra', ultraDetail);
  b.detail('ultra', ultraInteriors, { light: 'none' });
}
